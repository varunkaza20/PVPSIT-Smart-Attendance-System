import { ElectiveGroup, IElectiveGroup } from '../models/ElectiveGroup';
import { Student } from '../models/Student';
import { Subject } from '../models/Subject';
import { Timetable } from '../models/Timetable';
import { AttendanceSession } from '../models/AttendanceSession';
import { TermService } from './TermService';
import { badRequest } from '../utils/input';
import { withLock } from '../utils/keyedLock';

/** Roll numbers from a list or pasted text: capitals, no repeats. */
export const cleanRolls = (input: unknown): string[] => {
  const parts = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[\s,;]+/) : [];
  const seen = new Set<string>();
  for (const p of parts) {
    const roll = typeof p === 'string' || typeof p === 'number' ? String(p).trim().toUpperCase() : '';
    if (roll) seen.add(roll);
  }
  return Array.from(seen);
};

export class ElectiveGroupService {
  private termService = new TermService();

  private async term() {
    await this.termService.assertNotChanging();
    const term = await this.termService.getCurrentTerm();
    if (!term) throw badRequest('Set the academic term in Settings first.');
    return term;
  }

  /** Groups of the current term (or of the given one), with the subject and headcount. */
  async list(filters: { year?: number; academicYear?: string; semester?: number } = {}) {
    const term = await this.termService.getCurrentTerm();
    const query: any = {};
    const academicYear = filters.academicYear || term?.academicYear;
    const semester = filters.semester || term?.semester;
    if (academicYear) query.academicYear = academicYear;
    if (semester) query.semester = semester;
    if (filters.year) query.year = filters.year;
    const groups = await ElectiveGroup.find(query)
      .populate('subjectId', 'subjectName shortName subjectCode')
      .sort({ year: 1, name: 1 })
      .lean();
    return groups.map((g: any) => ({
      _id: g._id,
      name: g.name,
      year: g.year,
      semester: g.semester,
      academicYear: g.academicYear,
      subject: g.subjectId,
      rollNumbers: g.rollNumbers,
      count: g.rollNumbers.length
    }));
  }

  /** Checks the roll numbers belong to active students of the group's year. */
  private async checkRolls(rolls: string[], year: number): Promise<void> {
    if (rolls.length === 0) throw badRequest('Add at least one student.');
    if (rolls.length > 500) throw badRequest('A group can have at most 500 students.');
    const found = await Student.find({ rollNumber: { $in: rolls }, isActive: true, year }).select('rollNumber').lean();
    const have = new Set(found.map((s) => s.rollNumber));
    const missing = rolls.filter((r) => !have.has(r));
    if (missing.length) {
      const shown = missing.slice(0, 8).join(', ');
      throw badRequest(`${missing.length} roll number(s) are not active students of year ${year}: ${shown}${missing.length > 8 ? ' ...' : ''}`);
    }
  }

  /** A group name from the subject's short name, kept unique within the term and year. */
  private async freeName(shortName: string, term: { academicYear: string; semester: number }, year: number): Promise<string> {
    let base = shortName.toUpperCase().replace(/[^A-Z0-9 _-]+/g, '-').replace(/\s+/g, ' ').replace(/^[^A-Z0-9]+/, '').trim().slice(0, 18);
    if (!base || /^S\d+$/.test(base)) base = `EL-${base || 'GROUP'}`.slice(0, 18);
    for (let n = 1; n < 100; n++) {
      const name = n === 1 ? base : `${base}-${n}`;
      if (!(await ElectiveGroup.exists({ academicYear: term.academicYear, semester: term.semester, year, name }))) return name;
    }
    throw badRequest('Could not find a free group name.');
  }

  private async electiveSubject(subjectId: string) {
    const subject: any = await Subject.findOne({ _id: String(subjectId || '').match(/^[a-f0-9]{24}$/i) ? subjectId : null, isActive: true }).lean();
    if (!subject) throw badRequest('Subject not found.', 404);
    if (subject.courseType !== 'PE' && subject.courseType !== 'OE') throw badRequest('Only PE and OE subjects have students linked to them.');
    if (![2, 3, 4].includes(subject.year)) throw badRequest('Elective students can only be linked for years 2 to 4.');
    return subject;
  }

  /** The students linked to one elective subject this term. */
  async studentsOf(subjectId: string) {
    const subject = await this.electiveSubject(subjectId);
    const term = await this.termService.getCurrentTerm();
    const group = term
      ? await ElectiveGroup.findOne({ subjectId: subject._id, academicYear: term.academicYear, semester: term.semester }).lean()
      : null;
    return { name: group?.name || null, rollNumbers: group?.rollNumbers || [], count: group?.rollNumbers.length || 0 };
  }

  /**
   * Links the given students to an elective subject for this term (replacing the earlier list).
   * An empty list unlinks everyone and removes the group, unless it is already used by the timetable or past attendance.
   */
  setStudents(subjectId: string, rollNumbers: unknown): Promise<{ name: string | null; count: number }> {
    return withLock('elective-groups', async () => {
      const term = await this.term();
      const subject = await this.electiveSubject(subjectId);
      const rolls = cleanRolls(rollNumbers);
      const group = await ElectiveGroup.findOne({ subjectId: subject._id, academicYear: term.academicYear, semester: term.semester });

      if (rolls.length === 0) {
        if (group) await this.removeGroup(group);
        return { name: null, count: 0 };
      }
      await this.checkRolls(rolls, subject.year);
      if (group) {
        group.rollNumbers = rolls;
        await group.save();
        return { name: group.name, count: rolls.length };
      }
      const name = await this.freeName(subject.shortName, term, subject.year);
      await ElectiveGroup.create({ name, year: subject.year, rollNumbers: rolls, subjectId: subject._id, academicYear: term.academicYear, semester: term.semester });
      return { name, count: rolls.length };
    });
  }

  private async removeGroup(group: IElectiveGroup): Promise<void> {
    const where = { section: group.name, academicYear: group.academicYear, semester: group.semester, year: group.year };
    if (await AttendanceSession.exists(where)) throw badRequest('This elective already has attendance sessions, so its students cannot be unlinked.', 409);
    if (await Timetable.exists({ ...where, isActive: true })) throw badRequest('Remove this elective from the timetable first.', 409);
    await group.deleteOne();
  }

  /** The group a timetable class belongs to, if its section is a group name. */
  findForSlot(slot: { section: string; academicYear: string; year: number; semester: number }) {
    return ElectiveGroup.findOne({
      name: slot.section.toUpperCase(), academicYear: slot.academicYear, year: slot.year, semester: slot.semester
    });
  }
}
