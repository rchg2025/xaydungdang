// API: /api/db/applicants — GET all, POST new
import prisma from '../../../lib/prisma';
import { seedDatabase } from '../../../lib/seed';
import { normalizeDateInput, calculateExpiryDate, calculateProbationEndDate, getVNTodayISO, getVNDateString, getVNYear } from '../../../lib/dateUtils';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { ensureChiBoExists } from '../../../lib/chiBoSync';

export async function GET(request) {
  try {
    await seedDatabase();
    const { searchParams } = new URL(request.url);
    const paramChiBo = searchParams.get('chiBoDangBo');
    const deletedOnly = searchParams.get('deletedOnly') === '1';
    const filterYear = String(searchParams.get('year') || '').trim();
    const archivedMode = String(searchParams.get('archived') || 'all').trim();
    const actor = await resolveActor(request);

    if (deletedOnly) {
      if (!['admin', 'bien_tap_vien'].includes(actor.actorRole)) {
        return Response.json({ error: 'Không có quyền xem Thùng rác hồ sơ.' }, { status: 403 });
      }
      const deletedList = await prisma.applicant.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        include: {
          quyTrinh: { orderBy: { soThuTu: 'asc' } },
        },
      });
      return Response.json(deletedList);
    }

    let where = { deletedAt: null };
    if (actor.actorRole === 'thanh_vien') {
      if (!actor.actorChiBo) {
        return Response.json([]);
      }
      where = { deletedAt: null, chiBoDangBo: actor.actorChiBo };
    } else if (paramChiBo) {
      where = { deletedAt: null, chiBoDangBo: paramChiBo };
    }

    const applicants = await prisma.applicant.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        },
        documents: {
          select: { id: true, soThuTu: true, loaiTaiLieu: true, tenTaiLieu: true, fileName: true },
        },
        _count: {
          select: { documents: true }
        }
      }
    });

    let result = applicants;
    if (/^\d{4}$/.test(filterYear)) {
      result = result.filter((a) => {
        const y1 = String(a.ngayTao || '').includes(filterYear);
        const y2 = a.createdAt ? new Date(a.createdAt).getFullYear() === Number(filterYear) : false;
        return y1 || y2;
      });
    }
    if (archivedMode === 'only' || archivedMode === 'exclude') {
      const currentYr = Number(getVNYear());
      const isArchivedPriorYear = (a) => {
        const official = String(a.ngayChuyenChinhThuc || '').trim();
        const doneAll = (a.quyTrinh || []).length > 0 && (a.quyTrinh || []).every((s) => s.trangThai === 'da_nhan_phan_hoi');
        if (!official && !doneAll) return false;
        const m = String(official || a.ngayKetNapDuBi || a.ngayTao || '').match(/\b(20\d{2})\b/);
        return m ? Number(m[1]) < currentYr : false;
      };
      result = result.filter((a) => (archivedMode === 'only' ? isArchivedPriorYear(a) : !isArchivedPriorYear(a)));
    }

    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  // Helper function to send email via local API
  const sendEmailAlert = async (to, subject, text) => {
    try {
      const baseUrl = request.nextUrl.origin;
      await fetch(`${baseUrl}/api/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, toName: '', subject, message: text })
      });
    } catch (e) {
      console.error('Failed to send email:', e);
    }
  };

  try {
    const body = await request.json();
    const {
      cccd,
      hoTen,
      ngaySinh,
      soDienThoai,
      email,
      chiBoDangBo,
      thoiGianHocNhanThucDang,
      thoiGianHetHanNhanThucDang,
      ngayKetNapDuBi,
      ngayChuyenChinhThucDuKien,
      ngayChuyenChinhThuc,
      soTheDangQuyetDinh,
      nguoiHuongDan1,
      nguoiHuongDan2,
      nguoiTaoEmail,
      role,
    } = body;

    const actor = await resolveActor(request);
    const effectiveRole = actor.actorRole || role || '';
    const isThanhVien = effectiveRole === 'thanh_vien';

    const cleanHoTen = hoTen ? String(hoTen).trim() : '';
    const cleanChiBo = isThanhVien
      ? (actor.actorChiBo || (chiBoDangBo ? String(chiBoDangBo).trim() : ''))
      : (chiBoDangBo ? String(chiBoDangBo).trim() : '');
    const normalizedCccd = cccd && String(cccd).trim() ? String(cccd).trim() : null;
    const cleanNgaySinh = normalizeDateInput(ngaySinh);
    const cleanHocNhanThuc = normalizeDateInput(thoiGianHocNhanThucDang);
    const cleanHetHanNhanThuc = normalizeDateInput(thoiGianHetHanNhanThucDang) || calculateExpiryDate(cleanHocNhanThuc);
    const cleanNgayKetNapDuBi = normalizeDateInput(ngayKetNapDuBi);
    const cleanChuyenChinhThucDuKien =
      normalizeDateInput(ngayChuyenChinhThucDuKien) || calculateProbationEndDate(cleanNgayKetNapDuBi, 12);
    const cleanChuyenChinhThuc = normalizeDateInput(ngayChuyenChinhThuc);
    const cleanSoTheQd = soTheDangQuyetDinh ? String(soTheDangQuyetDinh).trim() : '';
    const cleanHuongDan1 = nguoiHuongDan1 ? String(nguoiHuongDan1).trim() : '';
    const cleanHuongDan2 = nguoiHuongDan2 ? String(nguoiHuongDan2).trim() : '';

    if (!cleanHoTen || !cleanChiBo) {
      return Response.json({ error: 'Thiếu thông tin bắt buộc (Họ và Tên, Chi bộ / Đảng bộ)' }, { status: 400 });
    }

    const resolvedChiBo = isThanhVien
      ? cleanChiBo
      : await ensureChiBoExists(cleanChiBo, actor);

    // Check duplicate CCCD only when provided
    if (normalizedCccd) {
      const existing = await prisma.applicant.findUnique({ where: { cccd: normalizedCccd } });
      if (existing) {
        if (existing.deletedAt) {
          return Response.json(
            {
              error: `Số Căn cước ${normalizedCccd} đang nằm trong Thùng rác (${existing.hoTen}). Vui lòng khôi phục từ Thùng rác hoặc xóa vĩnh viễn trước khi tạo mới!`,
            },
            { status: 400 }
          );
        }
        return Response.json({ error: `Số Căn cước ${normalizedCccd} đã tồn tại trong hệ thống!` }, { status: 400 });
      }
    }

    // Get process templates for initial steps
    const templates = await prisma.processTemplate.findMany({
      orderBy: { soThuTu: 'asc' }
    });
    
    const quyTrinhData = templates.map(t => ({
      soThuTu: t.soThuTu,
      tenQuyTrinh: t.tenQuyTrinh,
      trangThai: 'chua_bat_dau',
      ngayCapNhat: '',
      gioCapNhat: '',
      ghiChu: '',
      nguoiCapNhat: '',
      lyDoTuChoi: '',
    }));

    const initialTrangThaiDuyet = isThanhVien ? 'cho_duyet' : 'da_duyet';

    const applicant = await prisma.applicant.create({
      data: {
        cccd: normalizedCccd,
        hoTen: cleanHoTen,
        ngaySinh: cleanNgaySinh,
        soDienThoai: soDienThoai ? String(soDienThoai).trim() : '',
        email: email ? String(email).trim() : '',
        chiBoDangBo: resolvedChiBo,
        thoiGianHocNhanThucDang: cleanHocNhanThuc,
        thoiGianHetHanNhanThucDang: cleanHetHanNhanThuc,
        ngayKetNapDuBi: cleanNgayKetNapDuBi,
        ngayChuyenChinhThucDuKien: cleanChuyenChinhThucDuKien,
        ngayChuyenChinhThuc: cleanChuyenChinhThuc,
        soTheDangQuyetDinh: cleanSoTheQd,
        nguoiHuongDan1: cleanHuongDan1,
        nguoiHuongDan2: cleanHuongDan2,
        ngayTao: getVNTodayISO(),
        trangThaiDuyet: initialTrangThaiDuyet,
        nguoiTaoEmail: nguoiTaoEmail || '',
        quyTrinh: {
          create: quyTrinhData
        }
      },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        },
        _count: {
          select: { documents: true }
        }
      }
    });

    if (isThanhVien) {
      // Find all admins and editors to notify
      const approvers = await prisma.user.findMany({
        where: {
          role: { in: ['admin', 'bien_tap_vien'] },
          active: true,
          email: { not: '' }
        }
      });
      
      if (approvers.length > 0) {
        const approverEmails = approvers.map(a => a.email).filter(Boolean);
        const uniqueEmails = [...new Set(approverEmails)];
        const subject = `[Chờ Duyệt] Hồ sơ quần chúng mới: ${cleanHoTen}`;
        const message = `Có hồ sơ quần chúng mới được gửi từ Chi bộ/Đảng bộ: ${resolvedChiBo}

Thông tin hồ sơ:
- Họ tên: ${cleanHoTen}
- Số Căn cước: ${normalizedCccd || 'Chưa cập nhật'}
- Ngày tạo: ${getVNDateString()}

Vui lòng đăng nhập vào hệ thống để kiểm tra và duyệt hồ sơ này.
Đường dẫn: ${request.nextUrl.origin}/admin#applicants`;

        for (const mail of uniqueEmails) {
          sendEmailAlert(mail, subject, message); // async without awaiting to not block response
        }
      }
    }

    await recordAuditLog({
      module: 'applicant',
      action: 'create',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Thêm hồ sơ quần chúng "${applicant.hoTen}" (${applicant.chiBoDangBo})`,
    });

    return Response.json(applicant, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
