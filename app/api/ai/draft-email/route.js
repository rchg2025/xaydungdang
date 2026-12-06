import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { STATUSES, STATUS_LABELS } from '../../../lib/constants';
import {
  getEffectiveExpiryDate,
  getExpiryStatus,
  getVNDateParts,
  parseFlexibleDate,
} from '../../../lib/dateUtils';
import {
  checkAiAvailability,
  GeminiExecutionError,
  runStructuredGeminiInteraction,
} from '../../../lib/geminiAi';

const DRAFT_EMAIL_SCHEMA = {
  type: 'object',
  properties: {
    subject: { type: 'string', description: 'Tiêu đề email ngắn gọn, trang trọng' },
    body: { type: 'string', description: 'Nội dung email văn phong công tác Đảng, xuống dòng rõ ràng, dùng - cho các mục thông tin' },
  },
  required: ['subject', 'body'],
};

const TONE_DESC = {
  nhac_viec: 'Đôn đốc Chi bộ khẩn trương hoàn thiện bước hiện tại đúng tiến độ',
  bo_sung: 'Đề nghị Chi bộ kiểm tra và bổ sung hồ sơ / thông tin còn thiếu',
  sap_het_han: 'Cảnh báo giấy chứng nhận học lớp Nhận thức về Đảng sắp hết hạn (5 năm) hoặc đã quá hạn',
  tu_choi: 'Thông báo hồ sơ cần tạm dừng/điều chỉnh theo lý do cụ thể',
};

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền dùng AI soạn thông báo Chi bộ.' },
        { status: 403 }
      );
    }

    const avail = await checkAiAvailability({ feature: 'drafting' });
    if (!avail.ok) {
      return Response.json({ error: avail.error }, { status: avail.status });
    }

    const body = await request.json().catch(() => ({}));
    const applicantId = String(body?.applicantId || '').trim();
    const tone = TONE_DESC[body?.tone] ? body.tone : 'nhac_viec';
    const customNote = String(body?.customNote || '').trim().slice(0, 400);

    if (!applicantId) {
      return Response.json({ error: 'Thiếu mã hồ sơ quần chúng.' }, { status: 400 });
    }

    const applicant = await prisma.applicant.findUnique({
      where: { id: applicantId },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    });
    if (!applicant) {
      return Response.json({ error: 'Không tìm thấy hồ sơ quần chúng.' }, { status: 404 });
    }

    const chiBo = await prisma.chiBo.findFirst({
      where: { ten: applicant.chiBoDangBo },
    });

    const ordered = applicant.quyTrinh || [];
    const targetStepNum = Number(body?.stepNumber) || 0;
    const stepObj = targetStepNum
      ? ordered.find((s) => s.soThuTu === targetStepNum)
      : ordered.find((s) => s.trangThai === STATUSES.HUY_HO_SO) ||
        ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI) ||
        ordered[ordered.length - 1];

    const effExpiry = getEffectiveExpiryDate(applicant);
    const expStatus = getExpiryStatus(effExpiry);
    const vnParts = getVNDateParts(new Date());
    const today = new Date(vnParts.year, vnParts.month - 1, vnParts.day);
    const parsedStepDate = parseFlexibleDate(stepObj?.ngayCapNhat || applicant.ngayTao);
    const daysAtStep = parsedStepDate ? Math.max(0, Math.floor((today - parsedStepDate.date) / 86400000)) : null;

    const maskPii = avail.config.maskPii;
    const refToken = '[HS-TARGET]';

    const promptContext = {
      ngayHienTaiVN: vnParts.dmyStr,
      mucDichEmail: TONE_DESC[tone],
      ghiChuBoSungCuaCanBo: customNote,
      thongTinChiBo: {
        ten: applicant.chiBoDangBo,
        biThu: chiBo?.biThu || '',
        chanhVanPhong: chiBo?.chanhVanPhong || '',
      },
      hoSo: {
        hoTen: maskPii ? refToken : applicant.hoTen,
        buocHienTai: stepObj ? `Bước ${stepObj.soThuTu}/${ordered.length}: ${stepObj.tenQuyTrinh}` : 'Chưa rõ bước',
        trangThaiBuoc: stepObj ? STATUS_LABELS[stepObj.trangThai] || stepObj.trangThai : '',
        soNgayTaiBuoc: daysAtStep,
        ghiChuBuoc: stepObj?.ghiChu || '',
        lyDoTuChoi: stepObj?.lyDoTuChoi || applicant.lyDoTuChoi || '',
        hanNhanThucDang: effExpiry || 'Chưa có',
        tinhTrangHan: expStatus,
      },
      nguoiGui: actor.actorName || 'Văn phòng Đảng ủy',
    };

    const systemInstruction = [
      'Bạn là cán bộ tham mưu Văn phòng Đảng ủy cơ sở soạn email thông báo nghiệp vụ phát triển Đảng gửi Bí thư / Chi ủy Chi bộ.',
      'Hãy trả về JSON gồm subject và body chuẩn văn phong hành chính Đảng: trang trọng, rõ ràng, lịch sự, mang tính phối hợp đôn đốc.',
      'Định dạng body tương thích tốt với mẫu email hệ thống: có lời chào kính gửi Chi ủy/Bí thư Chi bộ, các dòng tóm tắt thông tin dùng gạch đầu dòng "- Nhãn: Giá trị", lời đề nghị phối hợp cụ thể và lời chào trân trọng cuối thư.',
      maskPii
        ? `Trong đầu vào, tên quần chúng được thay bằng mã ${refToken}. Hãy giữ nguyên chuỗi ${refToken} trong subject/body để hệ thống điền lại đúng họ tên sau.`
        : 'Không đưa số CCCD, SĐT hay thông tin nhạy cảm thừa vào nội dung email.',
    ].join('\n');

    const aiResult = await runStructuredGeminiInteraction({
      apiKey: avail.config.apiKey,
      model: avail.config.fastModel,
      preferFast: true,
      autoFallback: avail.config.autoFallback,
      systemInstruction,
      input: JSON.stringify(promptContext),
      schema: DRAFT_EMAIL_SCHEMA,
      validateData: (d) =>
        d && String(d.subject || '').trim() && String(d.body || '').trim()
          ? { ok: true }
          : { ok: false, reason: 'Thiếu subject hoặc body email.' },
    });

    const subject = maskPii
      ? String(aiResult.data.subject).split(refToken).join(applicant.hoTen)
      : String(aiResult.data.subject);
    const emailBody = maskPii
      ? String(aiResult.data.body).split(refToken).join(applicant.hoTen)
      : String(aiResult.data.body);

    await recordAuditLog({
      module: 'ai',
      action: 'draft_email',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `AI (${aiResult.modelUsed}) soạn email nhắc Chi bộ cho hồ sơ ${applicant.hoTen}`,
    });

    return Response.json({
      subject,
      body: emailBody,
      recipientEmail: chiBo?.email?.trim() || '',
      recipientName: chiBo?.biThu || chiBo?.chanhVanPhong || applicant.chiBoDangBo,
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
    return Response.json({ error: `Lỗi AI soạn email: ${err.message}` }, { status: 500 });
  }
}
