import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { getEffectiveExpiryDate, getExpiryStatus } from '../../../lib/dateUtils';
import { STATUSES, STATUS_LABELS } from '../../../lib/constants';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runMultimodalStructuredGemini,
} from '../../../lib/geminiAi';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 4;

const PRECHECK_SCHEMA = {
  type: 'object',
  properties: {
    overallVerdict: {
      type: 'string',
      enum: ['dat', 'can_bo_sung', 'khong_hop_le'],
      description: 'Đánh giá tham mưu tổng thể: dat (Đủ điều kiện), can_bo_sung (Cần bổ sung/rà soát thêm), khong_hop_le (Sai lệch/hết hạn nghiêm trọng)',
    },
    summary: { type: 'string', description: 'Tóm tắt nhận xét 2-3 câu đối chiếu giữa hồ sơ scan và dữ liệu hệ thống' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          status: { type: 'string', enum: ['pass', 'warn', 'fail'] },
          detail: { type: 'string' },
        },
        required: ['item', 'status', 'detail'],
      },
    },
    missingOrMismatched: {
      type: 'array',
      items: { type: 'string' },
      description: 'Danh sách điểm còn thiếu hoặc chưa khớp giữa các trang/hệ thống',
    },
    recommendedAction: { type: 'string', description: 'Khuyến nghị bước xử lý tiếp theo cho cán bộ/Chi bộ' },
  },
  required: ['overallVerdict', 'summary', 'checks', 'missingOrMismatched', 'recommendedAction'],
};

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền tiền kiểm hồ sơ AI.' },
        { status: 403 }
      );
    }

    const avail = await checkAiAvailability({ feature: 'ocr' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const formData = await request.formData();
    const applicantId = String(formData.get('applicantId') || '').trim();
    const stepNumberRaw = Number(formData.get('stepNumber') || 0);
    const checklistNote = String(formData.get('checklistNote') || '').trim().slice(0, 400);
    const uploaded = formData.getAll('files').filter((f) => f && typeof f.arrayBuffer === 'function');

    if (!applicantId) {
      return Response.json({ error: 'Thiếu mã hồ sơ quần chúng.' }, { status: 400 });
    }
    if (uploaded.length === 0) {
      return Response.json({ error: 'Vui lòng đính kèm ít nhất 1 file PDF hoặc ảnh chụp hồ sơ.' }, { status: 400 });
    }
    if (uploaded.length > MAX_FILES) {
      return Response.json({ error: `Tối đa ${MAX_FILES} tệp cho mỗi lần tiền kiểm.` }, { status: 400 });
    }

    const encodedFiles = [];
    for (const file of uploaded) {
      const mimeType = String(file.type || '').toLowerCase();
      if (!ALLOWED_MIME.has(mimeType)) {
        return Response.json({ error: `Tệp "${file.name}" không phải JPG/PNG/WEBP/PDF.` }, { status: 400 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      if (buf.length > MAX_FILE_BYTES) {
        return Response.json({ error: `Tệp "${file.name}" vượt quá 8 MB.` }, { status: 400 });
      }
      encodedFiles.push({ mimeType, base64: buf.toString('base64'), name: file.name || 'dossier' });
    }

    const applicant = await prisma.applicant.findUnique({
      where: { id: applicantId },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    });
    if (!applicant) {
      return Response.json({ error: 'Không tìm thấy hồ sơ quần chúng.' }, { status: 404 });
    }

    const ordered = applicant.quyTrinh || [];
    const stepObj = stepNumberRaw
      ? ordered.find((s) => s.soThuTu === stepNumberRaw)
      : ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI) || ordered[ordered.length - 1];

    const effExpiry = getEffectiveExpiryDate(applicant);
    const expStatus = getExpiryStatus(effExpiry);

    const dbProfile = {
      hoTen: applicant.hoTen,
      cccd: applicant.cccd || '',
      ngaySinh: applicant.ngaySinh || '',
      chiBoDangBo: applicant.chiBoDangBo,
      thoiGianHocNhanThucDang: applicant.thoiGianHocNhanThucDang || '',
      thoiGianHetHanNhanThucDang: effExpiry || '',
      tinhTrangHanNhanThucDang: expStatus,
      buocDangKiemTra: stepObj ? `Bước ${stepObj.soThuTu}/${ordered.length}: ${stepObj.tenQuyTrinh}` : 'Tổng thể hồ sơ',
      trangThaiBuoc: stepObj ? STATUS_LABELS[stepObj.trangThai] || stepObj.trangThai : '',
      yeuCauBoSungCanBo: checklistNote,
    };

    const systemInstruction = [
      'Bạn là Chuyên viên thẩm định tiền kiểm hồ sơ kết nạp Đảng (mang tính tham mưu hỗ trợ cán bộ rà soát, KHÔNG thay thế quyết định của cấp ủy).',
      'Hãy đối chiếu các trang ảnh/PDF đính kèm với dữ liệu hồ sơ đang lưu trong hệ thống:',
      '1. Kiểm tra khớp Họ tên, Ngày sinh, số CCCD (nếu xuất hiện trong bản scan), đơn vị Chi bộ.',
      '2. Kiểm tra tính đầy đủ hình thức văn bản nhìn thấy trong ảnh/PDF (tiêu đề văn bản, ngày tháng năm, chữ ký/con dấu xác nhận nếu văn bản yêu cầu).',
      '3. Đánh giá hiệu lực Giấy chứng nhận Nhận thức về Đảng (thời hạn 60 tháng / 5 năm).',
      'Chỉ kết luận dựa trên những gì thực sự đọc được trong ảnh/PDF và JSON hệ thống; mục nào mờ hoặc chưa có trang chụp đính kèm thì đánh dấu "warn" và ghi rõ cần kiểm tra bản gốc.',
    ].join('\n');

    const promptText = `Thông tin hồ sơ đang lưu trong hệ thống: ${JSON.stringify(dbProfile)}. Hãy kiểm tra ${encodedFiles.length} tệp đính kèm (${encodedFiles.map((f) => f.name).join(', ')}).`;

    const aiResult = await runMultimodalStructuredGemini({
      apiKey: avail.config.apiKey,
      model: avail.config.defaultModel,
      preferFast: false,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      promptText,
      files: encodedFiles,
      schema: PRECHECK_SCHEMA,
      validateData: (d) =>
        d && String(d.summary || '').trim() && Array.isArray(d.checks)
          ? { ok: true }
          : { ok: false, reason: 'Kết quả tiền kiểm chưa đầy đủ.' },
    });

    await recordAuditLog({
      module: 'ai',
      action: 'precheck',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `AI Tiền kiểm (${aiResult.modelUsed}) ${encodedFiles.length} tệp cho hồ sơ ${applicant.hoTen} (${dbProfile.buocDangKiemTra}) → ${aiResult.data.overallVerdict}`,
    });

    return Response.json({
      result: aiResult.data,
      stepLabel: dbProfile.buocDangKiemTra,
      model: aiResult.modelUsed,
      fallbackUsed: aiResult.fallbackUsed,
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json(
        { error: err.message, errorCode: err.errorCode, attempts: err.attempts },
        { status: err.status }
      );
    }
    return Response.json({ error: `Lỗi AI tiền kiểm hồ sơ: ${err.message}` }, { status: 500 });
  }
}
