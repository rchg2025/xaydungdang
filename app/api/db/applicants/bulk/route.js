// API: /api/db/applicants/bulk — Bulk update step (admin, bien_tap_vien) & Bulk delete (admin only)
import prisma from '../../../../lib/prisma';
import { STATUS_LABELS, STATUSES } from '../../../../lib/constants';
import { resolveActor } from '../../../../lib/auditLog';
import { getVNTodayISO, getVNTimeString } from '../../../../lib/dateUtils';
import { notifyZaloStatusEvent } from '../../../../lib/zaloBotService';

export async function POST(request) {
  try {
    const body = await request.json();
    const { action, ids } = body || {};

    if (!Array.isArray(ids) || ids.length === 0) {
      return Response.json({ error: 'Vui lòng chọn ít nhất 1 hồ sơ quần chúng!' }, { status: 400 });
    }

    const uniqueIds = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return Response.json({ error: 'Danh sách hồ sơ không hợp lệ!' }, { status: 400 });
    }

    const actor = await resolveActor(request);

    if (action === 'delete') {
      if (actor.actorRole !== 'admin') {
        return Response.json(
          { error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa đồng loạt hồ sơ!' },
          { status: 403 }
        );
      }

      const targets = await prisma.applicant.findMany({
        where: { id: { in: uniqueIds }, deletedAt: null },
        select: { id: true, hoTen: true, cccd: true, chiBoDangBo: true },
      });

      if (targets.length === 0) {
        return Response.json({ error: 'Không tìm thấy hồ sơ nào để xóa!' }, { status: 404 });
      }

      const targetIds = targets.map((t) => t.id);

      await prisma.applicant.updateMany({
        where: { id: { in: targetIds } },
        data: {
          deletedAt: new Date(),
          deletedBy: actor.actorName || 'Quản trị',
        },
      });

      await prisma.auditLog.createMany({
        data: targets.map((t) => ({
          module: 'applicant',
          action: 'delete',
          entityId: t.id,
          entityName: t.hoTen,
          chiBoDangBo: t.chiBoDangBo || '',
          actorId: actor.actorId || '',
          actorName: actor.actorName || 'Hệ thống',
          actorRole: actor.actorRole || '',
          summary: `Chuyển đồng loạt hồ sơ "${t.hoTen}" (${t.chiBoDangBo}) vào Thùng rác`,
          changes: JSON.stringify([
            {
              field: 'deletedAt',
              label: 'Thùng rác',
              from: 'Đang hoạt động',
              to: 'Đã chuyển vào Thùng rác',
            },
          ]),
        })),
      });

      return Response.json({
        success: true,
        deletedCount: targets.length,
      });
    }

    if (action === 'restore') {
      if (!['admin', 'bien_tap_vien'].includes(actor.actorRole)) {
        return Response.json(
          { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền khôi phục hồ sơ!' },
          { status: 403 }
        );
      }

      const targets = await prisma.applicant.findMany({
        where: { id: { in: uniqueIds }, deletedAt: { not: null } },
        select: { id: true, hoTen: true, chiBoDangBo: true },
      });
      if (targets.length === 0) {
        return Response.json({ error: 'Không tìm thấy hồ sơ nào trong Thùng rác!' }, { status: 404 });
      }

      const targetIds = targets.map((t) => t.id);
      await prisma.applicant.updateMany({
        where: { id: { in: targetIds } },
        data: { deletedAt: null, deletedBy: '' },
      });

      await prisma.auditLog.createMany({
        data: targets.map((t) => ({
          module: 'applicant',
          action: 'restore',
          entityId: t.id,
          entityName: t.hoTen,
          chiBoDangBo: t.chiBoDangBo || '',
          actorId: actor.actorId || '',
          actorName: actor.actorName || 'Hệ thống',
          actorRole: actor.actorRole || '',
          summary: `Khôi phục đồng loạt hồ sơ "${t.hoTen}" (${t.chiBoDangBo}) từ Thùng rác`,
        })),
      });

      return Response.json({ success: true, restoredCount: targets.length });
    }

    if (action === 'purge') {
      if (actor.actorRole !== 'admin') {
        return Response.json(
          { error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa vĩnh viễn hồ sơ!' },
          { status: 403 }
        );
      }

      const targets = await prisma.applicant.findMany({
        where: { id: { in: uniqueIds }, deletedAt: { not: null } },
        select: { id: true, hoTen: true, cccd: true, chiBoDangBo: true },
      });
      if (targets.length === 0) {
        return Response.json({ error: 'Không tìm thấy hồ sơ trong Thùng rác để xóa vĩnh viễn!' }, { status: 404 });
      }

      const targetIds = targets.map((t) => t.id);
      await prisma.$transaction([
        prisma.processStep.deleteMany({ where: { applicantId: { in: targetIds } } }),
        prisma.applicant.deleteMany({ where: { id: { in: targetIds } } }),
      ]);

      await prisma.auditLog.createMany({
        data: targets.map((t) => ({
          module: 'applicant',
          action: 'delete',
          entityId: t.id,
          entityName: t.hoTen,
          chiBoDangBo: t.chiBoDangBo || '',
          actorId: actor.actorId || '',
          actorName: actor.actorName || 'Hệ thống',
          actorRole: actor.actorRole || '',
          summary: `Xóa vĩnh viễn hồ sơ "${t.hoTen}" (${t.chiBoDangBo})`,
        })),
      });

      return Response.json({ success: true, purgedCount: targets.length });
    }

    if (action === 'approve') {
      if (!['admin', 'bien_tap_vien'].includes(actor.actorRole)) {
        return Response.json(
          { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền duyệt đồng loạt hồ sơ!' },
          { status: 403 }
        );
      }

      const targets = await prisma.applicant.findMany({
        where: { id: { in: uniqueIds }, deletedAt: null },
      });
      const pendingTargets = targets.filter((t) => t.trangThaiDuyet !== 'da_duyet');
      if (pendingTargets.length === 0) {
        return Response.json({ error: 'Không có hồ sơ nào ở trạng thái Chờ duyệt cần duyệt!' }, { status: 400 });
      }

      const targetIds = pendingTargets.map((t) => t.id);
      await prisma.applicant.updateMany({
        where: { id: { in: targetIds } },
        data: { trangThaiDuyet: 'da_duyet', lyDoTuChoi: '' },
      });

      await prisma.auditLog.createMany({
        data: pendingTargets.map((t) => ({
          module: 'applicant',
          action: 'approve',
          entityId: t.id,
          entityName: t.hoTen,
          chiBoDangBo: t.chiBoDangBo || '',
          actorId: actor.actorId || '',
          actorName: actor.actorName || 'Hệ thống',
          actorRole: actor.actorRole || '',
          summary: `Duyệt đồng loạt hồ sơ "${t.hoTen}" (${t.chiBoDangBo})`,
        })),
      });

      for (const app of pendingTargets) {
        notifyZaloStatusEvent({
          type: 'applicant_approval',
          applicant: { ...app, trangThaiDuyet: 'da_duyet' },
          step: { approved: true },
          actorName: actor.actorName || '',
        }).catch(() => {});
      }

      return Response.json({
        success: true,
        approvedCount: pendingTargets.length,
        skippedCount: targets.length - pendingTargets.length,
      });
    }

    if (action === 'update_step') {
      if (actor.actorRole !== 'admin' && actor.actorRole !== 'bien_tap_vien') {
        return Response.json(
          { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền cập nhật bước đồng loạt!' },
          { status: 403 }
        );
      }

      const soThuTu = Number(body.soThuTu);
      const trangThai = String(body.trangThai || '').trim();
      const ghiChu = body.ghiChu !== undefined ? String(body.ghiChu).trim() : undefined;
      const lyDoTuChoi = body.lyDoTuChoi !== undefined ? String(body.lyDoTuChoi).trim() : undefined;

      if (!Number.isInteger(soThuTu) || soThuTu < 1) {
        return Response.json({ error: 'Bước quy trình không hợp lệ!' }, { status: 400 });
      }
      if (!Object.values(STATUSES).includes(trangThai)) {
        return Response.json({ error: 'Trạng thái bước không hợp lệ!' }, { status: 400 });
      }
      if (trangThai === STATUSES.HUY_HO_SO && !lyDoTuChoi && !ghiChu) {
        return Response.json({ error: 'Vui lòng nhập lý do từ chối khi chọn Hủy hồ sơ!' }, { status: 400 });
      }

      const applicants = await prisma.applicant.findMany({
        where: { id: { in: uniqueIds }, deletedAt: null },
        include: {
          quyTrinh: {
            where: { soThuTu },
          },
        },
      });

      const now = new Date();
      const ngayCapNhat = getVNTodayISO(now);
      const gioCapNhat = getVNTimeString(now);
      const updaterName = actor.actorName || '';
      const toLabel = STATUS_LABELS[trangThai] || trangThai;

      const stepUpdates = [];
      const auditEntries = [];
      const updatedApplicantIds = [];
      let skippedCount = 0;

      for (const app of applicants) {
        if (app.trangThaiDuyet !== 'da_duyet') {
          skippedCount++;
          continue;
        }
        const step = app.quyTrinh?.[0];
        if (!step) {
          skippedCount++;
          continue;
        }

        const effectiveGhiChu =
          trangThai === STATUSES.HUY_HO_SO && lyDoTuChoi && !ghiChu
            ? `Lý do từ chối: ${lyDoTuChoi}`
            : ghiChu;

        stepUpdates.push(
          prisma.processStep.update({
            where: { id: step.id },
            data: {
              trangThai,
              ngayCapNhat,
              gioCapNhat,
              ghiChu: effectiveGhiChu !== undefined ? effectiveGhiChu : step.ghiChu,
              nguoiCapNhat: updaterName || step.nguoiCapNhat,
              lyDoTuChoi: lyDoTuChoi !== undefined ? lyDoTuChoi : step.lyDoTuChoi,
            },
          })
        );

        const fromLabel = STATUS_LABELS[step.trangThai] || step.trangThai;
        const changes = [];
        if (step.trangThai !== trangThai) {
          changes.push({
            field: `step_${soThuTu}`,
            label: `Bước ${soThuTu}: ${step.tenQuyTrinh}`,
            from: fromLabel,
            to: toLabel,
          });
        }
        if (effectiveGhiChu !== undefined && String(effectiveGhiChu) !== String(step.ghiChu || '')) {
          changes.push({
            field: 'ghiChu',
            label: 'Ghi chú',
            from: step.ghiChu || '(trống)',
            to: effectiveGhiChu || '(trống)',
          });
        }

        auditEntries.push({
          module: 'process',
          action: 'status_change',
          entityId: app.id,
          entityName: app.hoTen,
          chiBoDangBo: app.chiBoDangBo || '',
          actorId: actor.actorId || '',
          actorName: updaterName || 'Hệ thống',
          actorRole: actor.actorRole || '',
          summary: `Cập nhật đồng loạt Bước ${soThuTu} (${step.tenQuyTrinh}) của "${app.hoTen}": ${fromLabel} → ${toLabel}`,
          changes: changes.length > 0 ? JSON.stringify(changes) : '',
        });

        updatedApplicantIds.push(app.id);
      }

      if (stepUpdates.length === 0) {
        return Response.json(
          { error: 'Không có hồ sơ đã duyệt nào có bước này để cập nhật!' },
          { status: 400 }
        );
      }

      await prisma.$transaction(stepUpdates);
      if (auditEntries.length > 0) {
        await prisma.auditLog.createMany({ data: auditEntries });
      }

      const updatedApplicants = await prisma.applicant.findMany({
        where: { id: { in: updatedApplicantIds } },
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
      });

      const firstStepName = updatedApplicants[0]?.quyTrinh?.find((s) => s.soThuTu === soThuTu)?.tenQuyTrinh || '';
      const affectedChatIds = updatedApplicants
        .map((a) => String(a.zaloChatId || '').trim())
        .filter(Boolean);
      notifyZaloStatusEvent({
        type: 'bulk_step_update',
        step: { soThuTu, tenQuyTrinh: firstStepName },
        toLabel,
        actorName: updaterName,
        note: ghiChu || '',
        extraCount: updatedApplicantIds.length,
        extraChatIds: affectedChatIds,
      }).catch(() => {});

      return Response.json({
        success: true,
        updatedCount: updatedApplicantIds.length,
        skippedCount,
        soThuTu,
        trangThai,
        updatedApplicants,
      });
    }

    return Response.json({ error: 'Thao tác không hợp lệ!' }, { status: 400 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
