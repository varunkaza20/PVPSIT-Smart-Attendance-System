import { Router, Response, NextFunction } from 'express';
import { authenticateJWT, authorizeFaculty } from '../middlewares/authMiddleware';
import { TimetableRepository } from '../repositories/TimetableRepository';
import { AuthenticatedRequest } from '../types';
import { TermService } from '../services/TermService';
import { StudentDeviceService } from '../services/StudentDeviceService';
import { Student } from '../models/Student';
import { badRequest } from '../utils/input';

const router = Router();
const timetableRepo = new TimetableRepository();
const termService = new TermService();
const devices = new StudentDeviceService();

router.use(authenticateJWT);
router.use(authorizeFaculty);

// GET /api/faculty/timetable/today
router.get('/timetable/today', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const facultyId = req.user?.userId;
    if (!facultyId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    // Get current day of week: Sunday = 0, Monday = 1, ..., Saturday = 6
    // If it's Sunday, we can fallback to 1 (Monday) for easier testing, but standard is checking actual day
    let dayOfWeek = new Date().getDay();
    if (dayOfWeek === 0) {
      dayOfWeek = 1; // fallback to Monday for Sunday development testing
    }

    const schedule = await timetableRepo.findByFacultyAndDay(facultyId, dayOfWeek, await termService.getCurrentTerm());
    return res.status(200).json({
      success: true,
      data: schedule
    });
  } catch (error) {
    next(error);
  }
});

// The students of one year and section, for choosing who an event is for
router.get('/class-roster', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const year = Number(req.query.year);
    const section = typeof req.query.section === 'string' ? req.query.section.trim().toUpperCase() : '';
    if (!Number.isInteger(year) || year < 1 || year > 4 || !/^[A-Z0-9]{1,6}$/.test(section)) {
      throw badRequest('Choose a year and a section.');
    }
    const students = await Student.find({ year, section, isActive: true })
      .select('rollNumber fullName -_id')
      .sort({ rollNumber: 1 })
      .limit(500)
      .lean();
    res.status(200).json({ success: true, data: students.map((s) => ({ rollNumber: s.rollNumber, studentName: s.fullName })) });
  } catch (error) {
    next(error);
  }
});

// Students' phones: requests waiting for approval, and approved phones
router.get('/devices', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.status(200).json({ success: true, data: await devices.list({ status: req.query.status, q: req.query.q }) });
  } catch (error) {
    next(error);
  }
});

router.get('/devices/count', async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.status(200).json({ success: true, data: { pending: await devices.pendingCount() } });
  } catch (error) {
    next(error);
  }
});

router.post('/devices/approve-all', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const count = await devices.approveMany(req.body?.ids, { userId: req.user!.userId, fullName: req.user!.fullName });
    res.status(200).json({ success: true, data: { count } });
  } catch (error) {
    next(error);
  }
});

router.post('/devices/reject-all', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.status(200).json({ success: true, data: { count: await devices.rejectMany(req.body?.ids) } });
  } catch (error) {
    next(error);
  }
});

router.post('/devices/:id/approve', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const device = await devices.approve(req.params.id, { userId: req.user!.userId, fullName: req.user!.fullName });
    res.status(200).json({ success: true, message: `Phone approved for ${device.rollNumber}.` });
  } catch (error) {
    next(error);
  }
});

// Rejects a request, or resets an approved phone so the student can register a new one
router.delete('/devices/:id', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const device = await devices.remove(req.params.id);
    res.status(200).json({ success: true, message: `Phone removed for ${device.rollNumber}.` });
  } catch (error) {
    next(error);
  }
});

export default router;
