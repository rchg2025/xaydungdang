import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { seedDatabase } from '../../../../lib/seed';
import { recordAuditLog } from '../../../../lib/auditLog';
import {
  GOOGLE_STATE_COOKIE,
  GOOGLE_PENDING_COOKIE,
  getGoogleConfigMap,
  getRequestOrigin,
  resolveGoogleRedirectUri,
  buildGoogleOAuthClient,
  ensureAuthSessionSecret,
  signPendingToken,
} from '../../../../lib/googleAuth';

function redirectWithError(origin, message) {
  const res = NextResponse.redirect(`${origin}/admin?google_error=${encodeURIComponent(message)}`);
  res.cookies.delete(GOOGLE_STATE_COOKIE);
  return res;
}

export async function GET(request) {
  const origin = getRequestOrigin(request);
  try {
    await seedDatabase();
    const { searchParams } = new URL(request.url);
    const errorParam = searchParams.get('error');
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const savedState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value || '';

    if (errorParam) {
      return redirectWithError(origin, 'Bạn đã hủy hoặc từ chối đăng nhập bằng Google.');
    }

    if (!code || !state || !savedState || state !== savedState) {
      return redirectWithError(origin, 'Phiên xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.');
    }

    const map = await getGoogleConfigMap();
    const enabled = map.GOOGLE_LOGIN_ENABLED === 'true';
    const clientId = map.GOOGLE_CLIENT_ID?.trim() || '';
    const clientSecret = map.GOOGLE_CLIENT_SECRET?.trim() || '';

    if (!enabled || !clientId || !clientSecret) {
      return redirectWithError(origin, 'Tính năng đăng nhập bằng Google hiện đang tắt hoặc chưa được cấu hình.');
    }

    const redirectUri = resolveGoogleRedirectUri(request, map.GOOGLE_REDIRECT_URI);
    const oauth2Client = buildGoogleOAuthClient({ clientId, clientSecret, redirectUri });

    const { tokens } = await oauth2Client.getToken(code);
    if (!tokens?.id_token) {
      return redirectWithError(origin, 'Không nhận được thông tin xác thực từ Google.');
    }

    const ticket = await oauth2Client.verifyIdToken({
      idToken: tokens.id_token,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    const googleEmail = String(payload?.email || '').trim().toLowerCase();

    if (!googleEmail || !payload?.email_verified) {
      return redirectWithError(origin, 'Email Google chưa được xác minh hoặc không hợp lệ.');
    }

    const user = await prisma.user.findFirst({
      where: {
        email: { equals: googleEmail, mode: 'insensitive' },
      },
    });

    if (!user) {
      await recordAuditLog({
        module: 'user',
        action: 'login',
        entityName: googleEmail,
        actor: { actorName: payload?.name || googleEmail, actorRole: '' },
        summary: `Đăng nhập Google bị từ chối — email chưa liên kết hệ thống (${googleEmail})`,
      });
      return redirectWithError(
        origin,
        `Tài khoản (${googleEmail}) chưa được liên kết với hệ thống. Vui lòng liên hệ quản trị để được hỗ trợ.`
      );
    }

    if (!user.active) {
      return redirectWithError(
        origin,
        `Tài khoản liên kết với email (${googleEmail}) đã bị vô hiệu hóa. Vui lòng liên hệ quản trị để được hỗ trợ.`
      );
    }

    await recordAuditLog({
      module: 'user',
      action: 'login',
      entityId: user.id,
      entityName: `${user.hoTen} (${user.username})`,
      chiBoDangBo: user.chiBoDangBo || '',
      actor: {
        actorId: user.id,
        actorName: user.hoTen || user.username,
        actorRole: user.role,
      },
      summary: `Đăng nhập hệ thống bằng Google (${googleEmail})`,
    });

    const secret = await ensureAuthSessionSecret();
    const pendingToken = signPendingToken(
      { userId: user.id, exp: Date.now() + 120 * 1000 },
      secret
    );

    const res = NextResponse.redirect(`${origin}/admin?google_login=1`);
    res.cookies.delete(GOOGLE_STATE_COOKIE);
    res.cookies.set(GOOGLE_PENDING_COOKIE, pendingToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https://'),
      path: '/',
      maxAge: 120,
    });
    return res;
  } catch (err) {
    console.error('[Google OAuth Callback Error]', err);
    return redirectWithError(
      origin,
      'Xác thực Google thất bại: ' + (err.message || 'Lỗi không xác định')
    );
  }
}
