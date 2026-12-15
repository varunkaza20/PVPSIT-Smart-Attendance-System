import { Router } from 'express';
import multer from 'multer';
import { AdminController } from '../controllers/AdminController';
import { BlockListController } from '../controllers/BlockListController';
import { LabelController } from '../controllers/LabelController';
import { ElectiveGroupController } from '../controllers/ElectiveGroupController';
import { TermController } from '../controllers/TermController';
import { authenticateJWT, authorizeAdmin } from '../middlewares/authMiddleware';
import { validateFields } from '../middlewares/validationMiddleware';

const router = Router();
const controller = new AdminController();
const blockList = new BlockListController();
const term = new TermController();
const electives = new ElectiveGroupController();
const labels = new LabelController();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Protect all routes under this admin router
router.use(authenticateJWT);
router.use(authorizeAdmin);

// Faculty Management
router.get('/faculty', controller.getFaculty);
router.post('/faculty', validateFields(['employeeId', 'firstName', 'lastName', 'email', 'password', 'department', 'designation']), controller.createFaculty);
router.put('/faculty/:id', controller.updateFaculty);
router.delete('/faculty/:id', controller.deleteFaculty);

// Student Management
router.get('/students', controller.getStudents);
router.put('/students/:id', controller.updateStudent);
router.delete('/students/:id', controller.deleteStudent);
router.post('/students/import', upload.single('file'), controller.importStudents);
router.post('/students/import-raw', validateFields(['studentRecords']), controller.importRawStudents);

// Student labels
router.post('/labels/assign', validateFields(['rollNumbers', 'label']), labels.assign);
router.post('/labels/unassign', validateFields(['rollNumbers', 'label']), labels.unassign);
router.put('/labels', validateFields(['from', 'to']), labels.rename);
router.delete('/labels', validateFields(['label']), labels.remove);

// Academic term (current year + semester, moving students forward)
router.get('/term', term.status);
router.get('/term/setup-preview', term.previewSetup);
router.get('/term/advance-preview', term.previewAdvance);
router.post('/term/setup', validateFields(['academicYear', 'semester']), term.setup);
router.post('/term/advance', validateFields(['expected', 'detained']), term.advance);
router.post('/term/undo', validateFields(['changeId']), term.undo);

// Block list (roll numbers that are not allowed to scan)
router.get('/blocklist', blockList.list);
router.post('/blocklist', validateFields(['rollNumbers']), blockList.add);
router.post('/blocklist/import', upload.single('file'), blockList.importExcel);
router.delete('/blocklist', blockList.removeAll);
router.delete('/blocklist/:id', blockList.remove);

// Subject Management
router.get('/subjects', controller.getSubjects);
router.post('/subjects', validateFields(['subjectCode', 'subjectName', 'shortName', 'year', 'semester', 'department', 'credits']), controller.createSubject);
router.put('/subjects/:id', controller.updateSubject);
router.delete('/subjects/:id', controller.deleteSubject);

// Laboratory Management
router.get('/laboratories', controller.getLaboratories);
router.post('/laboratories', validateFields(['laboratoryCode', 'laboratoryName', 'building', 'floor', 'capacity']), controller.createLaboratory);
router.put('/laboratories/:id', controller.updateLaboratory);
router.delete('/laboratories/:id', controller.deleteLaboratory);

// Elective groups (who chose which Professional / Open Elective)
router.get('/elective-groups', electives.list);
router.post('/elective-groups', electives.create);
router.put('/elective-groups/:id', electives.update);
router.delete('/elective-groups/:id', electives.remove);

// Timetable Management
router.get('/timetable', controller.getTimetable);
router.post('/timetable', validateFields(['academicYear', 'year', 'semester', 'section', 'facultyId', 'subjectId', 'dayOfWeek', 'startTime', 'endTime', 'duration']), controller.createTimetable);
router.put('/timetable/:id', controller.updateTimetable);
router.delete('/timetable/:id', controller.deleteTimetable);

export default router;
