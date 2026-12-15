import { Types } from 'mongoose';
import { AttendanceRepository } from '../repositories/AttendanceRepository';
import { StudentRepository } from '../repositories/StudentRepository';
import { TimetableRepository } from '../repositories/TimetableRepository';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { AttendanceSession, IAttendanceSession, IAttendanceRecord, IScan } from '../models/AttendanceSession';
import { CustomError } from '../middlewares/errorMiddleware';
import { ioEmitter } from '../socket/socket';
import { BlockListService } from './BlockListService';
import { buildReviewList, markBlockedAttempt } from '../utils/sessionReview';
import { getAutoEndTime } from '../utils/sessionDeadline';
import { academicYearFromDate } from '../utils/term';
import { TermService } from './TermService';
import { ElectiveGroupService } from './ElectiveGroupService';
import { Student } from '../models/Student';
import { withLock, withSessionLock } from '../utils/keyedLock';
import { badRequest, escapeRegex, readRollNumber, textParams } from '../utils/input';
import { readListOptions } from '../utils/listOptions';
import { readReviewDecisions, reopenSession } from '../utils/sessionReview';
import { modeForNewSession, phoneRequiredError, readScanInput } from '../utils/scanMode';

export class AttendanceService {
  private blockList = new BlockListService();
  private attendanceRepo = new AttendanceRepository();
  private studentRepo = new StudentRepository();
  private timetableRepo = new TimetableRepository();
  private settingsRepo = new SettingsRepository();
  private termService = new TermService();

  private async generateSessionCode(): Promise<string> {
    const currentYear = new Date().getFullYear().toString();
    const latestCode = await this.attendanceRepo.findLatestSessionCode(currentYear);
    
    let nextNum = 1;
    if (latestCode) {
      const parts = latestCode.split('-');
      const lastNum = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(lastNum)) {
        nextNum = lastNum + 1;
      }
    }
    
