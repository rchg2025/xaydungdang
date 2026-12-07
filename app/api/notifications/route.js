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

    const [applicants, templates] = await Promise.all([
      prisma.applicant.findMany({
        where: applicantWhere,
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    const digest = buildNotificationDigest({
      applicants,
      templates,
      includeApprovals: !isThanhVien,
    });

    return Response.json({
      ...digest,
      items: digest.items.slice(0, 60),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
