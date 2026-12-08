// API: /api/db/process-templates — GET, POST, PUT, DELETE
import prisma from '../../../lib/prisma';
import { seedDatabase } from '../../../lib/seed';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  DEFAULT_REQUIRED_DOCS_BY_STEP,
  parseRequiredDocTypes,
  serializeRequiredDocTypes,
} from '../../../lib/docChecklist';

export async function GET() {
  try {
    await seedDatabase();
    const templates = await prisma.processTemplate.findMany({
      orderBy: { soThuTu: 'asc' }
    });
    return Response.json(templates);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền thêm bước quy trình.' }, { status: 403 });
    }

    const { tenQuyTrinh, slaDays = 0, requiredDocTypes = [] } = await request.json();
    if (!tenQuyTrinh?.trim()) {
      return Response.json({ error: 'Tên bước không được để trống!' }, { status: 400 });
    }
    const cleanSla = Math.max(0, Number.parseInt(String(slaDays || '0'), 10) || 0);
    const cleanReqDocs = serializeRequiredDocTypes(requiredDocTypes);

    // Get next soThuTu
    const last = await prisma.processTemplate.findFirst({
      orderBy: { soThuTu: 'desc' }
    });
    const nextNum = last ? last.soThuTu + 1 : 1;

    const template = await prisma.processTemplate.create({
      data: {
        soThuTu: nextNum,
        tenQuyTrinh: tenQuyTrinh.trim(),
        slaDays: cleanSla,
        requiredDocTypes: cleanReqDocs,
      },
    });

    // Add step to all existing applicants
    const applicants = await prisma.applicant.findMany({ select: { id: true } });
    if (applicants.length > 0) {
      const data = applicants.map(a => ({
        applicantId: a.id,
        soThuTu: nextNum,
        tenQuyTrinh: tenQuyTrinh.trim(),
        trangThai: 'chua_bat_dau',
        ngayCapNhat: '', gioCapNhat: '', ghiChu: '', nguoiCapNhat: '', lyDoTuChoi: '',
      }));
      await prisma.processStep.createMany({ data });
    }

    const all = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });

    await recordAuditLog({
      module: 'process_template',
      action: 'create',
      entityId: template.id,
      entityName: template.tenQuyTrinh,
      actor,
      summary: `Thêm bước quy trình mẫu #${template.soThuTu}: "${template.tenQuyTrinh}"${cleanSla > 0 ? ` (SLA ${cleanSla} ngày)` : ''}`,
    });

    return Response.json(all, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền cập nhật quy trình.' }, { status: 403 });
    }

    const { soThuTu, tenQuyTrinh, slaDays, requiredDocTypes, action, direction, orderedTemplates } = await request.json();

    if (action === 'rename') {
      const prev = await prisma.processTemplate.findUnique({ where: { soThuTu } });
      const updateObj = { tenQuyTrinh };
      if (slaDays !== undefined) {
        updateObj.slaDays = Math.max(0, Number.parseInt(String(slaDays || '0'), 10) || 0);
      }
      if (requiredDocTypes !== undefined) {
        updateObj.requiredDocTypes = serializeRequiredDocTypes(requiredDocTypes);
      }
      await prisma.processTemplate.update({
        where: { soThuTu },
        data: updateObj,
      });
      // Update in all applicants
      await prisma.processStep.updateMany({
        where: { soThuTu },
        data: { tenQuyTrinh }
      });
      await recordAuditLog({
        module: 'process_template',
        action: 'update',
        entityId: prev?.id || '',
        entityName: tenQuyTrinh,
        actor,
        summary: `Cập nhật bước quy trình #${soThuTu}`,
        changes: prev ? [{ field: 'tenQuyTrinh', label: `Bước #${soThuTu}`, from: prev.tenQuyTrinh, to: tenQuyTrinh }] : null,
      });
    } else if (action === 'set_sla') {
      const cleanSla = Math.max(0, Number.parseInt(String(slaDays || '0'), 10) || 0);
      const prev = await prisma.processTemplate.findUnique({ where: { soThuTu } });
      await prisma.processTemplate.update({
        where: { soThuTu },
        data: { slaDays: cleanSla },
      });
      await recordAuditLog({
        module: 'process_template',
        action: 'update',
        entityId: prev?.id || '',
        entityName: prev?.tenQuyTrinh || `Bước #${soThuTu}`,
        actor,
        summary: `Đặt định mức SLA Bước #${soThuTu}: ${cleanSla > 0 ? `${cleanSla} ngày` : 'Không giới hạn'}`,
      });
    } else if (action === 'set_required_docs') {
      const cleanReqDocs = serializeRequiredDocTypes(requiredDocTypes);
      const prev = await prisma.processTemplate.findUnique({ where: { soThuTu } });
      await prisma.processTemplate.update({
        where: { soThuTu },
        data: { requiredDocTypes: cleanReqDocs },
      });
      await recordAuditLog({
        module: 'process_template',
        action: 'update',
        entityId: prev?.id || '',
        entityName: prev?.tenQuyTrinh || `Bước #${soThuTu}`,
        actor,
        summary: `Cập nhật checklist giấy tờ bắt buộc Bước #${soThuTu} (${parseRequiredDocTypes(cleanReqDocs).length} loại)`,
      });
    } else if (action === 'seed_default_checklists') {
      const all = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });
      let updatedCount = 0;
      for (const tpl of all) {
        const cur = parseRequiredDocTypes(tpl.requiredDocTypes);
        const def = DEFAULT_REQUIRED_DOCS_BY_STEP[tpl.soThuTu];
        if (cur.length === 0 && Array.isArray(def) && def.length > 0) {
          await prisma.processTemplate.update({
            where: { id: tpl.id },
            data: { requiredDocTypes: serializeRequiredDocTypes(def) },
          });
          updatedCount += 1;
        }
      }
      await recordAuditLog({
        module: 'process_template',
        action: 'update',
        entityName: 'Checklist tài liệu mẫu',
        actor,
        summary: `Áp dụng checklist giấy tờ bắt buộc mặc định cho ${updatedCount} bước quy trình`,
      });
    } else if (action === 'move') {
      const all = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });
      const idx = all.findIndex(t => t.soThuTu === soThuTu);
      if (idx < 0) return Response.json({ error: 'Không tìm thấy' }, { status: 404 });

      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= all.length) {
        return Response.json({ error: 'Không thể di chuyển' }, { status: 400 });
      }

      const num1 = all[idx].soThuTu;
      const num2 = all[swapIdx].soThuTu;
      const tempId = -10000;

      // Swap in ProcessTemplate
      await prisma.processTemplate.update({ where: { soThuTu: num1 }, data: { soThuTu: tempId } });
      await prisma.processTemplate.update({ where: { soThuTu: num2 }, data: { soThuTu: num1 } });
      await prisma.processTemplate.update({ where: { soThuTu: tempId }, data: { soThuTu: num2 } });

      // Swap in ProcessStep
      await prisma.processStep.updateMany({ where: { soThuTu: num1 }, data: { soThuTu: tempId } });
      await prisma.processStep.updateMany({ where: { soThuTu: num2 }, data: { soThuTu: num1 } });
      await prisma.processStep.updateMany({ where: { soThuTu: tempId }, data: { soThuTu: num2 } });
    } else if (action === 'reorder') {
      if (!orderedTemplates || !Array.isArray(orderedTemplates)) {
        return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
      }

      // 1. Move to negative temporary IDs to avoid UNIQUE constraint violation on `soThuTu`
      for (let i = 0; i < orderedTemplates.length; i++) {
        const item = orderedTemplates[i];
        const tempId = -10000 - i;
        await prisma.processTemplate.update({
          where: { id: item.id },
          data: { soThuTu: tempId }
        });
        await prisma.processStep.updateMany({
          where: { soThuTu: item.oldThuTu },
          data: { soThuTu: tempId }
        });
      }

      // 2. Set to correct new order
      for (let i = 0; i < orderedTemplates.length; i++) {
        const item = orderedTemplates[i];
        const newSoThuTu = i + 1;
        const tempId = -10000 - i;
        await prisma.processTemplate.update({
          where: { id: item.id },
          data: { soThuTu: newSoThuTu }
        });
        await prisma.processStep.updateMany({
          where: { soThuTu: tempId },
          data: { soThuTu: newSoThuTu }
        });
      }

      await recordAuditLog({
        module: 'process_template',
        action: 'update',
        entityName: 'Thứ tự bước quy trình',
        actor,
        summary: `Cập nhật lại thứ tự ${orderedTemplates.length} bước quy trình mẫu`,
      });
    }

    const templates = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });

    return Response.json(templates);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền xóa bước quy trình.' }, { status: 403 });
    }
    const { soThuTu } = await request.json();
    const prev = await prisma.processTemplate.findUnique({ where: { soThuTu } });
    await prisma.processTemplate.delete({ where: { soThuTu } });

    // Remove step from all applicants
    await prisma.processStep.deleteMany({ where: { soThuTu } });

    // Re-number remaining
    const remaining = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });
    for (let i = 0; i < remaining.length; i++) {
      const oldNum = remaining[i].soThuTu;
      const newNum = i + 1;
      if (oldNum !== newNum) {
        await prisma.processTemplate.update({
          where: { id: remaining[i].id },
          data: { soThuTu: newNum }
        });
        await prisma.processStep.updateMany({
          where: { soThuTu: oldNum },
          data: { soThuTu: newNum }
        });
      }
    }

    const templates = await prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } });

    await recordAuditLog({
      module: 'process_template',
      action: 'delete',
      entityId: prev?.id || '',
      entityName: prev?.tenQuyTrinh || `Bước #${soThuTu}`,
      actor,
      summary: `Xóa bước quy trình mẫu #${soThuTu}${prev?.tenQuyTrinh ? ` (${prev.tenQuyTrinh})` : ''}`,
    });

    return Response.json(templates);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
