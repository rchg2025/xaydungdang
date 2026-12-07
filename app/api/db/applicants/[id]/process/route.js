// API: /api/db/applicants/[id]/process — PUT update step
import prisma from '../../../../../lib/prisma';
import { STATUS_LABELS } from '../../../../../lib/constants';
import { resolveActor, recordAuditLog } from '../../../../../lib/auditLog';
import { getVNTodayISO, getVNTimeString } from '../../../../../lib/dateUtils';
import { notifyZaloStatusEvent } from '../../../../../lib/zaloBotService';

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const { soThuTu, trangThai, ghiChu, nguoiCapNhat, lyDoTuChoi } = await request.json();

    const actor = await resolveActor(request, { actorName: nguoiCapNhat });
    if (actor.actorRole === 'thanh_vien') {
      return Response.json(
        { error: 'Thành viên chỉ được xem tiến độ, không có quyền thay đổi tiến độ quy trình!' },
        { status: 403 }
      );
    }

    const applicant = await prisma.applicant.findUnique({
      where: { id },
    });
    if (!applicant) return Response.json({ error: 'Không tìm thấy hồ sơ' }, { status: 404 });

    const step = await prisma.processStep.findUnique({
      where: { applicantId_soThuTu: { applicantId: id, soThuTu } }
    });
    if (!step) return Response.json({ error: `Không tìm thấy bước ${soThuTu}` }, { status: 404 });

    const now = new Date();
    const updaterName = actor.actorName || nguoiCapNhat || step.nguoiCapNhat || '';

    await prisma.processStep.update({
      where: { id: step.id },
      data: {
        trangThai,
        ngayCapNhat: getVNTodayISO(now),
        gioCapNhat: getVNTimeString(now),
        ghiChu: ghiChu !== undefined ? ghiChu : step.ghiChu,
        nguoiCapNhat: updaterName,
        lyDoTuChoi: lyDoTuChoi !== undefined ? lyDoTuChoi : step.lyDoTuChoi,
      }
    });

    const fromLabel = STATUS_LABELS[step.trangThai] || step.trangThai;
    const toLabel = STATUS_LABELS[trangThai] || trangThai;
    const changes = [];
    if (step.trangThai !== trangThai) {
      changes.push({
        field: `step_${soThuTu}`,
        label: `Bước ${soThuTu}: ${step.tenQuyTrinh}`,
        from: fromLabel,
        to: toLabel,
      });
    }
    if (ghiChu !== undefined && String(ghiChu) !== String(step.ghiChu || '')) {
      changes.push({
        field: 'ghiChu',
        label: 'Ghi chú',
        from: step.ghiChu || '(trống)',
        to: ghiChu || '(trống)',
      });
    }

    await recordAuditLog({
      module: 'process',
      action: 'status_change',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Cập nhật Bước ${soThuTu} (${step.tenQuyTrinh}) của "${applicant.hoTen}": ${fromLabel} → ${toLabel}`,
      changes,
    });

    if (step.trangThai !== trangThai) {
      notifyZaloStatusEvent({
        type: 'step_update',
        applicant,
        step,
        fromLabel,
        toLabel,
        actorName: updaterName,
        note: ghiChu !== undefined ? String(ghiChu) : '',
      }).catch(() => {});
    }

    const updatedApplicant = await prisma.applicant.findUnique({
      where: { id },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        }
      }
    });

    return Response.json(updatedApplicant);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
