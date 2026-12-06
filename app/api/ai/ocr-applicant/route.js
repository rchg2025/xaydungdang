import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { calculateExpiryDate, normalizeDateInput } from '../../../lib/dateUtils';
import { normalizeVietnamese } from '../../../lib/textUtils';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runMultimodalStructuredGemini,
} from '../../../lib/geminiAi';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const OCR_SCHEMA = {
  type: 'object',
  properties: {
    documentType: { type: 'string', description: 'Loại giấy tờ nhận diện được (VD: Giấy chứng nhận Nhận thức Đảng, CCCD, Đơn xin vào Đảng)' },
    hoTen: { type: 'string', description: 'Họ và tên viết hoa hoặc đúng chính tả tiếng Việt, hoặc chuỗi rỗng' },
    cccd: { type: 'string', description: 'Số CCCD 12 chữ số nếu có, hoặc chuỗi rỗng' },
    ngaySinh: { type: 'string', description: 'Ngày sinh dd/mm/yyyy hoặc năm sinh YYYY, hoặc chuỗi rỗng' },
    soDienThoai: { type: 'string', description: 'Số điện thoại nếu có, hoặc chuỗi rỗng' },
    email: { type: 'string', description: 'Email nếu có, hoặc chuỗi rỗng' },
    chiBoGoiY: { type: 'string', description: 'Tên Chi bộ / Đảng bộ / đơn vị công tác ghi trên giấy tờ, hoặc chuỗi rỗng' },
    thoiGianHocNhanThucDang: { type: 'string', description: 'Ngày cấp giấy chứng nhận / ngày học lớp Nhận thức về Đảng theo định dạng dd/mm/yyyy, hoặc chuỗi rỗng' },
    thoiGianHetHanNhanThucDang: { type: 'string', description: 'Ngày hết hạn nếu ghi rõ (dd/mm/yyyy), hoặc chuỗi rỗng' },
    confidenceNote: { type: 'string', description: 'Ghi chú độ rõ nét của ảnh/tài liệu và các mục cần cán bộ kiểm tra lại' },
  },
  required: [
    'documentType',
    'hoTen',
    'cccd',
    'ngaySinh',
    'soDienThoai',
    'email',
    'chiBoGoiY',
    'thoiGianHocNhanThucDang',
    'thoiGianHetHanNhanThucDang',
    'confidenceNote',
  ],
};

function matchChiBoFromList(rawName, chiBoNames) {
  const s = String(rawName || '').trim();
  if (!s) return '';
  if (chiBoNames.includes(s)) return s;
  const norm = normalizeVietnamese(s);
  return (
    chiBoNames.find((n) => normalizeVietnamese(n) === norm) ||
    chiBoNames.find((n) => normalizeVietnamese(n).includes(norm) || norm.includes(normalizeVietnamese(n))) ||
    ''
  );
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập tài khoản cán bộ để sử dụng OCR AI.' }, { status: 401 });
    }

    const avail = await checkAiAvailability({ feature: 'ocr' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return Response.json({ error: 'Vui lòng chọn file ảnh hoặc PDF để quét.' }, { status: 400 });
    }

    const mimeType = String(file.type || '').toLowerCase();
    if (!ALLOWED_MIME.has(mimeType)) {
      return Response.json(
        { error: 'Chỉ hỗ trợ định dạng ảnh (JPG, PNG, WEBP) hoặc PDF.' },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > MAX_FILE_BYTES) {
      return Response.json({ error: 'Kích thước tệp tối đa là 8 MB.' }, { status: 400 });
    }

    const chiBos = await prisma.chiBo.findMany({ select: { ten: true }, orderBy: { ten: 'asc' } });
    const chiBoNames = chiBos.map((c) => c.ten).filter(Boolean);

    const systemInstruction = [
      'Bạn là hệ thống OCR trích xuất thông tin hồ sơ phát triển Đảng Việt Nam.',
      'Hãy đọc kỹ hình ảnh hoặc PDF được cung cấp (có thể là Căn cước công dân, Giấy chứng nhận học lớp Bồi dưỡng Nhận thức về Đảng, hoặc Đơn xin vào Đảng).',
      'Trích xuất chính xác chữ tiếng Việt có dấu, chuẩn hóa ngày tháng thành dd/mm/yyyy nếu đọc rõ ngày/tháng/năm; thông tin nào không có trong tài liệu thì để chuỗi rỗng "". Tuyệt đối không đoán mò số CCCD hoặc ngày tháng.',
    ].join('\n');

    const promptText = `Hãy trích xuất dữ liệu có cấu trúc từ tài liệu đính kèm. Danh sách Chi bộ/Đảng bộ hiện có trong hệ thống để đối chiếu: ${JSON.stringify(chiBoNames)}.`;

    const aiResult = await runMultimodalStructuredGemini({
      apiKey: avail.config.apiKey,
      model: avail.config.fastModel,
      preferFast: true,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      promptText,
      files: [{ mimeType, base64: buf.toString('base64'), name: file.name || 'document' }],
      schema: OCR_SCHEMA,
      validateData: (d) =>
        d && typeof d === 'object' && 'hoTen' in d && 'documentType' in d
          ? { ok: true }
          : { ok: false, reason: 'JSON OCR không đúng cấu trúc.' },
    });

    const d = aiResult.data || {};
    const hocDate = normalizeDateInput(d.thoiGianHocNhanThucDang);
    const rawExpiry = normalizeDateInput(d.thoiGianHetHanNhanThucDang);
    const finalExpiry = rawExpiry || calculateExpiryDate(hocDate, 5);

    const matchedChiBo =
      actor.actorRole === 'thanh_vien'
        ? actor.actorChiBo || ''
        : matchChiBoFromList(d.chiBoGoiY, chiBoNames);

    const extracted = {
      documentType: String(d.documentType || 'Tài liệu'),
      hoTen: String(d.hoTen || '').trim(),
      cccd: String(d.cccd || '').replace(/\D/g, '').slice(0, 12),
      ngaySinh: normalizeDateInput(d.ngaySinh),
      soDienThoai: String(d.soDienThoai || '').trim(),
      email: String(d.email || '').trim(),
      chiBoGoiY: String(d.chiBoGoiY || '').trim(),
      chiBoDangBo: matchedChiBo,
      thoiGianHocNhanThucDang: hocDate,
      thoiGianHetHanNhanThucDang: finalExpiry,
      confidenceNote: String(d.confidenceNote || '').trim(),
    };

    await recordAuditLog({
      module: 'ai',
      action: 'ocr',
      entityName: extracted.documentType,
      chiBoDangBo: matchedChiBo || actor.actorChiBo || '',
      actor,
      summary: `AI OCR (${aiResult.modelUsed}) quét tài liệu "${extracted.documentType}" (${file.name || 'upload'})`,
    });

    return Response.json({
      extracted,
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
    return Response.json({ error: `Lỗi AI OCR tài liệu: ${err.message}` }, { status: 500 });
  }
}
