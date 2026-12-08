// API: /api/db/applicants/search — GET smart search by CCCD / Họ tên (accent-insensitive) / Chi bộ
import prisma from '../../../../lib/prisma';
import { seedDatabase } from '../../../../lib/seed';
import { normalizeVietnamese, matchesSmartVietnamese } from '../../../../lib/textUtils';
import { getPublicSecuritySettings, sanitizeApplicantForPublic } from '../../../../lib/publicSecurity';

export async function GET(request) {
  try {
    await seedDatabase();
    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') || searchParams.get('cccd') || '').trim();
    const chiBo = (searchParams.get('chiBo') || '').trim();
    const last4 = (searchParams.get('last4') || '').trim();

    if (!query && !chiBo) {
      return Response.json([]);
    }

    const security = await getPublicSecuritySettings();
    const normQuery = normalizeVietnamese(query);
    const isFullCccdSearch = /^\d{9,12}$/.test(normQuery);

    if (security.requireLast4 && !isFullCccdSearch) {
      if (!last4) {
        return Response.json(
          {
            error: 'Hệ thống đang bật xác minh 4 số cuối CCCD khi tra cứu theo tên hoặc Chi bộ.',
            requireLast4: true,
          },
          { status: 400 }
        );
      }
      if (!/^\d{4}$/.test(last4)) {
        return Response.json(
          { error: 'Vui lòng nhập đúng 4 chữ số cuối của CCCD.', requireLast4: true },
          { status: 400 }
        );
      }
    }

    const allApplicants = await prisma.applicant.findMany({
      where: { deletedAt: null },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' },
        },
      },
    });

    const filtered = allApplicants.filter((a) => {
      if (normQuery) {
        const cccdMatch = (a.cccd || '').toLowerCase().includes(normQuery);
        const nameMatch = matchesSmartVietnamese(a.hoTen, normQuery);
        if (!cccdMatch && !nameMatch) return false;
      }
      if (chiBo) {
        if (!matchesSmartVietnamese(a.chiBoDangBo, chiBo)) return false;
      }
      if (security.requireLast4 && !isFullCccdSearch) {
        const rawCccd = String(a.cccd || '').trim();
        if (!rawCccd.endsWith(last4)) return false;
      }
      return true;
    });

    const payload = filtered.map((a) =>
      sanitizeApplicantForPublic(a, { maskPii: security.maskPii })
    );

    return Response.json(payload, {
      headers: {
        'X-Public-Mask-Pii': security.maskPii ? '1' : '0',
        'X-Public-Require-Last4': security.requireLast4 ? '1' : '0',
      },
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
