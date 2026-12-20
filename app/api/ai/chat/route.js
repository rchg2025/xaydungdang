import prisma from '../../../lib/prisma';
import { recordAuditLog } from '../../../lib/auditLog';
import { STATUSES, STATUS_LABELS } from '../../../lib/constants';
import {
  getEffectiveExpiryDate,
  getProbationMeta,
  getVNDateParts,
  parseFlexibleDate,
} from '../../../lib/dateUtils';
import { getApplicantStatus, getApplicantCertExpiryStatus } from '../../../lib/applicantFilters';
import { matchesSmartVietnamese, normalizeVietnamese } from '../../../lib/textUtils';
import {
  buildBottleneckSnapshot,
  checkAiAvailability,
  GeminiExecutionError,
  runTextGeminiInteraction,
} from '../../../lib/geminiAi';
import { resolveUserFromSessionCookie } from '../../../lib/sessionAuth';
import {
  retrieveKnowledgeChunks,
  seedDefaultPartyKnowledgeIfEmpty,
} from '../../../lib/knowledgeRag';

const VALID_AUTH_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

function getTodayVNDate() {
  const parts = getVNDateParts(new Date());
  return new Date(parts.year, parts.month - 1, parts.day);
}

function getCurrentStepMeta(applicant) {
  const ordered = [...(applicant?.quyTrinh || [])].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  const doneCount = ordered.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
  const pct = ordered.length > 0 ? Math.round((doneCount / ordered.length) * 100) : 0;

  const cancelled = ordered.find((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (cancelled) {
    return {
      stepNum: cancelled.soThuTu,
      stepName: cancelled.tenQuyTrinh,
      stepStatus: STATUS_LABELS[cancelled.trangThai] || cancelled.trangThai,
      lastDate: cancelled.ngayCapNhat || applicant.ngayTao || '',
      pct,
    };
  }
  const active = ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI);
  if (!active) {
    const last = ordered[ordered.length - 1];
    return {
      stepNum: last?.soThuTu || ordered.length,
      stepName: last?.tenQuyTrinh || 'Hoàn thành',
      stepStatus: 'Đã hoàn thành toàn bộ quy trình',
      lastDate: last?.ngayCapNhat || applicant.ngayTao || '',
      pct: 100,
    };
  }
  return {
    stepNum: active.soThuTu,
    stepName: active.tenQuyTrinh,
    stepStatus: STATUS_LABELS[active.trangThai] || active.trangThai,
    lastDate: active.ngayCapNhat || applicant.ngayTao || '',
    pct,
  };
}

function redactKnownIdentifiers(text, applicants, refByApplicantId) {
  let out = String(text || '');
  if (!out) return out;

  // Replace CCCD numbers (9-12 digits) if present in prompt text
  for (const a of applicants) {
    const refId = refByApplicantId.get(a.id);
    if (!refId) continue;
    const cccd = String(a.cccd || '').trim();
    if (cccd && out.includes(cccd)) {
      out = out.split(cccd).join(`[${refId}]`);
    }
    const name = String(a.hoTen || '').trim();
    if (name && name.length >= 4 && matchesSmartVietnamese(out, name)) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, 'gi');
      out = out.replace(re, `[${refId}]`);
    }
  }
  return out;
}

function rehydrateReferences(replyText, refToApplicant) {
  let out = String(replyText || '');
  if (!out || refToApplicant.size === 0) return out;
  return out.replace(/\[?(HS-\d{3,4})\]?/g, (full, code) => {
    const item = refToApplicant.get(code);
    if (!item) return full;
    return item.hoTen;
  });
}

