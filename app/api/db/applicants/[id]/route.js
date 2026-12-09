// API: /api/db/applicants/[id] — GET, PUT, DELETE
import prisma from '../../../../lib/prisma';
import { normalizeDateInput, calculateExpiryDate, calculateProbationEndDate } from '../../../../lib/dateUtils';
import { resolveActor, diffFields, recordAuditLog } from '../../../../lib/auditLog';
import { ensureChiBoExists } from '../../../../lib/chiBoSync';
import { notifyZaloStatusEvent } from '../../../../lib/zaloBotService';

const APPLICANT_FIELD_LABELS = {
  hoTen: 'Họ và Tên',
  cccd: 'Số Căn cước',
  ngaySinh: 'Ngày Sinh',
  soDienThoai: 'Số Điện Thoại',
  email: 'Email',
  chiBoDangBo: 'Chi bộ / Đảng bộ',
  thoiGianHocNhanThucDang: 'Thời gian học lớp nhận thức Đảng',
  thoiGianHetHanNhanThucDang: 'Thời gian hết hạn',
  ngayKetNapDuBi: 'Ngày kết nạp (Dự bị)',
  ngayChuyenChinhThucDuKien: 'Dự kiến chuyển chính thức (12 tháng)',
  ngayChuyenChinhThuc: 'Ngày công nhận chính thức',
  soTheDangQuyetDinh: 'Số QĐ / Thẻ Đảng',
  nguoiHuongDan1: 'Đảng viên giúp đỡ 1',
  nguoiHuongDan2: 'Đảng viên giúp đỡ 2',
  trangThaiDuyet: 'Trạng thái duyệt',
  lyDoTuChoi: 'Lý do từ chối',
};

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const includeDeleted = searchParams.get('includeDeleted') === '1';
    const applicant = await prisma.applicant.findUnique({
      where: { id },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        },
        _count: {
          select: { documents: true }
        }
      }
    });

    if (!applicant || (!includeDeleted && applicant.deletedAt)) {
      return Response.json({ error: 'Không tìm thấy hồ sơ' }, { status: 404 });
    }
    return Response.json(applicant);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

