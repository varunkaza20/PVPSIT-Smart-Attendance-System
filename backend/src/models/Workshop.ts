import { Schema, model, Document, Types } from 'mongoose';

export interface IWorkshopStudent {
  studentId?: Types.ObjectId;
  rollNumber: string;
  studentName: string;
}

/** An event that runs over several days. Each day is a CustomAttendanceSession that points back here. */
export interface IWorkshop extends Document {
  title: string;
  description?: string;
  venue: string; // the usual venue; a single day can use another one
  facultyId: Types.ObjectId;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  scanMode: 'BOTH' | 'CARD' | 'PHONE';
  academicYear?: string;
  year?: number;
  semester?: number;
  section?: string;
  students: IWorkshopStudent[];
  createdAt: Date;
  updatedAt: Date;
}

const WorkshopSchema = new Schema<IWorkshop>(
  {
    title: { type: String, required: true },
    description: { type: String },
    venue: { type: String, required: true },
    facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    scanMode: { type: String, enum: ['BOTH', 'CARD', 'PHONE'], default: 'BOTH' },
    academicYear: { type: String },
    year: { type: Number },
    semester: { type: Number },
    section: { type: String },
    students: [
      new Schema<IWorkshopStudent>(
        {
          studentId: { type: Schema.Types.ObjectId, ref: 'Student' },
          rollNumber: { type: String, required: true },
          studentName: { type: String, required: true }
        },
        { _id: false }
      )
    ]
  },
  { timestamps: true }
);

WorkshopSchema.index({ startDate: -1 });

export const Workshop = model<IWorkshop>('Workshop', WorkshopSchema);
