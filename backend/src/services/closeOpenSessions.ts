import { AttendanceSession } from '../models/AttendanceSession';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';
import { AttendanceService } from './AttendanceService';
import { CustomAttendanceService } from './CustomAttendanceService';

export const closeOpenSessions = async (facultyId: string): Promise<void> => {
  const open: any = { facultyId, sessionStatus: { $in: ['ACTIVE', 'ENDING'] } };
  const regular = new AttendanceService();
  const custom = new CustomAttendanceService();
  for (const s of await AttendanceSession.find(open).select('_id')) await regular.finalizeSession(String(s._id), []);
  for (const s of await CustomAttendanceSession.find(open).select('_id')) await custom.finalizeSession(String(s._id), []);
};
