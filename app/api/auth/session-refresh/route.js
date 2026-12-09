// API: /api/auth/session-refresh — Extend sliding 30-minute session cookie while active
import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  clearSessionCookie,
  resolveUserFromSessionCookie,
  SESSION_IDLE_TIMEOUT_MS,
} from '../../../lib/sessionAuth';

export async function POST(request) {
  try {
    const cookieUser = await resolveUserFromSessionCookie(request);
    if (!cookieUser) {
      const res = NextResponse.json(
        { error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', code: 'session_expired' },
        { status: 401 }
      );
      clearSessionCookie(res);
      return res;
    }

    const res = NextResponse.json({
      success: true,
      idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
      expiresAt: Date.now() + SESSION_IDLE_TIMEOUT_MS,
    });
    await attachSessionCookie(res, request, cookieUser);
    return res;
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Không thể gia hạn phiên' }, { status: 500 });
  }
}
