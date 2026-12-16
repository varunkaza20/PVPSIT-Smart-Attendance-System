import { Types } from 'mongoose';
import { Workshop, IWorkshop, IWorkshopStudent } from '../models/Workshop';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';
import { Student } from '../models/Student';
import { CustomAttendanceRepository } from '../repositories/CustomAttendanceRepository';
import { eventSessionCode, uniqueSessionCode } from '../utils/sessionCode';
import { badRequest, readRollNumber, readText } from '../utils/input';
import { modeForNewSession } from '../utils/scanMode';
import { withLock, withSessionLock } from '../utils/keyedLock';
import { ioEmitter } from '../socket/socket';

export const MAX_WORKSHOP_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today as YYYY-MM-DD, in the server's local time (the same clock the rest of the app uses). */
export const todayKey = (now = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

const parseKey = (value: unknown, name: string): string => {
  const text = typeof value === 'string' ? value.trim().slice(0, 10) : '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) throw badRequest(`Choose a valid ${name}.`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw badRequest(`Choose a valid ${name}.`);
  return text;
};
const utcMs = (key: string): number => Date.parse(`${key}T00:00:00Z`);
/** Day 1 is the first date. */
export const dayNumberOf = (startDate: string, date: string): number => Math.round((utcMs(date) - utcMs(startDate)) / DAY_MS) + 1;
export const totalDays = (w: { startDate: string; endDate: string }): number => dayNumberOf(w.startDate, w.endDate);
const dateOfDay = (startDate: string, day: number): Date => {
  const [y, m, d] = startDate.split('-').map(Number);
  return new Date(y, m - 1, d + day - 1, 12, 0, 0); // local noon, so the date label never slips
};

/** One entry per roll number, with the database record linked when there is one. */
const readStudents = async (raw: unknown): Promise<IWorkshopStudent[]> => {
  if (!Array.isArray(raw) || raw.length === 0) throw badRequest('Add at least one student.');
  const roster = new Map<string, string>();
  for (const s of raw as any[]) {
    const roll = readRollNumber(s?.rollNumber);
    if (!roster.has(roll)) roster.set(roll, String(s?.studentName ?? '').trim());
  }
  const found = await Student.find({ rollNumber: { $in: [...roster.keys()] } });
  const byRoll = new Map(found.map((s) => [s.rollNumber.toUpperCase(), s]));
  return [...roster].map(([rollNumber, name]) => {
    const db = byRoll.get(rollNumber);
    return { studentId: db ? (db._id as any) : undefined, rollNumber, studentName: name || db?.fullName || rollNumber };
  });
};

const isPresent = (record: any, sessionStatus: string): boolean =>
  sessionStatus === 'COMPLETED' ? (record.finalDecision ?? record.status) === 'PRESENT' : record.status === 'PRESENT';

export class WorkshopService {
  private customRepo = new CustomAttendanceRepository();

  private async load(id: string, user: { userId: string; role: string }): Promise<IWorkshop> {
    if (!Types.ObjectId.isValid(id)) throw badRequest('Workshop not found.', 404);
    const w = await Workshop.findById(id);
    if (!w) throw badRequest('Workshop not found.', 404);
    if (user.role !== 'ADMIN' && String(w.facultyId) !== user.userId) throw badRequest('This workshop belongs to another faculty member.', 403);
    return w;
  }

  create(user: { userId: string }, body: any): Promise<IWorkshop> {
    return withLock('create:workshop', async () => {
      const title = readText(body.title, 'Workshop name');
      const venue = readText(body.venue, 'Venue');
      const startDate = parseKey(body.startDate, 'first day');
      const endDate = parseKey(body.endDate, 'last day');
      const days = dayNumberOf(startDate, endDate);
      if (days < 1) throw badRequest('The last day cannot be before the first day.');
      if (days > MAX_WORKSHOP_DAYS) throw badRequest(`A workshop can run for at most ${MAX_WORKSHOP_DAYS} days.`);
      const students = await readStudents(body.studentRoster);
      return Workshop.create({
        title,
        venue,
        description: typeof body.description === 'string' && body.description.trim() ? body.description.trim() : undefined,
        facultyId: user.userId as any,
        startDate,
        endDate,
        scanMode: await modeForNewSession(body.scanMode),
        academicYear: typeof body.academicYear === 'string' ? body.academicYear : undefined,
        year: Number.isFinite(Number(body.year)) && body.year ? Number(body.year) : undefined,
        semester: Number.isFinite(Number(body.semester)) && body.semester ? Number(body.semester) : undefined,
        section: typeof body.section === 'string' && body.section.trim() ? body.section.trim().toUpperCase() : undefined,
        students
      });
    });
  }

  async list(user: { userId: string; role: string }): Promise<any[]> {
    const filter = user.role === 'ADMIN' ? {} : { facultyId: user.userId };
    const rows = await Workshop.find(filter).sort({ startDate: -1 }).limit(100).lean();
    const counts = await CustomAttendanceSession.aggregate([
      { $match: { workshopId: { $in: rows.map((r) => r._id) } } },
      { $group: { _id: '$workshopId', held: { $sum: 1 } } }
    ]);
    const held = new Map(counts.map((c: any) => [String(c._id), c.held as number]));
    return rows.map((w) => ({
      _id: w._id, title: w.title, venue: w.venue, startDate: w.startDate, endDate: w.endDate,
      totalDays: totalDays(w), daysHeld: held.get(String(w._id)) ?? 0, students: w.students.length
    }));
  }

  /** The workshop, its days so far, and one row per student: which days they attended. */
  async details(id: string, user: { userId: string; role: string }): Promise<any> {
    const w = await this.load(id, user);
    const days = await CustomAttendanceSession.find({ workshopId: w._id }).sort({ dayNumber: 1 }).lean();
    const total = totalDays(w);
    const today = todayKey();
    const finished = today > w.endDate;

    const sessions = days.map((d: any) => ({
      _id: d._id, dayNumber: d.dayNumber, sessionCode: d.sessionCode, venue: d.venue, status: d.sessionStatus,
      date: d.eventDate, present: d.attendance.filter((r: any) => isPresent(r, d.sessionStatus)).length, total: d.attendance.length
    }));

    const students = w.students.map((st) => {
      const perDay: Record<number, 'P' | 'A'> = {};
      let attended = 0;
      for (const d of days as any[]) {
        const rec = d.attendance.find((r: any) => r.rollNumber.toUpperCase() === st.rollNumber.toUpperCase());
        const here = rec ? isPresent(rec, d.sessionStatus) : false; // not on that day's list = absent
        perDay[d.dayNumber] = here ? 'P' : 'A';
        if (here) attended++;
      }
      const percent = total ? Math.round((attended / total) * 100) : 0;
      return { rollNumber: st.rollNumber, studentName: st.studentName, perDay, attended, percent };
    });

    return {
      _id: w._id, title: w.title, description: w.description, venue: w.venue, startDate: w.startDate, endDate: w.endDate,
      totalDays: total, today, finished,
      todayDayNumber: today >= w.startDate && today <= w.endDate ? dayNumberOf(w.startDate, today) : null,
      days: sessions, students
    };
  }

  /** Changes the venue, the last day or the note. */
  update(id: string, user: { userId: string; role: string }, body: any): Promise<IWorkshop> {
    return withLock(`workshop:${id}`, async () => {
      const w = await this.load(id, user);
      if (body.venue !== undefined) w.venue = readText(body.venue, 'Venue');
      if (body.description !== undefined) w.description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : undefined;
      if (body.endDate !== undefined) {
        const endDate = parseKey(body.endDate, 'last day');
        const days = dayNumberOf(w.startDate, endDate);
        if (days < 1 || days > MAX_WORKSHOP_DAYS) throw badRequest(`The workshop must last 1 to ${MAX_WORKSHOP_DAYS} days.`);
        const last = await CustomAttendanceSession.findOne({ workshopId: w._id }).sort({ dayNumber: -1 }).select('dayNumber').lean();
        if (last && days < (last as any).dayNumber) throw badRequest(`Day ${(last as any).dayNumber} has already been taken, so the workshop cannot end before it.`);
        w.endDate = endDate;
      }
      await w.save();
      return w;
    });
  }

  /** Adds students at any time. A day that is running right now gets them too; earlier days count them absent. */
  addStudents(id: string, user: { userId: string; role: string }, raw: unknown): Promise<{ added: number }> {
    return withLock(`workshop:${id}`, async () => {
      const w = await this.load(id, user);
      const incoming = await readStudents(raw);
      const have = new Set(w.students.map((s) => s.rollNumber.toUpperCase()));
      const fresh = incoming.filter((s) => !have.has(s.rollNumber));
      if (fresh.length === 0) throw badRequest('Those students are already in this workshop.');
      w.students.push(...(fresh as any));
      await w.save();

      const live = await CustomAttendanceSession.find({ workshopId: w._id, sessionStatus: { $in: ['ACTIVE', 'ENDING'] } }).select('_id');
      for (const s of live) {
        await withSessionLock(String(s._id), async () => {
          const doc = await CustomAttendanceSession.findById(s._id);
          if (!doc || doc.sessionStatus === 'COMPLETED') return;
          const known = new Set(doc.attendance.map((r) => r.rollNumber.toUpperCase()));
          for (const st of fresh) {
            if (known.has(st.rollNumber)) continue;
            doc.attendance.push({ studentId: st.studentId, rollNumber: st.rollNumber, studentName: st.studentName, status: 'ABSENT', scans: [], totalAwayMinutes: 0 } as any);
          }
          doc.totalStudents = doc.attendance.length;
          await doc.save();
          const populated = await this.customRepo.findById(String(doc._id));
          if (populated) ioEmitter.emitSessionStarted(String(doc._id), populated);
        });
      }
      return { added: fresh.length };
    });
  }

  /** Opens one day: today by default, or an earlier day of the workshop that was missed. */
  startDay(id: string, user: { userId: string; role: string }, body: any): Promise<any> {
    return withLock('start:custom', async () => {
      const w = await this.load(id, user);
      const date = body.date ? parseKey(body.date, 'date') : todayKey();
      if (date < w.startDate || date > w.endDate) throw badRequest(`This workshop runs from ${w.startDate} to ${w.endDate}. Pick a day inside it.`);
      if (date > todayKey()) throw badRequest('That day has not come yet.');
      const dayNumber = dayNumberOf(w.startDate, date);

      if (await CustomAttendanceSession.exists({ workshopId: w._id, dayNumber })) throw badRequest(`Day ${dayNumber} has already been taken. Open it from the list of sessions to change it.`);
      if (await this.customRepo.findActiveByFaculty(user.userId)) throw badRequest('You already have an active custom attendance session.');

      const venue = body.venue === undefined || body.venue === null || body.venue === '' ? w.venue : readText(body.venue, 'Venue');
      const records = w.students.map((s) => ({
        studentId: s.studentId, rollNumber: s.rollNumber, studentName: s.studentName, status: 'ABSENT' as const, scans: [], totalAwayMinutes: 0
      }));
      const sessionCode = await uniqueSessionCode(CustomAttendanceSession, `${eventSessionCode(w.title, dateOfDay(w.startDate, 1))}_D${dayNumber}`);
      const created = await this.customRepo.create({
        sessionCode,
        sessionTitle: w.title,
        description: w.description,
        facultyId: user.userId as any, // whoever opens the day owns that day's session
        venue,
        eventDate: dateOfDay(w.startDate, dayNumber),
        totalStudents: records.length,
        startTime: new Date(),
        sessionStatus: 'ACTIVE',
        scanMode: await modeForNewSession(body.scanMode ?? w.scanMode),
        academicYear: w.academicYear,
        year: w.year,
        semester: w.semester,
        section: w.section,
        workshopId: w._id as any,
        dayNumber,
        attendance: records as any
      });
      const populated = await this.customRepo.findById(String(created._id));
      if (populated) ioEmitter.emitSessionStarted(String(populated._id), populated);
      return populated ?? created;
    });
  }

  remove(id: string, user: { userId: string; role: string }): Promise<void> {
    return withLock(`workshop:${id}`, async () => {
      const w = await this.load(id, user);
      if (await CustomAttendanceSession.exists({ workshopId: w._id })) throw badRequest('Days have already been taken for this workshop. Delete those sessions first.', 409);
      await w.deleteOne();
    });
  }
}
