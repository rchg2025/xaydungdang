import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  DEFAULT_SMART_FILTERS,
  filterApplicants,
  computeApplicantDashboardStats,
} from '../../../lib/applicantFilters';
import { getVNDateParts } from '../../../lib/dateUtils';
import {
  buildBottleneckSnapshot,
  checkAiAvailability,
  GeminiExecutionError,
  runStructuredGeminiInteraction,
} from '../../../lib/geminiAi';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

const DRAFT_REPORT_SCHEMA = {
  type: 'object',
  properties: {
    trichYeu: {
      type: 'string',
      description: 'Trích yếu ngắn gọn cho tiêu đề BÁO CÁO (bắt đầu bằng chữ thường, vd: "về tình hình thực hiện công tác phát triển Đảng kỳ tháng 12/2026")',
    },
    sections: {
      type: 'array',
      description: 'Đúng 4 phần I, II, III, IV theo bố cục báo cáo công tác Đảng',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'VD: "I. TÌNH HÌNH CHUNG VÀ KẾT QUẢ THỰC HIỆN"' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                subHeading: { type: 'string', description: 'Mục nhỏ đánh số (vd: "1. Kết quả tiếp nhận và xử lý hồ sơ") hoặc chuỗi rỗng' },
                paragraphs: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Các đoạn văn bản thuần tiếng Việt, KHÔNG dùng ký tự markdown ** hoặc * hoặc #',
                },
                bullets: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Các ý gạch đầu dòng ngắn gọn (không tự thêm dấu - ở đầu), KHÔNG dùng **',
                },
              },
              required: ['subHeading', 'paragraphs', 'bullets'],
            },
          },
        },
        required: ['heading', 'items'],
      },
    },
    noiNhan: {
      type: 'array',
      items: { type: 'string' },
      description: 'Danh sách nơi nhận chuẩn thể thức Đảng (ví dụ: ["Thường trực Đảng ủy phường (để báo cáo),", "Các Chi bộ trực thuộc (để phối hợp thực hiện),", "Lưu Văn phòng."])',
    },
  },
  required: ['trichYeu', 'sections', 'noiNhan'],
};

