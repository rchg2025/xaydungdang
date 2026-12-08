// API: /api/db/applicants/[id]/probation-reviews — GET, POST, DELETE (3/6/9/12-month reviews)
import prisma from '../../../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../../../lib/auditLog';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const VALID_RATINGS = new Set(['dat', 'can_co_gang', 'vi_pham']);

async function authorizeAccess(request, applicantId) {
  const actor = await resolveActor(request);
  if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
    return { ok: false, status: 401, error: 'Vui lòng đăng nhập để truy cập sổ theo dõi dự bị.' };
  }
  const applicant = await prisma.applicant.findUnique({
    where: { id: applicantId },
    select: { id: true, hoTen: true, chiBoDangBo: true, deletedAt: true },
  });
  if (!applicant || applicant.deletedAt) {
    return { ok: false, status: 404, error: 'Không tìm thấy hồ sơ đảng viên dự bị.' };
  }
  if (actor.actorRole === 'thanh_vien' && (!actor.actorChiBo || applicant.chiBoDangBo !== actor.actorChiBo)) {
    return { ok: false, status: 403, error: 'Bạn chỉ được theo dõi đảng viên thuộc Chi bộ của mình.' };
  }
  return { ok: true, actor, applicant };
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeAccess(request, id);
    if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

    const reviews = await prisma.probationReview.findMany({
      where: { applicantId: id },
      orderBy: [{ milestoneMonths: 'asc' }, { createdAt: 'desc' }],
    });
    return Response.json(reviews);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeAccess(request, id);
    if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
    const { actor, applicant } = auth;

    const body = await request.json();
    const milestoneNum = Number.parseInt(String(body?.milestoneMonths || '3'), 10);
    const milestoneMonths = [3, 6, 9, 12].includes(milestoneNum) ? milestoneNum : 3;
    const reviewDate = String(body?.reviewDate || '').trim();
    const reviewerName = String(body?.reviewerName || '').trim();
    const rating = VALID_RATINGS.has(body?.rating) ? body.rating : 'dat';
    const content = String(body?.content || '').trim();

    if (!reviewDate || !content) {
      return Response.json({ error: 'Vui lòng nhập ngày nhận xét và nội dung đánh giá.' }, { status: 400 });
    }

    const created = await prisma.probationReview.create({
      data: {
        applicantId: id,
        milestoneMonths,
        reviewDate,
        reviewerName,
        rating,
        content,
        createdBy: actor.actorName || '',
      },
    });

    await recordAuditLog({
      module: 'applicant',
      action: 'probation_review',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Ghi nhật ký nhận xét Dự bị mốc ${milestoneMonths} tháng cho "${applicant.hoTen}" (${rating})`,
    });

    return Response.json(created, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeAccess(request, id);
    if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
    const { actor, applicant } = auth;

    const { searchParams } = new URL(request.url);
    const reviewId = String(searchParams.get('reviewId') || '').trim();
    if (!reviewId) {
      return Response.json({ error: 'Thiếu reviewId cần xóa.' }, { status: 400 });
    }

    const existing = await prisma.probationReview.findFirst({
      where: { id: reviewId, applicantId: id },
    });
    if (!existing) {
      return Response.json({ error: 'Không tìm thấy bản ghi nhận xét.' }, { status: 404 });
    }

    await prisma.probationReview.delete({ where: { id: existing.id } });

    await recordAuditLog({
      module: 'applicant',
      action: 'delete',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Xóa nhật ký nhận xét Dự bị mốc ${existing.milestoneMonths} tháng của "${applicant.hoTen}"`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
