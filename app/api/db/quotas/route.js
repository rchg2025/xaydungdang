// API: /api/db/quotas — GET annual targets merged with actual completions, POST upsert targets
export const dynamic = 'force-dynamic';

import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { getVNYear } from '../../../lib/dateUtils';
import { getApplicantEffectiveYear } from '../../../lib/notificationService';
import { getApplicantStatus } from '../../../lib/applicantFilters';

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    const isThanhVien = actor.actorRole === 'thanh_vien';
    const { searchParams } = new URL(request.url);
    const yearParam = Number.parseInt(searchParams.get('year') || '', 10);
    const year = Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2100 ? yearParam : getVNYear();

    const chiBoWhere = isThanhVien ? { ten: actor.actorChiBo || '__none__' } : {};
    const applicantWhere = isThanhVien
      ? { deletedAt: null, trangThaiDuyet: 'da_duyet', chiBoDangBo: actor.actorChiBo || '__none__' }
      : { deletedAt: null, trangThaiDuyet: 'da_duyet' };
    const quotaWhere = isThanhVien
      ? { year, chiBoDangBo: actor.actorChiBo || '__none__' }
      : { year };

    const [chiBoList, quotas, applicants] = await Promise.all([
      prisma.chiBo.findMany({ where: chiBoWhere, orderBy: { ten: 'asc' } }),
      prisma.annualQuota.findMany({ where: quotaWhere }),
      prisma.applicant.findMany({
        where: applicantWhere,
        select: {
          id: true,
          chiBoDangBo: true,
          ngayKetNapDuBi: true,
          ngayChuyenChinhThuc: true,
          quyTrinh: { select: { soThuTu: true, trangThai: true, ngayCapNhat: true } },
        },
      }),
    ]);

    const quotaMap = new Map(quotas.map((q) => [q.chiBoDangBo, q]));
    const actualMap = new Map();
    const inProgressMap = new Map();

    for (const a of applicants) {
      const unit = String(a.chiBoDangBo || 'Chưa phân loại').trim();
      const effYear = getApplicantEffectiveYear(a);
      const st = getApplicantStatus(a);
      if (effYear === year && (st === 'hoan_thanh' || Boolean(a.ngayKetNapDuBi) || Boolean(a.ngayChuyenChinhThuc))) {
        actualMap.set(unit, (actualMap.get(unit) || 0) + 1);
      } else if (st !== 'huy_ho_so' && st !== 'hoan_thanh') {
        inProgressMap.set(unit, (inProgressMap.get(unit) || 0) + 1);
      }
    }

    const unitSet = new Set([
      ...chiBoList.map((c) => c.ten),
      ...quotas.map((q) => q.chiBoDangBo),
      ...actualMap.keys(),
    ]);

    const rows = Array.from(unitSet)
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((chiBoDangBo) => {
        const q = quotaMap.get(chiBoDangBo);
        const targetCount = Number(q?.targetCount || 0);
        const actualCount = actualMap.get(chiBoDangBo) || 0;
        const pipelineCount = inProgressMap.get(chiBoDangBo) || 0;
        const pct = targetCount > 0 ? Math.round((actualCount / targetCount) * 100) : 0;
        return {
          chiBoDangBo,
          year,
          targetCount,
          actualCount,
          pipelineCount,
          pct,
          note: q?.note || '',
        };
      });

    const totalTarget = rows.reduce((s, r) => s + r.targetCount, 0);
    const totalActual = rows.reduce((s, r) => s + r.actualCount, 0);
    const overallPct = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 100) : 0;

    return Response.json({
      year,
      totalTarget,
      totalActual,
      overallPct,
      rows,
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền giao chỉ tiêu kết nạp Đảng.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const year = Number.parseInt(String(body?.year || getVNYear()), 10);
    if (!Number.isFinite(year) || year < 2020 || year > 2100) {
      return Response.json({ error: 'Năm chỉ tiêu không hợp lệ.' }, { status: 400 });
    }

    const entries = Array.isArray(body?.quotas) ? body.quotas : [];
    if (entries.length === 0) {
      return Response.json({ error: 'Danh sách chỉ tiêu trống.' }, { status: 400 });
    }

    await prisma.$transaction(
      entries
        .filter((e) => e && String(e.chiBoDangBo || '').trim())
        .map((e) => {
          const chiBoDangBo = String(e.chiBoDangBo).trim();
          const targetCount = Math.max(0, Number.parseInt(String(e.targetCount || '0'), 10) || 0);
          const note = String(e.note || '').trim().slice(0, 200);
          return prisma.annualQuota.upsert({
            where: { year_chiBoDangBo: { year, chiBoDangBo } },
            update: { targetCount, note },
            create: { year, chiBoDangBo, targetCount, note },
          });
        })
    );

    const totalTarget = entries.reduce((s, e) => s + (Math.max(0, Number(e?.targetCount || 0)) || 0), 0);
    await recordAuditLog({
      module: 'quota',
      action: 'update',
      entityName: `Chỉ tiêu năm ${year}`,
      actor,
      summary: `Cập nhật chỉ tiêu kết nạp Đảng năm ${year} (${entries.length} đơn vị, tổng ${totalTarget} chỉ tiêu)`,
    });

    return Response.json({ success: true, year, count: entries.length, totalTarget });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
