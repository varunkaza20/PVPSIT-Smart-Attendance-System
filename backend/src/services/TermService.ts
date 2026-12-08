import { Types } from 'mongoose';
import { AttendanceSession } from '../models/AttendanceSession';
import { Settings } from '../models/Settings';
import { Student } from '../models/Student';
import { Timetable } from '../models/Timetable';
import { ITermTransition, TermTransition } from '../models/TermTransition';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { CustomError } from '../middlewares/errorMiddleware';
import { StudentPosition, Term, isAcademicYear, isSemester, nextTerm, planMove, termFromSettings } from '../utils/term';

/** A lock older than this is from a crashed request and may be taken over. */
const LOCK_STALE_MS = 2 * 60 * 1000;

const fail = (statusCode: number, message: string): CustomError => {
  const err: CustomError = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const parseTerm = (academicYear: unknown, semester: unknown): Term => {
  const sem = Number(semester);
  if (!isAcademicYear(academicYear)) throw fail(400, 'Academic year must look like 2026-27.');
  if (!isSemester(sem)) throw fail(400, 'Semester must be 1 or 2.');
  return { academicYear, semester: sem };
};

const positionOf = (s: StudentPosition): StudentPosition => ({
  year: s.year,
  semester: s.semester,
  isActive: s.isActive,
  graduatedIn: s.graduatedIn
});

const countOpenSessions = () => AttendanceSession.countDocuments({ sessionStatus: { $in: ['ACTIVE', 'ENDING'] } });

export class TermService {
  private settingsRepo = new SettingsRepository();

  async getCurrentTerm(): Promise<Term | null> {
    return termFromSettings(await this.settingsRepo.getSettings());
  }

  /** Throws while a term change is running, so no class starts against a half-moved student list. */
  async assertNotChanging(): Promise<void> {
    const { termLockedAt } = await this.settingsRepo.getSettings();
    if (termLockedAt && Date.now() - termLockedAt.getTime() < LOCK_STALE_MS) {
      throw fail(409, 'The semester is being changed right now. Try again in a minute.');
    }
  }

  // ---------- read ----------
  async getStatus() {
    const term = await this.getCurrentTerm();
    const last = await this.lastTransition();
    return {
      current: term,
      next: term ? nextTerm(term) : null,
      openSessions: await countOpenSessions(),
      lastChange: last
        ? {
            id: String(last._id),
            kind: last.kind,
            from: last.from || null,
            to: last.to,
            at: last.appliedAt || last.createdAt,
            undoBlockedBy: await this.undoBlocker(last)
          }
        : null
    };
  }

  /** What the one-time setup would touch, so mislabelled data is visible before anything changes. */
  async previewSetup(academicYear: unknown, semester: unknown) {
    const term = parseTerm(academicYear, semester);
    const [students, studentsToUpdate, slots, matchingSlots, classes, matchingClasses] = await Promise.all([
      Student.countDocuments({ isActive: true }),
      Student.countDocuments({ isActive: true, semester: { $ne: term.semester } }),
      Timetable.countDocuments({ isActive: true }),
      Timetable.countDocuments({ isActive: true, ...term }),
      AttendanceSession.countDocuments({ sessionStatus: 'COMPLETED' }),
      AttendanceSession.countDocuments({ sessionStatus: 'COMPLETED', ...term })
    ]);
    return {
      term,
      students,
      studentsToUpdate,
      timetableSlots: { matching: matchingSlots, other: slots - matchingSlots },
      completedClasses: { matching: matchingClasses, other: classes - matchingClasses }
    };
  }

  async previewAdvance() {
    const term = await this.requireTerm();
    const students = await Student.find({ isActive: true }).sort({ year: 1, section: 1, rollNumber: 1 });
    const rows = students.map((s) => ({
      rollNumber: s.rollNumber,
      studentName: s.fullName,
      section: s.section,
      year: s.year,
      semester: s.semester,
      outcome: planMove(positionOf(s), term, false).outcome
    }));
    return {
      current: term,
      next: nextTerm(term),
      openSessions: await countOpenSessions(),
      nextTimetableSlots: await Timetable.countDocuments({ isActive: true, ...nextTerm(term) }),
      students: rows
    };
  }

  // ---------- write ----------
  /** One-time: record the current term and put every active student in its semester. */
  async setup(academicYear: unknown, semester: unknown, userId?: string) {
    const term = parseTerm(academicYear, semester);
    return this.withLock(async () => {
      if (await this.getCurrentTerm()) throw fail(409, 'The current term is already set.');
      await this.assertNoOpenSessions();
      const students = await Student.find({ isActive: true, semester: { $ne: term.semester } });
      await this.record({
        kind: 'SETUP',
        to: term,
        changes: students.map((s) => ({
          studentId: s._id as Types.ObjectId,
          before: positionOf(s),
          after: { ...positionOf(s), semester: term.semester }
        })),
        detained: [],
        performedBy: userId
      });
      return { current: term, updated: students.length };
    });
  }

  /**
   * Move to the next semester. `expected` is the term the admin was looking at, so a double click
   * or a stale browser tab can never move students twice.
   */
  async advance(expected: { academicYear?: unknown; semester?: unknown }, detainedRolls: unknown, userId?: string) {
    if (!Array.isArray(detainedRolls) || detainedRolls.some((r) => typeof r !== 'string')) {
      throw fail(400, 'Detained students must be a list of roll numbers.');
    }
    const detained = new Set((detainedRolls as string[]).map((r) => r.trim().toUpperCase()).filter(Boolean));

    return this.withLock(async () => {
      const term = await this.requireTerm();
      if (expected?.academicYear !== term.academicYear || Number(expected?.semester) !== term.semester) {
        throw fail(409, 'The current term has changed since this page was opened. Reload and check again.');
      }
      await this.assertNoOpenSessions();

      const students = await Student.find({ isActive: true });
      const studying = new Set(students.filter((s) => s.semester === term.semester).map((s) => s.rollNumber.toUpperCase()));
      const unknown = [...detained].filter((r) => !studying.has(r));
      if (unknown.length) {
        throw fail(400, `Not studying in the current semester: ${unknown.slice(0, 10).join(', ')}`);
      }

      const counts = { advanced: 0, graduated: 0, detained: 0, waiting: 0 };
      const changes: { studentId: Types.ObjectId; before: StudentPosition; after: StudentPosition }[] = [];
      for (const s of students) {
        const { outcome, after } = planMove(positionOf(s), term, detained.has(s.rollNumber.toUpperCase()));
        if (outcome === 'ADVANCE') counts.advanced++;
        else if (outcome === 'GRADUATE') counts.graduated++;
        else if (outcome === 'DETAINED') counts.detained++;
        else counts.waiting++;
        if (outcome === 'ADVANCE' || outcome === 'GRADUATE') {
          changes.push({ studentId: s._id as Types.ObjectId, before: positionOf(s), after });
        }
      }

      const to = nextTerm(term);
      await this.record({ kind: 'ADVANCE', from: term, to, changes, detained: [...detained], performedBy: userId });
      return { current: to, ...counts };
    });
  }

  async undo(transitionId: unknown) {
    return this.withLock(async () => {
      const last = await this.lastTransition();
      if (!last || String(last._id) !== transitionId) {
        throw fail(409, 'That is no longer the latest change. Reload and check again.');
      }
      const blocker = await this.undoBlocker(last);
      if (blocker) throw fail(409, blocker);

      last.status = 'UNDOING';
      await last.save();
      await this.finish(last);
      return { current: await this.getCurrentTerm() };
    });
  }

  /** Completes a change that was interrupted (power cut, server restart). Safe to call at any time. */
  async recover(): Promise<void> {
    const unfinished = await TermTransition.find({ status: { $in: ['PENDING', 'UNDOING'] } }).sort({ createdAt: 1 });
    for (const t of unfinished) {
      console.warn(`[term] Finishing an interrupted ${t.status === 'PENDING' ? 'term change' : 'undo'} (${t._id}).`);
      await this.finish(t);
    }
  }

  // ---------- internals ----------
  private async requireTerm(): Promise<Term> {
    const term = await this.getCurrentTerm();
    if (!term) throw fail(400, 'Set the current academic year and semester first.');
    return term;
  }

  private async assertNoOpenSessions() {
    const open = await countOpenSessions();
    if (open) throw fail(409, `${open} attendance session(s) are still open. End them first.`);
  }

  private lastTransition(): Promise<ITermTransition | null> {
    return TermTransition.findOne({ status: { $ne: 'UNDONE' } }).sort({ createdAt: -1, _id: -1 });
  }

  private async undoBlocker(t: ITermTransition): Promise<string | null> {
    const since = t.appliedAt || t.createdAt;
    if (await AttendanceSession.exists({ createdAt: { $gt: since } })) {
      return 'Attendance has been taken since this change, so it can no longer be undone.';
    }
    if (t.kind === 'ADVANCE') {
      const added = await Student.countDocuments({ isActive: true, createdAt: { $gt: since } });
      if (added) return `${added} student(s) were added since this change. Deactivate them first to undo it.`;
    }
    return null;
  }

  private async record(data: Record<string, unknown>) {
    const transition = await TermTransition.create({ ...data, status: 'PENDING' });
    await this.finish(transition);
  }

  /** Applies a PENDING change or reverts an UNDOING one. Writes absolute values, so repeating is harmless. */
  private async finish(t: ITermTransition) {
    const undoing = t.status === 'UNDOING';
    const ops = t.changes.map((c) => {
      const p = undoing ? c.before : c.after;
      const set: Record<string, unknown> = { year: p.year, semester: p.semester };
      // Only graduation changes isActive; otherwise leave it, so an undo never revives a removed student
      if (c.before.isActive !== c.after.isActive) set.isActive = p.isActive;
      if (p.graduatedIn) set.graduatedIn = p.graduatedIn;
      return {
        updateOne: {
          filter: { _id: c.studentId },
          update: p.graduatedIn ? { $set: set } : { $set: set, $unset: { graduatedIn: 1 as const } }
        }
      };
    });
    if (ops.length) await Student.bulkWrite(ops);

    const settings = await this.settingsRepo.getSettings();
    const term = undoing ? t.from : t.to;
    await Settings.updateOne(
      { _id: settings._id },
      term?.academicYear
        ? { $set: { currentAcademicYear: term.academicYear, currentSemester: term.semester } }
        : { $unset: { currentAcademicYear: 1, currentSemester: 1 } }
    );

    t.status = undoing ? 'UNDONE' : 'APPLIED';
    if (!undoing) t.appliedAt = new Date();
    await t.save();
  }

  /** Only one term change at a time, even with two admins clicking together. */
  private async withLock<T>(work: () => Promise<T>): Promise<T> {
    const { _id } = await this.settingsRepo.getSettings();
    const locked = await Settings.findOneAndUpdate(
      {
        _id,
        $or: [{ termLockedAt: null }, { termLockedAt: { $lt: new Date(Date.now() - LOCK_STALE_MS) } }]
      },
      { $set: { termLockedAt: new Date() } }
    );
    if (!locked) throw fail(409, 'Another term change is already running.');
    try {
      await this.recover();
      return await work();
    } finally {
      await Settings.updateOne({ _id }, { $unset: { termLockedAt: 1 } });
    }
  }
}