// Helper function to send email via local API
const sendEmailAlert = async (request, to, subject, text) => {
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

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    
    // Check if applicant exists
    const existing = await prisma.applicant.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Không tìm thấy hồ sơ' }, { status: 404 });

    const actor = await resolveActor(request);
    if (actor.actorRole === 'thanh_vien') {
      if (!actor.actorChiBo || existing.chiBoDangBo !== actor.actorChiBo) {
        return Response.json({ error: 'Bạn chỉ có quyền chỉnh sửa hồ sơ thuộc Chi bộ/Đảng bộ của mình!' }, { status: 403 });
      }
      if ('trangThaiDuyet' in body || 'lyDoTuChoi' in body) {
        return Response.json({ error: 'Thành viên không có quyền duyệt hoặc từ chối hồ sơ!' }, { status: 403 });
      }
    }

    // Update applicant
    // Do not update quyTrinh from this endpoint, only base fields
    const { quyTrinh, documents, _count, ...rawUpdateData } = body;
    const updateData = { ...rawUpdateData };
    if (actor.actorRole === 'thanh_vien') {
      updateData.chiBoDangBo = actor.actorChiBo;
    }

    if ('cccd' in updateData) {
      const normalizedCccd = updateData.cccd && String(updateData.cccd).trim() ? String(updateData.cccd).trim() : null;
      if (normalizedCccd) {
        const dup = await prisma.applicant.findFirst({
          where: { cccd: normalizedCccd, id: { not: id } }
        });
        if (dup) {
          return Response.json({ error: `Số Căn cước ${normalizedCccd} đã tồn tại trong hệ thống!` }, { status: 400 });
        }
      }
      updateData.cccd = normalizedCccd;
    }

    ['hoTen', 'soDienThoai', 'email', 'chiBoDangBo', 'lyDoTuChoi', 'soTheDangQuyetDinh', 'nguoiHuongDan1', 'nguoiHuongDan2'].forEach((field) => {
      if (field in updateData && updateData[field] !== undefined && updateData[field] !== null) {
        updateData[field] = String(updateData[field]).trim();
      }
    });

    if (actor.actorRole !== 'thanh_vien' && updateData.chiBoDangBo) {
      updateData.chiBoDangBo = await ensureChiBoExists(updateData.chiBoDangBo, actor);
    }

    if ('ngaySinh' in updateData) {
      updateData.ngaySinh = normalizeDateInput(updateData.ngaySinh);
    }
    if ('thoiGianHocNhanThucDang' in updateData) {
      updateData.thoiGianHocNhanThucDang = normalizeDateInput(updateData.thoiGianHocNhanThucDang);
    }
    if ('thoiGianHetHanNhanThucDang' in updateData) {
      updateData.thoiGianHetHanNhanThucDang = normalizeDateInput(updateData.thoiGianHetHanNhanThucDang);
    }
    if ('thoiGianHocNhanThucDang' in updateData && !updateData.thoiGianHetHanNhanThucDang) {
      updateData.thoiGianHetHanNhanThucDang = calculateExpiryDate(updateData.thoiGianHocNhanThucDang);
    }
    if ('ngayKetNapDuBi' in updateData) {
      updateData.ngayKetNapDuBi = normalizeDateInput(updateData.ngayKetNapDuBi);
    }
    if ('ngayChuyenChinhThucDuKien' in updateData) {
      updateData.ngayChuyenChinhThucDuKien = normalizeDateInput(updateData.ngayChuyenChinhThucDuKien);
    }
    if ('ngayKetNapDuBi' in updateData && !updateData.ngayChuyenChinhThucDuKien) {
      updateData.ngayChuyenChinhThucDuKien = calculateProbationEndDate(updateData.ngayKetNapDuBi, 12);
    }
    if ('ngayChuyenChinhThuc' in updateData) {
      updateData.ngayChuyenChinhThuc = normalizeDateInput(updateData.ngayChuyenChinhThuc);
    }

    const applicant = await prisma.applicant.update({
      where: { id },
      data: updateData,
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        },
        _count: {
          select: { documents: true }
        }
      }
    });

    // Check if trangThaiDuyet changed
    if (updateData.trangThaiDuyet && updateData.trangThaiDuyet !== existing.trangThaiDuyet) {
      const isApproved = updateData.trangThaiDuyet === 'da_duyet';
      const isRejected = updateData.trangThaiDuyet === 'tu_choi';

      if (isApproved || isRejected) {
        notifyZaloStatusEvent({
          type: 'applicant_approval',
          applicant,
          step: { approved: isApproved },
          actorName: actor.actorName || '',
          note: updateData.lyDoTuChoi || '',
        }).catch(() => {});

        const [chiBoRecord, unitMembers] = await Promise.all([
          prisma.chiBo.findUnique({
            where: { ten: applicant.chiBoDangBo },
            select: { email: true },
          }),
          prisma.user.findMany({
            where: {
              active: true,
              role: 'thanh_vien',
              chiBoDangBo: applicant.chiBoDangBo,
              email: { not: '' },
            },
            select: { email: true },
          }),
        ]);
        const recipientEmails = Array.from(
          new Set(
            [
              applicant.nguoiTaoEmail,
              applicant.email,
              chiBoRecord?.email,
              ...unitMembers.map((u) => u.email),
            ]
              .map((v) => String(v || '').trim())
              .filter(Boolean)
          )
        );

        if (recipientEmails.length > 0) {
          const statusText = isApproved ? 'ĐÃ ĐƯỢC PHÊ DUYỆT' : 'BỊ TỪ CHỐI';
          const subject = `[Thông báo Duyệt hồ sơ] ${applicant.hoTen} — ${statusText}`;
          const messageLines = [
            `Kính gửi ${applicant.chiBoDangBo},`,
            '',
            'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng, TP. Hồ Chí Minh xin thông báo kết quả tiếp nhận hồ sơ quần chúng:',
            '',
            `- Họ tên: ${applicant.hoTen}`,
            `- Số CCCD: ${applicant.cccd || 'Chưa cập nhật'}`,
            `- Chi bộ/Đảng bộ: ${applicant.chiBoDangBo}`,
            `- Kết quả duyệt: ${statusText}`,
          ];
          if (isRejected && updateData.lyDoTuChoi) {
            messageLines.push(`- Lý do: ${updateData.lyDoTuChoi}`);
          }
          messageLines.push(
            '',
            `Vui lòng truy cập hệ thống tại ${request.nextUrl.origin}/admin#applicants để kiểm tra chi tiết.`,
            '',
            'Trân trọng,',
            actor.actorName || 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng'
          );

          const fullBody = messageLines.join('\n');
          for (const mail of recipientEmails) {
            sendEmailAlert(request, mail, subject, fullBody);
          }
        }
      }
    }

    const changes = diffFields(existing, applicant, APPLICANT_FIELD_LABELS);
    if (changes.length > 0) {
      let action = 'update';
      let summary = `Cập nhật thông tin hồ sơ "${applicant.hoTen}" (${applicant.chiBoDangBo})`;
      if (updateData.trangThaiDuyet && updateData.trangThaiDuyet !== existing.trangThaiDuyet) {
        if (updateData.trangThaiDuyet === 'da_duyet') {
          action = 'approve';
          summary = `Duyệt hồ sơ "${applicant.hoTen}" (${applicant.chiBoDangBo})`;
        } else if (updateData.trangThaiDuyet === 'tu_choi') {
          action = 'reject';
          summary = `Từ chối hồ sơ "${applicant.hoTen}" (${applicant.chiBoDangBo})${updateData.lyDoTuChoi ? `: ${updateData.lyDoTuChoi}` : ''}`;
        }
      }
      await recordAuditLog({
        module: 'applicant',
        action,
        entityId: applicant.id,
        entityName: applicant.hoTen,
        chiBoDangBo: applicant.chiBoDangBo,
        actor,
        summary,
        changes,
      });
    }

    return Response.json(applicant);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const permanent = searchParams.get('permanent') === 'true';

    const actor = await resolveActor(request);
    const isManager = ['admin', 'bien_tap_vien'].includes(actor.actorRole);
    const isMember = actor.actorRole === 'thanh_vien';

    if (!isManager && !isMember) {
      return Response.json({ error: 'Bạn không có quyền xóa hồ sơ!' }, { status: 403 });
    }
    if (permanent && !isManager && !isMember) {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa vĩnh viễn hồ sơ!' }, { status: 403 });
    }
    if (permanent && actor.actorRole === 'bien_tap_vien') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa vĩnh viễn hồ sơ!' }, { status: 403 });
    }

    const existing = await prisma.applicant.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Không tìm thấy hồ sơ' }, { status: 404 });

    if (isMember) {
      if (!actor.actorChiBo || existing.chiBoDangBo !== actor.actorChiBo) {
        return Response.json(
          { error: 'Bạn chỉ có quyền xóa hồ sơ thuộc Chi bộ/Đảng bộ của mình!' },
          { status: 403 }
        );
      }
      if (existing.trangThaiDuyet !== 'tu_choi') {
        return Response.json(
          { error: 'Thành viên chỉ được phép xóa các hồ sơ đã bị Quản trị viên từ chối!' },
          { status: 403 }
        );
      }
    }

    // Thành viên xóa hồ sơ bị từ chối: xóa hẳn khỏi danh sách để giải phóng CCCD nếu nộp lại, vẫn ghi AuditLog
    if (permanent || isMember) {
      await prisma.applicant.delete({ where: { id } });
      await recordAuditLog({
        module: 'applicant',
        action: 'delete',
        entityId: existing.id,
        entityName: existing.hoTen,
        chiBoDangBo: existing.chiBoDangBo,
        actor,
        summary: isMember
          ? `Thành viên Chi bộ xóa hồ sơ bị từ chối "${existing.hoTen}" (${existing.chiBoDangBo})`
          : `Xóa vĩnh viễn hồ sơ "${existing.hoTen}" (${existing.chiBoDangBo})`,
      });
      return Response.json({ success: true, permanent: true });
    }

    if (existing.deletedAt) {
      return Response.json({ success: true, alreadyDeleted: true });
    }

    await prisma.applicant.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedBy: actor.actorName || 'Quản trị',
      },
    });

    await recordAuditLog({
      module: 'applicant',
      action: 'delete',
      entityId: existing.id,
      entityName: existing.hoTen,
      chiBoDangBo: existing.chiBoDangBo,
      actor,
      summary: `Chuyển hồ sơ "${existing.hoTen}" (${existing.chiBoDangBo}) vào Thùng rác`,
    });

    return Response.json({ success: true, softDeleted: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole)) {
      return Response.json({ error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền khôi phục hồ sơ!' }, { status: 403 });
    }

    const existing = await prisma.applicant.findUnique({ where: { id } });
    if (!existing || !existing.deletedAt) {
      return Response.json({ error: 'Không tìm thấy hồ sơ trong Thùng rác.' }, { status: 404 });
    }

    const restored = await prisma.applicant.update({
      where: { id },
      data: { deletedAt: null, deletedBy: '' },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    });

    await recordAuditLog({
      module: 'applicant',
      action: 'restore',
      entityId: restored.id,
      entityName: restored.hoTen,
      chiBoDangBo: restored.chiBoDangBo,
      actor,
      summary: `Khôi phục hồ sơ "${restored.hoTen}" (${restored.chiBoDangBo}) từ Thùng rác`,
    });

    return Response.json({ success: true, applicant: restored });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
