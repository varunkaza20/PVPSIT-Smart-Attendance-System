import { Router } from 'express';
import { AttendanceController } from '../controllers/AttendanceController';
import { authenticateJWT, authorizeFaculty } from '../middlewares/authMiddleware';
import { validateFields } from '../middlewares/validationMiddleware';

const router = Router();
const controller = new AttendanceController();

router.use(authenticateJWT);

// Start regular session (Faculty only)
router.post('/start', authorizeFaculty, validateFields(['year', 'semester', 'section', 'timetableId']), controller.startSession);

// Get active session
router.get('/active', controller.getActiveSession);

// Scan student roll number
router.post('/scan', validateFields(['sessionId', 'rollNumber']), controller.processScan);

// Change which scans the running session accepts (ID card, phone or both)
router.post('/scan-mode', authorizeFaculty, validateFields(['sessionId', 'scanMode']), controller.setScanMode);

// End regular session (Faculty only)
router.post('/end', authorizeFaculty, validateFields(['sessionId']), controller.endSession);

// Cancel the end-of-session review and resume scanning
router.post('/reopen', authorizeFaculty, validateFields(['sessionId']), controller.reopen);

// Finalize regular session (Faculty only)
router.post('/finalize', authorizeFaculty, validateFields(['sessionId']), controller.finalizeSession);

// Get sessions matching filters
router.get('/sessions', controller.getSessions);

// Get session details
router.get('/sessions/:sessionId', controller.getSessionDetails);

// Edit student attendance status
router.patch('/sessions/:sessionId/student/:studentId', controller.updateStudentAttendance);

// Delete session
router.delete('/sessions/:sessionId', controller.deleteSession);

export default router;
