import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runStructuredGeminiInteraction,
} from '../../../lib/geminiAi';
import { DEFAULT_SMART_FILTERS, STATUS_FILTER_OPTIONS } from '../../../lib/applicantFilters';
import { getVNTodayISO } from '../../../lib/dateUtils';
import { normalizeVietnamese } from '../../../lib/textUtils';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const VALID_STATUSES = new Set(STATUS_FILTER_OPTIONS.map((s) => s.value));
const VALID_HOC = new Set(['', 'da_hoc', 'chua_hoc']);
const VALID_HAN = new Set(['', 'valid', 'expiring_soon', 'expired', 'none']);

const SMART_FILTER_SCHEMA = {
  type: 'object',
  properties: {
    searchTerm: { type: 'string', description: 'Từ khóa tìm theo tên, CCCD, SĐT nếu người dùng nhắc đến người cụ thể; nếu chỉ lọc theo tiêu chí thì để chuỗi rỗng' },
    chiBo: { type: 'string', description: 'Tên Chi bộ / Đảng bộ khớp chính xác nhất trong danh sách cung cấp, hoặc rỗng nếu không chỉ định' },
    statuses: {
      type: 'array',
      items: { type: 'string', enum: ['dang_xu_ly', 'da_gui', 'hoan_thanh', 'cho_xu_ly', 'huy_ho_so'] },
      description: 'Danh sách trạng thái tiến độ phù hợp',
    },
    step: { type: 'string', description: 'Số thứ tự bước quy trình (vd "3") hoặc chuỗi rỗng nếu không lọc theo bước' },
    hocNhanThuc: { type: 'string', enum: ['', 'da_hoc', 'chua_hoc'] },
    hanNhanThuc: { type: 'string', enum: ['', 'valid', 'expiring_soon', 'expired', 'none'] },
    dateFrom: { type: 'string', description: 'YYYY-MM-DD hoặc chuỗi rỗng' },
    dateTo: { type: 'string', description: 'YYYY-MM-DD hoặc chuỗi rỗng' },
    completedFrom: { type: 'string', description: 'YYYY-MM-DD hoặc chuỗi rỗng' },
    completedTo: { type: 'string', description: 'YYYY-MM-DD hoặc chuỗi rỗng' },
    explanation: { type: 'string', description: 'Giải thích ngắn gọn bằng tiếng Việt bộ lọc AI đã hiểu' },
  },
  required: ['searchTerm', 'chiBo', 'statuses', 'step', 'hocNhanThuc', 'hanNhanThuc', 'dateFrom', 'dateTo', 'completedFrom', 'completedTo', 'explanation'],
};

