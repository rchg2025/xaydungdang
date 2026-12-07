import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  buildBottleneckSnapshot,
  checkAiAvailability,
  GeminiExecutionError,
  runStructuredGeminiInteraction,
} from '../../../lib/geminiAi';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

const INSIGHTS_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: {
      type: 'string',
      description: 'Tóm tắt điều hành ngắn gọn (2-4 câu) theo văn phong hành chính Đảng, bám sát số liệu được cung cấp.',
    },
    bottlenecks: {
      type: 'array',
      description: 'Tối đa 4 điểm nghẽn nổi bật nhất trong quy trình kết nạp Đảng',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          title: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          detail: { type: 'string' },
          recommendation: { type: 'string' },
        },
        required: ['stepNumber', 'title', 'severity', 'detail', 'recommendation'],
      },
    },
    unitHighlights: {
      type: 'array',
      description: 'Tối đa 5 Chi bộ/Đảng bộ cần chú ý hoặc có tiến độ tiêu biểu',
      items: {
        type: 'object',
        properties: {
          chiBo: { type: 'string' },
          status: { type: 'string', enum: ['needs_attention', 'on_track'] },
          note: { type: 'string' },
        },
        required: ['chiBo', 'status', 'note'],
      },
    },
    priorityCases: {
      type: 'array',
      description: 'Tối đa 8 mã hồ sơ (refId như HS-001) có mức độ ưu tiên xử lý cao nhất',
      items: {
        type: 'object',
        properties: {
          refId: { type: 'string' },
          urgency: { type: 'string', enum: ['critical', 'high', 'medium'] },
          reason: { type: 'string' },
          nextAction: { type: 'string' },
        },
        required: ['refId', 'urgency', 'reason', 'nextAction'],
      },
    },
  },
  required: ['executiveSummary', 'bottlenecks', 'unitHighlights', 'priorityCases'],
};

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Vui lòng đăng nhập tài khoản cán bộ để sử dụng Radar phân tích AI.' },
        { status: 401 }
      );
    }

    const avail = await checkAiAvailability({ feature: 'insights' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const isThanhVien = actor.actorRole === 'thanh_vien';
    const whereClause = isThanhVien
      ? { deletedAt: null, chiBoDangBo: actor.actorChiBo || '__none__' }
      : { deletedAt: null };

    const [applicants, templates] = await Promise.all([
      prisma.applicant.findMany({
        where: whereClause,
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    if (applicants.length === 0) {
      return Response.json(
        { error: 'Hiện chưa có dữ liệu hồ sơ thuộc phạm vi của bạn để AI phân tích.' },
        { status: 400 }
      );
    }

    const snapshot = buildBottleneckSnapshot(applicants, templates, {
      maskPii: avail.config.maskPii,
    });

    const systemInstruction = [
      'Bạn là Chuyên gia tham mưu công tác Xây dựng Đảng và phát triển Đảng viên.',
      'Nhiệm vụ: phân tích dữ liệu tổng hợp tiến độ hồ sơ kết nạp Đảng (đã được ẩn danh PII), chỉ ra điểm nghẽn theo từng bước quy trình, Chi bộ cần đôn đốc và các mã refId (HS-xxx) cần ưu tiên xử lý.',
      'Quy tắc bắt buộc:',
      '1. Chỉ sử dụng đúng các con số, tên bước, tên Chi bộ và mã refId có trong JSON đầu vào. Tuyệt đối không bịa số liệu hoặc mã hồ sơ không tồn tại.',
      '2. Ưu tiên cao nhất (critical) cho các hồ sơ đã hết hạn (expired) hoặc sắp hết hạn (expiring_soon) chứng nhận nhận thức Đảng, hoặc tồn đọng trên 30 ngày.',
      '3. Văn phong trang trọng, ngắn gọn, thiết thực, phục vụ trực tiếp cho cán bộ Văn phòng / Ban Xây dựng Đảng.',
    ].join('\n');

    const aiPayload = {
      ngayPhanTichVN: snapshot.generatedAtVN,
      phamVi: isThanhVien ? `Chi bộ: ${actor.actorChiBo || 'Không xác định'}` : 'Toàn Đảng bộ',
      tongQuanTrangThai: snapshot.statusSummary,
      thongKeHanNhanThucDang: snapshot.expirySummary,
      diemNghenTheoBuoc: snapshot.stepBottlenecks,
      thongKeTheoChiBo: snapshot.chiBoMetrics.slice(0, 20),
      danhSachHoSoRuiRoCao: snapshot.topRiskForAi,
    };

    const aiResult = await runStructuredGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.defaultModel,
      preferFast: false,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: JSON.stringify(aiPayload),
      schema: INSIGHTS_SCHEMA,
      validateData: (parsed) => {
        if (!parsed || typeof parsed !== 'object') {
          return { ok: false, reason: 'JSON phản hồi trống.' };
        }
        if (!String(parsed.executiveSummary || '').trim()) {
          return { ok: false, reason: 'Thiếu nhận định tổng quan executiveSummary.' };
        }
        return { ok: true };
      },
    });
    const { data, modelUsed, fallbackUsed, attemptedModels } = aiResult;

    // Hydrate anonymized refIds locally on server for authorized admin UI
    const hydratedPriorityCases = (Array.isArray(data?.priorityCases) ? data.priorityCases : [])
      .map((item) => {
        const ref = snapshot.hydrationMap.get(item?.refId);
        if (!ref) return null;
        return {
          ...item,
          applicantId: ref.id,
          hoTen: ref.hoTen,
          chiBoDangBo: ref.chiBoDangBo,
          currentStep: ref.currentStep,
          currentStepName: ref.currentStepName,
          stepStatusLabel: ref.stepStatusLabel,
          daysInStep: ref.daysInStep,
          expiryDate: ref.expiryDate,
          expiryStatus: ref.expiryStatus,
          daysUntilExpiry: ref.daysUntilExpiry,
        };
      })
      .filter(Boolean);

    // Fallback: if AI didn't return priorityCases cleanly, include top local risk cases
    const finalPriorityCases =
      hydratedPriorityCases.length > 0
        ? hydratedPriorityCases
        : snapshot.topRiskForAi.slice(0, 6).map((item) => {
            const ref = snapshot.hydrationMap.get(item.refId);
            return {
              refId: item.refId,
              urgency: item.expiryStatus === 'expired' ? 'critical' : item.expiryStatus === 'expiring_soon' ? 'high' : 'medium',
              reason:
                item.expiryStatus === 'expired'
                  ? 'Giấy chứng nhận nhận thức Đảng đã hết hạn'
                  : item.expiryStatus === 'expiring_soon'
                  ? `Sắp hết hạn nhận thức Đảng (${item.daysUntilExpiry} ngày)`
                  : `Đang dừng ở Bước ${item.currentStep} (${item.daysInStep ?? 0} ngày)`,
              nextAction: `Liên hệ ${item.chiBoDangBo} để rà soát và cập nhật Bước ${item.currentStep}`,
              applicantId: ref?.id || '',
              hoTen: ref?.hoTen || item.refId,
              chiBoDangBo: item.chiBoDangBo,
              currentStep: item.currentStep,
              currentStepName: item.currentStepName,
              stepStatusLabel: item.stepStatus,
              daysInStep: item.daysInStep,
              expiryDate: ref?.expiryDate || '',
              expiryStatus: item.expiryStatus,
              daysUntilExpiry: item.daysUntilExpiry,
            };
          });

    await recordAuditLog({
      module: 'ai',
      action: 'analyze',
      entityName: 'Radar Điểm nghẽn AI',
      chiBoDangBo: isThanhVien ? actor.actorChiBo || '' : '',
      actor,
      summary: `Phân tích AI (${modelUsed}${fallbackUsed ? ', tự chuyển dự phòng' : ''}) tiến độ ${applicants.length} hồ sơ (ẩn danh PII: ${avail.config.maskPii ? 'Bật' : 'Tắt'})`,
    });

    return Response.json({
      generatedAtVN: snapshot.generatedAtVN,
      model: modelUsed,
      fallbackUsed,
      attemptedModels,
      piiMasked: avail.config.maskPii,
      metrics: {
        statusSummary: snapshot.statusSummary,
        expirySummary: snapshot.expirySummary,
        stepBottlenecks: snapshot.stepBottlenecks,
      },
      insights: {
        executiveSummary: String(data?.executiveSummary || ''),
        bottlenecks: Array.isArray(data?.bottlenecks) ? data.bottlenecks : [],
        unitHighlights: Array.isArray(data?.unitHighlights) ? data.unitHighlights : [],
        priorityCases: finalPriorityCases,
      },
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json(
        { error: err.message, errorCode: err.errorCode, attempts: err.attempts },
        { status: err.status }
      );
    }
    return Response.json({ error: `Lỗi Radar phân tích AI: ${err.message}` }, { status: 500 });
  }
}
