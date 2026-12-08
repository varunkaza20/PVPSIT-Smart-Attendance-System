import { Router } from 'express';
import { LabelController } from '../controllers/LabelController';
import { authenticateJWT, authorizeFaculty } from '../middlewares/authMiddleware';
import { validateFields } from '../middlewares/validationMiddleware';

// Read-only. Creating and assigning labels is under /api/admin/labels.
const router = Router();
const controller = new LabelController();

router.use(authenticateJWT);
router.use(authorizeFaculty);

router.get('/', controller.list);
router.post('/lookup', validateFields(['rollNumbers']), controller.lookup);

export default router;
