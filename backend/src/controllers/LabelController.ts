import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';
import { LabelService } from '../services/LabelService';

export class LabelController {
  private service = new LabelService();

  private handle = (action: (req: AuthenticatedRequest) => Promise<unknown>) =>
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        return res.status(200).json({ success: true, data: await action(req) });
      } catch (error) {
        next(error);
      }
    };

  list = this.handle(() => this.service.list());
  lookup = this.handle((req) => this.service.forRollNumbers(req.body.rollNumbers));
  assign = this.handle((req) => this.service.assign(req.body.rollNumbers, req.body.label));
  unassign = this.handle((req) => this.service.unassign(req.body.rollNumbers, req.body.label));
  rename = this.handle((req) => this.service.rename(req.body.from, req.body.to));
  remove = this.handle((req) => this.service.remove(req.body.label));
}
