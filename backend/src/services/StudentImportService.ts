import { Student } from '../models/Student';
import { StudentRepository } from '../repositories/StudentRepository';
import { CustomError } from '../middlewares/errorMiddleware';
import { TermService } from './TermService';
import { syncStudentNames } from './studentSync';

export interface ImportRow {
  rollNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  section: string;
  year: number;
  department: string;
  regulation: string;
  admissionYear: number;
}

const fail = (message: string): CustomError => {
  const err: CustomError = new Error(message);
  err.statusCode = 400;
  return err;
};

/** Copies only the fields an import is allowed to set. */
const toRow = (raw: any): ImportRow => {
  const text = (v: unknown) => String(v ?? '').trim();
  const row: ImportRow = {
    rollNumber: text(raw?.rollNumber).toUpperCase(),
    firstName: text(raw?.firstName),
    lastName: text(raw?.lastName),
    fullName: text(raw?.fullName) || `${text(raw?.firstName)} ${text(raw?.lastName)}`.trim(),
    section: text(raw?.section).toUpperCase(),
    year: Number(raw?.year),
    department: text(raw?.department),
    regulation: text(raw?.regulation),
    admissionYear: Number(raw?.admissionYear)
  };
  if (!row.rollNumber || !row.firstName || !row.section) throw fail('Every student needs a roll number, name and section.');
  if (![2, 3, 4].includes(row.year)) throw fail('Year must be 2, 3 or 4.');
  if (!Number.isInteger(row.admissionYear)) throw fail('Admission year must be a number.');
  return row;
};

export class StudentImportService {
  private studentRepo = new StudentRepository();
  private termService = new TermService();

  /**
   * Adds and updates students without undoing term changes:
   *  - new (and previously deactivated) students join the current semester
   *  - active students keep their year and semester (use "Move to next semester" or Edit to change them)
   *  - graduated students are left alone
   *
   * With `keepExisting` (training / FDP program lists) students who are already registered are not
   * touched at all: joining a program must not move them out of their own class.
   */
  async importStudents(rawRows: unknown[], { keepExisting = false } = {}) {
    await this.termService.assertNotChanging();
    const term = await this.termService.getCurrentTerm();
    const byRoll = new Map(rawRows.map(toRow).map((r) => [r.rollNumber, r]));
    const existing = new Map(
      (await Student.find({ rollNumber: { $in: [...byRoll.keys()] } })).map((s) => [s.rollNumber.toUpperCase(), s])
    );

    const graduated: string[] = [];
    const keptYear: string[] = [];
    const writes: any[] = [];
    const alreadyRegistered: string[] = [];

    for (const row of byRoll.values()) {
      const current = existing.get(row.rollNumber);
      if (current?.graduatedIn) {
        graduated.push(row.rollNumber);
        continue;
      }
      if (keepExisting && current?.isActive) {
        alreadyRegistered.push(row.rollNumber);
        continue;
      }
      if (term && current?.isActive) {
        if (current.year !== row.year) keptYear.push(row.rollNumber);
        writes.push({ ...row, year: current.year, semester: current.semester, isActive: true });
      } else {
        const semester = term ? term.semester : current?.semester ?? 1;
        writes.push({ ...row, semester, isActive: true });
      }
    }

    if (writes.length) await this.studentRepo.bulkUpsert(writes);
    await syncStudentNames(
      writes
        .filter((w) => existing.has(w.rollNumber))
        .map((w) => ({ rollNumber: w.rollNumber, from: existing.get(w.rollNumber)!.fullName, to: w.fullName }))
    );

    const notes: string[] = [];
    const list = (rolls: string[]) => rolls.slice(0, 5).join(', ') + (rolls.length > 5 ? ', ...' : '');
    if (graduated.length) notes.push(`${graduated.length} already graduated and were skipped: ${list(graduated)}`);
    if (alreadyRegistered.length) notes.push(`${alreadyRegistered.length} are already registered and stay in their own class: ${list(alreadyRegistered)}`);
    if (keptYear.length) notes.push(`${keptYear.length} are already in another year and were not moved: ${list(keptYear)}`);

    return { imported: writes.length, skippedGraduated: graduated.length, keptYear: keptYear.length, notes };
  }
}
