// API: /api/public/register/[chiBoId] — Public QR self-declaration metadata (GET) & submission (POST)
export const dynamic = 'force-dynamic';

import prisma from '../../../../lib/prisma';
import { normalizeDateInput, calculateExpiryDate, getVNTodayISO } from '../../../../lib/dateUtils';
import { recordAuditLog } from '../../../../lib/auditLog';
import { checkAiAvailability } from '../../../../lib/geminiAi';
import { createRateLimiter, getClientIp } from '../../../../lib/rateLimit';
import { notifyZaloStatusEvent } from '../../../../lib/zaloBotService';
import {
  createDriveClient,
  ensureApplicantDossierFolder,
  uploadBufferToDrive,
  sanitizeDriveSegment,
} from '../../../../lib/driveClient';

const ALLOWED_QR_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_QR_FILE_BYTES = 8 * 1024 * 1024;

const allowPublicRegister = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  maxKeys: 2000,
});

export async function GET(request, { params }) {
  try {
    const { chiBoId } = await params;
    if (!chiBoId) {
      return Response.json({ error: 'Thiếu mã đơn vị Chi bộ.' }, { status: 400 });
    }

    const chiBo = await prisma.chiBo.findUnique({
      where: { id: chiBoId },
      select: { id: true, ten: true, biThu: true },
    });
    if (!chiBo) {
      return Response.json({ error: 'Liên kết đăng ký không tồn tại hoặc Chi bộ đã bị xóa.' }, { status: 404 });
    }

    const avail = await checkAiAvailability({ feature: 'ocr' }).catch(() => ({ ok: false }));
    return Response.json({
      chiBo,
      ocrEnabled: Boolean(avail?.ok),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { chiBoId } = await params;
    const ip = getClientIp(request);
    if (!allowPublicRegister(`reg:${ip}`)) {
      return Response.json(
        { error: 'Bạn đã gửi quá nhiều lần trong ít phút. Vui lòng thử lại sau 15 phút.' },
        { status: 429 }
      );
    }

    const chiBo = await prisma.chiBo.findUnique({
      where: { id: chiBoId },
      select: { id: true, ten: true },
    });
    if (!chiBo) {
      return Response.json({ error: 'Đơn vị Chi bộ không tồn tại.' }, { status: 404 });
    }

    const contentType = request.headers.get('content-type') || '';
    let body = {};
    const uploadedAttachments = [];

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData();
      body = {
        hoTen: fd.get('hoTen'),
        cccd: fd.get('cccd'),
        ngaySinh: fd.get('ngaySinh'),
        soDienThoai: fd.get('soDienThoai'),
        email: fd.get('email'),
        thoiGianHocNhanThucDang: fd.get('thoiGianHocNhanThucDang'),
        thoiGianHetHanNhanThucDang: fd.get('thoiGianHetHanNhanThucDang'),
        website: fd.get('website'),
      };
      const ocrFile = fd.get('ocrFile');
      if (ocrFile && typeof ocrFile.arrayBuffer === 'function' && ocrFile.size > 0) {
        uploadedAttachments.push({
          file: ocrFile,
          loaiTaiLieu: String(fd.get('ocrDocType') || 'khac').trim(),
          tenTaiLieu: String(fd.get('ocrTitle') || 'Giấy tờ quét tự khai (OCR)').trim(),
        });
      }
      // Support multiple attachments (attachFiles[]) + legacy single attachFile
      const multiFiles = fd.getAll('attachFiles');
      const multiTypes = fd.getAll('attachDocTypes');
      const multiTitles = fd.getAll('attachTitles');
      multiFiles.slice(0, 8).forEach((f, idx) => {
        if (f && typeof f.arrayBuffer === 'function' && f.size > 0) {
          uploadedAttachments.push({
            file: f,
            loaiTaiLieu: String(multiTypes[idx] || 'don_xin_vao_dang').trim(),
            tenTaiLieu: String(multiTitles[idx] || f.name || `Tài liệu tự khai ${idx + 1}`).trim(),
          });
        }
      });
      const legacyFile = fd.get('attachFile');
      if (legacyFile && typeof legacyFile.arrayBuffer === 'function' && legacyFile.size > 0) {
        uploadedAttachments.push({
          file: legacyFile,
          loaiTaiLieu: String(fd.get('attachDocType') || 'don_xin_vao_dang').trim(),
          tenTaiLieu: String(fd.get('attachTitle') || legacyFile.name || 'Tài liệu tự khai').trim(),
        });
      }
    } else {
      body = await request.json().catch(() => ({}));
    }
    // Honeypot check
    if (String(body?.website || '').trim()) {
      return Response.json({ success: true, id: 'ok' }, { status: 201 });
    }

    const hoTen = String(body?.hoTen || '').trim();
    const rawCccd = String(body?.cccd || '').trim();
    const ngaySinh = normalizeDateInput(body?.ngaySinh || '');
    const soDienThoai = String(body?.soDienThoai || '').trim().slice(0, 20);
    const email = String(body?.email || '').trim().slice(0, 120);
    const thoiGianHocNhanThucDang = normalizeDateInput(body?.thoiGianHocNhanThucDang || '');
    const thoiGianHetHanNhanThucDang =
      normalizeDateInput(body?.thoiGianHetHanNhanThucDang || '') ||
      calculateExpiryDate(thoiGianHocNhanThucDang);

    if (hoTen.length < 2 || hoTen.length > 120) {
      return Response.json({ error: 'Vui lòng nhập đầy đủ Họ và Tên hợp lệ.' }, { status: 400 });
    }

    const normalizedCccd = rawCccd ? rawCccd : null;
    if (normalizedCccd && !/^\d{12}$/.test(normalizedCccd)) {
      return Response.json({ error: 'Số Căn cước công dân phải gồm đúng 12 chữ số (hoặc để trống).' }, { status: 400 });
    }

    if (normalizedCccd) {
      const existing = await prisma.applicant.findUnique({ where: { cccd: normalizedCccd } });
      if (existing) {
        return Response.json(
          { error: `Số Căn cước ${normalizedCccd} đã được đăng ký trong hệ thống trước đó.` },
          { status: 400 }
        );
      }
    }

    const templates = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });
    const quyTrinhData = templates.map((t) => ({
      soThuTu: t.soThuTu,
      tenQuyTrinh: t.tenQuyTrinh,
      trangThai: 'chua_bat_dau',
      ngayCapNhat: '',
      gioCapNhat: '',
      ghiChu: '',
      nguoiCapNhat: '',
      lyDoTuChoi: '',
    }));

    const created = await prisma.applicant.create({
      data: {
        cccd: normalizedCccd,
        hoTen,
        ngaySinh,
        soDienThoai,
        email,
        chiBoDangBo: chiBo.ten,
        thoiGianHocNhanThucDang,
        thoiGianHetHanNhanThucDang,
        ngayTao: getVNTodayISO(),
        trangThaiDuyet: 'cho_duyet',
        nguoiTaoEmail: email,
        quyTrinh: { create: quyTrinhData },
      },
      select: {
        id: true,
        cccd: true,
        hoTen: true,
        chiBoDangBo: true,
        trangThaiDuyet: true,
      },
    });

    let uploadedDocCount = 0;
    let driveWarning = '';
    if (uploadedAttachments.length > 0) {
      const validAttachments = [];
      for (const item of uploadedAttachments) {
        const mime = String(item.file.type || '').toLowerCase();
        if (!ALLOWED_QR_MIME.has(mime)) continue;
        const buf = Buffer.from(await item.file.arrayBuffer());
        if (buf.length === 0 || buf.length > MAX_QR_FILE_BYTES) continue;
        validAttachments.push({ ...item, buffer: buf, mimeType: mime });
      }
      if (validAttachments.length > 0) {
        try {
          const { drive, rootFolderId } = await createDriveClient();
          const folderId = await ensureApplicantDossierFolder(drive, rootFolderId, created);
          for (const att of validAttachments) {
            const safeName = `${sanitizeDriveSegment(att.tenTaiLieu, 'Tai-lieu')}-${Date.now()}-${att.file.name || 'file'}`;
            const uploaded = await uploadBufferToDrive(drive, {
              buffer: att.buffer,
              fileName: safeName,
              mimeType: att.mimeType,
              parentId: folderId,
            });
            const stepMap = {
              don_xin_vao_dang: 1,
              ly_lich: 2,
              nhan_thuc_dang: 3,
              gioi_thieu: 4,
            };
            await prisma.applicantDocument.create({
              data: {
                applicantId: created.id,
                soThuTu: stepMap[att.loaiTaiLieu] || 1,
                loaiTaiLieu: att.loaiTaiLieu,
                tenTaiLieu: att.tenTaiLieu,
                fileName: att.file.name || safeName,
                mimeType: att.mimeType,
                sizeBytes: uploaded.size || att.buffer.length,
                driveFileId: uploaded.id,
                driveFolderId: folderId,
                driveWebViewLink: uploaded.webViewLink,
                uploadedBy: `${created.hoTen} (QR)`,
                uploadedRole: 'public',
              },
            });
            uploadedDocCount += 1;
          }
        } catch (driveErr) {
          console.warn('[Public QR Drive Upload]', driveErr.message);
          driveWarning = driveErr.message;
        }
      }
    }

    await recordAuditLog({
      module: 'applicant',
      action: 'public_qr_register',
      entityId: created.id,
      entityName: created.hoTen,
      chiBoDangBo: created.chiBoDangBo,
      actor: { actorId: '', actorName: 'Quần chúng tự khai (QR)', actorRole: 'public' },
      summary: `Quần chúng "${created.hoTen}" tự khai hồ sơ qua mã QR của ${created.chiBoDangBo} (Chờ duyệt${uploadedDocCount > 0 ? `, kèm ${uploadedDocCount} tài liệu Drive` : ''})`,
    });

    notifyZaloStatusEvent({
      type: 'public_qr_register',
      applicant: created,
    }).catch(() => {});

    return Response.json(
      { success: true, applicant: created, uploadedDocCount, driveWarning },
      { status: 201 }
    );
  } catch (err) {
    return Response.json({ error: err.message || 'Không thể gửi phiếu tự khai.' }, { status: 500 });
  }
}