export async function POST(request) {
  try {
    const avail = await checkAiAvailability({ feature: 'chat' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const body = await request.json().catch(() => ({}));
    const message = String(body?.message || '').trim();
    if (!message || message.length < 2) {
      return Response.json({ error: 'Vui lòng nhập nội dung câu hỏi.' }, { status: 400 });
    }
    if (message.length > 1000) {
      return Response.json({ error: 'Câu hỏi tối đa 1000 ký tự.' }, { status: 400 });
    }

    const history = Array.isArray(body?.history)
      ? body.history
          .slice(-6)
          .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
          .map((h) => ({ role: h.role, content: h.content.slice(0, 600) }))
      : [];

    // Authoritative user & scope verification from PostgreSQL (cookie first, then X-Actor-Id)
    let dbUser = await resolveUserFromSessionCookie(request);
    if (!dbUser) {
      const rawActorId = request.headers.get('x-actor-id')?.trim() || '';
      if (rawActorId) {
        dbUser = await prisma.user.findUnique({
          where: { id: rawActorId },
          select: { id: true, username: true, hoTen: true, role: true, chiBoDangBo: true, active: true },
        });
        if (!dbUser || dbUser.active === false || !VALID_AUTH_ROLES.has(dbUser.role)) {
          return Response.json(
            { error: 'Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị vô hiệu hóa.' },
            { status: 401 }
          );
        }
      }
    }

    const isMember = dbUser?.role === 'thanh_vien';
    const isAuthenticated = Boolean(dbUser);
    const memberUnit = isMember ? String(dbUser.chiBoDangBo || '').trim() : '';

    const applicantWhere = isMember
      ? { deletedAt: null, chiBoDangBo: memberUnit || '__none__' }
      : { deletedAt: null };
    const chiBoWhere = isMember ? { ten: memberUnit || '__none__' } : {};

    const [applicants, chiBoRows, templates] = await Promise.all([
      prisma.applicant.findMany({
        where: applicantWhere,
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.chiBo.findMany({
        where: chiBoWhere,
        orderBy: { ten: 'asc' },
      }),
      prisma.processTemplate.findMany({
        orderBy: { soThuTu: 'asc' },
      }),
    ]);

    const snapshot = buildBottleneckSnapshot(applicants, templates, {
      maskPii: avail.config.maskPii,
    });

    const today = getTodayVNDate();
    const normQuery = normalizeVietnamese(message);
    const refToApplicant = new Map();
    const refByApplicantId = new Map();

    // Build compact, PII-safe applicant summaries ordered by relevance to query
    const scoredApplicants = applicants.map((a, idx) => {
      const refId = `HS-${String(idx + 1).padStart(3, '0')}`;
      refToApplicant.set(refId, a);
      refByApplicantId.set(a.id, refId);

      const stepMeta = getCurrentStepMeta(a);
      const overall = getApplicantStatus(a);
      const effExpiry = getEffectiveExpiryDate(a);
      const expStatus = getApplicantCertExpiryStatus(a);
      const probation = getProbationMeta(a);
      const parsedLast = parseFlexibleDate(stepMeta.lastDate) || parseFlexibleDate(a.ngayTao);
      const daysAtStep = parsedLast ? Math.max(0, Math.floor((today - parsedLast.date) / 86400000)) : null;

      let score = 0;
      const cccd = String(a.cccd || '').trim();
      if (cccd && normQuery.includes(cccd.toLowerCase())) score += 100;
      if (a.hoTen && matchesSmartVietnamese(message, a.hoTen)) score += 90;
      if (a.chiBoDangBo && matchesSmartVietnamese(message, a.chiBoDangBo)) score += 40;
      if (normQuery.includes(`buoc ${stepMeta.stepNum}`)) score += 25;
      if ((normQuery.includes('het han') || normQuery.includes('nhan thuc')) && (expStatus === 'expired' || expStatus === 'expiring_soon')) {
        score += 35;
      }
      if ((normQuery.includes('du bi') || normQuery.includes('chinh thuc') || normQuery.includes('12 thang')) && (probation.status === 'due_soon' || probation.status === 'overdue' || probation.status === 'in_probation' || probation.status === 'approaching')) {
        score += 35;
      }
      if (expStatus === 'expired' || expStatus === 'expiring_soon' || probation.status === 'overdue' || probation.status === 'due_soon') score += 10;

      return {
        score,
        refId,
        applicant: a,
        compact: {
          ma: refId,
          hoTen: avail.config.maskPii ? `[${refId}]` : a.hoTen,
          chiBo: a.chiBoDangBo,
          trangThaiChung: overall,
          trangThaiDuyet: a.trangThaiDuyet,
          buocHienTai: `Bước ${stepMeta.stepNum}: ${stepMeta.stepName}`,
          trangThaiBuoc: stepMeta.stepStatus,
          tiLeHoanThanhPct: stepMeta.pct,
          soNgayTaiBuoc: daysAtStep,
          ngayHocNhanThucDang: a.thoiGianHocNhanThucDang || '',
          hanNhanThucDang: effExpiry || '',
          tinhTrangHan: expStatus,
          tinhTrangDuBi: probation.status,
          ngayKetNapDuBi: probation.startDate || '',
          hanChuyenChinhThuc: probation.dueDate || '',
          ngayChuyenChinhThuc: probation.officialDate || '',
          soNgayConLaiDuBi: probation.daysRemaining,
          soDangVienHuongDan: [a.nguoiHuongDan1, a.nguoiHuongDan2].filter(Boolean).length,
          ngayTao: a.ngayTao,
        },
      };
    });

    scoredApplicants.sort((a, b) => b.score - a.score);

    let contextPayload;
    let scopeMeta;

    if (isAuthenticated) {
      scopeMeta = isMember
        ? {
            mode: 'member_unit',
            label: memberUnit ? `Đơn vị: ${memberUnit} (Thành viên)` : 'Chưa gán Chi bộ (Thành viên)',
            chiBo: memberUnit,
            applicantCount: applicants.length,
            piiMasked: avail.config.maskPii,
          }
        : {
            mode: 'full_admin',
            label: `Toàn Đảng bộ (${dbUser.role === 'admin' ? 'Quản trị viên' : 'Biên tập viên'})`,
            chiBo: '',
            applicantCount: applicants.length,
            piiMasked: avail.config.maskPii,
          };

      const chiBoDirectory = chiBoRows.map((cb) => ({
        ten: cb.ten,
        biThu: cb.biThu || '',
        chanhVanPhong: cb.chanhVanPhong || '',
      }));

      contextPayload = {
        ngayHienTaiVN: snapshot.generatedAtVN,
        phamViDuLieu: scopeMeta.label,
        danhSachBuocQuyTrinh: templates.map((t) => `Bước ${t.soThuTu}: ${t.tenQuyTrinh}`),
        tongQuanTrangThai: snapshot.statusSummary,
        thongKeHanNhanThucDang: snapshot.expirySummary,
        diemNghenTheoBuoc: snapshot.stepBottlenecks,
        thongKeTheoChiBo: snapshot.chiBoMetrics,
        danhMucChiBo: chiBoDirectory,
        danhSachHoSoPhamVi: scoredApplicants.slice(0, 150).map((s) => s.compact),
        luuYSoLuong:
          scoredApplicants.length > 150
            ? `Hiển thị 150/${scoredApplicants.length} hồ sơ phù hợp nhất; tổng quan vẫn tính đủ trên toàn bộ ${scoredApplicants.length} hồ sơ.`
            : `Đầy đủ toàn bộ ${scoredApplicants.length} hồ sơ trong phạm vi.`,
      };
    } else {
      // Unauthenticated public mode: aggregate stats + process templates + at most exact-matched non-PII status
      scopeMeta = {
        mode: 'public_guest',
        label: 'Thống kê công khai & Quy trình (Chưa đăng nhập)',
        chiBo: '',
        applicantCount: applicants.length,
        piiMasked: true,
      };

      const exactMatches = scoredApplicants
        .filter((s) => s.score >= 90)
        .slice(0, 3)
        .map((s) => ({
          ma: s.refId,
          hoTen: `[${s.refId}]`,
          chiBo: s.compact.chiBo,
          buocHienTai: s.compact.buocHienTai,
          trangThaiBuoc: s.compact.trangThaiBuoc,
          tiLeHoanThanhPct: s.compact.tiLeHoanThanhPct,
        }));

      contextPayload = {
        ngayHienTaiVN: snapshot.generatedAtVN,
        phamViDuLieu: scopeMeta.label,
        danhSachBuocQuyTrinh: templates.map((t) => `Bước ${t.soThuTu}: ${t.tenQuyTrinh}`),
        tongQuanTrangThai: snapshot.statusSummary,
        thongKeHanNhanThucDang: snapshot.expirySummary,
        diemNghenTheoBuoc: snapshot.stepBottlenecks,
        thongKeTheoChiBo: snapshot.chiBoMetrics,
        hoSoKhopTruyVanTrucTiep: exactMatches,
      };
    }

    const sanitizedMessage = avail.config.maskPii
      ? redactKnownIdentifiers(message, applicants, refByApplicantId)
      : message;

    const sanitizedHistory = history.map((h) => ({
      role: h.role === 'user' ? 'Người dùng' : 'Trợ lý AI',
      content: avail.config.maskPii
        ? redactKnownIdentifiers(h.content, applicants, refByApplicantId)
        : h.content,
    }));

    // Retrieve matching regulation/knowledge snippets (RAG)
    let ragCitations = [];
    if (avail.config.ragEnabled) {
      try {
        await seedDefaultPartyKnowledgeIfEmpty({ apiKey: avail.config.apiKey });
        const hits = await retrieveKnowledgeChunks(message, {
          apiKey: avail.config.apiKey,
          topK: 4,
        });
        if (hits.length > 0) {
          contextPayload.taiLieuNghiepVuLienQuan = hits.map((h) => ({
            tieuDe: h.title,
            nguon: h.sourceRef,
            muc: h.heading,
            noiDung: h.content,
          }));
          ragCitations = hits.map((h) => ({
            title: h.title,
            sourceRef: h.sourceRef,
            heading: h.heading,
          }));
        }
      } catch (ragErr) {
        console.warn('[AI Chat RAG] fallback without citations:', ragErr.message);
      }
    }

    const systemInstruction = [
      'Bạn là Trợ lý AI của Hệ thống Theo dõi Tiến độ Phát triển Đảng.',
      'Hãy trả lời bằng tiếng Việt rõ ràng, súc tích, chuẩn văn phong công tác Đảng và BÁM SÁT 100% vào dữ liệu JSON từ Database được cung cấp.',
      'Quy tắc bắt buộc:',
      '1. Tuyệt đối KHÔNG bịa số liệu, tên Chi bộ hoặc tên quần chúng không có trong dữ liệu.',
      isMember
        ? `2. Người dùng hiện tại thuộc nhóm THÀNH VIÊN của đơn vị "${memberUnit || 'Chưa gán đơn vị'}". Chỉ trả lời trên dữ liệu của đơn vị này; nếu người dùng hỏi số liệu của Chi bộ/đơn vị khác, hãy giải thích rõ tài khoản Thành viên chỉ được xem dữ liệu của đơn vị "${memberUnit || 'mình'}".`
        : !isAuthenticated
        ? '2. Người dùng hiện CHƯA ĐĂNG NHẬP (chế độ công khai). Chỉ cung cấp số liệu thống kê tổng quan, giải thích quy trình kết nạp Đảng và trạng thái tiến độ của hồ sơ khớp cụ thể (nếu có); từ chối liệt kê danh sách cá nhân hàng loạt và hướng dẫn đăng nhập để xem chi tiết nghiệp vụ.'
        : '2. Người dùng có quyền xem dữ liệu toàn Đảng bộ. Khi liệt kê nhiều hồ sơ, trình bày gọn gàng theo gạch đầu dòng (tối đa ~15 dòng tiêu biểu nếu danh sách dài và nêu rõ tổng số).',
      avail.config.maskPii
        ? '3. Nếu tên hồ sơ trong JSON có dạng [HS-xxx], hãy giữ nguyên mã [HS-xxx] (có dấu ngoặc vuông) khi nhắc tới hồ sơ đó để hệ thống hiển thị lại đúng tên cho cán bộ.'
        : '3. Không đề cập thông tin nhạy cảm không cần thiết.',
      ragCitations.length > 0
        ? '4. Nếu câu hỏi liên quan đến quy trình, thời hạn hay quy định Đảng, hãy dựa vào mục taiLieuNghiepVuLienQuan và trích dẫn rõ tên tài liệu/nguồn.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const conversationText = sanitizedHistory.length > 0
      ? `\nLịch sử hội thoại gần nhất:\n${sanitizedHistory.map((h) => `- ${h.role}: ${h.content}`).join('\n')}\n`
      : '';

    const fullPrompt = [
      'DỮ LIỆU TRUY XUẤT TỪ DATABASE HỆ THỐNG:',
      JSON.stringify(contextPayload),
      conversationText,
      `CÂU HỎI HIỆN TẠI: ${sanitizedMessage}`,
    ].join('\n');

    const aiResult = await runTextGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.defaultModel,
      preferFast: false,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: fullPrompt,
    });

    const finalReply = avail.config.maskPii
      ? rehydrateReferences(aiResult.text, refToApplicant)
      : aiResult.text;

    if (dbUser) {
      await recordAuditLog({
        module: 'ai',
        action: 'chat',
        entityName: 'Chatbox Hỏi với AI',
        chiBoDangBo: memberUnit,
        actor: {
          actorId: dbUser.id,
          actorName: dbUser.hoTen || dbUser.username,
          actorRole: dbUser.role,
          actorChiBo: dbUser.chiBoDangBo || '',
        },
        summary: `Hỏi đáp AI (${aiResult.modelUsed}${aiResult.fallbackUsed ? ', tự chuyển dự phòng' : ''}): "${message.slice(0, 90)}"`,
      });
    }

    return Response.json({
      reply: finalReply,
      model: aiResult.modelUsed,
      fallbackUsed: aiResult.fallbackUsed,
      attemptedModels: aiResult.attemptedModels,
      scope: scopeMeta,
      citations: ragCitations,
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json(
        { error: err.message, errorCode: err.errorCode, attempts: err.attempts },
        { status: err.status }
      );
    }
    return Response.json({ error: `Lỗi Chatbox AI: ${err.message}` }, { status: 500 });
  }
}
