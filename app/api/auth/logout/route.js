import { NextResponse } from 'next/server';
import { clearSessionCookie } from '../../../lib/sessionAuth';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';

export async function POST(request) {
  let reason = 'manual';
  try {
    const body = await request.json().catch(() => ({}));
    if (body?.reason === 'idle_timeout') reason = 'idle_timeout';
  } catch {
    // ignore invalid json
  }

  try {
    const actor = await resolveActor(request);
    if (actor.actorId) {
      await recordAuditLog({
        module: 'user',
        action: 'logout',
        entityId: actor.actorId,
        entityName: actor.actorName || '',
        chiBoDangBo: actor.actorChiBo || '',
        actor,
        summary:
          reason === 'idle_timeout'
            ? 'Tự động đăng xuất do không thao tác trong 30 phút'
            : 'Đăng xuất hệ thống',
      });
    }
  } catch {
    // Do not block logout if audit logging fails
  }

  const res = NextResponse.json({ success: true, reason });
  clearSessionCookie(res);
  return res;
}
