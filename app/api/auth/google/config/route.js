import prisma from '../../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../../lib/auditLog';
import { getGoogleConfigMap, getRequestOrigin } from '../../../../lib/googleAuth';
import { encryptSecret } from '../../../../lib/secretCrypto';

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền xem cấu hình đăng nhập Google.' }, { status: 403 });
    }

    const map = await getGoogleConfigMap();
    const origin = getRequestOrigin(request);
    const totalUsers = await prisma.user.count({ where: { active: true } });
    const linkedUsers = await prisma.user.count({
      where: { active: true, email: { not: '' } },
    });

    return Response.json({
      GOOGLE_LOGIN_ENABLED: map.GOOGLE_LOGIN_ENABLED || 'false',
      GOOGLE_CLIENT_ID: map.GOOGLE_CLIENT_ID || '',
      GOOGLE_CLIENT_SECRET: map.GOOGLE_CLIENT_SECRET || '',
      GOOGLE_REDIRECT_URI: map.GOOGLE_REDIRECT_URI || '',
      defaultRedirectUri: `${origin}/api/auth/google/callback`,
      stats: { totalUsers, linkedUsers },
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền lưu cấu hình đăng nhập Google.' }, { status: 403 });
    }

    const body = await request.json();
    const enabled = body?.GOOGLE_LOGIN_ENABLED === true || body?.GOOGLE_LOGIN_ENABLED === 'true' ? 'true' : 'false';
    const clientId = String(body?.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = String(body?.GOOGLE_CLIENT_SECRET || '').trim();
    const redirectUri = String(body?.GOOGLE_REDIRECT_URI || '').trim();

    if (enabled === 'true' && (!clientId || !clientSecret)) {
      return Response.json(
        { error: 'Vui lòng nhập đầy đủ Google Client ID và Client Secret trước khi bật đăng nhập bằng Google!' },
        { status: 400 }
      );
    }

    const pairs = [
      ['GOOGLE_LOGIN_ENABLED', enabled],
      ['GOOGLE_CLIENT_ID', clientId],
      ['GOOGLE_CLIENT_SECRET', clientSecret ? encryptSecret(clientSecret) : ''],
      ['GOOGLE_REDIRECT_URI', redirectUri],
    ];

    for (const [key, value] of pairs) {
      await prisma.systemConfig.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
    }

    await recordAuditLog({
      module: 'config',
      action: 'update',
      entityName: 'Đăng nhập Google OAuth2',
      actor,
      summary: `Cập nhật cấu hình đăng nhập bằng Google (${enabled === 'true' ? 'Bật' : 'Tắt'})`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
