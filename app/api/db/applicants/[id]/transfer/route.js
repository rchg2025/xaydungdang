// API: POST /api/db/applicants/[id]/transfer — Record Chi bộ transfer / Chuyển sinh hoạt Đảng with audit trail
import prisma from '../../../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../../../lib/auditLog';
import { ensureChiBoExists } from '../../../../../lib/chiBoSync';
import { notifyZaloStatusEvent } from '../../../../../lib/zaloBotService';

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền điều chuyển Chi bộ / chuyển sinh hoạt.' },
        { status: 403 }
      );
    }

    const existing = await prisma.applicant.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return Response.json({ error: 'Không tìm thấy hồ sơ.' }, { status: 404 });
    }

    const body = await request.json();
    const toChiBo = String(body?.toChiBo || '').trim();
    const transferDate = String(body?.transferDate || '').trim();
    const introLetterNumber = String(body?.introLetterNumber || '').trim();
    const reason = String(body?.reason || '').trim();

    if (!toChiBo) {
      return Response.json({ error: 'Vui lòng chọn hoặc nhập Chi bộ / Đảng bộ tiếp nhận mới.' }, { status: 400 });
    }
    if (toChiBo === existing.chiBoDangBo) {
      return Response.json({ error: 'Chi bộ mới phải khác Chi bộ hiện tại.' }, { status: 400 });
    }

    await ensureChiBoExists(toChiBo);

    const updated = await prisma.applicant.update({
      where: { id },
      data: { chiBoDangBo: toChiBo },
      include: {
        quyTrinh: { orderBy: { soThuTu: 'asc' } },
        documents: { select: { id: true, soThuTu: true, loaiTaiLieu: true, tenTaiLieu: true, fileName: true } },
        _count: { select: { documents: true } },
      },
    });

    const summaryParts = [
      `Điều chuyển Chi bộ / Chuyển sinh hoạt "${existing.hoTen}": ${existing.chiBoDangBo} → ${toChiBo}`,
    ];
    if (transferDate) summaryParts.push(`Ngày: ${transferDate}`);
    if (introLetterNumber) summaryParts.push(`Giấy giới thiệu: ${introLetterNumber}`);
    if (reason) summaryParts.push(`Lý do: ${reason}`);

    await recordAuditLog({
      module: 'applicant',
      action: 'transfer',
      entityId: updated.id,
      entityName: updated.hoTen,
      chiBoDangBo: toChiBo,
      actor,
      summary: summaryParts.join(' · '),
      changes: [
        { field: 'chiBoDangBo', label: 'Chi bộ / Đảng bộ', from: existing.chiBoDangBo, to: toChiBo },
        ...(transferDate ? [{ field: 'transferDate', label: 'Ngày chuyển', from: '', to: transferDate }] : []),
        ...(introLetterNumber ? [{ field: 'introLetterNumber', label: 'Số giấy giới thiệu', from: '', to: introLetterNumber }] : []),
        ...(reason ? [{ field: 'reason', label: 'Lý do', from: '', to: reason }] : []),
      ],
    });

    notifyZaloStatusEvent({
      type: 'step_update',
      applicant: updated,
      step: { soThuTu: 0, tenQuyTrinh: `Điều chuyển Chi bộ → ${toChiBo}` },
      statusLabel: introLetterNumber ? `Giấy GT số ${introLetterNumber}` : 'Đã chuyển sinh hoạt',
      actorName: actor.actorName || '',
      extraNote: reason,
    }).catch((err) => console.warn('[Zalo transfer notify error]', err.message));

    return Response.json(updated);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
