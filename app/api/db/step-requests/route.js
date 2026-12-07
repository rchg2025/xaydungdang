// API: /api/db/step-requests — GET, POST (Chi bộ submit step transition), PATCH (Admin/BTV approve/reject)
export const dynamic = 'force-dynamic';

import prisma from '../../../lib/prisma';
import { STATUS_LABELS } from '../../../lib/constants';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { getVNTodayISO, getVNTimeString } from '../../../lib/dateUtils';
import { notifyZaloStatusEvent } from '../../../lib/zaloBotService';
import {
  createDriveClient,
  ensureApplicantDossierFolder,
  uploadBufferToDrive,
  sanitizeDriveSegment,
} from '../../../lib/driveClient';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_PROOF_BYTES = 10 * 1024 * 1024;

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập để xem đề xuất chuyển bước.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status')?.trim() || '';
    const applicantId = searchParams.get('applicantId')?.trim() || '';

    const where = {};
    if (status) where.status = status;
    if (applicantId) where.applicantId = applicantId;
    if (actor.actorRole === 'thanh_vien') {
      where.chiBoDangBo = actor.actorChiBo || '__none__';
    }

    const requests = await prisma.stepChangeRequest.findMany({
      where,
      include: {
        applicant: {
          select: {
            id: true,
            hoTen: true,
            cccd: true,
            chiBoDangBo: true,
            deletedAt: true,
          },
        },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const visible = requests.filter((r) => r.applicant && !r.applicant.deletedAt);
    return Response.json(visible);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập để gửi đề nghị chuyển bước.' }, { status: 401 });
    }

    const contentType = request.headers.get('content-type') || '';
    let applicantId = '';
    let soThuTu = 0;
    let targetStatus = '';
    let note = '';
    let proofFile = null;

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData();
      applicantId = String(fd.get('applicantId') || '').trim();
      soThuTu = Number.parseInt(String(fd.get('soThuTu') || '0'), 10);
      targetStatus = String(fd.get('targetStatus') || '').trim();
      note = String(fd.get('note') || '').trim().slice(0, 500);
      const f = fd.get('file');
      if (f && typeof f.arrayBuffer === 'function' && f.size > 0) {
        proofFile = f;
      }
    } else {
      const body = await request.json().catch(() => ({}));
      applicantId = String(body?.applicantId || '').trim();
      soThuTu = Number.parseInt(String(body?.soThuTu || '0'), 10);
      targetStatus = String(body?.targetStatus || '').trim();
      note = String(body?.note || '').trim().slice(0, 500);
    }

    if (!applicantId || !soThuTu || !STATUS_LABELS[targetStatus]) {
      return Response.json(
        { error: 'Thiếu mã hồ sơ, bước quy trình hoặc trạng thái đề xuất không hợp lệ.' },
        { status: 400 }
      );
    }

    const applicant = await prisma.applicant.findFirst({
      where: { id: applicantId, deletedAt: null },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    });
    if (!applicant) {
      return Response.json({ error: 'Không tìm thấy hồ sơ quần chúng.' }, { status: 404 });
    }

    if (actor.actorRole === 'thanh_vien' && (!actor.actorChiBo || applicant.chiBoDangBo !== actor.actorChiBo)) {
      return Response.json(
        { error: 'Bạn chỉ được gửi đề nghị chuyển bước cho hồ sơ thuộc Chi bộ/Đảng bộ của mình.' },
        { status: 403 }
      );
    }

    const step = (applicant.quyTrinh || []).find((s) => s.soThuTu === soThuTu);
    if (!step) {
      return Response.json({ error: `Không tìm thấy Bước ${soThuTu} trong hồ sơ này.` }, { status: 404 });
    }

    const existingPending = await prisma.stepChangeRequest.findFirst({
      where: { applicantId: applicant.id, soThuTu, status: 'pending' },
    });
    if (existingPending) {
      return Response.json(
        { error: `Bước ${soThuTu} của "${applicant.hoTen}" đang có đề xuất chờ duyệt rồi.` },
        { status: 400 }
      );
    }

    let documentId = '';
    let documentName = '';

    if (proofFile) {
      const mimeType = String(proofFile.type || '').toLowerCase();
      if (!ALLOWED_MIME.has(mimeType)) {
        return Response.json({ error: 'Tệp minh chứng chỉ hỗ trợ PDF, JPG, PNG, WEBP hoặc GIF.' }, { status: 400 });
      }
      const buffer = Buffer.from(await proofFile.arrayBuffer());
      if (buffer.length > MAX_PROOF_BYTES) {
        return Response.json({ error: 'Tệp minh chứng vượt quá 10 MB.' }, { status: 400 });
      }

      const { drive, rootFolderId } = await createDriveClient({ readonly: false });
      const folderId = await ensureApplicantDossierFolder(drive, rootFolderId, applicant);
      const rawName = String(proofFile.name || 'minh-chung').trim();
      const driveFileName = `B${soThuTu}_DeXuat_${Date.now()}_${sanitizeDriveSegment(rawName, 'minh-chung')}`;
      const uploaded = await uploadBufferToDrive(drive, {
        buffer,
        fileName: driveFileName,
        mimeType,
        parentId: folderId,
      });

      const docTitle = `Minh chứng đề xuất Bước ${soThuTu} (${rawName})`.slice(0, 160);
      const doc = await prisma.applicantDocument.create({
        data: {
          applicantId: applicant.id,
          soThuTu,
          loaiTaiLieu: 'nghi_quyet',
          tenTaiLieu: docTitle,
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
      documentId = doc.id;
      documentName = rawName;
    }

    const reqRow = await prisma.stepChangeRequest.create({
      data: {
        applicantId: applicant.id,
        soThuTu,
        tenQuyTrinh: step.tenQuyTrinh,
        targetStatus,
        note,
        documentId,
        documentName,
        chiBoDangBo: applicant.chiBoDangBo,
        requestedBy: actor.actorName || actor.actorUsername || '',
        requestedById: actor.actorId || '',
        status: 'pending',
      },
      include: {
        applicant: {
          select: { id: true, hoTen: true, cccd: true, chiBoDangBo: true },
        },
      },
    });

    await recordAuditLog({
      module: 'process',
      action: 'request_step_change',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Đề nghị chuyển Bước ${soThuTu} (${step.tenQuyTrinh}) của "${applicant.hoTen}" → ${STATUS_LABELS[targetStatus]}`,
    });

    notifyZaloStatusEvent({
      type: 'step_request_created',
      applicant,
      step: { soThuTu, tenQuyTrinh: step.tenQuyTrinh, targetStatus },
      toLabel: STATUS_LABELS[targetStatus] || targetStatus,
      actorName: actor.actorName || actor.actorUsername || '',
      note,
    }).catch(() => {});

    return Response.json(reqRow, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message || 'Lỗi tạo đề nghị chuyển bước.' }, { status: err.status || 500 });
  }
}

export async function PATCH(request) {
  try {
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền duyệt đề nghị chuyển bước.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    const decision = String(body?.decision || '').trim();
    const reviewNote = String(body?.reviewNote || '').trim().slice(0, 400);

    if (!id || !['approve', 'reject'].includes(decision)) {
      return Response.json({ error: 'Thiếu mã đề nghị hoặc quyết định duyệt không hợp lệ.' }, { status: 400 });
    }

    const reqRow = await prisma.stepChangeRequest.findUnique({
      where: { id },
      include: { applicant: { select: { id: true, hoTen: true, chiBoDangBo: true, deletedAt: true } } },
    });
    if (!reqRow || !reqRow.applicant || reqRow.applicant.deletedAt) {
      return Response.json({ error: 'Không tìm thấy đề nghị chuyển bước.' }, { status: 404 });
    }
    if (reqRow.status !== 'pending') {
      return Response.json({ error: 'Đề nghị này đã được xử lý trước đó.' }, { status: 400 });
    }

    const now = new Date();
    const updatedReq = await prisma.$transaction(async (tx) => {
      const saved = await tx.stepChangeRequest.update({
        where: { id: reqRow.id },
        data: {
          status: decision === 'approve' ? 'approved' : 'rejected',
          reviewedBy: actor.actorName || actor.actorUsername || '',
          reviewNote,
          reviewedAt: now,
        },
        include: {
          applicant: {
            select: { id: true, hoTen: true, cccd: true, chiBoDangBo: true },
          },
        },
      });

      if (decision === 'approve') {
        const step = await tx.processStep.findUnique({
          where: { applicantId_soThuTu: { applicantId: reqRow.applicantId, soThuTu: reqRow.soThuTu } },
        });
        if (step) {
          const combinedNote = [reqRow.note, reviewNote].filter(Boolean).join(' · ') || step.ghiChu || '';
          await tx.processStep.update({
            where: { id: step.id },
            data: {
              trangThai: reqRow.targetStatus,
              ngayCapNhat: getVNTodayISO(now),
              gioCapNhat: getVNTimeString(now),
              nguoiCapNhat: actor.actorName || actor.actorUsername || step.nguoiCapNhat || '',
              ghiChu: combinedNote,
            },
          });
        }
      }

      return saved;
    });

    await recordAuditLog({
      module: 'process',
      action: decision === 'approve' ? 'approve_step_request' : 'reject_step_request',
      entityId: reqRow.applicantId,
      entityName: reqRow.applicant.hoTen,
      chiBoDangBo: reqRow.chiBoDangBo,
      actor,
      summary: `${decision === 'approve' ? 'Duyệt' : 'Từ chối'} đề nghị Bước ${reqRow.soThuTu} (${STATUS_LABELS[reqRow.targetStatus] || reqRow.targetStatus}) của "${reqRow.applicant.hoTen}"`,
    });

    notifyZaloStatusEvent({
      type: 'step_request_reviewed',
      applicant: reqRow.applicant,
      step: { soThuTu: reqRow.soThuTu, tenQuyTrinh: reqRow.tenQuyTrinh, decision },
      toLabel: STATUS_LABELS[reqRow.targetStatus] || reqRow.targetStatus,
      actorName: actor.actorName || actor.actorUsername || '',
      note: reviewNote || reqRow.note || '',
    }).catch(() => {});

    return Response.json(updatedReq);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
