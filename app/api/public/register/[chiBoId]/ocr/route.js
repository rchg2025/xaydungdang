// API: /api/public/register/[chiBoId]/ocr — Rate-limited AI OCR helper for self-declaration QR page
export const dynamic = 'force-dynamic';

import prisma from '../../../../../lib/prisma';
import { calculateExpiryDate, normalizeDateInput } from '../../../../../lib/dateUtils';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runMultimodalStructuredGemini,
} from '../../../../../lib/geminiAi';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const OCR_WINDOW_MS = 15 * 60 * 1000;
const MAX_OCR_PER_WINDOW = 6;
const ocrBuckets = new Map();

function getClientIp(request) {
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  return xff || realIp || 'unknown';
}

function checkOcrRate(ip) {
  const now = Date.now();
  const key = `ocr:${ip}`;
  const list = (ocrBuckets.get(key) || []).filter((ts) => now - ts < OCR_WINDOW_MS);
  if (list.length >= MAX_OCR_PER_WINDOW) {
    ocrBuckets.set(key, list);
    return false;
  }
  list.push(now);
  ocrBuckets.set(key, list);
  return true;
}

const PUBLIC_OCR_SCHEMA = {
  type: 'object',
  properties: {
    documentType: { type: 'string' },
    hoTen: { type: 'string' },
    cccd: { type: 'string' },
    ngaySinh: { type: 'string' },
    soDienThoai: { type: 'string' },
    email: { type: 'string' },
    thoiGianHocNhanThucDang: { type: 'string' },
    thoiGianHetHanNhanThucDang: { type: 'string' },
    confidenceNote: { type: 'string' },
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
    if (!checkOcrRate(getClientIp(request))) {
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
      systemInstruction:
        'Trích xuất thông tin từ ảnh CCCD hoặc Giấy chứng nhận Nhận thức về Đảng để điền sẵn phiếu tự khai. Chuẩn hóa ngày dd/mm/yyyy, không bịa thông tin không thấy trong ảnh.',
      promptText: 'Đọc ảnh đính kèm và trích xuất thông tin cá nhân + ngày học Nhận thức Đảng (nếu có).',
      files: [{ mimeType, base64: buf.toString('base64') }],
      schema: PUBLIC_OCR_SCHEMA,
      validateData: (d) => (d && typeof d === 'object' ? { ok: true } : { ok: false, reason: 'Thiếu dữ liệu' }),
    });

    const raw = aiResult.data || {};
    const hoc = normalizeDateInput(raw.thoiGianHocNhanThucDang || '');
    const hetHan = normalizeDateInput(raw.thoiGianHetHanNhanThucDang || '') || calculateExpiryDate(hoc);
    const digitsCccd = String(raw.cccd || '').replace(/\D/g, '');

    return Response.json({
      success: true,
      model: aiResult.model,
      extracted: {
        documentType: String(raw.documentType || '').trim(),
        hoTen: String(raw.hoTen || '').trim(),
        cccd: digitsCccd.length === 12 ? digitsCccd : '',
        ngaySinh: normalizeDateInput(raw.ngaySinh || ''),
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
