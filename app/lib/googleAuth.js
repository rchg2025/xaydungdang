// =============================================
// Google OAuth2 Login Helpers & Signed Session Cookie
// =============================================

import crypto from 'crypto';
import { google } from 'googleapis';
import prisma from './prisma';
import { decryptSecret } from './secretCrypto';

export const GOOGLE_PENDING_COOKIE = 'xdd_google_pending';
export const GOOGLE_STATE_COOKIE = 'xdd_google_state';

export function getRequestOrigin(request) {
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || request.headers.get('host');
  if (host) {
    const proto = fwdProto || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return request.nextUrl?.origin || 'http://localhost:3000';
}

export async function getGoogleConfigMap() {
  const keys = [
    'GOOGLE_LOGIN_ENABLED',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REDIRECT_URI',
    'AUTH_SESSION_SECRET',
  ];
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: keys } },
  });
  const map = {};
  for (const r of rows) {
    map[r.key] = r.key === 'GOOGLE_CLIENT_SECRET' ? decryptSecret(r.value) : r.value;
  }
  return map;
}

export async function ensureAuthSessionSecret() {
  const existing = await prisma.systemConfig.findUnique({ where: { key: 'AUTH_SESSION_SECRET' } });
  if (existing?.value) return existing.value;
  const secret = crypto.randomBytes(32).toString('hex');
  await prisma.systemConfig.upsert({
    where: { key: 'AUTH_SESSION_SECRET' },
    update: { value: secret },
    create: { key: 'AUTH_SESSION_SECRET', value: secret },
  });
  return secret;
}

export function buildGoogleOAuthClient({ clientId, clientSecret, redirectUri }) {
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function resolveGoogleRedirectUri(request, customRedirectUri = '') {
  const trimmed = String(customRedirectUri || '').trim();
  if (trimmed) return trimmed;
  return `${getRequestOrigin(request)}/api/auth/google/callback`;
}

export function signPendingToken(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyPendingToken(token, secret) {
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
