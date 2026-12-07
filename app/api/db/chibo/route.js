// API: /api/db/chibo — GET, POST, PUT, DELETE
import prisma from '../../../lib/prisma';
import { seedDatabase } from '../../../lib/seed';
import { resolveActor, diffFields, recordAuditLog } from '../../../lib/auditLog';

const CHIBO_FIELD_LABELS = {
  ten: 'Tên Chi bộ / Đảng bộ',
  biThu: 'Bí thư',
  chanhVanPhong: 'Chánh Văn phòng',
  soDienThoai: 'Số điện thoại',
  email: 'Email',
  zaloChatId: 'Zalo Chat ID',
};

export async function GET() {
  try {
    await seedDatabase();
    const [list, countRows] = await Promise.all([
      prisma.chiBo.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      prisma.$queryRaw`
        SELECT
          "chiBoDangBo",
          COUNT(*) FILTER (WHERE "deletedAt" IS NULL)::int AS "activeCount",
          COUNT(*)::int AS "totalCount"
        FROM "Applicant"
        GROUP BY "chiBoDangBo"
      `,
    ]);

    const countMap = new Map(
      (countRows || []).map((r) => [
        r.chiBoDangBo,
        { active: Number(r.activeCount || 0), total: Number(r.totalCount || 0) },
      ])
    );

    const enriched = list.map((cb) => {
      const counts = countMap.get(cb.ten);
      return {
        ...cb,
        applicantCount: counts?.active || 0,
        totalApplicantCount: counts?.total || 0,
      };
    });

    return Response.json(enriched);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { ten } = body;

    if (!ten || !ten.trim()) {
      return Response.json({ error: 'Tên chi bộ/đảng bộ không được để trống!' }, { status: 400 });
    }

    const trimmedTen = ten.trim();
    const existing = await prisma.chiBo.findUnique({ where: { ten: trimmedTen } });
    if (existing) {
      return Response.json({ error: `"${trimmedTen}" đã tồn tại!` }, { status: 400 });
    }

    const actor = await resolveActor(request);
    const chiBo = await prisma.chiBo.create({
      data: {
        ten: trimmedTen,
        biThu: body.biThu || '',
        chanhVanPhong: body.chanhVanPhong || '',
        soDienThoai: body.soDienThoai || '',
        email: body.email || '',
        zaloChatId: body.zaloChatId || '',
      }
    });

    await recordAuditLog({
      module: 'chibo',
      action: 'create',
      entityId: chiBo.id,
      entityName: chiBo.ten,
      chiBoDangBo: chiBo.ten,
      actor,
      summary: `Thêm Chi bộ / Đảng bộ "${chiBo.ten}"`,
    });

    return Response.json(chiBo, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { oldTen, data } = await request.json();

    if (!oldTen || !data?.ten) {
      return Response.json({ error: 'Thiếu thông tin' }, { status: 400 });
    }

    const chiBo = await prisma.chiBo.findUnique({ where: { ten: oldTen } });
    if (!chiBo) return Response.json({ error: 'Không tìm thấy đơn vị' }, { status: 404 });

    // If name changed, check for duplicates and update applicants
    if (data.ten !== oldTen) {
      const dup = await prisma.chiBo.findUnique({ where: { ten: data.ten } });
      if (dup) return Response.json({ error: `"${data.ten}" đã tồn tại!` }, { status: 400 });
      // Update all applicants referencing old name
      await prisma.applicant.updateMany({
        where: { chiBoDangBo: oldTen },
        data: { chiBoDangBo: data.ten },
      });
    }

    const actor = await resolveActor(request);
    const updatedChiBo = await prisma.chiBo.update({
      where: { ten: oldTen },
      data,
    });

    const changes = diffFields(chiBo, updatedChiBo, CHIBO_FIELD_LABELS);
    if (changes.length > 0) {
      await recordAuditLog({
        module: 'chibo',
        action: 'update',
        entityId: updatedChiBo.id,
        entityName: updatedChiBo.ten,
        chiBoDangBo: updatedChiBo.ten,
        actor,
        summary: `Cập nhật Chi bộ / Đảng bộ "${updatedChiBo.ten}"`,
        changes,
      });
    }

    return Response.json(updatedChiBo);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền xóa Chi bộ / Đảng bộ.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const rawNames = Array.isArray(body?.tens)
      ? body.tens
      : body?.ten
      ? [body.ten]
      : [];
    const targetNames = [...new Set(rawNames.map((n) => String(n || '').trim()).filter(Boolean))];
    const transferToTen = String(body?.transferToTen || '').trim();

    if (targetNames.length === 0) {
      return Response.json({ error: 'Vui lòng chọn ít nhất một Chi bộ / Đảng bộ cần xóa.' }, { status: 400 });
    }

    const existingList = await prisma.chiBo.findMany({
      where: { ten: { in: targetNames } },
      select: { id: true, ten: true },
    });
    if (existingList.length === 0) {
      return Response.json({ error: 'Không tìm thấy đơn vị cần xóa.' }, { status: 404 });
    }

    const foundNames = existingList.map((c) => c.ten);
    const totalAffectedApplicants = await prisma.applicant.count({
      where: { chiBoDangBo: { in: foundNames } },
    });
    const activeAffectedApplicants = await prisma.applicant.count({
      where: { chiBoDangBo: { in: foundNames }, deletedAt: null },
    });

    if (totalAffectedApplicants > 0) {
      if (!transferToTen) {
        return Response.json(
          {
            error: `Có ${activeAffectedApplicants || totalAffectedApplicants} hồ sơ quần chúng thuộc đơn vị sắp xóa. Vui lòng chọn Chi bộ tạm để chuyển danh sách quần chúng sang trước khi xóa.`,
            requiresTransfer: true,
            affectedCount: activeAffectedApplicants || totalAffectedApplicants,
          },
          { status: 400 }
        );
      }
      if (foundNames.includes(transferToTen)) {
        return Response.json(
          { error: 'Chi bộ tạm nhận chuyển giao không được nằm trong danh sách Chi bộ đang bị xóa.' },
          { status: 400 }
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      let createdTempChiBo = false;
      let transferredCount = 0;

      if (totalAffectedApplicants > 0 && transferToTen) {
        const destExisting = await tx.chiBo.findUnique({ where: { ten: transferToTen } });
        if (!destExisting) {
          await tx.chiBo.create({
            data: {
              ten: transferToTen,
              biThu: '',
              chanhVanPhong: '',
              soDienThoai: '',
              email: '',
            },
          });
          createdTempChiBo = true;
        }
        const moveRes = await tx.applicant.updateMany({
          where: { chiBoDangBo: { in: foundNames } },
          data: { chiBoDangBo: transferToTen },
        });
        transferredCount = moveRes.count;
      }

      const delRes = await tx.chiBo.deleteMany({
        where: { ten: { in: foundNames } },
      });

      return {
        deletedCount: delRes.count,
        transferredCount,
        createdTempChiBo,
      };
    });

    await recordAuditLog({
      module: 'chibo',
      action: foundNames.length > 1 ? 'bulk_delete' : 'delete',
      entityId: existingList.length === 1 ? existingList[0].id : '',
      entityName: foundNames.length === 1 ? foundNames[0] : `${foundNames.length} đơn vị`,
      chiBoDangBo: foundNames.slice(0, 3).join(', '),
      actor,
      summary:
        result.transferredCount > 0
          ? `Chuyển ${result.transferredCount} hồ sơ quần chúng sang "${transferToTen}" và xóa ${result.deletedCount} Chi bộ (${foundNames.join(', ')})`
          : `Xóa ${result.deletedCount} Chi bộ / Đảng bộ (${foundNames.join(', ')})`,
    });

    return Response.json({
      success: true,
      deletedCount: result.deletedCount,
      deletedNames: foundNames,
      transferredCount: result.transferredCount,
      transferToTen: result.transferredCount > 0 ? transferToTen : '',
      createdTempChiBo: result.createdTempChiBo,
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
