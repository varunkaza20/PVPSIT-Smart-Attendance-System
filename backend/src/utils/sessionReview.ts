import { Model } from 'mongoose';
import { CustomError } from '../middlewares/errorMiddleware';
import { badRequest, readRollNumber } from './input';

export type BlockedReason = 'DEFAULTER' | 'BLOCKLIST';
export type ReviewReason = 'AWAY' | BlockedReason;

export interface ReviewStudent {
  rollNumber: string;
  studentName: string;
  totalAwayMinutes: number;
  reason: ReviewReason;
}

/**
 * Students the faculty must decide on (Present / Absent) when ending a session:
 *  - AWAY: scanned out and never came back
 *  - DEFAULTER / BLOCKLIST: tried to scan but were refused, so nothing was recorded for them
 *    (a student who was already PRESENT when blocked mid-session is left alone)
 */
export const buildReviewList = (
  attendance: { rollNumber: string; studentName: string; status: string; totalAwayMinutes?: number; blockedReason?: string }[]
): ReviewStudent[] => {
  const out: ReviewStudent[] = [];
  attendance.forEach((r) => {
    if (r.status === 'AWAY') {
      out.push({ rollNumber: r.rollNumber, studentName: r.studentName, totalAwayMinutes: r.totalAwayMinutes || 0, reason: 'AWAY' });
    } else if (r.blockedReason && r.status === 'ABSENT') {
      out.push({ rollNumber: r.rollNumber, studentName: r.studentName, totalAwayMinutes: 0, reason: r.blockedReason as BlockedReason });
    }
  });
  return out;
};

/** Remembers (atomically) that this roster student's scan was refused. No-op if they're not on the roster. */
export const markBlockedAttempt = async (
  model: Model<any>,
  sessionId: string,
  rollNumber: string,
  reason: BlockedReason
): Promise<void> => {
  const roll = String(rollNumber).trim().toUpperCase();
  await model.updateOne(
    { _id: sessionId, sessionStatus: 'ACTIVE', 'attendance.rollNumber': roll },
    { $set: { 'attendance.$.blockedReason': reason } }
  );
};

/** Faculty cancelled the end-of-session review: put the session back into scanning. */
export const reopenSession = async (model: Model<any>, sessionId: string): Promise<void> => {
  await model.updateOne({ _id: sessionId, sessionStatus: 'ENDING' }, { $set: { sessionStatus: 'ACTIVE' } });
  if (!(await model.exists({ _id: sessionId, sessionStatus: 'ACTIVE' }))) {
    const err: CustomError = new Error('Session is already completed.');
    err.statusCode = 400;
    throw err;
  }
};

export interface ReviewDecision {
  rollNumber: string;
  finalDecision: 'PRESENT' | 'ABSENT';
}

export const readReviewDecisions = (value: unknown): ReviewDecision[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest('Review decisions must be a list.');
  return value.map((d: any) => {
    if (d?.finalDecision !== 'PRESENT' && d?.finalDecision !== 'ABSENT') {
      throw badRequest('Each review decision must be PRESENT or ABSENT.');
    }
    return { rollNumber: readRollNumber(d.rollNumber), finalDecision: d.finalDecision };
  });
};
