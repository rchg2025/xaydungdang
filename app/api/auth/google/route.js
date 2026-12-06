import crypto from 'crypto';
import { NextResponse } from 'next/server';
import {
  GOOGLE_STATE_COOKIE,
  getGoogleConfigMap,
  getRequestOrigin,
  resolveGoogleRedirectUri,
  buildGoogleOAuthClient,
} from '../../../lib/googleAuth';

export async function GET(request) {
  const origin = getRequestOrigin(request);
  try {
    const map = await getGoogleConfigMap();
    const enabled = map.GOOGLE_LOGIN_ENABLED === 'true';
    const clientId = map.GOOGLE_CLIENT_ID?.trim() || '';
    const clientSecret = map.GOOGLE_CLIENT_SECRET?.trim() || '';

    if (!enabled || !clientId || !clientSecret) {
      return NextResponse.redirect(
        `${origin}/admin?google_error=${encodeURIComponent('Tính năng đăng nhập bằng Google chưa được bật hoặc chưa cấu hình đầy đủ.')}`
      );
    }

    const redirectUri = resolveGoogleRedirectUri(request, map.GOOGLE_REDIRECT_URI);
    const oauth2Client = buildGoogleOAuthClient({ clientId, clientSecret, redirectUri });
    const state = crypto.randomBytes(24).toString('hex');

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      prompt: 'select_account',
      state,
    });

    const response = NextResponse.redirect(authUrl);
    response.cookies.set(GOOGLE_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https://'),
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    return NextResponse.redirect(
      `${origin}/admin?google_error=${encodeURIComponent('Không thể khởi tạo đăng nhập Google: ' + err.message)}`
    );
  }
}
