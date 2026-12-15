import { ElectiveGroup, IElectiveGroup } from '../models/ElectiveGroup';
import { Student } from '../models/Student';
import { Subject } from '../models/Subject';
import { User } from '../models/User';
import { Timetable } from '../models/Timetable';
import { AttendanceSession } from '../models/AttendanceSession';
import { TermService } from './TermService';
import { badRequest, readNumber, readText } from '../utils/input';
import { withLock } from '../utils/keyedLock';

const NAME = /^[A-Z0-9][A-Z0-9 _-]{0,19}$/;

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

  /** Groups of the current term (or of the given one), with the subject, faculty and headcount. */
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
      .populate('facultyId', 'firstName lastName employeeId')
      .sort({ year: 1, name: 1 })
      .lean();
    return groups.map((g: any) => ({
      _id: g._id,
      name: g.name,
      year: g.year,
      semester: g.semester,
      academicYear: g.academicYear,
      subject: g.subjectId,
      faculty: g.facultyId,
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

  private async checkPeople(subjectId: unknown, facultyId: unknown) {
    const subject = await Subject.findOne({ _id: String(subjectId || ''), isActive: true }).select('_id').lean();
    if (!subject) throw badRequest('Choose an active subject.');
    const faculty = await User.findOne({ _id: String(facultyId || ''), isActive: true, role: 'FACULTY' }).select('_id').lean();
    if (!faculty) throw badRequest('Choose an active faculty member.');
  }

  create(body: any): Promise<IElectiveGroup> {
    return withLock('elective-groups', async () => {
      const term = await this.term();
      const name = readText(body?.name, 'Group name').toUpperCase().replace(/\s+/g, ' ');
      if (!NAME.test(name)) throw badRequest('The group name can use letters, numbers, spaces, - and _ (up to 20).');
      if (/^S\d+$/.test(name)) throw badRequest('That name looks like a section. Use a name such as PE1-AI.');
      const year = readNumber(body?.year, 'Year', 2, 4);
      await this.checkPeople(body?.subjectId, body?.facultyId);
      const rolls = cleanRolls(body?.rollNumbers);
      await this.checkRolls(rolls, year);
      const clash = await ElectiveGroup.exists({ academicYear: term.academicYear, semester: term.semester, year, name });
      if (clash) throw badRequest('A group with this name already exists this term.', 409);
      return ElectiveGroup.create({
        name, year, rollNumbers: rolls, subjectId: body.subjectId, facultyId: body.facultyId,
        academicYear: term.academicYear, semester: term.semester
      });
    });
  }

  /** The name never changes (classes and past sessions use it). */
  update(id: string, body: any): Promise<IElectiveGroup> {
    return withLock('elective-groups', async () => {
      const group = await ElectiveGroup.findById(id);
      if (!group) throw badRequest('Group not found.', 404);
      const subjectId = body?.subjectId ?? group.subjectId;
      const facultyId = body?.facultyId ?? group.facultyId;
      await this.checkPeople(subjectId, facultyId);
      const rolls = body?.rollNumbers !== undefined ? cleanRolls(body.rollNumbers) : group.rollNumbers;
      await this.checkRolls(rolls, group.year);
      group.subjectId = subjectId;
      group.facultyId = facultyId;
      group.rollNumbers = rolls;
      await group.save();
      // Keep this group's timetable classes pointing at the same subject and teacher
      await Timetable.updateMany(
        { section: group.name, academicYear: group.academicYear, semester: group.semester, year: group.year },
        { subjectId, facultyId }
      );
      return group;
    });
  }

  remove(id: string): Promise<void> {
    return withLock('elective-groups', async () => {
      const group = await ElectiveGroup.findById(id);
      if (!group) throw badRequest('Group not found.', 404);
      const where = { section: group.name, academicYear: group.academicYear, semester: group.semester, year: group.year };
      if (await AttendanceSession.exists(where)) throw badRequest('This group already has attendance sessions, so it cannot be deleted.', 409);
      if (await Timetable.exists({ ...where, isActive: true })) throw badRequest('Remove this group from the timetable first.', 409);
      await group.deleteOne();
    });
  }

  /** The group a timetable class belongs to, if its section is a group name. */
  findForSlot(slot: { section: string; academicYear: string; year: number; semester: number }) {
    return ElectiveGroup.findOne({
      name: slot.section.toUpperCase(), academicYear: slot.academicYear, year: slot.year, semester: slot.semester
    });
  }
}
