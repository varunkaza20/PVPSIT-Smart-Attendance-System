import { MIN_PASSWORD_LENGTH } from '../config/env';
import { Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import XLSX from 'xlsx';
import { User } from '../models/User';
import { Subject } from '../models/Subject';
import { Laboratory } from '../models/Laboratory';
import { Timetable } from '../models/Timetable';
import { badRequest, escapeRegex, readText } from '../utils/input';
import { readFacultyDetails, readSubject, readLaboratory } from '../services/adminRules';
import { readTimetableSlot } from '../services/timetableRules';
import { closeOpenSessions } from '../services/closeOpenSessions';
import { syncStudentNames } from '../services/studentSync';
import { readFirstSheet } from '../utils/spreadsheet';
import { TermService } from '../services/TermService';
import { withLock } from '../utils/keyedLock';
import { UserRepository } from '../repositories/UserRepository';
import { StudentRepository } from '../repositories/StudentRepository';
import { SubjectRepository } from '../repositories/SubjectRepository';
import { LaboratoryRepository } from '../repositories/LaboratoryRepository';
import { TimetableRepository } from '../repositories/TimetableRepository';
import { AuthenticatedRequest } from '../types';
import { CustomError } from '../middlewares/errorMiddleware';
import { ioEmitter } from '../socket/socket';
import { LabelService } from '../services/LabelService';
import { StudentImportService } from '../services/StudentImportService';

export class AdminController {
  private userRepo = new UserRepository();
  private studentRepo = new StudentRepository();
  private studentImport = new StudentImportService();
  private subjectRepo = new SubjectRepository();
  private labRepo = new LaboratoryRepository();
  private timetableRepo = new TimetableRepository();

  // --- FACULTY MANAGEMENT ---
  getFaculty = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const users = await this.userRepo.findAll();
      const filtered = users.filter(u => (u.role === 'FACULTY' || u.role === 'ADMIN') && u.isActive);
      return res.status(200).json({ success: true, data: filtered });
    } catch (error) {
      next(error);
    }
  };

  createFaculty = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { password } = req.body;
      const details = readFacultyDetails(req.body, false);
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        throw badRequest(`Password is required and must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      }

      const existing = await User.findOne({ employeeId: details.employeeId });
      if (existing?.isActive) throw badRequest('User with this Employee ID already exists.');

      const emailOwner = await User.findOne({ email: new RegExp(`^${escapeRegex(details.email!)}$`, 'i') });
      if (emailOwner && String(emailOwner._id) !== String(existing?._id || '')) {
        throw badRequest(
          emailOwner.isActive
            ? 'Another user already has this email.'
            : `This email belongs to a removed account. Add it with Employee ID ${emailOwner.employeeId} to restore it.`,
          409
        );
      }

      // Adding a removed Employee ID again restores that account, so its past sessions stay linked
      const user = existing || new User();
      user.set({
        ...details,
        phone: details.phone,
        password: await bcrypt.hash(password, 10),
        role: details.role || 'FACULTY',
        isActive: true
      });
      await user.save();
      if (existing) ioEmitter.emitTimetableUpdated();

      const { password: _hash, ...data } = user.toObject();
      return res.status(201).json({
        success: true,
        message: existing
          ? 'The removed account has been restored with these details.'
          : `${data.role === 'ADMIN' ? 'Administrator' : 'Faculty'} created successfully.`,
        data
      });
    } catch (error) {
      next(error);
    }
  };

  updateFaculty = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const changes: any = readFacultyDetails(req.body, true);
      const { password } = req.body;
      if (password) {
        if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
          throw badRequest(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
        }
        changes.password = await bcrypt.hash(password, 10);
      }

      const user = await User.findById(id);
      if (!user || !user.isActive) throw badRequest('Faculty not found.', 404);
      const roleChanged = changes.role !== undefined && changes.role !== user.role;
      if (roleChanged && id === req.user?.userId) {
        throw badRequest('You cannot change your own role.');
      }

      user.set(changes);
      await user.save(); // also rebuilds the full name
      if (roleChanged) ioEmitter.disconnectUser(id);
      ioEmitter.emitTimetableUpdated();

      const { password: _hash, ...data } = user.toObject();
      return res.status(200).json({
        success: true,
        message: 'Faculty updated successfully.',
        data
      });
    } catch (error) {
      next(error);
    }
  };

  deleteFaculty = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      if (id === req.user?.userId) {
        throw badRequest('You cannot deactivate your own administrator account.');
      }

      const deleted = await this.userRepo.softDelete(id);
      if (!deleted) throw badRequest('User not found.', 404);

      // Nobody else can run their open sessions, so close them (still editable in View Attendance)
      await closeOpenSessions(id);
      ioEmitter.disconnectUser(id);
      ioEmitter.emitTimetableUpdated();

      return res.status(200).json({
        success: true,
        message: 'User deactivated successfully.'
      });
    } catch (error) {
      next(error);
    }
  };

  // --- STUDENT MANAGEMENT ---
  getStudents = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { year, section } = req.query;
      const filter: any = { isActive: true };
      if (year) filter.year = Number(year);
      if (section) filter.section = String(section).toUpperCase();

      const students = await this.studentRepo.findAll(filter);
      return res.status(200).json({ success: true, data: students });
    } catch (error) {
      next(error);
    }
  };

  updateStudent = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // An edit saved in the middle of "Move to next semester" would be half overwritten
      await new TermService().assertNotChanging();
      const { id } = req.params;
      const changes: any = {};
      for (const key of ['firstName', 'lastName', 'section', 'department', 'regulation', 'year', 'semester']) {
        if (req.body[key] !== undefined) changes[key] = req.body[key];
      }
      if (changes.year !== undefined && ![2, 3, 4].includes(Number(changes.year))) {
        const err: CustomError = new Error('Year must be 2, 3 or 4.');
        err.statusCode = 400;
        throw err;
      }
      if (changes.semester !== undefined && ![1, 2].includes(Number(changes.semester))) {
        const err: CustomError = new Error('Semester must be 1 or 2.');
        err.statusCode = 400;
        throw err;
      }
      if (changes.section !== undefined) changes.section = readText(changes.section, 'Section').toUpperCase();
      if (changes.firstName !== undefined) changes.firstName = readText(changes.firstName, 'First name');
      if (changes.lastName !== undefined) changes.lastName = String(changes.lastName ?? '').trim();
      if (req.body.labels !== undefined) changes.labels = await new LabelService().resolveForStudent(req.body.labels);
      const existing = await this.studentRepo.findById(id);
      if (!existing) throw badRequest('Student not found.', 404);
      // Older imports stored the word "Name" as the surname of single-name students
      const placeholder = existing.lastName === 'Name' && !/\bName$/i.test(existing.fullName);
      if (placeholder && changes.lastName === 'Name') changes.lastName = '';
      const firstName = changes.firstName ?? existing.firstName;
      const lastName = changes.lastName ?? (placeholder ? '' : existing.lastName);
      const renamed =
        firstName !== existing.firstName || (changes.lastName !== undefined && changes.lastName !== (placeholder ? '' : existing.lastName));
      if (renamed) changes.fullName = `${firstName} ${lastName}`.trim();

      const updated = await this.studentRepo.update(id, changes);
      if (!updated) throw badRequest('Student not found.', 404);
      if (renamed) await syncStudentNames([{ rollNumber: existing.rollNumber, from: existing.fullName, to: changes.fullName }]);
      return res.status(200).json({
        success: true,
        message: 'Student updated successfully.',
        data: updated
      });
    } catch (error) {
      next(error);
    }
  };

  deleteStudent = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const deleted = await this.studentRepo.softDelete(id);
      if (!deleted) {
        const err: CustomError = new Error('Student not found.');
        err.statusCode = 404;
        throw err;
      }
      return res.status(200).json({
        success: true,
        message: 'Student deactivated successfully.'
      });
    } catch (error) {
      next(error);
    }
  };

  importStudents = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { year, department, regulation, admissionYear } = req.body;
      
      if (!req.file) {
        const err: CustomError = new Error('Please upload an Excel file.');
        err.statusCode = 400;
        throw err;
      }

      if (!year || !department || !regulation || !admissionYear) {
        const err: CustomError = new Error('Missing selection details (year, department, regulation, admissionYear).');
        err.statusCode = 400;
        throw err;
      }

      const sheet = readFirstSheet(req.file.buffer);
      const rows = XLSX.utils.sheet_to_json<any>(sheet);

      let skipped = 0;
      const skipReasons: string[] = [];
      const studentRecords: any[] = [];

      for (const row of rows) {
        const rollNumber = String(row['Roll_Number'] || row['Roll Number'] || row['rollNumber'] || row['RollNo'] || '').trim().toUpperCase();
        const studentName = String(row['Name'] || row['Student Name'] || row['studentName'] || '').trim();
        const section = String(row['Section'] || row['section'] || '').trim().toUpperCase();

        if (!rollNumber || !studentName || !section) {
          skipped++;
          skipReasons.push(`Row missing roll number, name or section.`);
          continue;
        }

        // Split name into first and last
        const nameParts = studentName.split(' ');
        const firstName = nameParts[0] || 'Student';
        const lastName = nameParts.slice(1).join(' ');

        studentRecords.push({
          rollNumber,
          firstName,
          lastName,
          fullName: studentName,
          section,
          year: Number(year),
          department,
          regulation,
          admissionYear: Number(admissionYear)
        });
      }

      const result = await this.studentImport.importStudents(studentRecords);

      return res.status(200).json({
        success: true,
        message: `Import process finished.`,
        data: {
          totalRecords: rows.length,
          imported: result.imported,
          skipped: skipped + result.skippedGraduated,
          reasons: [...result.notes, ...skipReasons.slice(0, 5)]
        }
      });
    } catch (error) {
      next(error);
    }
  };

  importRawStudents = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { studentRecords } = req.body;
      if (!Array.isArray(studentRecords) || studentRecords.length === 0) {
        const err: CustomError = new Error('No valid student records provided.');
        err.statusCode = 400;
        throw err;
      }

      const result = await this.studentImport.importStudents(studentRecords, { keepExisting: true });

      return res.status(200).json({
        success: true,
        message: `Custom list containing ${result.imported} students processed successfully.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  };

  // --- SUBJECT MANAGEMENT ---
  getSubjects = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const subjects = await this.subjectRepo.findAll({ isActive: true });
      return res.status(200).json({ success: true, data: subjects });
    } catch (error) {
      next(error);
    }
  };

  createSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const details = readSubject(req.body, false);
      const existing = await this.subjectRepo.findByCode(details.subjectCode!);
      if (existing?.isActive) throw badRequest('Subject with this Code already exists.');

      // A removed code can be used again; its timetable and past sessions stay linked
      const subject = existing || new Subject();
      subject.set({ ...details, isLaboratory: Boolean(details.isLaboratory), courseType: details.courseType || 'CORE', isActive: true });
      await subject.save();
      ioEmitter.emitTimetableUpdated();

      return res.status(201).json({ success: true, message: 'Subject created.', data: subject });
    } catch (error) {
      next(error);
    }
  };

  updateSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const subject = await this.subjectRepo.findById(req.params.id);
      if (!subject) throw badRequest('Subject not found.', 404);
      subject.set(readSubject(req.body, true));
      await subject.save();
      ioEmitter.emitTimetableUpdated();
      return res.status(200).json({ success: true, message: 'Subject updated.', data: subject });
    } catch (error) {
      next(error);
    }
  };

  deleteSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const deleted = await this.subjectRepo.softDelete(id);
      if (!deleted) {
        const err: CustomError = new Error('Subject not found.');
        err.statusCode = 404;
        throw err;
      }
      ioEmitter.emitTimetableUpdated();
      return res.status(200).json({ success: true, message: 'Subject deactivated successfully.' });
    } catch (error) {
      next(error);
    }
  };

  // --- LABORATORY MANAGEMENT ---
  getLaboratories = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const labs = await this.labRepo.findAll({ isActive: true });
      return res.status(200).json({ success: true, data: labs });
    } catch (error) {
      next(error);
    }
  };

  createLaboratory = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const details = readLaboratory(req.body, false);
      const existing = await this.labRepo.findByCode(details.laboratoryCode!);
      if (existing?.isActive) throw badRequest('Laboratory with this Code already exists.');

      const lab = existing || new Laboratory();
      lab.set({ ...details, isActive: true });
      await lab.save();
      ioEmitter.emitTimetableUpdated();

      return res.status(201).json({ success: true, message: 'Laboratory created.', data: lab });
    } catch (error) {
      next(error);
    }
  };

  updateLaboratory = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const lab = await this.labRepo.findById(req.params.id);
      if (!lab) throw badRequest('Laboratory not found.', 404);
      lab.set(readLaboratory(req.body, true));
      await lab.save();
      ioEmitter.emitTimetableUpdated();
      return res.status(200).json({ success: true, message: 'Laboratory updated.', data: lab });
    } catch (error) {
      next(error);
    }
  };

  deleteLaboratory = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const deleted = await this.labRepo.softDelete(id);
      if (!deleted) {
        const err: CustomError = new Error('Laboratory not found.');
        err.statusCode = 404;
        throw err;
      }
      return res.status(200).json({ success: true, message: 'Laboratory deactivated successfully.' });
    } catch (error) {
      next(error);
    }
  };

  // --- TIMETABLE MANAGEMENT ---
  getTimetable = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const schedule = await this.timetableRepo.findAll({ isActive: true });
      return res.status(200).json({ success: true, data: schedule });
    } catch (error) {
      next(error);
    }
  };

  createTimetable = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // One at a time, so a double click cannot add the same class twice
      const timetable = await withLock('timetable', async () => this.timetableRepo.create((await readTimetableSlot(req.body)) as any));
      ioEmitter.emitTimetableUpdated();
      return res.status(201).json({ success: true, message: 'Timetable entry created.', data: timetable });
    } catch (error) {
      next(error);
    }
  };

  updateTimetable = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const updated = await withLock('timetable', async () => {
        const existing = await Timetable.findById(id).lean();
        if (!existing) throw badRequest('Timetable entry not found.', 404);
        return this.timetableRepo.update(id, (await readTimetableSlot(req.body, existing)) as any);
      });
      ioEmitter.emitTimetableUpdated();
      return res.status(200).json({ success: true, message: 'Timetable entry updated.', data: updated });
    } catch (error) {
      next(error);
    }
  };

  deleteTimetable = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const deleted = await this.timetableRepo.delete(id);
      if (!deleted) {
        const err: CustomError = new Error('Timetable entry not found.');
        err.statusCode = 404;
        throw err;
      }
      ioEmitter.emitTimetableUpdated();
      return res.status(200).json({ success: true, message: 'Timetable entry deleted.' });
    } catch (error) {
      next(error);
    }
  };
}
