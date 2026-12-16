import { AttendanceSession } from '../models/AttendanceSession';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';
import { classSessionCode, eventSessionCode, freeCode } from '../utils/sessionCode';

// The numbered IDs this app used before: REG-2026-000001 and CUS-2026-000001
const OLD_FORM = /^(REG|CUS)-\d{4}-\d{6}$/;

/**
 * Renames sessions that still have a numbered ID to the readable form (oldest first, so repeats number in order).
 * Sessions already in the new form are left alone, so this does nothing after the first start.
 */
export const backfillSessionCodes = async (): Promise<number> => {
  let done = 0;
  for (const kind of ['class', 'event'] as const) {
    const model: any = kind === 'class' ? AttendanceSession : CustomAttendanceSession;
    const old = { sessionCode: { $regex: OLD_FORM.source } };
    if (!(await model.exists(old))) continue;

    const taken = new Set<string>((await model.find({ sessionCode: { $not: { $regex: OLD_FORM.source } } }).select('sessionCode').lean()).map((r: any) => r.sessionCode));
    let query = model.find(old).sort({ startTime: 1 }).select('startTime year section sessionTitle subjectId');
    if (kind === 'class') query = query.populate('subjectId', 'shortName');

    const ops: any[] = [];
    for await (const s of query.lean().cursor()) {
      const x: any = s;
      const base = kind === 'class'
        ? classSessionCode(x.subjectId?.shortName, x.year, x.section, new Date(x.startTime))
        : eventSessionCode(x.sessionTitle, new Date(x.startTime));
      const code = freeCode(base, taken);
      taken.add(code);
      ops.push({ updateOne: { filter: { _id: x._id }, update: { $set: { sessionCode: code } } } });
      if (ops.length >= 500) await model.bulkWrite(ops.splice(0));
      done++;
    }
    if (ops.length) await model.bulkWrite(ops);
  }
  return done;
};
