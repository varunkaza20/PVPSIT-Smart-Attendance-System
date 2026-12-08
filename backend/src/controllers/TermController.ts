import { Response, NextFunction } from 'express';
import { TermService } from '../services/TermService';
import { AuthenticatedRequest } from '../types';
import { ioEmitter } from '../socket/socket';

type Work = (req: AuthenticatedRequest) => Promise<unknown>;

/** Faculty screens that are already open reload today's classes for the new term. */
const thenRefreshSchedules = async <T>(change: Promise<T>): Promise<T> => {
  const result = await change;
  ioEmitter.emitTimetableUpdated();
  return result;
};

export class TermController {
  private termService = new TermService();

  private handle = (work: Work) => async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      return res.status(200).json({ success: true, data: await work(req) });
    } catch (error) {
      next(error);
    }
  };

  status = this.handle(() => this.termService.getStatus());
  previewSetup = this.handle((req) => this.termService.previewSetup(req.query.academicYear, req.query.semester));
  previewAdvance = this.handle(() => this.termService.previewAdvance());
  setup = this.handle((req) =>
    thenRefreshSchedules(this.termService.setup(req.body.academicYear, req.body.semester, req.user?.userId))
  );
  advance = this.handle((req) =>
    thenRefreshSchedules(this.termService.advance(req.body.expected, req.body.detained, req.user?.userId))
  );
  undo = this.handle((req) => thenRefreshSchedules(this.termService.undo(req.body.changeId)));
}
