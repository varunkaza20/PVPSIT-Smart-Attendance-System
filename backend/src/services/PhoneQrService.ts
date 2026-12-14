import crypto from 'crypto';
import { StudentDevice, IPublicKeyJwk } from '../models/StudentDevice';
import { badRequest } from '../utils/input';
import { CustomError } from '../middlewares/errorMiddleware';

/** What a phone shows as a QR code: PVQ1.<roll number>.<stamp>.<signature> */
export const QR_PREFIX = 'PVQ1.';
export const isPhoneCode = (input: unknown): input is string => typeof input === 'string' && input.startsWith(QR_PREFIX);

export interface StampInfo {
  stamp: string;
  /** When this stamp was created (ms since 1970) */
  issuedAt: number;
  intervalSec: number;
  /** The server's clock, so a phone can show the same time the server uses */
  serverTime: number;
}

const GRACE_MS = 30 * 1000; // the previous stamp is still accepted for a scan made just as it changes
const KEY_CACHE_MS = 60 * 1000;
const DEFAULT_MINUTES = 10;

const refuse = (message: string, statusCode: number, reason: string): CustomError => {
  const err: CustomError = new Error(message);
  err.statusCode = statusCode;
  err.reason = reason;
  return err;
};

export const publicKeyId = (jwk: IPublicKeyJwk): string =>
  crypto.createHash('sha256').update(`${jwk.x}.${jwk.y}`).digest('base64url').slice(0, 32);

/** Checks the shape of a public key sent by a phone and returns a clean copy. */
export const readPublicKey = (value: any): IPublicKeyJwk => {
  const ok = value && value.kty === 'EC' && value.crv === 'P-256' && /^[A-Za-z0-9_-]{43}$/.test(value.x ?? '') && /^[A-Za-z0-9_-]{43}$/.test(value.y ?? '');
  if (!ok) throw badRequest('This phone sent an unusable key. Reload the page and try again.');
  const jwk: IPublicKeyJwk = { kty: 'EC', crv: 'P-256', x: value.x, y: value.y };
  try {
    crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
  } catch {
    throw badRequest('This phone sent an unusable key. Reload the page and try again.');
  }
  return jwk;
};

type Listener = (info: StampInfo) => void;

/**
 * The stamp is a random value shared by every phone. It changes every few minutes, so a code made earlier
 * than that stops working. This also remembers which codes were already used.
 */
export class PhoneQrService {
  private stamp = '';
  private previous = '';
  private issuedAt = 0;
  private previousUntil = 0;
  private intervalMs = DEFAULT_MINUTES * 60 * 1000;
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<Listener>();
  /** Codes already used, kept until their stamp is gone */
  private used = new Map<string, Set<string>>();
  private keys = new Map<string, { until: number; keyId: string; key: crypto.KeyObject } | null>();

  /** Starts the timer that changes the stamp. Safe to call more than once. */
  start(minutes?: number): void {
    if (minutes) this.setMinutes(minutes);
    this.current();
    if (this.timer) return;
    this.timer = setInterval(() => this.rotateIfDue(), 5 * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setMinutes(minutes: number): void {
    const next = Math.max(1, Math.min(60, Math.round(minutes))) * 60 * 1000;
    if (next === this.intervalMs) return;
    this.intervalMs = next;
    // Phones are told the new lifetime together with a fresh stamp
    if (this.stamp) this.rotate();
  }

  onStamp(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The current stamp, created on first use. */
  current(): StampInfo {
    if (!this.stamp) this.rotate();
    return { stamp: this.stamp, issuedAt: this.issuedAt, intervalSec: Math.round(this.intervalMs / 1000), serverTime: Date.now() };
  }

  rotateIfDue(now = Date.now()): void {
    if (this.stamp && now - this.issuedAt >= this.intervalMs) this.rotate(now);
    this.forgetOldCodes(now);
  }

  rotate(now = Date.now()): void {
    this.previous = this.stamp;
    this.previousUntil = this.stamp ? now + GRACE_MS : 0;
    this.stamp = crypto.randomBytes(16).toString('base64url');
    this.issuedAt = now;
    const info = this.current();
    this.listeners.forEach((l) => l(info));
  }

  private forgetOldCodes(now: number): void {
    for (const stamp of this.used.keys()) {
      const live = stamp === this.stamp || (stamp === this.previous && now < this.previousUntil);
      if (!live) this.used.delete(stamp);
    }
  }

  /** A phone's key must be looked up on every scan; keep it for a moment instead of asking the database each time. */
  forgetKey(rollNumber?: string): void {
    if (rollNumber) this.keys.delete(rollNumber.toUpperCase());
    else this.keys.clear();
  }

  private async keyFor(rollNumber: string) {
    const cached = this.keys.get(rollNumber);
    if (cached !== undefined && (cached === null || cached.until > Date.now())) return cached;
    const device = await StudentDevice.findOne({ rollNumber, status: 'APPROVED' }).select('keyId publicKey').lean();
    const entry = device
      ? { until: Date.now() + KEY_CACHE_MS, keyId: device.keyId, key: crypto.createPublicKey({ key: device.publicKey as any, format: 'jwk' }) }
      : null;
    this.keys.set(rollNumber, entry);
    if (!entry) setTimeout(() => this.keys.delete(rollNumber), 2000).unref(); // do not remember "no phone" for long
    return entry;
  }

  /**
   * Checks a scanned phone code and returns the roll number it belongs to.
   * Throws a refusal the faculty screen can show.
   */
  async verify(payload: string, now = Date.now()): Promise<string> {
    this.current();
    this.rotateIfDue(now);
    const parts = payload.trim().split('.');
    const [prefix, rawRoll, stamp, signature] = parts;
    if (parts.length !== 4 || prefix + '.' !== QR_PREFIX || !/^[A-Za-z0-9]{3,30}$/.test(rawRoll) || !/^[A-Za-z0-9_-]{22}$/.test(stamp) || !/^[A-Za-z0-9_-]{86}$/.test(signature)) {
      throw refuse('Invalid code. Ask the student to reopen the page.', 400, 'QR_INVALID');
    }
    const rollNumber = rawRoll.toUpperCase();

    const entry = await this.keyFor(rollNumber);
    if (!entry) throw refuse('Phone not registered. Use the ID card, or register the phone.', 403, 'QR_NOT_REGISTERED');

    // The roll number is written as the student's phone signed it
    let genuine = false;
    try {
      genuine = crypto.verify(
        'sha256',
        Buffer.from(`${QR_PREFIX}${rawRoll}.${stamp}`),
        { key: entry.key, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url')
      );
    } catch {
      genuine = false;
    }
    if (!genuine) throw refuse('Invalid code. Ask the student to reopen the page.', 400, 'QR_INVALID');

    const current = stamp === this.stamp;
    const grace = stamp === this.previous && now < this.previousUntil;
    if (!current && !grace) throw refuse('Code expired. Ask the student to reopen the page.', 400, 'QR_EXPIRED');

    const fingerprint = `${rollNumber}.${signature.slice(0, 43)}`;
    let seen = this.used.get(stamp);
    if (!seen) this.used.set(stamp, (seen = new Set()));
    if (seen.has(fingerprint)) throw refuse('Code already used. Ask the student to show the page again.', 409, 'QR_USED');
    seen.add(fingerprint);

    return rollNumber;
  }
}

export const phoneQr = new PhoneQrService();