function stripMarkdownTokens(str) {
  return String(str || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

function renderCleanPlainText(data) {
  const lines = [];
  for (const sec of data.sections || []) {
    const h = stripMarkdownTokens(sec.heading);
    if (h) {
      if (lines.length > 0) lines.push('');
      lines.push(h);
    }
    for (const item of sec.items || []) {
      const sub = stripMarkdownTokens(item.subHeading);
      if (sub) lines.push(sub);
      for (const p of item.paragraphs || []) {
        const cleanP = stripMarkdownTokens(p);
        if (cleanP) lines.push(cleanP);
      }
      for (const b of item.bullets || []) {
        const cleanB = stripMarkdownTokens(b).replace(/^[-•*]\s+/, '');
        if (cleanB) lines.push(`- ${cleanB}`);
      }
    }
  }
  return lines.join('\n');
}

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
      ? { deletedAt: null, chiBoDangBo: actor.actorChiBo || '__none__' }
      : { deletedAt: null };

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
      phamVi: isMember ? `Chi bộ / Đảng bộ: ${actor.actorChiBo}` : 'Đảng bộ Phường Chánh Hưng',
      tongSoHoSoTrongKy: filtered.length,
      tongSoHoSoToanPhamVi: allApplicants.length,
      thongKeTrangThai: snapshot.statusSummary,
      thongKeNhanThucDang: computedStats.hocNhanThuc,
      thongKeHanNhanThuc: snapshot.expirySummary,
      phanBoTheoBuoc: snapshot.stepBottlenecks,
      thongKeTheoChiBo: isMember ? snapshot.chiBoMetrics : snapshot.chiBoMetrics.slice(0, 25),
    };

    const systemInstruction = [
      'Bạn là Chuyên viên tổng hợp công tác Xây dựng Đảng. Hãy lập DỰ THẢO BÁO CÁO KẾT QUẢ CÔNG TÁC PHÁT TRIỂN ĐẢNG theo đúng thể thức văn bản của Đảng (Hướng dẫn số 05-HD/VPTW).',
      'Trả về JSON có cấu trúc sạch, văn phong hành chính Đảng chuẩn mực, câu văn mạch lạc, không chèn ký tự Markdown (tuyệt đối KHÔNG dùng **, *, #, ---).',
      'Bố cục gồm đúng 4 phần trong mảng sections:',
      '- I. TÌNH HÌNH CHUNG VÀ KẾT QUẢ THỰC HIỆN',
      '- II. TIẾN ĐỘ THEO CÁC BƯỚC QUY TRÌNH VÀ ĐƠN VỊ CHI BỘ',
      '- III. HẠN CHẾ, TỒN ĐỌNG VÀ CẢNH BÁO THỜI HẠN',
      '- IV. PHƯƠNG HƯỚNG, NHIỆM VỤ TRỌNG TÂM THỜI GIAN TỚI',
      'Quy tắc: Chỉ dùng chính xác số liệu và tên đơn vị có trong JSON đầu vào, KHÔNG bịa tên cá nhân hay số liệu ngoài dữ liệu.',
    ].join('\n');

    const aiResult = await runStructuredGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.defaultModel,
      preferFast: false,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: JSON.stringify(payload),
      schema: DRAFT_REPORT_SCHEMA,
      validateData: (d) =>
        d && Array.isArray(d.sections) && d.sections.length > 0 && String(d.trichYeu || '').trim()
          ? { ok: true }
          : { ok: false, reason: 'JSON dự thảo báo cáo chưa đủ phần nội dung.' },
    });

    const cleanTrichYeu = stripMarkdownTokens(aiResult.data.trichYeu);
    const cleanNoiNhan = Array.isArray(aiResult.data.noiNhan)
      ? aiResult.data.noiNhan.map((s) => stripMarkdownTokens(s)).filter(Boolean)
      : [
          'Thường trực Đảng ủy phường (để báo cáo),',
          'Các Chi bộ trực thuộc (để phối hợp thực hiện),',
          'Lưu Văn phòng.',
        ];
    const cleanText = renderCleanPlainText(aiResult.data);

    const vnParts = getVNDateParts(new Date());
    const pad2 = (n) => String(n).padStart(2, '0');
    const placeAndDate = `Phường Chánh Hưng, ngày ${pad2(vnParts.day)} tháng ${pad2(vnParts.month)} năm ${vnParts.year}`;

    const docMeta = isMember
      ? {
          parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
          issuingOrg: (actor.actorChiBo || 'CHI BỘ CƠ SỞ').toUpperCase(),
          docNumber: 'Số     -BC/CB',
          placeAndDate,
          docType: 'BÁO CÁO',
          trichYeu: cleanTrichYeu,
          noiNhan: cleanNoiNhan,
          signerHeader: 'T/M CHI ỦY',
          signerRole: 'BÍ THƯ',
          signerName: actor.actorName || '',
        }
      : {
          parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
          issuingOrg: 'BAN XÂY DỰNG ĐẢNG',
          docNumber: 'Số     -BC/BXDĐ',
          placeAndDate,
          docType: 'BÁO CÁO',
          trichYeu: cleanTrichYeu,
          noiNhan: cleanNoiNhan,
          signerHeader: 'T/L BAN THƯỜNG VỤ',
          signerRole: 'TRƯỞNG BAN XÂY DỰNG ĐẢNG',
          signerName: '',
        };

    await recordAuditLog({
      module: 'ai',
      action: 'draft_report',
      entityName: `Dự thảo Báo cáo (${periodLabel})`,
      chiBoDangBo: isMember ? actor.actorChiBo || '' : '',
      actor,
      summary: `AI (${aiResult.modelUsed}) lập dự thảo báo cáo "${periodLabel}" trên ${filtered.length} hồ sơ`,
    });

    return Response.json({
      title: `BÁO CÁO ${cleanTrichYeu}`,
      reportText: cleanText,
      docMeta,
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
