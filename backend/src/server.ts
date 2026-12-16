import express from 'express';
import { createServer } from 'http';
import { createServer as createSecureServer } from 'https';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import path from 'path';

// Load environment variables
dotenv.config();

import { connectDB } from './config/db';
import { assertSecurityConfig, corsOrigin, getJwtSecret } from './config/env';
import { initSocket } from './socket/socket';
import { errorHandler, notFoundHandler } from './middlewares/errorMiddleware';

// Routes
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import attendanceRoutes from './routes/attendance';
import customAttendanceRoutes from './routes/customAttendance';
import workshopRoutes from './routes/workshops';
import reportRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import labelRoutes from './routes/labels';
import facultyRoutes from './routes/faculty';
import studentRoutes from './routes/student';
import { phoneQr } from './services/PhoneQrService';
import { SettingsRepository } from './repositories/SettingsRepository';

// Controllers (for explicit export path mapping)
import { ReportController } from './controllers/ReportController';
import { authenticateJWT } from './middlewares/authMiddleware';
import { AttendanceService } from './services/AttendanceService';
import { TermService } from './services/TermService';
import { backfillSessionCodes } from './services/sessionCodes';
import { backfillCourseTypes } from './services/courseTypes';

const app = express();
// Phones can only create their keys on a secure (https) page. Set both files in backend/.env to serve https.
const keyFile = process.env.HTTPS_KEY_FILE;
const certFile = process.env.HTTPS_CERT_FILE;
const useHttps = !!(keyFile && certFile);
const httpServer = useHttps
  ? createSecureServer({ key: fs.readFileSync(keyFile as string), cert: fs.readFileSync(certFile as string) }, app)
  : createServer(app);
const PORT = process.env.PORT || 5000;

// Fail fast on missing/weak secrets before anything starts
assertSecurityConfig();

// Connect to MongoDB, then finish any term change that a restart interrupted
connectDB()
  .then(() => backfillCourseTypes().catch((err) => console.error('[subjects] Could not set course types:', err)))
  .then(() => backfillSessionCodes().catch((err) => console.error('[sessions] Could not rename older session IDs:', err)))
  .then(() => new TermService().recover())
  .catch((err) => console.error('[term] Could not finish an interrupted term change:', err));

// Middlewares
// The college network serves the app over plain http. Helmet's "upgrade-insecure-requests" would make
// browsers on other computers ask for the scripts over https and show a blank page.
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
app.use(cors({
  origin: corsOrigin(), // set CORS_ORIGINS in .env to restrict; open only in development
  credentials: true
}));
// Export endpoints receive chart images (base64), so they need a larger body limit than the default.
// This parser must come BEFORE the global one; once a body is parsed the global parser skips it.
app.use(['/api/export', '/api/reports/export'], express.json({ limit: '25mb' }));
// A training / FDP list or a custom roster of several hundred people is far over the 100 KB default
app.use(['/api/admin/students/import-raw', '/api/custom-attendance', '/api/labels', '/api/admin/labels', '/api/admin/blocklist'], express.json({ limit: '2mb' }));
app.use(express.json());

// Rate limits. A whole college can share one network address, so signed-in staff are counted
// individually: a class scanning cards must never be locked out by other people's traffic.
const userOf = (authorization?: string): string | null => {
  if (!authorization?.startsWith('Bearer ')) return null;
  try {
    return (jwt.verify(authorization.slice(7), getJwtSecret()) as { userId: string }).userId;
  } catch {
    return null;
  }
};
const tooMany = (message: string) => ({ success: false, message });
app.use('/api/', rateLimit({
  windowMs: 15 * 60 * 1000,
  skip: (req) => req.path.startsWith('/student/'), // students' phones have limits of their own
  max: (req) => (userOf(req.headers.authorization) ? 5000 : 1000),
  keyGenerator: (req) => userOf(req.headers.authorization) || req.ip || 'unknown',
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Too many requests, please try again in a few minutes.')
}));
// Password guessing: only failed sign-ins count, per account and address
app.use('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.employeeId ?? req.body?.identifier ?? '').trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Too many wrong passwords. Please wait 15 minutes and try again.')
}));

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/custom-attendance', customAttendanceRoutes);
app.use('/api/workshops', workshopRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/faculty', facultyRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/labels', labelRoutes);

// Spec requirement: Map direct /api/export/excel and /api/export/pdf
const reportController = new ReportController();
app.post('/api/export/excel', authenticateJWT, reportController.exportExcel);
app.post('/api/export/pdf', authenticateJWT, reportController.exportPdf);

// Static assets route if serving compiled frontend
app.use(express.static(path.join(__dirname, '../../frontend/dist')));

// Fallback to React app router in production
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '../../frontend/dist/index.html'));
});

// 404 Route handler
app.use(notFoundHandler);

// Centralized error handling middleware
app.use(errorHandler);

// Initialize WebSockets
initSocket(httpServer);

// Start listening
httpServer.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`PVPSIT Smart Attendance System Backend Running`);
  console.log(`Port: ${PORT}${useHttps ? ' (https)' : ''}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`===============================================`);
});

// One request's unexpected failure must not stop the server for everyone in class
process.on('unhandledRejection', (reason) => console.error('[unhandled]', reason));

// Phone codes: the stamp changes on a timer, so a screenshot stops working after a while
new SettingsRepository().getSettings()
  .then((settings) => phoneQr.start(settings.qrStampMinutes))
  .catch(() => phoneQr.start());

// Start background auto-end checker (runs every 30 seconds)
const attendanceService = new AttendanceService();
setInterval(() => {
  attendanceService.checkAndAutoEndSessions();
}, 30 * 1000);

export { app, httpServer };
