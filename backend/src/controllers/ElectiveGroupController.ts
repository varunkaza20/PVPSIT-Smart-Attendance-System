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

  create = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const group = await this.service.create(req.body);
      ioEmitter.emitTimetableUpdated();
      res.status(201).json({ success: true, message: 'Group created.', data: group });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const group = await this.service.update(String(req.params.id), req.body);
      ioEmitter.emitTimetableUpdated();
      res.status(200).json({ success: true, message: 'Group saved.', data: group });
    } catch (error) {
      next(error);
    }
  };

  remove = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await this.service.remove(String(req.params.id));
      res.status(200).json({ success: true, message: 'Group deleted.' });
    } catch (error) {
      next(error);
    }
  };
}
