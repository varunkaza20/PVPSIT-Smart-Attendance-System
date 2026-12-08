import { CustomError } from '../middlewares/errorMiddleware';

export const badRequest = (message: string, statusCode = 400): CustomError => {
  const err: CustomError = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/** A scanned or typed roll number: trimmed and in capitals. */
export const readRollNumber = (value: unknown): string => {
  const roll = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!roll || roll.length > 40) throw badRequest('A roll number is required.');
  return roll;
};

export const readText = (value: unknown, name: string): string => {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!text) throw badRequest(`${name} is required.`);
  return text;
};

export const readNumber = (value: unknown, name: string, min: number, max: number): number => {
  const n = value === '' || value === null || typeof value === 'boolean' ? NaN : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return n;
};

export const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Query strings can arrive as arrays or objects (?a=1&a=2); filters only ever want plain text. */
export const textParams = (query: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(query || {}).filter(([, v]) => typeof v === 'string' && v !== '')) as Record<string, string>;
