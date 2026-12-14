import { StudentDevice } from '../models/StudentDevice';
import { Student } from '../models/Student';
import { badRequest, escapeRegex, readRollNumber } from '../utils/input';
import { CustomError } from '../middlewares/errorMiddleware';
import { phoneQr, publicKeyId, readPublicKey } from './PhoneQrService';
import { ioEmitter } from '../socket/socket';
import { withLock } from '../utils/keyedLock';

const fail = (message: string, statusCode: number): CustomError => {
  const err: CustomError = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export class StudentDeviceService {
  /** A student asks for their phone to be approved. A request that is still waiting can be replaced; an approved phone cannot. */
  register(rawRoll: unknown, rawKey: unknown): Promise<{ keyId: string; status: 'PENDING' }> {
    const rollNumber = readRollNumber(rawRoll);
    const publicKey = readPublicKey(rawKey);
    return withLock(`device:${rollNumber}`, async () => {
      const student = await Student.findOne({ rollNumber, isActive: true }).select('_id').lean();
      if (!student) throw fail('Roll number not found. Check it and try again.', 404);

      const existing = await StudentDevice.findOne({ rollNumber });
      if (existing?.status === 'APPROVED') {
        throw fail('This roll number already has an approved phone. Ask your faculty to reset it first.', 409);
      }
      const keyId = publicKeyId(publicKey);
      if (existing) {
        ioEmitter.emitDeviceStatus(existing.keyId, 'NONE'); // the earlier waiting phone is replaced
        existing.set({ studentId: student._id, keyId, publicKey, status: 'PENDING', requestedAt: new Date(), approvedAt: undefined, approvedBy: undefined, approvedByName: undefined });
        await existing.save();
      } else {
        await StudentDevice.create({ rollNumber, studentId: student._id, keyId, publicKey, status: 'PENDING' });
      }
      phoneQr.forgetKey(rollNumber);
      return { keyId, status: 'PENDING' as const };
    });
  }

  /** What a phone shows while it waits: NONE means this key is not on the server (reset, replaced, or never sent). */
  async statusOf(keyId: unknown): Promise<'NONE' | 'PENDING' | 'APPROVED'> {
    if (typeof keyId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(keyId)) return 'NONE';
    const device = await StudentDevice.findOne({ keyId }).select('status').lean();
    return device ? device.status : 'NONE';
  }

  async list(filters: { status?: unknown; q?: unknown }) {
    const query: Record<string, unknown> = {};
    if (filters.status === 'PENDING' || filters.status === 'APPROVED') query.status = filters.status;
    const q = typeof filters.q === 'string' ? filters.q.trim() : '';
    if (q) query.rollNumber = { $regex: escapeRegex(q.toUpperCase()) };

    const devices = await StudentDevice.find(query).sort({ requestedAt: -1 }).limit(300).lean();
    const students = await Student.find({ _id: { $in: devices.map((d) => d.studentId) } }).select('fullName section year').lean();
    const byId = new Map(students.map((s) => [String(s._id), s]));
    return devices.map((d) => {
      const s = byId.get(String(d.studentId));
      return {
        _id: d._id,
        rollNumber: d.rollNumber,
        studentName: s?.fullName ?? '',
        section: s?.section ?? '',
        year: s?.year ?? null,
        status: d.status,
        requestedAt: d.requestedAt,
        approvedAt: d.approvedAt ?? null,
        approvedByName: d.approvedByName ?? ''
      };
    });
  }

  async approve(id: string, approver: { userId: string; fullName: string }) {
    const device = await StudentDevice.findById(id);
    if (!device) throw fail('This request no longer exists. The student may have replaced it.', 404);
    if (device.status === 'APPROVED') return device;
    device.status = 'APPROVED';
    device.approvedAt = new Date();
    device.approvedBy = approver.userId as any;
    device.approvedByName = approver.fullName;
    await device.save();
    phoneQr.forgetKey(device.rollNumber);
    ioEmitter.emitDeviceStatus(device.keyId, 'APPROVED');
    return device;
  }

  /** How many requests are waiting, for the badge in the header. */
  pendingCount(): Promise<number> {
    return StudentDevice.countDocuments({ status: 'PENDING' });
  }

  /**
   * Approves the waiting requests in `ids` (the ones the faculty was looking at). A request that arrived after
   * the list was shown is not touched. Approved phones in the list are left as they are.
   */
  async approveMany(rawIds: unknown, approver: { userId: string; fullName: string }): Promise<number> {
    const ids = this.readIds(rawIds);
    const waiting = await StudentDevice.find({ _id: { $in: ids }, status: 'PENDING' });
    let done = 0;
    for (const device of waiting) {
      device.status = 'APPROVED';
      device.approvedAt = new Date();
      device.approvedBy = approver.userId as any;
      device.approvedByName = approver.fullName;
      await device.save();
      phoneQr.forgetKey(device.rollNumber);
      ioEmitter.emitDeviceStatus(device.keyId, 'APPROVED');
      done++;
    }
    return done;
  }

  /** Rejects waiting requests only. An approved phone is never removed here, use reset for that. */
  async rejectMany(rawIds: unknown): Promise<number> {
    const ids = this.readIds(rawIds);
    const waiting = await StudentDevice.find({ _id: { $in: ids }, status: 'PENDING' });
    for (const device of waiting) {
      await StudentDevice.deleteOne({ _id: device._id, status: 'PENDING' });
      phoneQr.forgetKey(device.rollNumber);
      ioEmitter.emitDeviceStatus(device.keyId, 'NONE');
    }
    return waiting.length;
  }

  private readIds(raw: unknown): string[] {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) throw badRequest('Choose the requests first.');
    if (!raw.every((id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))) throw badRequest('Invalid phone id.');
    return raw as string[];
  }

  /** Rejecting a request and resetting an approved phone are the same thing: the record is removed. */
  async remove(id: string) {
    if (!/^[a-f0-9]{24}$/i.test(String(id))) throw badRequest('Invalid phone id.');
    const device = await StudentDevice.findByIdAndDelete(id);
    if (!device) throw fail('This phone was already removed.', 404);
    phoneQr.forgetKey(device.rollNumber);
    ioEmitter.emitDeviceStatus(device.keyId, 'NONE');
    return device;
  }
}
