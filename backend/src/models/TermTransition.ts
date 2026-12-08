import { Schema, model, Document, Types } from 'mongoose';
import { StudentPosition, Term } from '../utils/term';

/**
 * One change of the current term, with every affected student's position before and after.
 * Written BEFORE students are touched, so an interrupted change can be finished and the last one undone.
 */
export interface ITermTransition extends Document {
  kind: 'SETUP' | 'ADVANCE';
  from?: Term;
  to: Term;
  changes: { studentId: Types.ObjectId; before: StudentPosition; after: StudentPosition }[];
  detained: string[];
  status: 'PENDING' | 'APPLIED' | 'UNDOING' | 'UNDONE';
  performedBy?: Types.ObjectId;
  appliedAt?: Date;
  createdAt: Date;
}

const TermSchema = new Schema<Term>({ academicYear: String, semester: Number }, { _id: false });
const PositionSchema = new Schema<StudentPosition>(
  { year: Number, semester: Number, isActive: Boolean, graduatedIn: String },
  { _id: false }
);

const TermTransitionSchema = new Schema<ITermTransition>(
  {
    kind: { type: String, enum: ['SETUP', 'ADVANCE'], required: true },
    from: { type: TermSchema },
    to: { type: TermSchema, required: true },
    changes: [
      {
        _id: false,
        studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
        before: { type: PositionSchema, required: true },
        after: { type: PositionSchema, required: true }
      }
    ],
    detained: [String],
    status: { type: String, enum: ['PENDING', 'APPLIED', 'UNDOING', 'UNDONE'], required: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    appliedAt: Date
  },
  { timestamps: true }
);

export const TermTransition = model<ITermTransition>('TermTransition', TermTransitionSchema);
