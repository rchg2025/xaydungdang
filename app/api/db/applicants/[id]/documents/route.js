// API: /api/db/applicants/[id]/documents — GET, POST, DELETE
import prisma from '../../../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../../../lib/auditLog';
import {
  createDriveClient,
  ensureApplicantDossierFolder,
  uploadBufferToDrive,
  deleteDriveFileSafe,
  sanitizeDriveSegment,
} from '../../../../../lib/driveClient';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

async function authorizeApplicantAccess(request, applicantId) {
  const actor = await resolveActor(request);
  if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
    return { ok: false, status: 401, error: 'Vui lòng đăng nhập để truy cập kho tài liệu hồ sơ.' };
  }
  const applicant = await prisma.applicant.findUnique({
    where: { id: applicantId },
    select: { id: true, hoTen: true, cccd: true, chiBoDangBo: true, deletedAt: true },
  });
  if (!applicant || applicant.deletedAt) {
    return { ok: false, status: 404, error: 'Không tìm thấy hồ sơ quần chúng.' };
  }
  if (actor.actorRole === 'thanh_vien' && (!actor.actorChiBo || applicant.chiBoDangBo !== actor.actorChiBo)) {
    return { ok: false, status: 403, error: 'Bạn chỉ được truy cập tài liệu thuộc Chi bộ/Đảng bộ của mình.' };
  }
  return { ok: true, actor, applicant };
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeApplicantAccess(request, id);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }

    const docs = await prisma.applicantDocument.findMany({
      where: { applicantId: id },
      orderBy: [{ soThuTu: 'asc' }, { createdAt: 'desc' }],
    });
    return Response.json(docs);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeApplicantAccess(request, id);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }
    const { actor, applicant } = auth;

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return Response.json({ error: 'Vui lòng chọn tệp PDF hoặc hình ảnh tài liệu.' }, { status: 400 });
    }

    const mimeType = String(file.type || '').toLowerCase();
    if (!ALLOWED_MIME.has(mimeType)) {
      return Response.json({ error: 'Chỉ hỗ trợ tệp PDF, JPG, PNG, WEBP hoặc GIF.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0) {
      return Response.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
    }
    if (buffer.length > MAX_DOC_BYTES) {
      return Response.json({ error: 'Dung lượng tệp vượt quá giới hạn 10 MB.' }, { status: 400 });
    }

    const soThuTuRaw = Number.parseInt(String(formData.get('soThuTu') || '0'), 10);
    const soThuTu = Number.isFinite(soThuTuRaw) && soThuTuRaw >= 0 ? soThuTuRaw : 0;
    const loaiTaiLieu = String(formData.get('loaiTaiLieu') || 'khac').trim() || 'khac';
    const rawName = String(file.name || 'tai-lieu').trim();
    const tenTaiLieu = String(formData.get('tenTaiLieu') || rawName).trim().slice(0, 160) || rawName;

    const { drive, rootFolderId } = await createDriveClient({ readonly: false });
    const folderId = await ensureApplicantDossierFolder(drive, rootFolderId, applicant);

    const stepPrefix = soThuTu > 0 ? `B${soThuTu}_` : 'Chung_';
    const driveFileName = `${stepPrefix}${Date.now()}_${sanitizeDriveSegment(rawName, 'document')}`;
    const uploaded = await uploadBufferToDrive(drive, {
      buffer,
      fileName: driveFileName,
      mimeType,
      parentId: folderId,
    });

    const doc = await prisma.applicantDocument.create({
      data: {
        applicantId: applicant.id,
        soThuTu,
        loaiTaiLieu,
        tenTaiLieu,
        fileName: rawName,
        mimeType,
        sizeBytes: uploaded.size || buffer.length,
        driveFileId: uploaded.id,
        driveFolderId: folderId,
        driveWebViewLink: uploaded.webViewLink,
        uploadedBy: actor.actorName || actor.actorUsername || '',
        uploadedRole: actor.actorRole || '',
      },
    });

    await recordAuditLog({
      module: 'applicant',
      action: 'upload_document',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Tải lên tài liệu "${tenTaiLieu}" (${soThuTu > 0 ? `Bước ${soThuTu}` : 'Tài liệu chung'}) cho hồ sơ ${applicant.hoTen}`,
    });

    return Response.json(doc, { status: 201 });
  } catch (err) {
    console.error('Upload dossier document error:', err);
    return Response.json({ error: err.message || 'Lỗi tải tài liệu lên Google Drive.' }, { status: err.status || 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeApplicantAccess(request, id);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }
    const { actor, applicant } = auth;

    const { searchParams } = new URL(request.url);
    const docId = searchParams.get('docId')?.trim();
    if (!docId) {
      return Response.json({ error: 'Thiếu mã tài liệu cần xóa (docId).' }, { status: 400 });
    }

    const doc = await prisma.applicantDocument.findFirst({
      where: { id: docId, applicantId: applicant.id },
    });
    if (!doc) {
      return Response.json({ error: 'Không tìm thấy tài liệu trong hồ sơ này.' }, { status: 404 });
    }

    // Xóa file trên Google Drive (nếu Drive đang cấu hình)
    try {
      const { drive } = await createDriveClient({ readonly: false });
      await deleteDriveFileSafe(drive, doc.driveFileId);
    } catch (driveErr) {
      console.warn('Could not delete Drive file (proceeding with DB cleanup):', driveErr.message);
    }

    await prisma.applicantDocument.delete({ where: { id: doc.id } });

    await recordAuditLog({
      module: 'applicant',
      action: 'delete_document',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Xóa tài liệu "${doc.tenTaiLieu}" khỏi hồ sơ ${applicant.hoTen}`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
