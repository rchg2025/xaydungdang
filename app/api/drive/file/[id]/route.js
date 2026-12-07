// API: /api/drive/file/[id] — Authenticated inline/download proxy for ApplicantDocument
import prisma from '../../../../lib/prisma';
import { resolveActor } from '../../../../lib/auditLog';
import { createDriveClient, streamDriveFile } from '../../../../lib/driveClient';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!id) {
      return new Response('Thiếu mã tài liệu', { status: 400 });
    }

    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return new Response('Vui lòng đăng nhập để xem tài liệu hồ sơ', { status: 401 });
    }

    const doc = await prisma.applicantDocument.findUnique({
      where: { id },
      include: {
        applicant: {
          select: { id: true, chiBoDangBo: true, deletedAt: true },
        },
      },
    });
    if (!doc || !doc.applicant || doc.applicant.deletedAt) {
      return new Response('Không tìm thấy tài liệu', { status: 404 });
    }
    if (
      actor.actorRole === 'thanh_vien' &&
      (!actor.actorChiBo || doc.applicant.chiBoDangBo !== actor.actorChiBo)
    ) {
      return new Response('Không có quyền truy cập tài liệu ngoài Chi bộ', { status: 403 });
    }

    const { drive } = await createDriveClient({ readonly: true });
    const { nodeStream, mimeType, name } = await streamDriveFile(drive, doc.driveFileId);

    const { searchParams } = new URL(request.url);
    const asDownload = searchParams.get('download') === '1';
    const safeName = encodeURIComponent(doc.fileName || name || 'document');
    const disposition = asDownload ? 'attachment' : 'inline';

    const webStream = new ReadableStream({
      start(controller) {
        nodeStream.on('data', (chunk) => controller.enqueue(chunk));
        nodeStream.on('end', () => controller.close());
        nodeStream.on('error', (err) => controller.error(err));
      },
    });

    return new Response(webStream, {
      headers: {
        'Content-Type': doc.mimeType || mimeType || 'application/octet-stream',
        'Content-Disposition': `${disposition}; filename*=UTF-8''${safeName}`,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (err) {
    console.error('Dossier file stream error:', err);
    return new Response('Không thể tải tệp từ Google Drive', { status: err.status || 500 });
  }
}
