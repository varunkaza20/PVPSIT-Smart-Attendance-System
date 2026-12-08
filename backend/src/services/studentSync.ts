import type { Collection } from 'mongoose';
import { AttendanceSession } from '../models/AttendanceSession';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';

export interface Rename {
  rollNumber: string;
  from: string;
  to: string;
}

/** A corrected student name is shown on past sessions too, so every screen and report agrees. */
export const syncStudentNames = async (renames: Rename[]): Promise<void> => {
  const changed = renames.filter((r) => r.to && r.from !== r.to);
  if (!changed.length) return;

  await rewriteNames(AttendanceSession.collection, changed, false);
  // Custom lists may carry their own spelling; only follow the ones that used the stored name
  await rewriteNames(CustomAttendanceSession.collection, changed, true);
};

/**
 * Rewrites each affected session once, however many of its students were renamed. (One update per
 * student rewrote the same sessions over and over: minutes for a re-imported class list.)
 */
const rewriteNames = async (collection: Collection, changed: Rename[], onlyStoredSpelling: boolean) => {
  const rolls = changed.map((r) => r.rollNumber);
  const matches: any[] = [{ $gte: ['$$i', 0] }];
  if (onlyStoredSpelling) matches.push({ $eq: ['$$a.studentName', { $arrayElemAt: [{ $literal: changed.map((r) => r.from) }, '$$i'] }] });

  await collection.updateMany({ 'attendance.rollNumber': { $in: rolls } }, [
    {
      $set: {
        attendance: {
          $map: {
            input: '$attendance',
            as: 'a',
            in: {
              $let: {
                vars: { i: { $indexOfArray: [{ $literal: rolls }, '$$a.rollNumber'] } },
                in: {
                  $cond: [
                    { $and: matches },
                    { $mergeObjects: ['$$a', { studentName: { $arrayElemAt: [{ $literal: changed.map((r) => r.to) }, '$$i'] } }] },
                    '$$a'
                  ]
                }
              }
            }
          }
        }
      }
    }
  ]);
};
