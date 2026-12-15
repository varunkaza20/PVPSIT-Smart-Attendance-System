import { Schema, model, Document, Types } from 'mongoose';

/**
 * The students who chose one elective (Professional or Open) in one term.
 * A timetable slot whose section equals the group's name is taken with this group's students.
 */
export interface IElectiveGroup extends Document {
  name: string; // capitals, e.g. 'PE1-AI'; used as the "section" of the elective's classes
  subjectId: Types.ObjectId;
  facultyId: Types.ObjectId;
  academicYear: string;
  year: number;
  semester: number;
  rollNumbers: string[];
  createdAt: Date;
  updatedAt: Date;
}

const ElectiveGroupSchema = new Schema<IElectiveGroup>(
  {
    name: { type: String, required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    academicYear: { type: String, required: true },
    year: { type: Number, required: true, enum: [2, 3, 4] },
    semester: { type: Number, required: true, enum: [1, 2] },
    rollNumbers: { type: [String], default: [] }
  },
  { timestamps: true }
);

ElectiveGroupSchema.index({ academicYear: 1, semester: 1, year: 1, name: 1 }, { unique: true });

export const ElectiveGroup = model<IElectiveGroup>('ElectiveGroup', ElectiveGroupSchema);
