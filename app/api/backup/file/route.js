import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { getConfigMap, createDriveClient } from '../../../lib/backupService';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get('fileId');
    if (!fileId) {
      return Response.json({ error: 'Thiếu fileId' }, { status: 400 });
    }

    const configMap = await getConfigMap();
    const drive = createDriveClient(configMap);

    const meta = await drive.files.get({
      fileId,
      fields: 'id, name, mimeType',
      supportsAllDrives: true,
    });

    const dl = await drive.files.get(
      { fileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'stream' }
    );

    const fileName = meta.data?.name || `backup-${fileId}.tar.gz`;
    return new Response(dl.data, {
      status: 200,
      headers: {
        'Content-Type': meta.data?.mimeType || 'application/gzip',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
      },
    });
  } catch (err) {
    return Response.json({ error: 'Lỗi tải bản sao lưu: ' + err.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa bản sao lưu.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get('fileId');
    const fileName = searchParams.get('fileName') || fileId;
    if (!fileId) {
      return Response.json({ error: 'Thiếu fileId' }, { status: 400 });
    }

    const configMap = await getConfigMap();
    const drive = createDriveClient(configMap);

    await drive.files.delete({
      fileId,
      supportsAllDrives: true,
    });

    await recordAuditLog({
      module: 'backup',
      action: 'delete',
      entityId: fileId,
      entityName: fileName,
      actor,
      summary: `Xóa thủ công bản sao lưu trên Google Drive: ${fileName}`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: 'Không thể xóa bản sao lưu trên Drive: ' + err.message }, { status: 500 });
  }
}
