import { Schema, model, Document, Types } from 'mongoose';
import { IAttendanceRecord, IScan } from './AttendanceSession';

export interface ICustomAttendanceSession extends Document {
  sessionCode: string;
  sessionTitle: string;
  description?: string;
  facultyId: Types.ObjectId;
  venue: string;
  eventDate: Date;
  totalStudents: number;
  sessionStatus: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  scanMode: 'BOTH' | 'CARD' | 'PHONE';
  startTime: Date;
  endTime?: Date;
  academicYear?: string;
  year?: number;
  semester?: number;
  section?: string;
  workshopId?: Types.ObjectId; // set when this is one day of a multi-day workshop
  dayNumber?: number;
  attendance: IAttendanceRecord[];
  editedBy?: Types.ObjectId;
  editedAt?: Date;
  editHistory: {
    rollNumber: string; // custom rosters may include students without a database record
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

const CustomAttendanceRecordSchema = new Schema<IAttendanceRecord>({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student' }, // can be optional if student is entered purely manually or not yet mapped in database, but standard is referencing if exists
  rollNumber: { type: String, required: true },
  studentName: { type: String, required: true },
  status: { type: String, enum: ['PRESENT', 'ABSENT', 'AWAY'], default: 'ABSENT' },
  scans: [ScanSchema],
  totalAwayMinutes: { type: Number, default: 0 },
  finalDecision: { type: String, enum: ['PRESENT', 'ABSENT'] },
  blockedReason: { type: String, enum: ['DEFAULTER', 'BLOCKLIST'] }
}, { _id: false });

const CustomAttendanceSessionSchema = new Schema<ICustomAttendanceSession>(
  {
    sessionCode: { type: String, required: true, unique: true, index: true },
    sessionTitle: { type: String, required: true },
    description: { type: String },
    facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    venue: { type: String, required: true },
    eventDate: { type: Date, required: true, index: true },
    totalStudents: { type: Number, required: true, default: 0 },
    sessionStatus: {
      type: String,
      enum: ['ACTIVE', 'ENDING', 'COMPLETED'],
      default: 'ACTIVE'
    },
    scanMode: { type: String, enum: ['BOTH', 'CARD', 'PHONE'], default: 'BOTH' },
    startTime: { type: Date, required: true },
    endTime: { type: Date },
    academicYear: { type: String },
    year: { type: Number },
    semester: { type: Number },
    section: { type: String },
    workshopId: { type: Schema.Types.ObjectId, ref: 'Workshop', index: true },
    dayNumber: { type: Number },
    attendance: [CustomAttendanceRecordSchema],
    editedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    editedAt: { type: Date },
    editHistory: [
      {
        rollNumber: { type: String, required: true },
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

CustomAttendanceSessionSchema.index({ 'attendance.rollNumber': 1 });
CustomAttendanceSessionSchema.index({ facultyId: 1, startTime: -1 });
CustomAttendanceSessionSchema.index({ sessionStatus: 1, startTime: -1 });

export const CustomAttendanceSession = model<ICustomAttendanceSession>(
  'CustomAttendanceSession',
  CustomAttendanceSessionSchema
);
