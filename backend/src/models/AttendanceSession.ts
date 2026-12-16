import { Schema, model, Document, Types } from 'mongoose';

export interface IScan {
  action: 'IN' | 'OUT';
  timestamp: Date;
  /** How the scan was made. Older records have none, meaning an ID card. */
  method?: 'CARD' | 'PHONE' | 'MANUAL';
}

export interface IAttendanceRecord {
  studentId: Types.ObjectId;
  rollNumber: string;
  studentName: string;
  status: 'PRESENT' | 'ABSENT' | 'AWAY';
  scans: IScan[];
  totalAwayMinutes: number;
  finalDecision?: 'PRESENT' | 'ABSENT';
  /** Set when a scan by this student was refused (defaulter / block list): faculty decides at session end */
  blockedReason?: 'DEFAULTER' | 'BLOCKLIST';
  /** The student's own section, kept for elective classes whose roster mixes sections */
  section?: string;
}

export interface IAttendanceSession extends Document {
  sessionCode: string;
  sessionType: 'REGULAR';
  facultyId: Types.ObjectId;
  subjectId: Types.ObjectId;
  laboratoryId?: Types.ObjectId;
  venue?: string;
  timetableId?: Types.ObjectId;
  academicYear: string;
  year: number;
  semester: number;
  section: string;
  sessionDate: Date;
  totalStudents: number;
  startTime: Date;
  endTime?: Date;
  sessionStatus: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  /** Which scans the session accepts: ID cards, phone QR codes, or both */
  scanMode: 'BOTH' | 'CARD' | 'PHONE';
  /** Set when the class is an elective: its roster is the group's students, not a section */
  electiveGroupId?: Types.ObjectId;
  attendance: IAttendanceRecord[];
  
  editedBy?: Types.ObjectId;
  editedAt?: Date;
  editHistory: {
    studentId: Types.ObjectId;
    previousStatus: 'PRESENT' | 'ABSENT';
    newStatus: 'PRESENT' | 'ABSENT';
    reason: string;
    editedBy: Types.ObjectId;
    editedAt: Date;
  }[];
  
  createdAt: Date;
  updatedAt: Date;
}

const ScanSchema = new Schema<IScan>({
  action: { type: String, enum: ['IN', 'OUT'], required: true },
  timestamp: { type: Date, required: true, default: Date.now },
  method: { type: String, enum: ['CARD', 'PHONE', 'MANUAL'] }
}, { _id: false });

const AttendanceRecordSchema = new Schema<IAttendanceRecord>({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  rollNumber: { type: String, required: true },
  studentName: { type: String, required: true },
  status: { type: String, enum: ['PRESENT', 'ABSENT', 'AWAY'], default: 'ABSENT' },
  scans: [ScanSchema],
  totalAwayMinutes: { type: Number, default: 0 },
  finalDecision: { type: String, enum: ['PRESENT', 'ABSENT'] },
  blockedReason: { type: String, enum: ['DEFAULTER', 'BLOCKLIST'] },
  section: { type: String }
}, { _id: false });

const AttendanceSessionSchema = new Schema<IAttendanceSession>(
  {
    sessionCode: { type: String, required: true, unique: true, index: true },
    sessionType: { type: String, enum: ['REGULAR'], default: 'REGULAR' },
    facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    laboratoryId: { type: Schema.Types.ObjectId, ref: 'Laboratory' },
    venue: { type: String, trim: true, maxlength: 80 },
    timetableId: { type: Schema.Types.ObjectId, ref: 'Timetable' },
    academicYear: { 
      type: String, 
      required: true,
      default: function(this: any) {
        const date = this.startTime || new Date();
        const year = date.getFullYear();
        const month = date.getMonth();
        return month >= 5 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
      }
    },
    year: { type: Number, required: true },
    semester: { type: Number, required: true },
    section: { type: String, required: true, index: true },
    sessionDate: { 
      type: Date, 
      required: true,
      default: function(this: any) {
        const date = new Date(this.startTime || new Date());
        const localDateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return new Date(localDateStr);
      }
    },
    totalStudents: { type: Number, required: true },
    scanMode: { type: String, enum: ['BOTH', 'CARD', 'PHONE'], default: 'BOTH' },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date },
    sessionStatus: {
      type: String,
      enum: ['ACTIVE', 'ENDING', 'COMPLETED'],
      default: 'ACTIVE',
      index: true
    },
    electiveGroupId: { type: Schema.Types.ObjectId, ref: 'ElectiveGroup' },
    attendance: [AttendanceRecordSchema],
    editedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    editedAt: { type: Date },
    editHistory: [
      {
        studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
        previousStatus: { type: String, enum: ['PRESENT', 'ABSENT'], required: true },
        newStatus: { type: String, enum: ['PRESENT', 'ABSENT'], required: true },
        reason: { type: String, required: true },
        editedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        editedAt: { type: Date, required: true, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

// Compound Index for fast retrieves
AttendanceSessionSchema.index({
  academicYear: 1,
  year: 1,
  semester: 1,
  section: 1,
  sessionDate: 1,
  startTime: 1,
  facultyId: 1
});

// One student's history (every card scan checks it) without reading the whole semester
AttendanceSessionSchema.index({ 'attendance.rollNumber': 1, academicYear: 1, semester: 1, sessionStatus: 1 });
// "Newest first" lists, overall and per faculty member
AttendanceSessionSchema.index({ facultyId: 1, startTime: -1 });
AttendanceSessionSchema.index({ sessionStatus: 1, startTime: -1 });

export const AttendanceSession = model<IAttendanceSession>('AttendanceSession', AttendanceSessionSchema);
