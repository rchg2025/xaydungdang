// =============================================
// Password Hashing & Verification (Node built-in scrypt)
// Backwards-compatible transparent upgrade from legacy plaintext on login
// =============================================

import crypto from 'crypto';

const PREFIX = 'scrypt$';
const KEY_LEN = 64;

export function isHashedPassword(stored) {
  return typeof stored === 'string' && stored.startsWith(PREFIX);
}

export function hashPassword(plainPassword) {
  const plain = String(plainPassword || '');
  if (!plain) throw new Error('Mật khẩu không được để trống.');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, KEY_LEN).toString('hex');
  return `${PREFIX}${salt}$${derived}`;
}

export function verifyPassword(plainPassword, storedPassword) {
  const plain = String(plainPassword || '');
  const stored = String(storedPassword || '');
  if (!plain || !stored) {
    return { valid: false, needsRehash: false };
  }

  if (isHashedPassword(stored)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, expectedHex] = parts;
    try {
      const derived = crypto.scryptSync(plain, salt, KEY_LEN);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) {
        return { valid: false, needsRehash: false };
      }
      const ok = crypto.timingSafeEqual(derived, expected);
      return { valid: ok, needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Legacy plaintext fallback — trigger automatic rehash on successful login
  const a = Buffer.from(plain, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { valid: match, needsRehash: match };
}
