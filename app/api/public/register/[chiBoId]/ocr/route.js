// API: /api/public/register/[chiBoId]/ocr — Rate-limited AI OCR helper for self-declaration QR page
export const dynamic = 'force-dynamic';

import prisma from '../../../../../lib/prisma';
import { calculateExpiryDate, normalizeDateInput } from '../../../../../lib/dateUtils';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runMultimodalStructuredGemini,
} from '../../../../../lib/geminiAi';
import { createRateLimiter, getClientIp } from '../../../../../lib/rateLimit';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const allowPublicOcr = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 6,
  maxKeys: 2000,
});

const PUBLIC_OCR_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      description: 'Loại giấy tờ (VD: Căn cước công dân, Giấy chứng nhận Nhận thức về Đảng)',
    },
    hoTen: {
      type: 'string',
      description: 'Họ và tên đầy đủ có dấu tiếng Việt (trên CCCD ở mục Họ và tên / Full name)',
    },
    cccd: {
      type: 'string',
      description: 'Số định danh cá nhân / Số CCCD gồm đúng 12 chữ số',
    },
    ngaySinh: {
      type: 'string',
      description: 'Ngày, tháng, năm sinh trên CCCD (mục Ngày sinh / Date of birth) chuẩn hóa dd/mm/yyyy, VD: 15/08/1998',
    },
    soDienThoai: { type: 'string', description: 'Số điện thoại nếu có trong giấy tờ, ngược lại để ""' },
    email: { type: 'string', description: 'Email nếu có trong giấy tờ, ngược lại để ""' },
    thoiGianHocNhanThucDang: {
      type: 'string',
      description: 'Ngày cấp hoặc ngày học Giấy chứng nhận Nhận thức về Đảng (dd/mm/yyyy), nếu là ảnh CCCD thì để ""',
    },
    thoiGianHetHanNhanThucDang: {
      type: 'string',
      description: 'Ngày hết hạn GCN Nhận thức Đảng (dd/mm/yyyy) nếu có ghi rõ, ngược lại để ""',
    },
    confidenceNote: { type: 'string', description: 'Ghi chú ngắn về độ rõ ảnh hoặc mục cần kiểm tra lại' },
  },
  required: [
    'documentType',
    'hoTen',
    'cccd',
    'ngaySinh',
    'soDienThoai',
    'email',
    'thoiGianHocNhanThucDang',
    'thoiGianHetHanNhanThucDang',
    'confidenceNote',
  ],
};

export async function POST(request, { params }) {
  try {
    const { chiBoId } = await params;
    if (!allowPublicOcr(`ocr:${getClientIp(request)}`)) {
      return Response.json(
        { error: 'Bạn đã quét AI quá số lượt cho phép trong 15 phút. Vui lòng nhập tay hoặc thử lại sau.' },
        { status: 429 }
      );
    }

    const chiBo = await prisma.chiBo.findUnique({ where: { id: chiBoId }, select: { id: true } });
    if (!chiBo) {
      return Response.json({ error: 'Đơn vị Chi bộ không tồn tại.' }, { status: 404 });
    }

    const avail = await checkAiAvailability({ feature: 'ocr' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return Response.json({ error: 'Vui lòng chọn ảnh hoặc PDF.' }, { status: 400 });
    }

    const mimeType = String(file.type || '').toLowerCase();
    if (!ALLOWED_MIME.has(mimeType)) {
      return Response.json({ error: 'Chỉ hỗ trợ JPG, PNG, WEBP hoặc PDF.' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > MAX_FILE_BYTES) {
      return Response.json({ error: 'Tệp vượt quá 8 MB.' }, { status: 400 });
    }

    const aiResult = await runMultimodalStructuredGemini({
      apiKey: avail.config.apiKey,
      model: avail.config.fastModel,
      preferFast: true,
      autoFallback: avail.config.autoFallback,
      systemInstruction: [
        'Bạn là hệ thống OCR trích xuất chính xác thông tin từ Căn cước công dân (CCCD) Việt Nam hoặc Giấy chứng nhận học lớp Bồi dưỡng Nhận thức về Đảng.',
        'Nếu là thẻ CCCD: phải đọc kỹ mục "Số / No." (12 chữ số -> cccd), "Họ và tên / Full name" (-> hoTen có dấu tiếng Việt) và "Ngày sinh / Date of birth" (-> ngaySinh định dạng dd/mm/yyyy, đổi dấu chấm thành dấu gạch chéo nếu có).',
        'Không bịa thông tin không thấy trong ảnh; mục nào không có thì trả chuỗi rỗng "".',
      ].join('\n'),
      promptText: 'Đọc ảnh/PDF đính kèm và trích xuất họ tên, số CCCD, ngày tháng năm sinh (dd/mm/yyyy) và ngày học Nhận thức Đảng (nếu có).',
      files: [{ mimeType, base64: buf.toString('base64') }],
      schema: PUBLIC_OCR_SCHEMA,
      validateData: (d) => (d && typeof d === 'object' ? { ok: true } : { ok: false, reason: 'Thiếu dữ liệu' }),
    });

    const raw = aiResult.data || {};
    const cleanDob = String(raw.ngaySinh || '').replace(/\./g, '/').trim();
    const cleanHoc = String(raw.thoiGianHocNhanThucDang || '').replace(/\./g, '/').trim();
    const cleanHetHan = String(raw.thoiGianHetHanNhanThucDang || '').replace(/\./g, '/').trim();
    const hoc = normalizeDateInput(cleanHoc);
    const hetHan = normalizeDateInput(cleanHetHan) || calculateExpiryDate(hoc);
    const digitsCccd = String(raw.cccd || '').replace(/\D/g, '');

    return Response.json({
      success: true,
      model: aiResult.model,
      extracted: {
        documentType: String(raw.documentType || '').trim(),
        hoTen: String(raw.hoTen || '').trim(),
        cccd: digitsCccd.length === 12 ? digitsCccd : '',
        ngaySinh: normalizeDateInput(cleanDob),
        soDienThoai: String(raw.soDienThoai || '').trim(),
        email: String(raw.email || '').trim(),
        thoiGianHocNhanThucDang: hoc,
        thoiGianHetHanNhanThucDang: hetHan,
        confidenceNote: String(raw.confidenceNote || '').trim(),
      },
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    return Response.json({ error: err.message || 'Lỗi quét OCR.' }, { status: 500 });
  }
}
