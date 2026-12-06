import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  DEFAULT_SMART_FILTERS,
  filterApplicants,
  computeApplicantDashboardStats,
} from '../../../lib/applicantFilters';
import {
  buildBottleneckSnapshot,
  checkAiAvailability,
  GeminiExecutionError,
  runTextGeminiInteraction,
} from '../../../lib/geminiAi';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Vui lòng đăng nhập tài khoản cán bộ để tạo dự thảo báo cáo AI.' },
        { status: 401 }
      );
    }

    const avail = await checkAiAvailability({ feature: 'drafting' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const body = await request.json().catch(() => ({}));
    const periodLabel = String(body?.periodLabel || 'Kỳ báo cáo hiện tại').trim().slice(0, 80);
    const incomingFilters = { ...DEFAULT_SMART_FILTERS, ...(body?.filters || {}) };

    const isMember = actor.actorRole === 'thanh_vien';
    const applicantWhere = isMember
      ? { chiBoDangBo: actor.actorChiBo || '__none__' }
      : {};

    const [allApplicants, templates] = await Promise.all([
      prisma.applicant.findMany({
        where: applicantWhere,
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    if (isMember) incomingFilters.chiBo = '';
    const filtered = filterApplicants(allApplicants, incomingFilters);
    const computedStats = computeApplicantDashboardStats(filtered, templates);
    const snapshot = buildBottleneckSnapshot(filtered, templates, { maskPii: true });

    const payload = {
      kyBaoCao: periodLabel,
      ngayLapVN: snapshot.generatedAtVN,
      phamVi: isMember ? `Chi bộ / Đảng bộ: ${actor.actorChiBo}` : 'Toàn Đảng bộ Phường Chánh Hưng',
      tongSoHoSoTrongKy: filtered.length,
      tongSoHoSoToanPhamVi: allApplicants.length,
      thongKeTrangThai: snapshot.statusSummary,
      thongKeNhanThucDang: computedStats.hocNhanThuc,
      thongKeHanNhanThuc: snapshot.expirySummary,
      phanBoTheoBuoc: snapshot.stepBottlenecks,
      thongKeTheoChiBo: isMember ? snapshot.chiBoMetrics : snapshot.chiBoMetrics.slice(0, 25),
    };

    const systemInstruction = [
      'Bạn là Chuyên viên tổng hợp công tác Xây dựng Đảng. Hãy soạn một DỰ THẢO BÁO CÁO KẾT QUẢ CÔNG TÁC PHÁT TRIỂN ĐẢNG bằng tiếng Việt chuẩn mực hành chính Đảng.',
      'Cấu trúc gồm 4 phần rõ ràng:',
      'I. TÌNH HÌNH CHUNG & KẾT QUẢ THỰC HIỆN (nêu chính xác các con số tổng hồ sơ, hoàn thành/kết nạp, đang xử lý, chờ xử lý, đã học nhận thức Đảng)',
      'II. TIẾN ĐỘ THEO CÁC BƯỚC QUY TRÌNH VÀ CÁC CHI BỘ / ĐẢNG BỘ (chỉ ra đơn vị làm tốt và đơn vị còn nhiều hồ sơ tồn đọng)',
      'III. HẠN CHẾ, TỒN ĐỌNG & CẢNH BÁO THỜI HẠN (nêu rõ số liệu hồ sơ quá 14/30 ngày tại bước hoặc sắp hết hạn/hết hạn chứng nhận Nhận thức Đảng)',
      'IV. PHƯƠNG HƯỚNG, NHIỆM VỤ TRỌNG TÂM TRONG THỜI GIAN TỚI (kiến nghị cụ thể, thiết thực).',
      'Quy tắc: Tuyệt đối chỉ sử dụng đúng số liệu trong JSON được cung cấp, KHÔNG bịa tên cá nhân hay con số ngoài dữ liệu.',
    ].join('\n');

    const aiResult = await runTextGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.defaultModel,
      preferFast: false,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: JSON.stringify(payload),
    });

    await recordAuditLog({
      module: 'ai',
      action: 'draft_report',
      entityName: `Dự thảo Báo cáo (${periodLabel})`,
      chiBoDangBo: isMember ? actor.actorChiBo || '' : '',
      actor,
      summary: `AI (${aiResult.modelUsed}) lập dự thảo báo cáo "${periodLabel}" trên ${filtered.length} hồ sơ`,
    });

    return Response.json({
      title: `BÁO CÁO TÌNH HÌNH PHÁT TRIỂN ĐẢNG — ${periodLabel.toUpperCase()}`,
      reportText: aiResult.text,
      generatedAtVN: snapshot.generatedAtVN,
      scopeCount: filtered.length,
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
    return Response.json({ error: `Lỗi AI tạo dự thảo báo cáo: ${err.message}` }, { status: 500 });
  }
}