    const paddedNum = nextNum.toString().padStart(6, '0');
    return `REG-${currentYear}-${paddedNum}`;
  }

  /** One start at a time: stops double clicks making two sessions, and two sessions sharing a code. */
  startSession(facultyId: string, year: number, semester: number, section: string, timetableId: string, scanMode?: unknown): Promise<IAttendanceSession> {
    return withLock('start:regular', () => this.createSession(facultyId, year, semester, section, timetableId, scanMode));
  }

  private async createSession(
    facultyId: string,
    year: number,
    semester: number,
    section: string,
    timetableId: string,
    scanMode?: unknown
  ): Promise<IAttendanceSession> {
    // Check if faculty already has an active session
    const activeSession = await this.attendanceRepo.findActiveByFaculty(facultyId);
    if (activeSession) {
      const err: CustomError = new Error('You already have an active attendance session.');
      err.statusCode = 400;
      throw err;
    }

    // Verify timetable entry
    const timetable = await this.timetableRepo.findById(timetableId);
    if (!timetable) {
      const err: CustomError = new Error('Invalid timetable slot.');
      err.statusCode = 400;
      throw err;
    }
    if (String(timetable.facultyId) !== facultyId) {
      const err: CustomError = new Error('This class is assigned to another faculty member.');
      err.statusCode = 403;
      throw err;
    }

    const subject = timetable.subjectId as any;
    if (timetable.isActive === false || !subject || subject.isActive === false) {
      throw badRequest('This class is no longer on the timetable. Refresh the page.');
    }

    // The slot decides who the class is; the request must agree with it
    if (timetable.year !== year || timetable.semester !== semester || timetable.section.toUpperCase() !== String(section).toUpperCase()) {
      const err: CustomError = new Error('The selected class does not match the chosen year, semester and section.');
      err.statusCode = 400;
      throw err;
    }

    await this.termService.assertNotChanging();
    const term = await this.termService.getCurrentTerm();
    if (term && (timetable.academicYear !== term.academicYear || timetable.semester !== term.semester)) {
      const err: CustomError = new Error(`That timetable slot is not part of ${term.academicYear} Semester ${term.semester}.`);
      err.statusCode = 400;
      throw err;
    }

    // An elective is taken with the students who chose it; any other class with its section
    const group = await new ElectiveGroupService().findForSlot(timetable);
    const students = group
      ? await Student.find({ rollNumber: { $in: group.rollNumbers }, isActive: true, year }).sort({ rollNumber: 1 })
      : await this.studentRepo.findBySection(year, section, term?.semester);
    if (students.length === 0) {
      const err: CustomError = new Error(group
        ? `No active students found in the elective group ${group.name}.`
        : `No active students found in Year ${year}, Sem ${semester}, Sec ${section}.`);
      err.statusCode = 404;
      throw err;
    }

    // Initialize attendance records: all ABSENT
    const attendanceRecords: IAttendanceRecord[] = students.map((student) => ({
      studentId: student._id as any,
      rollNumber: student.rollNumber,
      studentName: student.fullName,
      status: 'ABSENT',
      scans: [],
      totalAwayMinutes: 0,
      ...(group ? { section: student.section } : {})
    }));

    const sessionCode = await this.generateSessionCode();
    const now = new Date();
    const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const sessionDate = new Date(localDateStr);

    const session = await this.attendanceRepo.create({
      sessionCode,
      sessionType: 'REGULAR',
      facultyId: facultyId as any,
      subjectId: timetable.subjectId as any,
      laboratoryId: timetable.laboratoryId ? (timetable.laboratoryId as any) : undefined,
      timetableId: timetable._id as any,
      academicYear: term?.academicYear ?? academicYearFromDate(),
      year,
      semester,
      section: timetable.section.toUpperCase(),
      sessionDate,
      totalStudents: students.length,
      startTime: new Date(),
      sessionStatus: 'ACTIVE',
      scanMode: await modeForNewSession(scanMode),
      ...(group ? { electiveGroupId: group._id as any } : {}),
      attendance: attendanceRecords
    });

    // Populate references before returning
    const populated = await this.attendanceRepo.findById(session._id.toString());
    
    // Broadcast via socket (optional room setup is triggered on connect, but we notify room)
    if (populated) {
      ioEmitter.emitSessionStarted(populated._id.toString(), populated);
      return populated;
    }

    return session;
  }

  async getActiveSession(facultyId: string): Promise<IAttendanceSession | null> {
    return this.attendanceRepo.findActiveByFaculty(facultyId);
  }

  /**
   * One student's regular-class attendance in one semester (the same definition the Defaulters
   * report uses). Returns null if they have no completed classes in it yet.
   */
  async getSemesterAttendance(
    rollNumber: string,
    academicYear: string,
    semester: number
  ): Promise<{ classes: number; present: number; percentage: number } | null> {
    const rows = await AttendanceSession.aggregate([
      // The roll number is matched first so the index finds only this student's classes
      { $match: { 'attendance.rollNumber': rollNumber, academicYear, semester, sessionStatus: 'COMPLETED' } },
      { $project: { _id: 0, attendance: { $filter: { input: '$attendance', as: 'a', cond: { $eq: ['$$a.rollNumber', rollNumber] } } } } },
      { $unwind: '$attendance' },
      {
        $group: {
          _id: null,
          classes: { $sum: 1 },
          present: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$attendance.finalDecision', '$attendance.status'] }, 'PRESENT'] }, 1, 0] } }
        }
      }
    ]);
    if (!rows.length || rows[0].classes === 0) return null;
    const { classes, present } = rows[0];
    return { classes, present, percentage: Math.round((present / classes) * 1000) / 10 };
  }

  /** `input` is a roll number (ID card or typed) or a phone code. `manual` is the faculty confirming a student by hand. */
  async processScan(sessionId: string, input: unknown, manual = false): Promise<any> {
    return withSessionLock(sessionId, () => this.recordScan(sessionId, input, manual));
  }

  private async recordScan(sessionId: string, input: unknown, manual: boolean): Promise<any> {
    const session = await AttendanceSession.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus !== 'ACTIVE') {
      const err: CustomError = new Error(`Cannot scan: session is already ${session.sessionStatus.toLowerCase()}.`);
      err.statusCode = 400;
      throw err;
    }

    // A phone code is checked here: it must be genuine, recent and unused, and the session must accept phones
    const { rollNumber, method, phoneRequired } = await readScanInput(input, session.scanMode, manual);

    // Block list: these roll numbers can never scan, whatever the session roster says
    try {
      await this.blockList.assertNotBlocked(sessionId, rollNumber);
    } catch (blockErr) {
      await markBlockedAttempt(AttendanceSession, sessionId, rollNumber, 'BLOCKLIST'); // faculty decides at session end
      throw blockErr;
    }

    const studentRecord = session.attendance.find(
      (r) => r.rollNumber.toUpperCase() === rollNumber.toUpperCase()
    );

    if (!studentRecord) {
      // Create unknown scanner movement log event, but do not throw 500. Return message
      const timestamp = new Date();
      ioEmitter.emitMovementUpdated(sessionId, {
        timestamp,
        rollNumber,
        studentName: 'Unknown Student',
        logMessage: `Unknown Barcode scanned: ${rollNumber}`
      });
      const err: CustomError = new Error('Student not found in this session roster.');
      err.statusCode = 404;
      throw err;
    }

    const timestamp = new Date();

    // Defaulters are blocked from scanning: nothing about their attendance record changes.
    const [settings, overall] = await Promise.all([
      this.settingsRepo.getSettings(),
      this.getSemesterAttendance(studentRecord.rollNumber, session.academicYear, session.semester)
    ]);
    if (overall && overall.classes >= settings.minClassesForDefaulter && overall.percentage < settings.attendanceThreshold) {
      ioEmitter.emitMovementUpdated(sessionId, {
        timestamp,
        rollNumber: studentRecord.rollNumber,
        studentName: studentRecord.studentName,
        logMessage: `BLOCKED - Defaulter (${overall.percentage}% attendance, below ${settings.attendanceThreshold}%)`
      });
      const err: CustomError = new Error(`Defaulter: Attendance less than ${settings.attendanceThreshold}%, Consult faculty`);
      err.statusCode = 403;
      err.reason = 'DEFAULTER';
      await markBlockedAttempt(AttendanceSession, sessionId, studentRecord.rollNumber, 'DEFAULTER'); // faculty decides at session end
      err.details = {
        rollNumber: studentRecord.rollNumber,
        studentName: studentRecord.studentName,
        percentage: overall.percentage,
        threshold: settings.attendanceThreshold
      };
      throw err;
    }

    // A phone-only session does not take a card unless the faculty confirms the student by hand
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
      // Transition: ABSENT -> PRESENT (first scan = IN)
      newStatus = 'PRESENT';
      studentRecord.status = 'PRESENT';
      studentRecord.scans.push({ action: 'IN', timestamp, method });
      logMessage = 'Entered class';
    } else if (oldStatus === 'PRESENT') {
      // Transition: PRESENT -> AWAY (OUT scan)
      newStatus = 'AWAY';
      studentRecord.status = 'AWAY';
      studentRecord.scans.push({ action: 'OUT', timestamp, method });
      logMessage = 'Left class';
    } else if (oldStatus === 'AWAY') {
      // Transition: AWAY -> PRESENT (IN scan)
      newStatus = 'PRESENT';
      studentRecord.status = 'PRESENT';
      studentRecord.scans.push({ action: 'IN', timestamp, method });

      // Calculate away duration
      const scansCount = studentRecord.scans.length;
      if (scansCount >= 2) {
        const outScan = studentRecord.scans[scansCount - 2]; // The OUT scan right before this IN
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

    // Compute updated stats
    const stats = this.calculateStats(session);

    // Broadcast Socket.IO updates to room
    ioEmitter.emitStudentScanned(sessionId, {
      studentId: studentRecord.studentId.toString(),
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
      await reopenSession(AttendanceSession, sessionId);
      ioEmitter.emitSessionReopened(sessionId);
    });
  }

  finalizeSession(sessionId: string, reviewDecisions: unknown): Promise<IAttendanceSession> {
    const decisions = readReviewDecisions(reviewDecisions);
    return withSessionLock(sessionId, () => this.completeSession(sessionId, decisions));
  }

  private async startReview(sessionId: string): Promise<any> {
    const session = await this.attendanceRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus === 'COMPLETED') {
      const err: CustomError = new Error('Session is already completed and locked.');
      err.statusCode = 400;
      throw err;
    }

    // Students the faculty must decide on: still AWAY, or refused at the scanner (defaulter / block list)
    const reviewStudents = buildReviewList(session.attendance as any);

    if (reviewStudents.length > 0) {
      const justEnding = session.sessionStatus === 'ACTIVE';
      session.sessionStatus = 'ENDING';
      await session.save();

      // Emit sessionEnding state to clients
      if (justEnding) ioEmitter.emitSessionEnding(sessionId);

      return {
        needsReview: true,
        awayStudents: reviewStudents // (name kept for compatibility; each entry has a `reason`)
      };
    }

    // Nobody to review - close immediately
    return this.completeSession(sessionId, []);
  }

  private async completeSession(
    sessionId: string,
    reviewDecisions: { rollNumber: string; finalDecision: 'PRESENT' | 'ABSENT' }[]
  ): Promise<IAttendanceSession> {
    const session = await this.attendanceRepo.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (session.sessionStatus === 'COMPLETED') {
      const err: CustomError = new Error('Session is already completed.');
      err.statusCode = 400;
      throw err;
    }

    // Process review decisions and finalize all decisions
    session.attendance.forEach((record) => {
      const decision = reviewDecisions.find(
        (d) => d.rollNumber.toUpperCase() === record.rollNumber.toUpperCase()
      );

      if (decision) {
        record.finalDecision = decision.finalDecision;
        record.status = decision.finalDecision; // Force state sync
      } else {
        // Fallback standard final decisions
        if (record.status === 'PRESENT') {
          record.finalDecision = 'PRESENT';
        } else if (record.status === 'ABSENT') {
          record.finalDecision = 'ABSENT';
        } else if (record.status === 'AWAY') {
          // Default Away to ABSENT if no explicit choice made in review
          record.finalDecision = 'ABSENT';
          record.status = 'ABSENT';
        }
      }
    });

    session.sessionStatus = 'COMPLETED';
    session.endTime = new Date();

    await session.save();

    // Broadcast sessionCompletion
    ioEmitter.emitSessionCompleted(sessionId, session);

    return session;
  }

  private calculateStats(session: IAttendanceSession) {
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

  async getSessions(filters: any, user: { userId: string; role: string }): Promise<any[]> {
    const query: any = {};
    const { academicYear, year, semester, section, date, faculty, subject } = textParams(filters);

    if (academicYear) query.academicYear = academicYear;
    if (year) query.year = Number(year);
    if (semester) query.semester = Number(semester);
    if (section) query.section = section.toUpperCase();
    if (date) {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);
      query.sessionDate = { $gte: startOfDay, $lte: endOfDay };
    }
    if (subject) query.subjectId = new Types.ObjectId(subject);
    // Classes whose list includes a roll number (or part of one)
    const roll = textParams(filters).roll?.trim().toUpperCase();
    if (roll) query['attendance.rollNumber'] = new RegExp(escapeRegex(roll));

    // Faculty can only query their own
    if (user.role === 'ADMIN') {
      if (faculty) query.facultyId = new Types.ObjectId(faculty);
    } else {
      query.facultyId = new Types.ObjectId(user.userId);
    }

    const { status, since, limit } = readListOptions(filters);
    if (status) query.sessionStatus = status;
    if (since) query.startTime = { $gte: since };

    const aggregatePipeline: any[] = [];

    // Pick the newest sessions first, so the lookups below only run for rows that are returned
    aggregatePipeline.push({ $match: query }, { $sort: { startTime: -1 } }, { $limit: limit });

    // Look up faculty info
    aggregatePipeline.push({
      $lookup: {
        from: 'users',
        localField: 'facultyId',
        foreignField: '_id',
        as: 'facultyInfo'
      }
    });
    aggregatePipeline.push({
      $unwind: { path: '$facultyInfo', preserveNullAndEmptyArrays: true }
    });

    // Look up subject info
    aggregatePipeline.push({
      $lookup: {
        from: 'subjects',
        localField: 'subjectId',
        foreignField: '_id',
        as: 'subjectInfo'
      }
    });
    aggregatePipeline.push({
      $unwind: { path: '$subjectInfo', preserveNullAndEmptyArrays: true }
    });

    // Look up laboratory info
    aggregatePipeline.push({
      $lookup: {
        from: 'laboratories',
        localField: 'laboratoryId',
        foreignField: '_id',
        as: 'laboratoryInfo'
      }
    });
    aggregatePipeline.push({
      $unwind: { path: '$laboratoryInfo', preserveNullAndEmptyArrays: true }
    });

    // Project stage to include necessary summary fields and calculate presentCount
    aggregatePipeline.push({
      $project: {
        sessionCode: 1,
        sessionType: 1,
        venue: 1,
        startTime: 1,
        endTime: 1,
        academicYear: 1,
        year: 1,
        semester: 1,
        section: 1,
        sessionDate: 1,
        totalStudents: 1,
        sessionStatus: 1,
        facultyId: {
          _id: '$facultyInfo._id',
          employeeId: '$facultyInfo.employeeId',
          firstName: '$facultyInfo.firstName',
          lastName: '$facultyInfo.lastName',
          fullName: '$facultyInfo.fullName',
          department: '$facultyInfo.department'
        },
        subjectId: '$subjectInfo',
        laboratoryId: '$laboratoryInfo',
        presentCount: {
          $size: {
            $filter: {
              input: { $ifNull: ["$attendance", []] },
              as: "att",
              cond: { $eq: ["$$att.status", "PRESENT"] }
            }
          }
        }
      }
    });

    // Add attendancePercentage virtual field for sorting/returning
    aggregatePipeline.push({
      $addFields: {
        attendancePercentage: {
          $cond: {
            if: { $gt: ["$totalStudents", 0] },
            then: { $multiply: [ { $divide: ["$presentCount", "$totalStudents"] }, 100 ] },
            else: 0
          }
        }
      }
    });

    return AttendanceSession.aggregate(aggregatePipeline);
  }

  async getSessionDetails(sessionId: string, user: { userId: string; role: string }) {
    const session = await AttendanceSession.findById(sessionId)
      .populate('facultyId', 'employeeId firstName lastName fullName department')
      .populate('subjectId')
      .populate('laboratoryId');

    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    // Role verification
    if (user.role !== 'ADMIN' && session.facultyId._id.toString() !== user.userId) {
      const err: CustomError = new Error('Forbidden. Access restricted to session owner.');
      err.statusCode = 403;
      throw err;
    }

    return session;
  }

  updateStudentAttendance(
    sessionId: string,
    studentId: string,
    newStatus: 'PRESENT' | 'ABSENT',
    reason: string,
    userId: string,
    userRole: string
  ) {
    return withSessionLock(sessionId, () => this.applyEdit(sessionId, studentId, newStatus, reason, userId, userRole));
  }

  private async applyEdit(
    sessionId: string,
    studentId: string,
    newStatus: 'PRESENT' | 'ABSENT',
    reason: string,
    userId: string,
    userRole: string
  ) {
    const session = await AttendanceSession.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    if (newStatus !== 'PRESENT' && newStatus !== 'ABSENT') {
      throw badRequest('Status must be PRESENT or ABSENT.');
    }

    // Role check
    if (userRole !== 'ADMIN' && session.facultyId.toString() !== userId) {
      const err: CustomError = new Error('Forbidden. Access restricted to session owner.');
      err.statusCode = 403;
      throw err;
    }

    if (session.sessionStatus !== 'COMPLETED') {
      throw badRequest('Cannot edit a session that is still open. End the session first.');
    }

    const record = session.attendance.find((r) => r.studentId.toString() === studentId);
    if (!record) {
      const err: CustomError = new Error('Student not found in this session roster.');
      err.statusCode = 404;
      throw err;
    }

    const previousStatus = record.status === 'AWAY' ? 'PRESENT' : record.status;
    
    // If status didn't change, return
    if (previousStatus === newStatus && record.status !== 'AWAY') {
      return session;
    }

    // Update status and finalDecision
    record.status = newStatus;
    record.finalDecision = newStatus;

    // Push to editHistory
    session.editHistory.push({
      studentId: studentId as any,
      previousStatus: previousStatus as any,
      newStatus: newStatus as any,
      reason,
      editedBy: userId as any,
      editedAt: new Date()
    });

    session.editedBy = userId as any;
    session.editedAt = new Date();

    // Recalculate totals and save
    await session.save();
    return session;
  }

  deleteSession(sessionId: string, userId: string, userRole: string) {
    return withSessionLock(sessionId, () => this.removeSession(sessionId, userId, userRole));
  }

  private async removeSession(sessionId: string, userId: string, userRole: string) {
    const session = await AttendanceSession.findById(sessionId);
    if (!session) {
      const err: CustomError = new Error('Attendance session not found.');
      err.statusCode = 404;
      throw err;
    }

    // Role check
    if (userRole !== 'ADMIN' && session.facultyId.toString() !== userId) {
      const err: CustomError = new Error('Forbidden. Access restricted to session owner.');
      err.statusCode = 403;
      throw err;
    }

    // Hard Delete
    await AttendanceSession.findByIdAndDelete(sessionId);
    ioEmitter.emitSessionDeleted(sessionId);
    return { success: true, message: 'Attendance session permanently deleted.' };
  }

  /**
   * Closes sessions left open an hour past the class (including ones stuck in review).
   * Undecided students become ABSENT; faculty can correct this later in View Attendance.
   */
  async checkAndAutoEndSessions(): Promise<void> {
    try {
      const openSessions = await AttendanceSession.find({
        sessionStatus: { $in: ['ACTIVE', 'ENDING'] },
        sessionType: 'REGULAR'
      }).populate('timetableId');

      const now = new Date();

      for (const session of openSessions) {
        if (now < getAutoEndTime(session.startTime, session.timetableId as any)) continue;

        console.log(`[Auto-End] Session ${session.sessionCode} is overdue. Auto-finalizing...`);
        try {
          await this.finalizeSession(session._id.toString(), []);
        } catch (err) {
          console.error(`[Auto-End] Could not close ${session.sessionCode}:`, err);
        }
      }
    } catch (err) {
      console.error('Error during auto-ending of sessions:', err);
    }
  }
}
