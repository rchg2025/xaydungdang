// API: /api/db/audit-logs — GET audit history
import prisma from '../../../lib/prisma';
import { resolveActor } from '../../../lib/auditLog';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const mod = (searchParams.get('module') || '').trim();
    const modulesParam = (searchParams.get('modules') || '').trim();
    const entityId = (searchParams.get('entityId') || '').trim();
    const actorId = (searchParams.get('actorId') || '').trim();
    const userId = (searchParams.get('userId') || '').trim();
    const action = (searchParams.get('action') || '').trim();
    const chiBo = (searchParams.get('chiBoDangBo') || '').trim();
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 500, 1), 1000);

    const actor = await resolveActor(request);
    const where = {};

    if (actor.actorRole === 'thanh_vien') {
      if (!actor.actorChiBo) {
        return Response.json([]);
      }
      where.chiBoDangBo = actor.actorChiBo;
      where.module = { in: ['applicant', 'process'] };
    } else if (chiBo) {
      where.chiBoDangBo = { contains: chiBo, mode: 'insensitive' };
    }

    if (modulesParam) {
      let allowedList = modulesParam.split(',').map((s) => s.trim()).filter(Boolean);
      if (actor.actorRole === 'thanh_vien') {
        allowedList = allowedList.filter((m) => ['applicant', 'process'].includes(m));
      }
      if (allowedList.length === 0) return Response.json([]);
      where.module = { in: allowedList };
    } else if (mod) {
      if (actor.actorRole === 'thanh_vien' && !['applicant', 'process'].includes(mod)) {
        return Response.json([]);
      }
      where.module = mod;
    }

    if (userId) {
      where.OR = [{ actorId: userId }, { entityId: userId }];
    } else {
      if (entityId) {
        where.entityId = entityId;
      }
      if (actorId) {
        where.actorId = actorId;
      }
    }

    if (action) {
      where.action = action;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(`${dateFrom}T00:00:00.000+07:00`);
      if (dateTo) where.createdAt.lte = new Date(`${dateTo}T23:59:59.999+07:00`);
    }

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return Response.json(logs);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
