import { Router } from 'express';
import { WorkshopController as c } from '../controllers/WorkshopController';
import { authenticateJWT, authorizeFaculty } from '../middlewares/authMiddleware';
import { validateFields } from '../middlewares/validationMiddleware';

const router = Router();
router.use(authenticateJWT, authorizeFaculty);

router.post('/', validateFields(['title', 'venue', 'startDate', 'endDate', 'studentRoster']), c.create);
router.get('/', c.list);
router.get('/:id', c.details);
router.put('/:id', c.update);
router.post('/:id/students', validateFields(['students']), c.addStudents);
router.post('/:id/days', c.startDay);
router.delete('/:id', c.remove);

export default router;
