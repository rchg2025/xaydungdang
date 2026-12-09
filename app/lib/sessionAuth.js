// =============================================
// Signed HttpOnly Session Cookie Helpers (xdd_session)
// =============================================

import crypto from 'crypto';
import prisma from './prisma';
import { ensureAuthSessionSecret, getRequestOrigin } from './googleAuth';

export const SESSION_COOKIE_NAME = 'xdd_session';
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 phút không thao tác
export const SESSION_MAX_AGE_SECONDS = 30 * 60; // 30 minutes sliding idle expiration

export async function getAuthSessionSecretCached() {
  return ensureAuthSessionSecret();
}

export function signSessionToken(user, secret) {
  const payload = {
    userId: user.id,
    role: user.role,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || !secret || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getCookieValueFromRequest(request, cookieName = SESSION_COOKIE_NAME) {
  try {
    if (request?.cookies && typeof request.cookies.get === 'function') {
      const val = request.cookies.get(cookieName)?.value;
      if (val) return val;
    }
    const cookieHeader = request?.headers?.get?.('cookie') || '';
    if (!cookieHeader) return '';
    const pairs = cookieHeader.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const k = pair.slice(0, idx).trim();
      if (k === cookieName) {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      }
    }
  } catch {
    // Ignore cookie parse failure
  }
  return '';
}

export async function attachSessionCookie(response, request, user) {
  const secret = await getAuthSessionSecretCached();
  const token = signSessionToken(user, secret);
  const isHttps = getRequestOrigin(request).startsWith('https://');
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export function clearSessionCookie(response) {
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}

export async function resolveUserFromSessionCookie(request) {
  const token = getCookieValueFromRequest(request, SESSION_COOKIE_NAME);
  if (!token) return null;
  const row = await prisma.systemConfig.findUnique({ where: { key: 'AUTH_SESSION_SECRET' } });
  const secret = row?.value || '';
  if (!secret) return null;
  const parsed = verifySessionToken(token, secret);
  if (!parsed?.userId) return null;
  const dbUser = await prisma.user.findUnique({
    where: { id: parsed.userId },
    select: { id: true, username: true, hoTen: true, role: true, chiBoDangBo: true, active: true },
  });
  if (!dbUser || dbUser.active === false) return null;
  return dbUser;
}
