import { Model } from 'mongoose';
import { CustomError } from '../middlewares/errorMiddleware';

export interface SessionUser {
  userId: string;
  role: string;
}

/** Only the faculty who started a session, or an administrator, may view or change it. */
export const assertSessionAccess = async (
  model: Model<any>,
  sessionId: string,
  user: SessionUser | undefined
): Promise<void> => {
  const session: any = await model.findById(sessionId).select('facultyId').lean();
  if (!session) {
    const err: CustomError = new Error('Attendance session not found.');
    err.statusCode = 404;
    throw err;
  }
  if (!user || (user.role !== 'ADMIN' && String(session.facultyId) !== user.userId)) {
    const err: CustomError = new Error('Forbidden. Access restricted to session owner.');
    err.statusCode = 403;
    throw err;
  }
};
