import { Student } from '../models/Student';
import { withLock } from '../utils/keyedLock';
import { cleanLabel, labelKey, MAX_LABELS_PER_STUDENT, MAX_LABEL_LENGTH } from '../utils/labels';
import { CustomError } from '../middlewares/errorMiddleware';

const fail = (message: string, statusCode = 400): never => {
  const err: CustomError = new Error(message);
  err.statusCode = statusCode;
  throw err;
};

const requireLabel = (value: unknown): string =>
  cleanLabel(value) ?? fail(`A label needs 1 to ${MAX_LABEL_LENGTH} characters and no commas.`);

const toRolls = (value: unknown): string[] => {
  if (!Array.isArray(value)) fail('rollNumbers must be a list.');
  return Array.from(new Set((value as unknown[]).map((r) => String(r).trim().toUpperCase()).filter(Boolean)));
};

export class LabelService {
  /** Spellings already in use, keyed case-insensitively. */
  private async spellings(): Promise<Map<string, string>> {
    // With the index in place, distinct can report null for students who have no labels
    const names: unknown[] = await Student.distinct('labels');
    return new Map(names.filter((n): n is string => typeof n === 'string').map((name) => [labelKey(name), name]));
  }

  async list(): Promise<{ name: string; students: number }[]> {
    const rows = await Student.aggregate([
      { $unwind: '$labels' },
      { $group: { _id: '$labels', students: { $sum: { $cond: ['$isActive', 1, 0] } } } }
    ]);
    return rows
      .map((r) => ({ name: r._id as string, students: r.students as number }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Labels of the given roll numbers. Students without labels are left out. */
  async forRollNumbers(rollNumbers: unknown): Promise<Record<string, string[]>> {
    const students = await Student.find(
      { rollNumber: { $in: toRolls(rollNumbers) }, 'labels.0': { $exists: true } },
      { rollNumber: 1, labels: 1 }
    ).lean();
    return Object.fromEntries(students.map((s) => [s.rollNumber, [...s.labels].sort((a, b) => a.localeCompare(b))]));
  }

  // Label changes run one at a time: two admins could otherwise pass the "10 labels" check together,
  // or create the same label with two spellings.
  assign(rollNumbers: unknown, label: unknown) {
    return withLock('labels', () => this.addLabel(rollNumbers, label));
  }

  rename(from: unknown, to: unknown) {
    return withLock('labels', () => this.renameLabel(from, to));
  }

  private async addLabel(rollNumbers: unknown, label: unknown) {
    const typed = requireLabel(label);
    const rolls = toRolls(rollNumbers);
    if (!rolls.length) fail('Enter at least one roll number.');
    const name = (await this.spellings()).get(labelKey(typed)) ?? typed;

    const students = await Student.find({ rollNumber: { $in: rolls } }, { rollNumber: 1, labels: 1 }).lean();
    const found = new Set(students.map((s) => s.rollNumber));
    const already = students.filter((s) => s.labels?.includes(name));
    const full = students.filter((s) => !s.labels?.includes(name) && (s.labels?.length ?? 0) >= MAX_LABELS_PER_STUDENT);
    const skip = new Set([...already, ...full].map((s) => s.rollNumber));
    const targets = students.filter((s) => !skip.has(s.rollNumber)).map((s) => s.rollNumber);
    if (targets.length) {
      await Student.updateMany({ rollNumber: { $in: targets } }, { $addToSet: { labels: name } });
    }

    return {
      label: name,
      updated: targets.length,
      unchanged: already.length,
      full: full.map((s) => s.rollNumber),
      notFound: rolls.filter((r) => !found.has(r))
    };
  }

  async unassign(rollNumbers: unknown, label: unknown) {
    const typed = requireLabel(label);
    const rolls = toRolls(rollNumbers);
    if (!rolls.length) fail('Enter at least one roll number.');
    const name = (await this.spellings()).get(labelKey(typed)) ?? typed;

    const found: string[] = await Student.distinct('rollNumber', { rollNumber: { $in: rolls } });
    const result = await Student.updateMany({ rollNumber: { $in: rolls }, labels: name }, { $pull: { labels: name } });

    return {
      label: name,
      updated: result.modifiedCount,
      unchanged: found.length - result.modifiedCount,
      full: [] as string[],
      notFound: rolls.filter((r) => !found.includes(r))
    };
  }

  /** Replaces one student's labels (the edit window). */
  async resolveForStudent(labels: unknown): Promise<string[]> {
    if (!Array.isArray(labels)) fail('labels must be a list.');
    const spellings = await this.spellings();
    const result = new Map<string, string>();
    for (const value of labels as unknown[]) {
      const typed = requireLabel(value);
      const key = labelKey(typed);
      if (!result.has(key)) result.set(key, spellings.get(key) ?? typed);
    }
    if (result.size > MAX_LABELS_PER_STUDENT) fail(`A student can have at most ${MAX_LABELS_PER_STUDENT} labels.`);
    return Array.from(result.values());
  }

  /** Renaming to a label that already exists merges the two. */
  private async renameLabel(from: unknown, to: unknown) {
    const spellings = await this.spellings();
    const oldName = spellings.get(labelKey(requireLabel(from))) ?? fail('That label does not exist.', 404);
    const typed = requireLabel(to);
    const key = labelKey(typed);
    // A change of capitals only keeps the new spelling
    const newName = key === labelKey(oldName) ? typed : spellings.get(key) ?? typed;
    if (newName === oldName) return { label: newName, updated: 0 };

    const ids = await Student.distinct('_id', { labels: oldName });
    await Student.updateMany({ _id: { $in: ids } }, { $addToSet: { labels: newName } });
    await Student.updateMany({ _id: { $in: ids } }, { $pull: { labels: oldName } });
    return { label: newName, updated: ids.length };
  }

  async remove(label: unknown) {
    const name = (await this.spellings()).get(labelKey(requireLabel(label))) ?? fail('That label does not exist.', 404);
    const result = await Student.updateMany({ labels: name }, { $pull: { labels: name } });
    return { label: name, updated: result.modifiedCount };
  }
}
