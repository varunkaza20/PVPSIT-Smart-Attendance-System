import { SettingsRepository } from '../repositories/SettingsRepository';
import { ISettings } from '../models/Settings';
import { CustomError } from '../middlewares/errorMiddleware';

/** The term fields are deliberately absent: they only change through TermService. */
const EDITABLE = [
  'collegeName',
  'collegeShortName',
  'attendanceThreshold',
  'timezone',
  'sessionTimeout',
  'enableScannerSound',
  'minClassesForDefaulter'
] as const;

export class SettingsService {
  private settingsRepo = new SettingsRepository();

  async getSettings(): Promise<ISettings> {
    return this.settingsRepo.getSettings();
  }

  async updateSettings(input: Record<string, unknown>): Promise<ISettings> {
    const data: Record<string, unknown> = {};
    for (const key of EDITABLE) {
      if (input?.[key] !== undefined) data[key] = input[key];
    }
    if (data.minClassesForDefaulter !== undefined) {
      const n = Number(data.minClassesForDefaulter);
      if (!Number.isInteger(n) || n < 0 || n > 100) {
        const err: CustomError = new Error('Minimum classes must be a whole number from 0 to 100.');
        err.statusCode = 400;
        throw err;
      }
      data.minClassesForDefaulter = n;
    }
    return this.settingsRepo.updateSettings(data as Partial<ISettings>);
  }
}
