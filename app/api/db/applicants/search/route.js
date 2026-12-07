// API: /api/db/applicants/search — GET smart search by CCCD / Họ tên (accent-insensitive) / Chi bộ
import prisma from '../../../../lib/prisma';
import { seedDatabase } from '../../../../lib/seed';
import { normalizeVietnamese, matchesSmartVietnamese } from '../../../../lib/textUtils';

export async function GET(request) {
  try {
    await seedDatabase();
    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') || searchParams.get('cccd') || '').trim();
    const chiBo = (searchParams.get('chiBo') || '').trim();

    if (!query && !chiBo) {
      return Response.json([]);
    }

    const allApplicants = await prisma.applicant.findMany({
      where: { deletedAt: null },
      include: {
        quyTrinh: {
          orderBy: { soThuTu: 'asc' }
        }
      }
    });

    const normQuery = normalizeVietnamese(query);
    const results = allApplicants.filter((a) => {
      if (normQuery) {
        const cccdMatch = (a.cccd || '').toLowerCase().includes(normQuery);
        const nameMatch = matchesSmartVietnamese(a.hoTen, normQuery);
        if (!cccdMatch && !nameMatch) return false;
      }
      if (chiBo) {
        if (!matchesSmartVietnamese(a.chiBoDangBo, chiBo)) return false;
      }
      return true;
    });

    return Response.json(results);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
