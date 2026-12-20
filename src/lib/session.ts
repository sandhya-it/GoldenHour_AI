import crypto from 'crypto';

// Runtime signing key: prefers process.env.SESSION_SECRET, otherwise derives a stable
// server-side key from the private DB environment variables so serverless cold starts
// do not invalidate active sessions. Falls back to an ephemeral key only when unconfigured.
const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getSigningSecret(): Buffer {
  const configured = process.env['SESSION_SECRET'];
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  const dbMaterial = [
    process.env['SQL_HOST'] ?? '',
    process.env['SQL_DB_NAME'] ?? '',
    process.env['SQL_USER'] ?? '',
    process.env['SQL_PASSWORD'] ?? '',
  ].join('|');
  if (process.env['SQL_PASSWORD'] || process.env['SQL_HOST']) {
    return crypto
      .createHash('sha256')
      .update(`goldenhour-session-key-v1:${dbMaterial}`)
      .digest();
  }
  return EPHEMERAL_SECRET;
}

const SESSION_PREFIX = 'ghs1.';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24; // 24 hours

export interface SessionPayload {
  sub: number; // users.id
  uid: string;
  email: string;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function isSessionTokenFormat(token: string): boolean {
  return token.startsWith(SESSION_PREFIX);
}

export function signSessionToken(user: { id: number; uid: string; email: string }): string {
  const payload: SessionPayload = {
    sub: user.id,
    uid: user.uid,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + DEFAULT_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${SESSION_PREFIX}${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!isSessionTokenFormat(token)) return null;
  const body = token.slice(SESSION_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encodedPayload)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (
      typeof payload.sub !== 'number' ||
      typeof payload.uid !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
