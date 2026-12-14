import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { StudentDeviceService } from '../services/StudentDeviceService';

/** Pages and requests used from a student's own phone. Students do not sign in: a phone proves itself with its key. */
const router = Router();
const devices = new StudentDeviceService();

// A whole class may sit behind one network address, so these limits are generous
const limit = (max: number, message: string) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message } });

router.post('/register', limit(300, 'Too many registration attempts. Please wait a few minutes.'), async (req, res, next) => {
  try {
    const result = await devices.register(req.body?.rollNumber, req.body?.publicKey);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/status', limit(900, 'Too many requests. Please wait a few minutes.'), async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: { status: await devices.statusOf(req.query.keyId) } });
  } catch (error) {
    next(error);
  }
});

export default router;
