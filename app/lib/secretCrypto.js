// =============================================
// AES-256-GCM Secret Encryption Helper for SystemConfig
// Backward-compatible with existing plaintext rows; upgrades on write.
// =============================================
import crypto from 'crypto';

const PREFIX = 'enc:v1:';

export const SENSITIVE_CONFIG_KEYS = new Set([
  'GEMINI_API_KEY',
  'GMAIL_APP_PASSWORD',
  'GOOGLE_CLIENT_SECRET',
  'ALERT_TELEGRAM_BOT_TOKEN',
  'ALERT_ZALO_BOT_TOKEN',
]);

function getDerivedKey() {
  const seed =
    process.env.CONFIG_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.POSTGRES_PRISMA_URL ||
    'xaydungdang-local-config-secret-2026';
  return crypto.createHash('sha256').update(String(seed)).digest();
}

export function isEncryptedSecret(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptSecret(plainText) {
  const str = String(plainText ?? '').trim();
  if (!str) return '';
  if (isEncryptedSecret(str)) return str;

  const key = getDerivedKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(storedValue) {
  const str = String(storedValue ?? '');
  if (!str) return '';
  if (!isEncryptedSecret(str)) return str;

  try {
    const raw = str.slice(PREFIX.length);
    const parts = raw.split(':');
    if (parts.length !== 3) return '';
    const [ivHex, tagHex, dataHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const encrypted = Buffer.from(dataHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getDerivedKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.warn('[secretCrypto] Failed to decrypt SystemConfig secret:', err.message);
    return '';
  }
}
