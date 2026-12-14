import { SettingsRepository } from '../repositories/SettingsRepository';
import { ISettings } from '../models/Settings';
import { badRequest, readNumber, readText } from '../utils/input';
import { isScanMode } from '../utils/scanMode';
import { phoneQr } from './PhoneQrService';

/** The term fields are deliberately absent: they only change through TermService. */
const EDITABLE = [
  'collegeName',
  'collegeShortName',
  'attendanceThreshold',
  'timezone',
  'sessionTimeout',
  'enableScannerSound',
  'minClassesForDefaulter',
  'defaultScanMode',
  'lockScanMode',
  'qrStampMinutes'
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
    const numbers = [
      ['minClassesForDefaulter', 'Minimum classes', 0, 100],
      ['attendanceThreshold', 'Attendance threshold', 0, 100],
      ['sessionTimeout', 'Session timeout', 1, 1440],
      ['qrStampMinutes', 'Phone code lifetime (minutes)', 1, 60]
    ] as const;
    for (const [key, name, min, max] of numbers) {
      if (data[key] !== undefined) data[key] = readNumber(data[key], name, min, max);
    }
    for (const [key, name] of [['collegeName', 'College name'], ['collegeShortName', 'College short name'], ['timezone', 'Timezone']] as const) {
      if (data[key] !== undefined) data[key] = readText(data[key], name);
    }
    if (data.defaultScanMode !== undefined && !isScanMode(data.defaultScanMode)) throw badRequest('Choose ID card, phone or both.');
    if (data.lockScanMode !== undefined) data.lockScanMode = data.lockScanMode === true;
    const saved = await this.settingsRepo.updateSettings(data as Partial<ISettings>);
    if (data.qrStampMinutes !== undefined) phoneQr.setMinutes(saved.qrStampMinutes);
    return saved;
  }
}
