import { Response, NextFunction } from 'express';
import { WorkshopService } from '../services/WorkshopService';
import { AuthenticatedRequest } from '../types';
import { badRequest } from '../utils/input';

const service = new WorkshopService();

const user = (req: AuthenticatedRequest) => {
  if (!req.user) throw badRequest('Unauthorized.', 401);
  return req.user as { userId: string; role: string };
};

const wrap = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) => async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

export const WorkshopController = {
  create: wrap(async (req, res) => {
    const w = await service.create(user(req), req.body);
    res.status(201).json({ success: true, data: w });
  }),
  list: wrap(async (req, res) => {
    res.json({ success: true, data: await service.list(user(req)) });
  }),
  details: wrap(async (req, res) => {
    res.json({ success: true, data: await service.details(String(req.params.id), user(req)) });
  }),
  update: wrap(async (req, res) => {
    res.json({ success: true, data: await service.update(String(req.params.id), user(req), req.body) });
  }),
  addStudents: wrap(async (req, res) => {
    res.json({ success: true, data: await service.addStudents(String(req.params.id), user(req), req.body?.students) });
  }),
  startDay: wrap(async (req, res) => {
    res.status(201).json({ success: true, data: await service.startDay(String(req.params.id), user(req), req.body ?? {}) });
  }),
  remove: wrap(async (req, res) => {
    await service.remove(String(req.params.id), user(req));
    res.json({ success: true });
  })
};