function sanitizeIsoDate(val) {
  const s = String(val || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function resolveChiBoMatch(aiChiBo, chiBoNames) {
  const raw = String(aiChiBo || '').trim();
  if (!raw) return '';
  if (chiBoNames.includes(raw)) return raw;
  const normRaw = normalizeVietnamese(raw);
  const found = chiBoNames.find((name) => normalizeVietnamese(name) === normRaw)
    || chiBoNames.find((name) => normalizeVietnamese(name).includes(normRaw));
  return found || raw;
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Vui lòng đăng nhập tài khoản cán bộ để sử dụng Lọc thông minh AI.' },
        { status: 401 }
      );
    }

    const avail = await checkAiAvailability({ feature: 'smart_filter' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const body = await request.json();
    const query = String(body?.query || '').trim();
    if (!query || query.length < 2) {
      return Response.json({ error: 'Vui lòng nhập yêu cầu tìm kiếm bằng tiếng Việt.' }, { status: 400 });
    }
    if (query.length > 400) {
      return Response.json({ error: 'Câu truy vấn tối đa 400 ký tự.' }, { status: 400 });
    }

    const [chiBos, templates] = await Promise.all([
      prisma.chiBo.findMany({ select: { ten: true }, orderBy: { ten: 'asc' } }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    const chiBoNames = chiBos.map((c) => c.ten).filter(Boolean);
    const stepDescriptions = templates.map((t) => `Bước ${t.soThuTu}: ${t.tenQuyTrinh}`);
    const validStepNums = new Set(templates.map((t) => String(t.soThuTu)));
    const todayIso = getVNTodayISO();

    const systemInstruction = [
      'Bạn là trợ lý chuyển đổi câu hỏi tiếng Việt thành bộ lọc JSON cho hệ thống Theo dõi tiến độ kết nạp Đảng.',
      'Chỉ trả về JSON hợp lệ theo schema đã khai báo, tuyệt đối không bịa dữ liệu.',
      'Nếu người dùng hỏi về "sắp hết hạn", dùng hanNhanThuc="expiring_soon". Nếu "đã hết hạn", dùng "expired". Nếu "còn hạn", dùng "valid".',
      'Nếu người dùng nhắc đến "đã xong", "hoàn thành", "đã kết nạp", chọn statuses chứa "hoan_thanh".',
      'Nếu nhắc "từ chối", "hủy", chọn statuses chứa "huy_ho_so".',
      'Nếu nhắc tên Chi bộ/Đảng bộ gần đúng (vd "kp3" -> "Chi bộ khu phố 3"), hãy khớp với danh sách Chi bộ được cung cấp.',
      'Nếu vai trò người dùng là thanh_vien, luôn để chiBo="" vì hệ thống tự giới hạn theo chi bộ của họ.',
    ].join('\n');

    const promptInput = [
      `Hôm nay (giờ Việt Nam): ${todayIso}`,
      `Vai trò người dùng: ${actor.actorRole}`,
      `Danh sách Chi bộ / Đảng bộ hợp lệ: ${JSON.stringify(chiBoNames)}`,
      `Danh sách các bước quy trình: ${JSON.stringify(stepDescriptions)}`,
      `Câu yêu cầu tìm kiếm của cán bộ: "${query}"`,
    ].join('\n');

    const aiResult = await runStructuredGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.fastModel,
      preferFast: true,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: promptInput,
      schema: SMART_FILTER_SCHEMA,
      validateData: (parsed) => {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { ok: false, reason: 'Dữ liệu lọc không phải JSON object hợp lệ.' };
        }
        return { ok: true };
      },
    });
    const { data, modelUsed, fallbackUsed, attemptedModels } = aiResult;

    const sanitizedFilters = {
      ...DEFAULT_SMART_FILTERS,
      searchTerm: String(data?.searchTerm || '').trim(),
      chiBo: actor.actorRole === 'thanh_vien' ? '' : resolveChiBoMatch(data?.chiBo, chiBoNames),
      statuses: Array.isArray(data?.statuses)
        ? data.statuses.filter((s) => VALID_STATUSES.has(s))
        : [],
      step: validStepNums.has(String(data?.step || '').trim()) ? String(data.step).trim() : '',
      hocNhanThuc: VALID_HOC.has(data?.hocNhanThuc) ? data.hocNhanThuc : '',
      hanNhanThuc: VALID_HAN.has(data?.hanNhanThuc) ? data.hanNhanThuc : '',
      dateFrom: sanitizeIsoDate(data?.dateFrom),
      dateTo: sanitizeIsoDate(data?.dateTo),
      completedFrom: sanitizeIsoDate(data?.completedFrom),
      completedTo: sanitizeIsoDate(data?.completedTo),
    };

    await recordAuditLog({
      module: 'ai',
      action: 'smart_filter',
      entityName: 'Lọc thông minh AI',
      chiBoDangBo: actor.actorChiBo || '',
      actor,
      summary: `Dùng AI (${modelUsed}${fallbackUsed ? ', tự chuyển dự phòng' : ''}) lọc hồ sơ: "${query.slice(0, 100)}"`,
    });

    return Response.json({
      filters: sanitizedFilters,
      explanation: String(data?.explanation || 'Đã áp dụng bộ lọc từ yêu cầu ngôn ngữ tự nhiên.'),
      model: modelUsed,
      fallbackUsed,
      attemptedModels,
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json(
        { error: err.message, errorCode: err.errorCode, attempts: err.attempts },
        { status: err.status }
      );
    }
    return Response.json({ error: `Lỗi Lọc thông minh AI: ${err.message}` }, { status: 500 });
  }
}
