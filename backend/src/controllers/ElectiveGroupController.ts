import { Response, NextFunction } from 'express';
import { ElectiveGroupService } from '../services/ElectiveGroupService';
import { AuthenticatedRequest } from '../types';
import { ioEmitter } from '../socket/socket';

export class ElectiveGroupController {
  private service = new ElectiveGroupService();

  list = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const num = (v: unknown) => (typeof v === 'string' && /^\d$/.test(v) ? Number(v) : undefined);
      const academicYear = typeof req.query.academicYear === 'string' && /^\d{4}-\d{4}$/.test(req.query.academicYear) ? req.query.academicYear : undefined;
      const data = await this.service.list({ year: num(req.query.year), semester: num(req.query.semester), academicYear });
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };

  getStudents = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.studentsOf(String(req.params.id));
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };

  setStudents = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.setStudents(String(req.params.id), req.body?.rollNumbers);
      ioEmitter.emitTimetableUpdated();
      res.status(200).json({ success: true, message: data.count ? 'Students linked.' : 'Students unlinked.', data });
    } catch (error) {
      next(error);
    }
  };
}
