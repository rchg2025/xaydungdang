export const dynamic = 'force-dynamic';

import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolveActor } from '../../../lib/auditLog';
import { restoreBackup } from '../../../lib/backupService';

export async function POST(request) {
  let tmpUploadDir = '';
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền khôi phục dữ liệu.' },
        { status: 403 }
      );
    }

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') {
        return Response.json({ error: 'Vui lòng chọn tệp sao lưu để khôi phục.' }, { status: 400 });
      }

      const restoreDb = String(formData.get('restoreDb') ?? 'true') !== 'false';
      const restoreCode = String(formData.get('restoreCode') ?? 'false') === 'true';
      const createSafetyBackup = String(formData.get('createSafetyBackup') ?? 'true') !== 'false';

      const safeName = path.basename(file.name || 'backup.tar.gz').replace(/[^a-zA-Z0-9._-]/g, '_');
      tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xdd-upload-restore-'));
      const localArchivePath = path.join(tmpUploadDir, safeName);
      const buf = Buffer.from(await file.arrayBuffer());
      fs.writeFileSync(localArchivePath, buf);

      const result = await restoreBackup({
        localArchivePath,
        fileName: safeName,
        restoreDb,
        restoreCode,
        createSafetyBackup,
        actor,
      });
      return Response.json(result);
    }

    const body = await request.json();
    const {
      driveFileId = '',
      fileName = '',
      restoreDb = true,
      restoreCode = false,
      createSafetyBackup = true,
    } = body || {};

    const result = await restoreBackup({
      driveFileId,
      fileName,
      restoreDb: Boolean(restoreDb),
      restoreCode: Boolean(restoreCode),
      createSafetyBackup: Boolean(createSafetyBackup),
      actor,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err.message || 'Khôi phục thất bại' }, { status: 500 });
  } finally {
    if (tmpUploadDir) {
      try {
        fs.rmSync(tmpUploadDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }
  }
}
