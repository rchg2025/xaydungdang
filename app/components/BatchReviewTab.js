'use client';

import { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { STATUSES } from '../lib/constants';
import { getEffectiveExpiryDate, getExpiryStatus, getProbationMeta, getVNDateParts } from '../lib/dateUtils';
import { evaluateApplicantDocCompleteness } from '../lib/docChecklist';
import { generateBatchReviewDocxBlob } from '../lib/docxReportExport';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import { SearchIcon } from './Icons';

const ApplicantDocumentsModal = dynamic(() => import('./ApplicantDocumentsModal'), { ssr: false });
const ProbationReviewModal = dynamic(() => import('./ProbationReviewModal'), { ssr: false });

function isFilled(val) {
  const s = String(val || '').trim();
  return s !== '' && s !== '/';
}

export default function BatchReviewTab({
  applicants = [],
  processTemplates = [],
  currentUser,
  onAlert,
  onReload,
  onOpenApplicant,
  onNavigateTab,
}) {
  const vnNow = getVNDateParts();
  const [sessionType, setSessionType] = useState('admission'); // 'admission' | 'official'
  const [onlyFullyEligible, setOnlyFullyEligible] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [periodInput, setPeriodInput] = useState(`Tháng ${String(vnNow.month).padStart(2, '0')}/${vnNow.year}`);
  const [signerName, setSignerName] = useState(currentUser?.hoTen || '');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [exporting, setExporting] = useState(false);
  const [docApplicant, setDocApplicant] = useState(null);
  const [probationApplicant, setProbationApplicant] = useState(null);

  const evaluatedCandidates = useMemo(() => {
    const out = [];
    for (const a of applicants || []) {
      if (a.trangThaiDuyet !== 'da_duyet') continue;
      const steps = a.quyTrinh || [];
      if (steps.some((s) => s.trangThai === STATUSES.HUY_HO_SO)) continue;

      const docComp = evaluateApplicantDocCompleteness(a, processTemplates);
      const hasMentors = isFilled(a.nguoiHuongDan1) && isFilled(a.nguoiHuongDan2);
      const doneSteps = steps.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
      const progressPct = steps.length > 0 ? Math.round((doneSteps / steps.length) * 100) : 0;

      if (sessionType === 'admission') {
        if (isFilled(a.ngayKetNapDuBi) || isFilled(a.ngayChuyenChinhThuc)) continue;
        const expiryDate = getEffectiveExpiryDate(a);
        const expStatus = getExpiryStatus(expiryDate);
        const validNtd = expStatus === 'valid' || expStatus === 'expiring_soon';
        const stepReady = doneSteps >= Math.max(4, Math.floor(steps.length * 0.5));
        const docsReady = docComp.totalRequired === 0 || docComp.missingCount === 0;

        const checks = [
          { ok: validNtd, label: validNtd ? 'NTĐ còn hạn' : 'Chưa/hết hạn NTĐ' },
          { ok: hasMentors, label: hasMentors ? 'Đủ 2 ĐV hướng dẫn' : 'Thiếu ĐV hướng dẫn' },
          { ok: stepReady, label: `${doneSteps}/${steps.length} bước` },
          { ok: docsReady, label: docComp.totalRequired > 0 ? `HS ${docComp.totalCompleted}/${docComp.totalRequired}` : 'HS bình thường' },
        ];
        const passedCount = checks.filter((c) => c.ok).length;
        out.push({
          applicant: a,
          expiryDate,
          checks,
          passedCount,
          fullyEligible: passedCount === 4,
          progressPct,
          conditionSummary: checks.every((c) => c.ok)
            ? `Đạt 4/4 ĐK (${doneSteps}/${steps.length} bước)`
            : `Đạt ${passedCount}/4 ĐK (${checks.filter((c) => !c.ok).map((c) => c.label).join(', ')})`,
        });
      } else {
        if (!isFilled(a.ngayKetNapDuBi) || isFilled(a.ngayChuyenChinhThuc)) continue;
        const pm = getProbationMeta(a);
        const probationReady = pm.daysRemaining !== null && pm.daysRemaining <= 30;
        const stepReady = doneSteps >= Math.max(7, steps.length - 2);
        const docsReady = docComp.totalRequired === 0 || docComp.missingCount === 0;

        const checks = [
          { ok: true, label: `Kết nạp ${a.ngayKetNapDuBi}` },
          { ok: probationReady, label: pm.daysRemaining <= 0 ? 'Đủ 12 tháng' : `Còn ${pm.daysRemaining} ngày` },
          { ok: hasMentors, label: hasMentors ? 'Đủ 2 ĐV hướng dẫn' : 'Thiếu ĐV hướng dẫn' },
          { ok: stepReady && docsReady, label: docComp.totalRequired > 0 ? `HS ${docComp.totalCompleted}/${docComp.totalRequired}` : 'HS OK' },
        ];
        const passedCount = checks.filter((c) => c.ok).length;
        out.push({
          applicant: a,
          checks,
          passedCount,
          fullyEligible: passedCount === 4,
          progressPct,
          conditionSummary: checks.every((c) => c.ok)
            ? `Đủ 12 tháng thử thách (${pm.dueDate || ''})`
            : `Đạt ${passedCount}/4 ĐK (${checks.filter((c) => !c.ok).map((c) => c.label).join(', ')})`,
        });
      }
    }

    const kw = searchTerm.trim().toLowerCase();
    return out
      .filter((x) => (!onlyFullyEligible ? true : x.fullyEligible))
      .filter((x) => {
        if (!kw) return true;
        const a = x.applicant;
        return (
          (a.hoTen || '').toLowerCase().includes(kw) ||
          (a.cccd || '').toLowerCase().includes(kw) ||
          (a.chiBoDangBo || '').toLowerCase().includes(kw)
        );
      })
      .sort((a, b) => b.passedCount - a.passedCount || b.progressPct - a.progressPct);
  }, [applicants, processTemplates, sessionType, onlyFullyEligible, searchTerm]);

  useEffect(() => {
    setSelectedIds(new Set(evaluatedCandidates.filter((c) => c.fullyEligible).map((c) => c.applicant.id)));
  }, [sessionType, evaluatedCandidates]);

  const effectiveSize = pageSize >= evaluatedCandidates.length ? Math.max(1, evaluatedCandidates.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(evaluatedCandidates.length / effectiveSize));
  const safePage = Math.min(page, totalPages);
  const pagedCandidates = evaluatedCandidates.slice((safePage - 1) * effectiveSize, safePage * effectiveSize);

  const selectedItems = evaluatedCandidates.filter((c) => selectedIds.has(c.applicant.id));

  const toggleAll = () => {
    if (selectedIds.size === evaluatedCandidates.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(evaluatedCandidates.map((c) => c.applicant.id)));
    }
  };

  const handleExportDocx = async () => {
    if (selectedItems.length === 0) {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn ít nhất 1 hồ sơ để đưa vào danh sách trình duyệt.' });
      return;
    }
    setExporting(true);
    try {
      const blob = await generateBatchReviewDocxBlob({
        sessionType,
        periodLabel: periodInput.trim(),
        eligibleApplicants: selectedItems,
        signerName: signerName.trim(),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        sessionType === 'official'
          ? 'ToTrinh_CongNhanChinhThuc_05HD.docx'
          : 'ToTrinh_XetKetNapDang_05HD.docx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onAlert?.({ type: 'success', message: `Đã xuất Tờ trình danh sách (${selectedItems.length} nhân sự) chuẩn 05-HD/VPTW!` });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message || 'Lỗi xuất file .docx' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="danhmuc-panel">
      <div className="danhmuc-panel-header">
        <div>
          <h3 className="danhmuc-panel-title">🏛️ Phiên họp Xét duyệt &amp; Xuất Tờ trình Ban Thường vụ (05-HD/VPTW)</h3>
          <p className="danhmuc-panel-desc">
            Rà soát tự động 4 điều kiện (Hạn NTĐ / 12 tháng Dự bị, 2 Đảng viên hướng dẫn, Tiến độ &amp; Checklist giấy tờ Drive), liên kết trực tiếp để bổ sung hồ sơ trước khi xuất .docx.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('processes')}>
            ⚡ Tiến độ Hồ sơ
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('report')}>
            📑 Báo cáo Tổng hợp
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={handleExportDocx}
            disabled={exporting || selectedItems.length === 0}
          >
            {exporting ? '⏳ Đang tạo .docx...' : `📥 Xuất Tờ trình .docx (${selectedItems.length})`}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
        <div className="dashboard-segmented">
          <button
            type="button"
            className={`dashboard-seg-btn ${sessionType === 'admission' ? 'active' : ''}`}
            onClick={() => { setSessionType('admission'); setPage(1); }}
          >
            🌱 Xét Kết nạp Đảng mới
          </button>
          <button
            type="button"
            className={`dashboard-seg-btn ${sessionType === 'official' ? 'active' : ''}`}
            onClick={() => { setSessionType('official'); setPage(1); }}
          >
            ⭐ Công nhận Đảng viên chính thức
          </button>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: 'var(--text-xs)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={onlyFullyEligible}
            onChange={(e) => { setOnlyFullyEligible(e.target.checked); setPage(1); }}
          />
          Chỉ hiện hồ sơ đạt 4/4 điều kiện
        </label>
      </div>

      <div className="toolbar" style={{ marginBottom: '0.85rem', gap: '8px', flexWrap: 'wrap' }}>
        <div className="toolbar-search">
          <span className="toolbar-search-icon"><SearchIcon size={15} /></span>
          <input
            type="text"
            placeholder="Tìm ứng viên theo họ tên, CCCD hoặc Chi bộ..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
          />
          {searchTerm && (
            <button type="button" className="smart-search-clear" onClick={() => { setSearchTerm(''); setPage(1); }}>
              ✕
            </button>
          )}
        </div>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
          Đã chọn <strong>{selectedItems.length}</strong> / {evaluatedCandidates.length} ứng viên · Trang {safePage}/{totalPages}
        </span>
      </div>

      <div className="form-row" style={{ marginBottom: '0.85rem' }}>
        <div className="form-group">
          <label>Kỳ họp / Đợt xét duyệt</label>
          <input
            type="text"
            className="form-input"
            value={periodInput}
            onChange={(e) => setPeriodInput(e.target.value)}
            placeholder="VD: Tháng 12/2026"
          />
        </div>
        <div className="form-group">
          <label>Người ký (Trưởng Ban Xây dựng Đảng)</label>
          <input
            type="text"
            className="form-input"
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            placeholder="Để trống nếu ký sau"
          />
        </div>
      </div>

      <div className="data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '36px', textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={evaluatedCandidates.length > 0 && selectedIds.size === evaluatedCandidates.length}
                  onChange={toggleAll}
                />
              </th>
              <th>Họ và tên</th>
              <th>Chi bộ / Đảng bộ</th>
              <th>Kiểm tra 4 điều kiện</th>
              <th>Đánh giá</th>
              <th>Liên kết xử lý nhanh</th>
            </tr>
          </thead>
          <tbody>
            {pagedCandidates.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                  Không có hồ sơ ứng viên phù hợp ở chế độ lọc hiện tại.
                </td>
              </tr>
            ) : (
              pagedCandidates.map((item) => {
                const a = item.applicant;
                const checked = selectedIds.has(a.id);
                return (
                  <tr key={a.id}>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(a.id);
                            else next.delete(a.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="dashboard-name-btn"
                        onClick={() => onOpenApplicant?.(a.id, 'processes', a.hoTen)}
                        title="Nhấn để mở hồ sơ trong Tiến độ"
                      >
                        <strong>{a.hoTen}</strong>
                      </button>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                        {a.cccd || '—'} {a.ngaySinh ? `· NS: ${a.ngaySinh}` : ''}
                      </div>
                    </td>
                    <td style={{ fontSize: 'var(--text-xs)' }}>{a.chiBoDangBo}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {item.checks.map((c, idx) => (
                          <span
                            key={idx}
                            className={`status-badge ${c.ok ? 'status-da_nhan_phan_hoi' : 'status-huy_ho_so'}`}
                            style={{ fontSize: '11px', padding: '1px 6px' }}
                          >
                            {c.ok ? '✓' : '✕'} {c.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${item.fullyEligible ? 'status-da_nhan_phan_hoi' : 'status-da_gui'}`}>
                        {item.fullyEligible ? 'Đạt 4/4 ĐK' : `Đạt ${item.passedCount}/4 ĐK`}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          onClick={() => setDocApplicant(a)}
                          title="Kiểm tra & tải bổ sung giấy tờ bắt buộc trên Google Drive"
                        >
                          📁{(a._count?.documents || 0) > 0 ? ` ${a._count.documents}` : ''}
                        </button>
                        {a.ngayKetNapDuBi && (
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={() => setProbationApplicant(a)}
                            title="Mở Sổ Nhận xét Dự bị 3–6–9–12 tháng"
                          >
                            🎖️
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          onClick={() => onOpenApplicant?.(a.id, 'processes', a.hoTen)}
                          title="Cập nhật bước quy trình"
                        >
                          ⚡ Tiến độ
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={safePage}
        totalItems={evaluatedCandidates.length}
        pageSize={pageSize}
        unitLabel="ứng viên"
        onPage={setPage}
        onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
      />

      <ApplicantDocumentsModal
        applicant={docApplicant}
        processTemplates={processTemplates}
        onClose={() => setDocApplicant(null)}
        canPrecheck={false}
        onAlert={onAlert}
        onDocumentsChanged={() => onReload?.()}
      />

      <ProbationReviewModal
        applicant={probationApplicant}
        onClose={() => setProbationApplicant(null)}
        onAlert={onAlert}
      />
    </div>
  );
}
