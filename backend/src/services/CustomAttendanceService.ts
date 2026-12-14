import { Types } from 'mongoose';
import { CustomAttendanceRepository } from '../repositories/CustomAttendanceRepository';
import { ICustomAttendanceSession } from '../models/CustomAttendanceSession';
import { IAttendanceRecord } from '../models/AttendanceSession';
import { Student } from '../models/Student';
import { readListOptions } from '../utils/listOptions';
import { CustomError } from '../middlewares/errorMiddleware';
import { ioEmitter } from '../socket/socket';
import { BlockListService } from './BlockListService';
import { buildReviewList, markBlockedAttempt, readReviewDecisions, reopenSession } from '../utils/sessionReview';
import { withLock, withSessionLock } from '../utils/keyedLock';
import { badRequest, readRollNumber, readText, textParams } from '../utils/input';
import { modeForNewSession, phoneRequiredError, readScanInput } from '../utils/scanMode';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';

export class CustomAttendanceService {
  private blockList = new BlockListService();
  private customRepo = new CustomAttendanceRepository();

  private async generateSessionCode(): Promise<string> {
    const currentYear = new Date().getFullYear().toString();
    const latestCode = await this.customRepo.findLatestSessionCode(currentYear);
    
    let nextNum = 1;
    if (latestCode) {
      const parts = latestCode.split('-');
      const lastNum = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(lastNum)) {
        nextNum = lastNum + 1;
      }
    }
    
