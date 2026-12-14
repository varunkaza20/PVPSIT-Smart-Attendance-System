/**
 * The student's phone keeps a private key that never leaves it (the browser stores it as a
 * non-extractable key). It signs a short code that the faculty's scanner reads. See docs/phone-qr-attendance.md.
 */

export const QR_PREFIX = 'PVQ1.';
const DB_NAME = 'pvpsit-phone';
const STORE = 'keys';
const RECORD = 'device';

export interface StoredDevice {
  keyPair: CryptoKeyPair;
  publicKey: { kty: string; crv: string; x: string; y: string };
  keyId?: string;
  rollNumber?: string;
}

/** Why this phone cannot be used, or null when it can. */
export const unsupportedReason = (): string | null => {
  if (typeof window === 'undefined') return 'This page needs a browser.';
  if (!window.isSecureContext) return 'This page was opened without a secure connection (https), so the phone cannot make its key. Ask your faculty for the secure address.';
  if (!window.crypto?.subtle) return 'This browser cannot create the key this needs. Try an up-to-date Chrome or Safari.';
  if (!window.indexedDB) return 'This browser cannot save the key (private browsing?). Open the page in a normal tab.';
  return null;
};

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const run = async <T,>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

export const loadDevice = async (): Promise<StoredDevice | null> => ((await run('readonly', (s) => s.get(RECORD))) as StoredDevice | undefined) ?? null;
export const saveDevice = async (device: StoredDevice): Promise<void> => {
  await run('readwrite', (s) => s.put(device, RECORD));
};
export const forgetDevice = async (): Promise<void> => {
  await run('readwrite', (s) => s.delete(RECORD));
};

/** A new key pair. The private half cannot be exported, even by this page. */
export const createDevice = async (): Promise<StoredDevice> => {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return { keyPair, publicKey: { kty: jwk.kty!, crv: jwk.crv!, x: jwk.x!, y: jwk.y! } };
};

const b64url = (bytes: ArrayBuffer): string => {
  let bin = '';
  new Uint8Array(bytes).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** `PVQ1.<roll>.<stamp>.<signature>` for the QR. */
export const makeCode = async (device: StoredDevice, rollNumber: string, stamp: string): Promise<string> => {
  const text = `${QR_PREFIX}${rollNumber}.${stamp}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, device.keyPair.privateKey, new TextEncoder().encode(text));
  return `${text}.${b64url(sig)}`;
};
