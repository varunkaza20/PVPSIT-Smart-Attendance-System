// Shapes of the attendance data the screens receive from the server

export interface IFaculty {
  _id: string;
  fullName: string;
  employeeId: string;
}

export interface ISubject {
  _id: string;
  subjectName: string;
  shortName: string;
}

export interface IScan {
  action: 'IN' | 'OUT';
  timestamp: string;
  method?: 'CARD' | 'PHONE' | 'MANUAL';
}

export interface IAttendanceRecord {
  studentId: string;
  rollNumber: string;
  studentName: string;
  status: 'PRESENT' | 'ABSENT' | 'AWAY';
  scans: IScan[];
  totalAwayMinutes: number;
  section?: string; // dynamically resolved section
}

export interface IAttendanceSession {
  _id: string;
  sessionCode: string;
  facultyId: IFaculty;
  subjectId?: ISubject; // optional to accommodate custom sessions
  sessionTitle?: string; // for custom sessions
  description?: string; // for custom sessions
  venue?: string; // for custom sessions
  laboratoryId?: { _id: string; laboratoryName: string };
  academicYear?: string;
  year?: number;
  semester?: number;
  section?: string;
  sessionDate: string;
  startTime: string;
  endTime?: string;
  totalStudents: number;
  sessionStatus: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  attendance: IAttendanceRecord[];
  presentCount?: number; // returned by aggregation summary
  attendancePercentage?: number; // returned by aggregation summary
  eventDate?: string; // for custom sessions
}
