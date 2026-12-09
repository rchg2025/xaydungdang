// API: /api/notifications — GET live SLA, Probation 12m, Certificate Expiry & Approval alerts
export const dynamic = 'force-dynamic';

import prisma from '../../lib/prisma';
import { resolveActor } from '../../lib/auditLog';
import { buildNotificationDigest } from '../../lib/notificationService';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập để xem thông báo.' }, { status: 401 });
    }

    const isThanhVien = actor.actorRole === 'thanh_vien';
    const applicantWhere = isThanhVien
      ? { deletedAt: null, chiBoDangBo: actor.actorChiBo || '__none__' }
      : { deletedAt: null };

    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const [applicants, templates, approvalLogs, pendingStepRequestsCount] = await Promise.all([
      prisma.applicant.findMany({
        where: applicantWhere,
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
      isThanhVien
        ? prisma.auditLog.findMany({
            where: {
              module: 'applicant',
              action: { in: ['approve', 'reject'] },
              chiBoDangBo: actor.actorChiBo || '__none__',
              createdAt: { gte: fourteenDaysAgo },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
          })
        : Promise.resolve([]),
      !isThanhVien
        ? prisma.stepChangeRequest.count({ where: { status: 'pending' } })
        : Promise.resolve(0),
    ]);

    const digest = buildNotificationDigest({
      applicants,
      templates,
      includeApprovals: !isThanhVien,
      includeMemberOutcomes: isThanhVien,
      approvalLogs,
    });

    return Response.json({
      ...digest,
      counts: {
        ...digest.counts,
        pendingStepRequests: pendingStepRequestsCount,
      },
      items: digest.items.slice(0, 80),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