    const paddedNum = nextNum.toString().padStart(6, '0');
    return `CUS-${currentYear}-${paddedNum}`;
  }

  /** One start at a time: stops double clicks making two sessions, and two sessions sharing a code. */
  startSession(
    facultyId: string,
    sessionTitle: unknown,
    venue: unknown,
    description: unknown,
    eventDate: unknown,
    studentRoster: unknown,
    academicYear?: unknown,
    year?: number,
    semester?: number,
    section?: unknown,
    scanMode?: unknown
  ): Promise<ICustomAttendanceSession> {
    return withLock('start:custom', () =>
      this.createSession(facultyId, sessionTitle, venue, description, eventDate, studentRoster, academicYear, year, semester, section, scanMode)
    );
  }

  private async createSession(
    facultyId: string,
    rawTitle: unknown,
    rawVenue: unknown,
    description: unknown,
    rawDate: unknown,
    studentRoster: unknown,
    academicYear?: unknown,
    year?: number,
    semester?: number,
    section?: unknown,
    scanMode?: unknown
  ): Promise<ICustomAttendanceSession> {
    // Check if faculty already has an active custom session
    const activeSession = await this.customRepo.findActiveByFaculty(facultyId);
    if (activeSession) {
      throw badRequest('You already have an active custom attendance session.');
    }

    const sessionTitle = readText(rawTitle, 'Session title');
    const venue = readText(rawVenue, 'Venue');
    const eventDate = new Date(rawDate as string);
    if (!rawDate || isNaN(eventDate.getTime())) throw badRequest('Choose a valid event date.');
    if (!Array.isArray(studentRoster) || studentRoster.length === 0) {
      throw badRequest('A student roster is required to start a custom session.');
    }

    // One entry per roll number, even if the uploaded list repeats it
    const roster = new Map<string, string>();
    for (const student of studentRoster as any[]) {
      const roll = readRollNumber(student?.rollNumber);
      if (!roster.has(roll)) roster.set(roll, String(student?.studentName ?? '').trim());
    }

    const dbStudents = await Student.find({ rollNumber: { $in: [...roster.keys()] } });
    const byRoll = new Map(dbStudents.map((s) => [s.rollNumber.toUpperCase(), s]));

    const attendanceRecords: IAttendanceRecord[] = [...roster].map(([rollNumber, name]) => {
      const dbStudent = byRoll.get(rollNumber);
      return {
        studentId: dbStudent ? (dbStudent._id as any) : undefined,
        rollNumber,
        studentName: name || dbStudent?.fullName || rollNumber,
        status: 'ABSENT',
        scans: [],
        totalAwayMinutes: 0
      };
    });

    const sessionCode = await this.generateSessionCode();

    const session = await this.customRepo.create({
      sessionCode,
      sessionTitle,
      description: typeof description === 'string' ? description : undefined,
      facultyId: facultyId as any,
      venue,
      eventDate,
      totalStudents: attendanceRecords.length,
      startTime: new Date(),
      sessionStatus: 'ACTIVE',
      scanMode: await modeForNewSession(scanMode),
      academicYear: typeof academicYear === 'string' ? academicYear : undefined,
      year: Number.isFinite(year) ? year : undefined,
      semester: Number.isFinite(semester) ? semester : undefined,
      section: typeof section === 'string' && section.trim() ? section.trim().toUpperCase() : undefined,
      attendance: attendanceRecords
    });

    const populated = await this.customRepo.findById(session._id.toString());
    if (populated) {
      ioEmitter.emitSessionStarted(populated._id.toString(), populated);
      return populated;
    }

    return session;
  }

  async getActiveSession(facultyId: string): Promise<ICustomAttendanceSession | null> {
    return this.customRepo.findActiveByFaculty(facultyId);
  }

  async processScan(sessionId: string, input: unknown, manual = false): Promise<any> {
    return withSessionLock(sessionId, () => this.recordScan(sessionId, input, manual));
  }

  private async recordScan(sessionId: string, input: unknown, manual: boolean): Promise<any> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Custom attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus !== 'ACTIVE') {
      const err: CustomError = new Error(`Cannot scan: session is already ${session.sessionStatus.toLowerCase()}.`);
      err.statusCode = 400;
      throw err;
    }

    const { rollNumber, method, phoneRequired } = await readScanInput(input, session.scanMode, manual);

    // Block list: these roll numbers can never scan, whatever the session roster says
    try {
      await this.blockList.assertNotBlocked(sessionId, rollNumber);
    } catch (blockErr) {
      await markBlockedAttempt(CustomAttendanceSession, sessionId, rollNumber, 'BLOCKLIST'); // faculty decides at session end
      throw blockErr;
    }

    const studentRecord = session.attendance.find(
      (r) => r.rollNumber.toUpperCase() === rollNumber.toUpperCase()
    );

    if (!studentRecord) {
      // For custom attendance, we do not throw error if student is not found,
      // or we can reject. The rules say "Student not in session -> Reject scan".
      // Wait, let's reject scan but log it in the movements log
      const timestamp = new Date();
      ioEmitter.emitMovementUpdated(sessionId, {
        timestamp,
        rollNumber,
        studentName: 'Unknown Student',
        logMessage: `Unknown Barcode scanned: ${rollNumber}`
      });

      const err: CustomError = new Error('Student not found in this custom session roster.');
      err.statusCode = 404;
      throw err;
    }

    const timestamp = new Date();

    if (phoneRequired) throw phoneRequiredError(studentRecord.rollNumber, studentRecord.studentName);

    // 5-second cooldown check to prevent accidental double-scanning
    const lastScan = studentRecord.scans[studentRecord.scans.length - 1];
    if (lastScan) {
      const timeDiffMs = timestamp.getTime() - new Date(lastScan.timestamp).getTime();
      if (timeDiffMs < 5 * 1000) {
        const remainingSecs = Math.ceil((5 * 1000 - timeDiffMs) / 1000);
        const err: CustomError = new Error(`Double-scan prevented. Cooldown active. Try again in ${remainingSecs}s.`);
        err.statusCode = 429;
        throw err;
      }
    }

    let oldStatus = studentRecord.status;
    let newStatus: 'PRESENT' | 'AWAY' = 'PRESENT';
    let logMessage = '';

    if (oldStatus === 'ABSENT') {
      newStatus = 'PRESENT';
      studentRecord.status = 'PRESENT';
      studentRecord.scans.push({ action: 'IN', timestamp, method });
      logMessage = 'Entered session';
    } else if (oldStatus === 'PRESENT') {
      newStatus = 'AWAY';
      studentRecord.status = 'AWAY';
      studentRecord.scans.push({ action: 'OUT', timestamp, method });
      logMessage = 'Left session';
    } else if (oldStatus === 'AWAY') {
      newStatus = 'PRESENT';
      studentRecord.status = 'PRESENT';
      studentRecord.scans.push({ action: 'IN', timestamp, method });

      const scansCount = studentRecord.scans.length;
      if (scansCount >= 2) {
        const outScan = studentRecord.scans[scansCount - 2];
        const diffMs = timestamp.getTime() - outScan.timestamp.getTime();
        const diffMins = Math.round(diffMs / (1000 * 60));
        studentRecord.totalAwayMinutes += diffMins;
        logMessage = `Returned (Away duration: ${diffMins} min)`;
      } else {
        logMessage = 'Returned';
      }
    }


    // A successful scan means any earlier refusal (since removed from the block list) no longer applies
    studentRecord.blockedReason = undefined;

    await session.save();

    const stats = this.calculateStats(session);

    ioEmitter.emitStudentScanned(sessionId, {
      studentId: '',
      rollNumber: studentRecord.rollNumber,
      studentName: studentRecord.studentName,
      status: studentRecord.status,
      scans: studentRecord.scans,
      totalAwayMinutes: studentRecord.totalAwayMinutes,
      lastScanTime: timestamp
    });

    ioEmitter.emitStatsUpdated(sessionId, stats);

    ioEmitter.emitMovementUpdated(sessionId, {
      timestamp,
      rollNumber: studentRecord.rollNumber,
      studentName: studentRecord.studentName,
      logMessage,
      method
    });

    return {
      success: true,
      student: studentRecord,
      stats
    };
  }

  endSession(sessionId: string): Promise<any> {
    return withSessionLock(sessionId, () => this.startReview(sessionId));
  }

  reopen(sessionId: string): Promise<void> {
    return withSessionLock(sessionId, async () => {
      await reopenSession(CustomAttendanceSession, sessionId);
      ioEmitter.emitSessionReopened(sessionId);
    });
  }

  finalizeSession(sessionId: string, reviewDecisions: unknown): Promise<ICustomAttendanceSession> {
    const decisions = readReviewDecisions(reviewDecisions);
    return withSessionLock(sessionId, () => this.completeSession(sessionId, decisions));
  }

  private async startReview(sessionId: string): Promise<any> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Custom attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus === 'COMPLETED') {
      const err: CustomError = new Error('Custom session is already completed.');
      err.statusCode = 400;
      throw err;
    }

    const reviewStudents = buildReviewList(session.attendance as any);

    if (reviewStudents.length > 0) {
      const justEnding = session.sessionStatus === 'ACTIVE';
      session.sessionStatus = 'ENDING';
      await session.save();

      if (justEnding) ioEmitter.emitSessionEnding(sessionId);

      return {
        needsReview: true,
        awayStudents: reviewStudents // (name kept for compatibility; each entry has a `reason`)
      };
    }

    return this.completeSession(sessionId, []);
  }

  private async completeSession(
    sessionId: string,
    reviewDecisions: { rollNumber: string; finalDecision: 'PRESENT' | 'ABSENT' }[]
  ): Promise<ICustomAttendanceSession> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Custom attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus === 'COMPLETED') {
      const err: CustomError = new Error('Custom session is already completed.');
      err.statusCode = 400;
      throw err;
    }

    session.attendance.forEach((record) => {
      const decision = reviewDecisions.find(
        (d) => d.rollNumber.toUpperCase() === record.rollNumber.toUpperCase()
      );

      if (decision) {
        record.finalDecision = decision.finalDecision;
        record.status = decision.finalDecision;
      } else {
        if (record.status === 'PRESENT') {
          record.finalDecision = 'PRESENT';
        } else if (record.status === 'ABSENT') {
          record.finalDecision = 'ABSENT';
        } else if (record.status === 'AWAY') {
          record.finalDecision = 'ABSENT';
          record.status = 'ABSENT';
        }
      }
    });

    session.sessionStatus = 'COMPLETED';
    session.endTime = new Date();

    await session.save();

    ioEmitter.emitSessionCompleted(sessionId, session);

    return session;
  }

  private calculateStats(session: ICustomAttendanceSession) {
    let present = 0;
    let absent = 0;
    let away = 0;

    session.attendance.forEach((r) => {
      if (r.status === 'PRESENT') present++;
      else if (r.status === 'ABSENT') absent++;
      else if (r.status === 'AWAY') away++;
    });

    return {
      total: session.totalStudents,
      present,
      absent,
      away
    };
  }

  async getSessions(rawQuery: any, user: { userId: string; role: string }): Promise<any[]> {
    const query = textParams(rawQuery);
    const filter: any = {};
    
    if (user.role !== 'ADMIN') {
      filter.facultyId = new Types.ObjectId(user.userId);
    } else if (query.faculty) {
      filter.facultyId = new Types.ObjectId(query.faculty);
    }

    if (query.date) {
      const startOfDay = new Date(query.date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(query.date);
      endOfDay.setHours(23, 59, 59, 999);
      filter.eventDate = { $gte: startOfDay, $lte: endOfDay };
    }

    if (query.academicYear) {
      filter.academicYear = query.academicYear;
    }
    if (query.year) {
      filter.year = Number(query.year);
    }
    if (query.semester) {
      filter.semester = Number(query.semester);
    }
    if (query.section) {
      filter.section = query.section.toUpperCase();
    }

    const { status, since, limit } = readListOptions(rawQuery);
    if (status) filter.sessionStatus = status;
    if (since) filter.startTime = { $gte: since };

    return this.customRepo.findSummaryAll(filter, { ...query, limit });
  }

  async getSessionDetails(sessionId: string): Promise<any | null> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) return null;

    const rollNumbers = session.attendance.map((r) => r.rollNumber.toUpperCase());
    const dbStudents = await Student.find({ rollNumber: { $in: rollNumbers } });

    const attendanceWithSection = session.attendance.map((record) => {
      const dbStudent = dbStudents.find(
        (s) => s.rollNumber.toUpperCase() === record.rollNumber.toUpperCase()
      );
      const rawRecord = typeof (record as any).toObject === 'function' 
        ? (record as any).toObject() 
        : record;
      return {
        ...rawRecord,
        section: dbStudent ? dbStudent.section : 'N/A'
      };
    });

    return {
      ...session.toObject(),
      attendance: attendanceWithSection
    };
  }

  deleteSession(sessionId: string, userId: string, userRole: string): Promise<any> {
    return withSessionLock(sessionId, () => this.removeSession(sessionId, userId, userRole));
  }

  private async removeSession(sessionId: string, userId: string, userRole: string): Promise<any> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Custom attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (userRole !== 'ADMIN' && session.facultyId._id.toString() !== userId) {
      const err: CustomError = new Error('Forbidden. Access restricted to session owner.');
      err.statusCode = 403;
      throw err;
    }

    await CustomAttendanceSession.findByIdAndDelete(sessionId);
    ioEmitter.emitSessionDeleted(sessionId);
    return { success: true, message: 'Custom attendance session permanently deleted.' };
  }

  updateStudentStatus(
    sessionId: string,
    rollNumber: string,
    newStatus: 'PRESENT' | 'ABSENT',
    reason: string,
    editedBy: string
  ): Promise<ICustomAttendanceSession> {
    return withSessionLock(sessionId, () => this.applyEdit(sessionId, rollNumber, newStatus, reason, editedBy));
  }

  private async applyEdit(
    sessionId: string,
    rollNumber: string,
    newStatus: 'PRESENT' | 'ABSENT',
    reason: string,
    editedBy: string
  ): Promise<ICustomAttendanceSession> {
    const session = await this.customRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Custom attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus !== 'COMPLETED') {
      throw badRequest('Cannot edit a session that is still open. End the session first.');
    }
    if (typeof reason !== 'string' || !reason.trim()) {
      throw badRequest('An edit reason is required.');
    }
    if (newStatus !== 'PRESENT' && newStatus !== 'ABSENT') {
      const err: CustomError = new Error('Status must be PRESENT or ABSENT.');
      err.statusCode = 400;
      throw err;
    }

    const record = session.attendance.find(
      (r) => r.rollNumber.toUpperCase() === rollNumber.toUpperCase()
    );
    if (!record) {
      const err: CustomError = new Error('Student not found in this custom session.');
      err.statusCode = 404;
      throw err;
    }

    if (record.status === newStatus) return session;
    const previousStatus = record.status === 'AWAY' ? 'PRESENT' : record.status;

    record.status = newStatus;
    record.finalDecision = newStatus;

    session.editHistory.push({
      rollNumber: record.rollNumber,
      previousStatus,
      newStatus,
      reason,
      editedBy: editedBy as any,
      editedAt: new Date()
    });
    session.editedBy = editedBy as any;
    session.editedAt = new Date();

    await session.save();
    return session;
  }
}
