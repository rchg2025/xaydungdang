import { resolveActor } from '../../../lib/auditLog';
import { performBackup } from '../../../lib/backupService';

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền thực hiện sao lưu.' }, { status: 403 });
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const result = await performBackup({
      scheduleType: 'manual',
      includeCode: body.includeCode,
      includeDb: body.includeDb,
      maxVersions: body.maxVersions,
      actor,
    });

    return Response.json(result);
  } catch (err) {
    console.error('[Backup Run Error]', err);
    return Response.json({ error: err.message || 'Lỗi khi sao lưu lên Google Drive' }, { status: 500 });
  }
}
