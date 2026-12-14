import { Model } from 'mongoose';
import { badRequest, readRollNumber } from './input';
import { CustomError } from '../middlewares/errorMiddleware';
import { isPhoneCode, phoneQr } from '../services/PhoneQrService';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { ioEmitter } from '../socket/socket';

/** Which kinds of scan a session accepts. */
export type ScanMode = 'BOTH' | 'CARD' | 'PHONE';
export type ScanMethod = 'CARD' | 'PHONE' | 'MANUAL';
export const SCAN_MODES: ScanMode[] = ['BOTH', 'CARD', 'PHONE'];

export const isScanMode = (value: unknown): value is ScanMode => SCAN_MODES.includes(value as ScanMode);

/** The mode a new session starts with: the admin's default, or the faculty's choice unless the admin locked it. */
export const modeForNewSession = async (requested: unknown): Promise<ScanMode> => {
  const settings = await new SettingsRepository().getSettings();
  const fallback: ScanMode = isScanMode(settings.defaultScanMode) ? settings.defaultScanMode : 'BOTH';
  if (settings.lockScanMode || requested === undefined || requested === null || requested === '') return fallback;
  if (!isScanMode(requested)) throw badRequest('Choose ID card, phone or both.');
  return requested;
};

/** Changes the mode of a running session (the faculty can do this unless the admin locked it). */
export const changeScanMode = async (model: Model<any>, sessionId: string, requested: unknown): Promise<ScanMode> => {
  if (!isScanMode(requested)) throw badRequest('Choose ID card, phone or both.');
  const settings = await new SettingsRepository().getSettings();
  if (settings.lockScanMode) {
    const err: CustomError = new Error('The administrator has fixed the scan mode in Settings.');
    err.statusCode = 403;
    throw err;
  }
  const session = await model.findOneAndUpdate({ _id: sessionId, sessionStatus: 'ACTIVE' }, { scanMode: requested }, { new: true }).select('_id');
  if (!session) throw badRequest('This session is no longer active.');
  ioEmitter.emitScanModeChanged(sessionId, requested);
  return requested;
};

export interface ScanInput {
  rollNumber: string;
  method: ScanMethod;
  /** A card was scanned in a phone-only session and nobody has confirmed it by hand */
  phoneRequired: boolean;
}

/** Turns what the scanner sent (a roll number or a phone code) into a roll number, if the session accepts that kind. */
export const readScanInput = async (raw: unknown, mode: ScanMode | undefined, manual: boolean): Promise<ScanInput> => {
  const allowed: ScanMode = isScanMode(mode) ? mode : 'BOTH';
  if (isPhoneCode(raw)) {
    if (raw.length > 300) throw badRequest('Invalid code. Ask the student to reopen the page.');
    if (allowed === 'CARD') {
      const err = badRequest('This session accepts ID cards only. Phone codes are switched off.');
      (err as CustomError).reason = 'CARD_ONLY';
      throw err;
    }
    return { rollNumber: await phoneQr.verify(raw), method: 'PHONE', phoneRequired: false };
  }
  const rollNumber = readRollNumber(raw);
  if (allowed === 'PHONE') return { rollNumber, method: manual ? 'MANUAL' : 'CARD', phoneRequired: !manual };
  return { rollNumber, method: 'CARD', phoneRequired: false };
};

/** The refusal shown when a card is scanned in a phone-only session. The faculty can confirm by hand. */
export const phoneRequiredError = (rollNumber: string, studentName: string): CustomError => {
  const err: CustomError = new Error('This session needs the phone QR. Ask the student to show their phone, or confirm by hand.');
  err.statusCode = 403;
  err.reason = 'PHONE_REQUIRED';
  err.details = { rollNumber, studentName };
  return err;
};

