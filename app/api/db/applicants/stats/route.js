// API: /api/db/applicants/stats — GET overview & per-step statistics with smart filters (no PII exposed)
export const dynamic = 'force-dynamic';

import prisma from '../../../../lib/prisma';
import { seedDatabase } from '../../../../lib/seed';
import {
  DEFAULT_SMART_FILTERS,
  filterApplicants,
  computeApplicantDashboardStats,
} from '../../../../lib/applicantFilters';
import { getPublicSecuritySettings } from '../../../../lib/publicSecurity';

export async function GET(request) {
  try {
    await seedDatabase();
    const { searchParams } = new URL(request.url);

    const chiBo = (searchParams.get('chiBo') || searchParams.get('chiBoDangBo') || '').trim();
    const statusesRaw = (searchParams.get('statuses') || searchParams.get('status') || '').trim();
    const statuses = statusesRaw ? statusesRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const step = (searchParams.get('step') || '').trim();
    const hocNhanThuc = (searchParams.get('hocNhanThuc') || '').trim();
    const hanNhanThuc = (searchParams.get('hanNhanThuc') || '').trim();
    const probationStatus = (searchParams.get('probationStatus') || '').trim();
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();

    const [allApplicants, templates, publicSecurity] = await Promise.all([
      prisma.applicant.findMany({
        where: { deletedAt: null, trangThaiDuyet: 'da_duyet' },
        select: {
          trangThaiDuyet: true,
          chiBoDangBo: true,
          ngayTao: true,
          thoiGianHocNhanThucDang: true,
          thoiGianHetHanNhanThucDang: true,
          ngayKetNapDuBi: true,
          ngayChuyenChinhThucDuKien: true,
          ngayChuyenChinhThuc: true,
          quyTrinh: {
            orderBy: { soThuTu: 'asc' },
            select: {
              soThuTu: true,
              tenQuyTrinh: true,
              trangThai: true,
            },
          },
        },
      }),
      prisma.processTemplate.findMany({
        orderBy: { soThuTu: 'asc' },
        select: {
          soThuTu: true,
          tenQuyTrinh: true,
        },
      }),
      getPublicSecuritySettings(),
    ]);

    const filters = {
      ...DEFAULT_SMART_FILTERS,
      chiBo,
      statuses,
      step,
      hocNhanThuc,
      hanNhanThuc,
      probationStatus,
      dateFrom,
      dateTo,
    };

    const filtered = filterApplicants(allApplicants, filters);
    const computed = computeApplicantDashboardStats(filtered, templates);

    return Response.json(
      {
        ...computed,
        totalAll: allApplicants.length,
        templates,
        publicSecurity,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
