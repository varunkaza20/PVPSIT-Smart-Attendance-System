import { Schema, model, Document, Types } from 'mongoose';

export interface IPublicKeyJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

/** A student's phone. One record per roll number: it holds the public key that checks QR codes. */
export interface IStudentDevice extends Document {
  rollNumber: string;
  studentId: Types.ObjectId;
  /** Short fingerprint of the public key. The phone keeps it to ask about its own request. */
  keyId: string;
  publicKey: IPublicKeyJwk;
  status: 'PENDING' | 'APPROVED';
  requestedAt: Date;
  approvedAt?: Date;
  approvedBy?: Types.ObjectId;
  approvedByName?: string;
  createdAt: Date;
  updatedAt: Date;
}

const StudentDeviceSchema = new Schema<IStudentDevice>(
  {
    rollNumber: { type: String, required: true, unique: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    keyId: { type: String, required: true, index: true },
    publicKey: {
      kty: { type: String, required: true },
      crv: { type: String, required: true },
      x: { type: String, required: true },
      y: { type: String, required: true }
    },
    status: { type: String, enum: ['PENDING', 'APPROVED'], default: 'PENDING', index: true },
    requestedAt: { type: Date, default: Date.now },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedByName: { type: String }
  },
  { timestamps: true }
);

export const StudentDevice = model<IStudentDevice>('StudentDevice', StudentDeviceSchema);
