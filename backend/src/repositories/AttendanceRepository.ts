import { AttendanceSession, IAttendanceSession } from '../models/AttendanceSession';

export class AttendanceRepository {
  async findById(id: string): Promise<IAttendanceSession | null> {
    return AttendanceSession.findById(id)
      .populate('facultyId', 'employeeId firstName lastName fullName department')
      .populate('subjectId')
      .populate('laboratoryId')
      .populate('timetableId');
  }

  async findActiveByFaculty(facultyId: string): Promise<IAttendanceSession | null> {
    return AttendanceSession.findOne({
      facultyId,
      sessionStatus: { $in: ['ACTIVE', 'ENDING'] }
    })
      .populate('facultyId', 'employeeId firstName lastName fullName department')
      .populate('subjectId')
      .populate('laboratoryId')
      .populate('timetableId');
  }

  async create(sessionData: Partial<IAttendanceSession>): Promise<IAttendanceSession> {
    const session = new AttendanceSession(sessionData);
    return session.save();
  }

  async save(session: IAttendanceSession): Promise<IAttendanceSession> {
    return session.save();
  }

  async findAll(query: any = {}): Promise<IAttendanceSession[]> {
    return AttendanceSession.find(query)
      .populate('facultyId', 'employeeId firstName lastName fullName department')
      .populate('subjectId')
      .populate('laboratoryId')
      .sort({ startTime: -1 });
  }
}
