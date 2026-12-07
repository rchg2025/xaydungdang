// API: /api/public/register/[chiBoId] — Public QR self-declaration metadata (GET) & submission (POST)
export const dynamic = 'force-dynamic';

import prisma from '../../../../lib/prisma';
import { normalizeDateInput, calculateExpiryDate, getVNTodayISO } from '../../../../lib/dateUtils';
import { recordAuditLog } from '../../../../lib/auditLog';
import { checkAiAvailability } from '../../../../lib/geminiAi';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_SUBMITS_PER_WINDOW = 10;
const submitBuckets = new Map();

function getClientIp(request) {
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  return xff || realIp || 'unknown';
}

function checkRateLimit(key, maxCount) {
  const now = Date.now();
  const list = (submitBuckets.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (list.length >= maxCount) {
    submitBuckets.set(key, list);
    return false;
  }
  list.push(now);
  submitBuckets.set(key, list);
  return true;
}

export async function GET(request, { params }) {
  try {
    const { chiBoId } = await params;
    if (!chiBoId) {
      return Response.json({ error: 'Thiếu mã đơn vị Chi bộ.' }, { status: 400 });
    }

    const chiBo = await prisma.chiBo.findUnique({
      where: { id: chiBoId },
      select: { id: true, ten: true, biThu: true },
    });
    if (!chiBo) {
      return Response.json({ error: 'Liên kết đăng ký không tồn tại hoặc Chi bộ đã bị xóa.' }, { status: 404 });
    }

    const avail = await checkAiAvailability({ feature: 'ocr' }).catch(() => ({ ok: false }));
    return Response.json({
      chiBo,
      ocrEnabled: Boolean(avail?.ok),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { chiBoId } = await params;
    const ip = getClientIp(request);
    if (!checkRateLimit(`reg:${ip}`, MAX_SUBMITS_PER_WINDOW)) {
      return Response.json(
        { error: 'Bạn đã gửi quá nhiều lần trong ít phút. Vui lòng thử lại sau 15 phút.' },
        { status: 429 }
      );
    }

    const chiBo = await prisma.chiBo.findUnique({
      where: { id: chiBoId },
      select: { id: true, ten: true },
    });
    if (!chiBo) {
      return Response.json({ error: 'Đơn vị Chi bộ không tồn tại.' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    // Honeypot check
    if (String(body?.website || '').trim()) {
      return Response.json({ success: true, id: 'ok' }, { status: 201 });
    }

    const hoTen = String(body?.hoTen || '').trim();
    const rawCccd = String(body?.cccd || '').trim();
    const ngaySinh = normalizeDateInput(body?.ngaySinh || '');
    const soDienThoai = String(body?.soDienThoai || '').trim().slice(0, 20);
    const email = String(body?.email || '').trim().slice(0, 120);
    const thoiGianHocNhanThucDang = normalizeDateInput(body?.thoiGianHocNhanThucDang || '');
    const thoiGianHetHanNhanThucDang =
      normalizeDateInput(body?.thoiGianHetHanNhanThucDang || '') ||
      calculateExpiryDate(thoiGianHocNhanThucDang);

    if (hoTen.length < 2 || hoTen.length > 120) {
      return Response.json({ error: 'Vui lòng nhập đầy đủ Họ và Tên hợp lệ.' }, { status: 400 });
    }

    const normalizedCccd = rawCccd ? rawCccd : null;
    if (normalizedCccd && !/^\d{12}$/.test(normalizedCccd)) {
      return Response.json({ error: 'Số Căn cước công dân phải gồm đúng 12 chữ số (hoặc để trống).' }, { status: 400 });
    }

    if (normalizedCccd) {
      const existing = await prisma.applicant.findUnique({ where: { cccd: normalizedCccd } });
      if (existing) {
        return Response.json(
          { error: `Số Căn cước ${normalizedCccd} đã được đăng ký trong hệ thống trước đó.` },
          { status: 400 }
        );
      }
    }

    const templates = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });
    const quyTrinhData = templates.map((t) => ({
      soThuTu: t.soThuTu,
      tenQuyTrinh: t.tenQuyTrinh,
      trangThai: 'chua_bat_dau',
      ngayCapNhat: '',
      gioCapNhat: '',
      ghiChu: '',
      nguoiCapNhat: '',
      lyDoTuChoi: '',
    }));

    const created = await prisma.applicant.create({
      data: {
        cccd: normalizedCccd,
        hoTen,
        ngaySinh,
        soDienThoai,
        email,
        chiBoDangBo: chiBo.ten,
        thoiGianHocNhanThucDang,
        thoiGianHetHanNhanThucDang,
        ngayTao: getVNTodayISO(),
        trangThaiDuyet: 'cho_duyet',
        nguoiTaoEmail: email,
        quyTrinh: { create: quyTrinhData },
      },
      select: {
        id: true,
        hoTen: true,
        chiBoDangBo: true,
        trangThaiDuyet: true,
      },
    });

    await recordAuditLog({
      module: 'applicant',
      action: 'public_qr_register',
      entityId: created.id,
      entityName: created.hoTen,
      chiBoDangBo: created.chiBoDangBo,
      actor: { actorId: '', actorName: 'Quần chúng tự khai (QR)', actorRole: 'public' },
      summary: `Quần chúng "${created.hoTen}" tự khai hồ sơ qua mã QR của ${created.chiBoDangBo} (Chờ duyệt)`,
    });

    return Response.json({ success: true, applicant: created }, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message || 'Không thể gửi phiếu tự khai.' }, { status: 500 });
  }
}
