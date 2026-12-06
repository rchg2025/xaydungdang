import { resolveActor } from '../../../../lib/auditLog';

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền kiểm tra cấu hình.' }, { status: 403 });
    }

    const body = await request.json();
    const clientId = String(body?.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = String(body?.GOOGLE_CLIENT_SECRET || '').trim();

    if (!clientId || !clientSecret) {
      return Response.json({ error: 'Vui lòng nhập đầy đủ Google Client ID và Client Secret.' }, { status: 400 });
    }
    if (!clientId.endsWith('.apps.googleusercontent.com')) {
      return Response.json(
        { error: 'Client ID không đúng định dạng (*.apps.googleusercontent.com).' },
        { status: 400 }
      );
    }

    const res = await fetch('https://accounts.google.com/.well-known/openid-configuration', {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Không thể kết nối máy chủ Google OAuth (HTTP ${res.status})`);
    }

    return Response.json({
      success: true,
      message: 'Định dạng Client ID/Secret hợp lệ và máy chủ kết nối tới Google OAuth2 thông suốt!',
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
