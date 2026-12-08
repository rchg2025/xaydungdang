// API: GET /api/db/applicants/[id]/documents/zip — Bundle all Drive documents + summary into .zip
import prisma from '../../../../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../../../../lib/auditLog';
import { createDriveClient, downloadDriveFileBuffer, sanitizeDriveSegment } from '../../../../../../lib/driveClient';
import { DOCUMENT_TYPE_LABELS, STATUS_LABELS } from '../../../../../../lib/constants';
import { buildZipBuffer } from '../../../../../../lib/zipBuilder';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập để tải bộ hồ sơ.' }, { status: 401 });
    }

    const applicant = await prisma.applicant.findUnique({
      where: { id },
      include: {
        quyTrinh: { orderBy: { soThuTu: 'asc' } },
        documents: { orderBy: [{ soThuTu: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    if (!applicant || applicant.deletedAt) {
      return Response.json({ error: 'Không tìm thấy hồ sơ quần chúng.' }, { status: 404 });
    }
    if (actor.actorRole === 'thanh_vien' && (!actor.actorChiBo || applicant.chiBoDangBo !== actor.actorChiBo)) {
      return Response.json({ error: 'Bạn chỉ được tải tài liệu thuộc Chi bộ/Đảng bộ của mình.' }, { status: 403 });
    }

    if (!applicant.documents || applicant.documents.length === 0) {
      return Response.json({ error: 'Hồ sơ này chưa có tài liệu nào trên Google Drive.' }, { status: 400 });
    }

    const summaryLines = [
      'THÔNG TIN HỒ SƠ KẾT NẠP ĐẢNG',
      '========================================',
      `Họ và tên: ${applicant.hoTen}`,
      `CCCD: ${applicant.cccd || '(chưa cập nhật)'}`,
      `Ngày sinh: ${applicant.ngaySinh || '(chưa cập nhật)'}`,
      `Chi bộ / Đảng bộ: ${applicant.chiBoDangBo}`,
      `Số điện thoại: ${applicant.soDienThoai || ''} | Email: ${applicant.email || ''}`,
      `Học Nhận thức Đảng: ${applicant.thoiGianHocNhanThucDang || 'Chưa học'} (Hết hạn: ${applicant.thoiGianHetHanNhanThucDang || '—'})`,
      `Đảng viên hướng dẫn 1: ${applicant.nguoiHuongDan1 || '—'}`,
      `Đảng viên hướng dẫn 2: ${applicant.nguoiHuongDan2 || '—'}`,
      `Ngày kết nạp dự bị: ${applicant.ngayKetNapDuBi || '—'}`,
      `Dự kiến chuyển chính thức: ${applicant.ngayChuyenChinhThucDuKien || '—'}`,
      `Ngày công nhận chính thức: ${applicant.ngayChuyenChinhThuc || '—'}`,
      `Số Thẻ Đảng / Quyết định: ${applicant.soTheDangQuyetDinh || '—'}`,
      '',
      'TIẾN ĐỘ QUY TRÌNH:',
      ...(applicant.quyTrinh || []).map(
        (s) => `  Bước ${s.soThuTu}. ${s.tenQuyTrinh}: ${STATUS_LABELS[s.trangThai] || s.trangThai}${s.ngayCapNhat ? ` (${s.ngayCapNhat})` : ''}`
      ),
      '',
      `DANH MỤC TÀI LIỆU ĐÍNH KÈM (${applicant.documents.length} tệp):`,
    ];

    const { drive } = await createDriveClient();
    const usedNames = new Set(['00_Tom_Tat_Ho_So.txt']);
    const entries = [];
    const failedNotes = [];

    for (let i = 0; i < applicant.documents.length; i++) {
      const doc = applicant.documents[i];
      const stepPrefix = doc.soThuTu > 0 ? `Buoc_${String(doc.soThuTu).padStart(2, '0')}` : 'Chung';
      const origExtMatch = String(doc.fileName || '').match(/\.[a-z0-9]{1,8}$/i);
      const ext = origExtMatch ? origExtMatch[0] : '.pdf';
      const baseTitle = sanitizeDriveSegment(doc.tenTaiLieu || doc.fileName || `Tai_lieu_${i + 1}`, `Tai_lieu_${i + 1}`);
      let entryName = `${String(i + 1).padStart(2, '0')}_${stepPrefix}_${baseTitle}${ext}`;
      let dup = 2;
      while (usedNames.has(entryName)) {
        entryName = `${String(i + 1).padStart(2, '0')}_${stepPrefix}_${baseTitle}_${dup}${ext}`;
        dup += 1;
      }
      usedNames.add(entryName);

      try {
        const downloaded = await downloadDriveFileBuffer(drive, doc.driveFileId);
        entries.push({ name: entryName, data: downloaded.buffer });
        summaryLines.push(`  [${i + 1}] ${entryName} — ${DOCUMENT_TYPE_LABELS[doc.loaiTaiLieu] || doc.loaiTaiLieu}`);
      } catch (dlErr) {
        failedNotes.push(`${doc.tenTaiLieu || doc.fileName}: ${dlErr.message}`);
        summaryLines.push(`  [${i + 1}] LỖI TẢI TỆP "${doc.tenTaiLieu}": ${dlErr.message}`);
      }
    }

    if (entries.length === 0) {
      return Response.json(
        { error: `Không tải được tệp nào từ Google Drive (${failedNotes.join('; ')})` },
        { status: 502 }
      );
    }

    entries.unshift({ name: '00_Tom_Tat_Ho_So.txt', data: Buffer.from(summaryLines.join('\n'), 'utf8') });
    const zipBuffer = buildZipBuffer(entries);
    const zipFileName = `HoSo_${sanitizeDriveSegment(applicant.hoTen, 'QuanChung')}.zip`;

    await recordAuditLog({
      module: 'applicant',
      action: 'export_zip',
      entityId: applicant.id,
      entityName: applicant.hoTen,
      chiBoDangBo: applicant.chiBoDangBo,
      actor,
      summary: `Tải trọn bộ hồ sơ ZIP (${entries.length - 1} tệp) của "${applicant.hoTen}"`,
    });

    return new Response(zipBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${zipFileName}"; filename*=UTF-8''${encodeURIComponent(zipFileName)}`,
        'Content-Length': String(zipBuffer.length),
      },
    });
  } catch (err) {
    console.error('GET /api/db/applicants/[id]/documents/zip error:', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
