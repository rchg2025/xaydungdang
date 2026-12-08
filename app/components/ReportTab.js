'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  ROLES,
  getCurrentStep,
  fetchGeminiAiStatus,
  draftAiProgressReport,
  fetchAnnualQuotasAPI,
  saveAnnualQuotasAPI,
} from '../lib/apiClient';
import {
  formatDateDDMMYYYY,
  getEffectiveExpiryDate,
  getExpiryStatus,
  getProbationMeta,
  getVNYear,
  parseFlexibleDate,
} from '../lib/dateUtils';
import {
  DEFAULT_SMART_FILTERS,
  getApplicantStatus,
  getCompletionInfo,
  filterApplicants,
  computeApplicantDashboardStats,
} from '../lib/applicantFilters';
import {
  exportApplicantsToXlsx,
  exportUnitSummaryToXlsx,
} from '../lib/excelUtils';
import { generatePartyReportDocxBlob } from '../lib/docxReportExport';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import SmartFilterBar from './SmartFilterBar';
import SmartCombobox from './SmartCombobox';
import ProcessTimeline from './ProcessTimeline';
import BatchReviewModal from './BatchReviewModal';
import { ChartBarIcon, DownloadIcon, EyeIcon, FileReportIcon, SparklesIcon } from './Icons';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Mới nhất (Ngày nộp)' },
  { value: 'completed_desc', label: 'Mới kết nạp / Hoàn thành' },
  { value: 'completed_asc', label: 'Kết nạp / Hoàn thành (Cũ → Mới)' },
  { value: 'name_asc', label: 'Họ và tên (A → Z)' },
  { value: 'chibo_asc', label: 'Chi bộ / Đảng bộ (A → Z)' },
  { value: 'progress_desc', label: 'Tiến độ (Cao → Thấp)' },
  { value: 'step_asc', label: 'Bước hiện tại (Thấp → Cao)' },
  { value: 'expiry_asc', label: 'Hạn nhận thức (Gần nhất)' },
];

const EXPIRY_BADGE = {
  valid: { label: 'Còn hạn', cls: 'status-da_nhan_phan_hoi' },
  expiring_soon: { label: 'Sắp hết hạn', cls: 'status-da_gui' },
  expired: { label: 'Đã hết hạn', cls: 'status-huy_ho_so' },
  none: { label: 'Chưa có hạn', cls: 'status-chua_bat_dau' },
};

function getApplicantProgressPct(a) {
  const qt = a?.quyTrinh || [];
  if (qt.length === 0) return 0;
  const done = qt.filter((s) => s.trangThai === 'da_nhan_phan_hoi').length;
  return Math.round((done / qt.length) * 100);
}

function isFilledValue(val) {
  const s = String(val || '').trim();
  return s !== '' && s !== '/';
}

export default function ReportTab({
  applicants,
  chiBoList = [],
  processTemplates = [],
  currentUser,
}) {
  const [aiStatus, setAiStatus] = useState({ enabled: false, configured: false, draftingEnabled: false });
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [periodLabel, setPeriodLabel] = useState('Tháng 12/2026');
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftResult, setDraftResult] = useState(null);
  const [draftCopied, setDraftCopied] = useState(false);
  const [docxDownloading, setDocxDownloading] = useState(false);
  const [showBatchReview, setShowBatchReview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchGeminiAiStatus()
      .then((st) => {
        if (!cancelled && st) setAiStatus(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGenerateReportDraft = async () => {
    setDraftLoading(true);
    setDraftError('');
    try {
      const res = await draftAiProgressReport({ periodLabel, filters });
      setDraftResult(res);
    } catch (err) {
      setDraftError(err.message || 'Không thể tạo dự thảo báo cáo.');
    } finally {
      setDraftLoading(false);
    }
  };

  const handleDownloadWordDraft = async () => {
    if (!draftResult?.reportText) return;
    setDocxDownloading(true);
    try {
      const blob = await generatePartyReportDocxBlob({
        reportText: draftResult.reportText,
        docMeta: draftResult.docMeta || {},
        periodLabel,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'du-thao-bao-cao-phat-trien-dang.docx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDraftError(err.message || 'Không thể xuất file .docx.');
    } finally {
      setDocxDownloading(false);
    }
  };
  const isThanhVien = currentUser?.role === ROLES.THANH_VIEN;
  const userChiBo = currentUser?.chiBoDangBo || '';

  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });
  const [sortBy, setSortBy] = useState('newest');
  const [reportView, setReportView] = useState('list'); // 'list' | 'units'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewApplicant, setViewApplicant] = useState(null);
  const [exporting, setExporting] = useState(false);

  // Annual Quota State
  const [quotaYear, setQuotaYear] = useState(() => getVNYear());
  const [quotaData, setQuotaData] = useState({ totalTarget: 0, totalActual: 0, overallPct: 0, rows: [] });
  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [quotaInputs, setQuotaInputs] = useState([]);
  const [savingQuotas, setSavingQuotas] = useState(false);

  const loadQuotas = useMemo(
    () => async (yr) => {
      try {
        const q = await fetchAnnualQuotasAPI(yr);
        if (q) setQuotaData(q);
      } catch {
        // silent
      }
    },
    []
  );

  useEffect(() => {
    loadQuotas(quotaYear);
  }, [loadQuotas, quotaYear, applicants.length]);

  const openQuotaModal = () => {
    const existingMap = new Map((quotaData?.rows || []).map((r) => [r.chiBoDangBo, r]));
    const unitNames = new Set([
      ...(chiBoList || []).map((c) => c.ten),
      ...(quotaData?.rows || []).map((r) => r.chiBoDangBo),
    ]);
    const list = Array.from(unitNames)
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((ten) => {
        const found = existingMap.get(ten);
        return {
          chiBoDangBo: ten,
          targetCount: found?.targetCount ?? 0,
          actualCount: found?.actualCount ?? 0,
          note: found?.note || '',
        };
      });
    setQuotaInputs(list);
    setShowQuotaModal(true);
  };

  const handleSaveQuotas = async (e) => {
    e.preventDefault();
    setSavingQuotas(true);
    try {
      await saveAnnualQuotasAPI(quotaYear, quotaInputs);
      setShowQuotaModal(false);
      await loadQuotas(quotaYear);
    } finally {
      setSavingQuotas(false);
    }
  };

  const scopedApplicants = useMemo(() => {
    if (!isThanhVien) return applicants || [];
    if (!userChiBo) return [];
    return (applicants || []).filter((a) => a.chiBoDangBo === userChiBo);
  }, [applicants, isThanhVien, userChiBo]);

  const filteredData = useMemo(
    () => filterApplicants(scopedApplicants, filters),
    [scopedApplicants, filters]
  );

  const sortedData = useMemo(() => {
    const arr = [...filteredData];
    arr.sort((a, b) => {
      if (sortBy === 'completed_desc' || sortBy === 'completed_asc') {
        const ca = getCompletionInfo(a);
        const cb = getCompletionInfo(b);
        if (ca.isCompleted !== cb.isCompleted) return ca.isCompleted ? -1 : 1;
        if (ca.isCompleted && cb.isCompleted) {
          const ka = `${ca.date || ''} ${ca.time || ''}`.trim();
          const kb = `${cb.date || ''} ${cb.time || ''}`.trim();
          if (ka !== kb) {
            if (!ka) return 1;
            if (!kb) return -1;
            return sortBy === 'completed_desc' ? kb.localeCompare(ka) : ka.localeCompare(kb);
          }
        }
        return new Date(b.ngayTao || b.createdAt || 0) - new Date(a.ngayTao || a.createdAt || 0);
      }
      if (sortBy === 'name_asc') {
        return (a.hoTen || '').localeCompare(b.hoTen || '', 'vi');
      }
      if (sortBy === 'chibo_asc') {
        return (
          (a.chiBoDangBo || '').localeCompare(b.chiBoDangBo || '', 'vi') ||
          (a.hoTen || '').localeCompare(b.hoTen || '', 'vi')
        );
      }
      if (sortBy === 'progress_desc') {
        return getApplicantProgressPct(b) - getApplicantProgressPct(a);
      }
      if (sortBy === 'step_asc') {
        const sa = getCurrentStep(a);
        const sb = getCurrentStep(b);
        return (sa === -1 ? 999 : sa) - (sb === -1 ? 999 : sb);
      }
      if (sortBy === 'expiry_asc') {
        const pa = parseFlexibleDate(getEffectiveExpiryDate(a))?.date?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const pb = parseFlexibleDate(getEffectiveExpiryDate(b))?.date?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      // newest
      return new Date(b.ngayTao || b.createdAt || 0) - new Date(a.ngayTao || a.createdAt || 0);
    });
    return arr;
  }, [filteredData, sortBy]);

  const summary = useMemo(
    () => computeApplicantDashboardStats(sortedData, processTemplates),
    [sortedData, processTemplates]
  );

  // Aggregated table grouped by Chi bo / Dang bo
  const { unitRows, unitTotals } = useMemo(() => {
    const map = new Map();
    sortedData.forEach((a) => {
      const ten = (a.chiBoDangBo || 'Chưa phân loại').trim();
      if (!map.has(ten)) {
        map.set(ten, {
          ten,
          total: 0,
          choXuLy: 0,
          dangXuLy: 0,
          daHoanThanh: 0,
          daHuy: 0,
          daHoc: 0,
          expiryWarning: 0,
        });
      }
      const row = map.get(ten);
      row.total++;
      const st = getApplicantStatus(a);
      if (st === 'huy_ho_so') row.daHuy++;
      else if (st === 'hoan_thanh') row.daHoanThanh++;
      else if (st === 'dang_xu_ly' || st === 'da_gui') row.dangXuLy++;
      else row.choXuLy++;

      if (isFilledValue(a.thoiGianHocNhanThucDang)) row.daHoc++;
      const exp = getExpiryStatus(getEffectiveExpiryDate(a));
      if (exp === 'expiring_soon' || exp === 'expired') row.expiryWarning++;
    });

    const quotaRowMap = new Map((quotaData?.rows || []).map((q) => [q.chiBoDangBo, q]));
    const list = Array.from(map.values())
      .map((u) => {
        const q = quotaRowMap.get(u.ten);
        const quotaTarget = Number(q?.targetCount || 0);
        const quotaActual = Number(q?.actualCount || 0);
        const quotaPct = quotaTarget > 0 ? Math.round((quotaActual / quotaTarget) * 100) : 0;
        return {
          ...u,
          completionRate: u.total > 0 ? Math.round((u.daHoanThanh / u.total) * 100) : 0,
          quotaTarget,
          quotaActual,
          quotaPct,
        };
      })
      .sort((a, b) => b.total - a.total || a.ten.localeCompare(b.ten, 'vi'));

    const totals = list.reduce(
      (acc, r) => ({
        total: acc.total + r.total,
        choXuLy: acc.choXuLy + r.choXuLy,
        dangXuLy: acc.dangXuLy + r.dangXuLy,
        daHoanThanh: acc.daHoanThanh + r.daHoanThanh,
        daHuy: acc.daHuy + r.daHuy,
        daHoc: acc.daHoc + r.daHoc,
        expiryWarning: acc.expiryWarning + r.expiryWarning,
        quotaTarget: acc.quotaTarget + r.quotaTarget,
        quotaActual: acc.quotaActual + r.quotaActual,
      }),
      { total: 0, choXuLy: 0, dangXuLy: 0, daHoanThanh: 0, daHuy: 0, daHoc: 0, expiryWarning: 0, quotaTarget: 0, quotaActual: 0 }
    );
    totals.completionRate = totals.total > 0 ? Math.round((totals.daHoanThanh / totals.total) * 100) : 0;
    totals.quotaPct = totals.quotaTarget > 0 ? Math.round((totals.quotaActual / totals.quotaTarget) * 100) : 0;

    return { unitRows: list, unitTotals: totals };
  }, [sortedData, quotaData]);

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  const toggleQuickStatus = (statusList) => {
    const cur = filters.statuses || [];
    const same = cur.length === statusList.length && statusList.every((s) => cur.includes(s));
    handleFiltersChange({ ...filters, statuses: same ? [] : statusList });
  };

  const isStatusActive = (list) =>
    (filters.statuses || []).length === list.length && list.every((s) => filters.statuses.includes(s));

  const handleExportList = async () => {
    setExporting(true);
    try {
      const isOnlyCompleted =
        (filters.statuses?.length === 1 && filters.statuses[0] === 'hoan_thanh') ||
        Boolean(filters.completedFrom || filters.completedTo);
      const label = filters.chiBo ? 'TheoChiBo' : isOnlyCompleted ? 'DaKetNap' : 'BaoCao';
      await exportApplicantsToXlsx(sortedData, label);
    } finally {
      setExporting(false);
    }
  };

  const handleExportUnits = async () => {
    setExporting(true);
    try {
      await exportUnitSummaryToXlsx(unitRows, unitTotals);
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedData = sortedData.slice((safePage - 1) * pageSize, safePage * pageSize);

  const expiryWarningCount = (summary.hanNhanThuc?.expiring_soon || 0) + (summary.hanNhanThuc?.expired || 0);

  return (
    <div className="tab-pane active" id="pane-report">
      {/* 1. Export & View Toolbar Header */}
      <div className="danhmuc-panel" style={{ marginBottom: '1rem' }}>
        <div className="report-header-row">
          <div>
            <h2 className="danhmuc-panel-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileReportIcon size={18} />
              <span>Báo cáo — Danh sách &amp; Xuất dữ liệu</span>
            </h2>
            <p className="danhmuc-panel-desc" style={{ margin: '4px 0 0' }}>
              Lọc, sắp xếp chi tiết danh sách hồ sơ kết nạp Đảng hoặc tổng hợp theo từng Chi bộ / Đảng bộ để xuất Excel báo cáo.
            </p>
          </div>
          <div className="report-export-actions">
            {aiStatus.enabled && aiStatus.configured && aiStatus.draftingEnabled && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowDraftModal(true)}
                disabled={sortedData.length === 0}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <SparklesIcon size={14} />
                <span>Dự thảo Báo cáo AI</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowBatchReview(true)}
              disabled={applicants.length === 0}
              title="Lọc hồ sơ đủ điều kiện Kết nạp / Chuyển chính thức và xuất Tờ trình tổng hợp 05-HD/VPTW"
            >
              🏛️ Phiên họp Xét duyệt
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleExportList}
              disabled={exporting || sortedData.length === 0}
            >
              <DownloadIcon size={14} />
              <span>Xuất Excel danh sách ({sortedData.length})</span>
            </button>
            {!isThanhVien && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleExportUnits}
                  disabled={exporting || unitRows.length === 0}
                >
                  <ChartBarIcon size={14} />
                  <span>Xuất tổng hợp Chi bộ ({unitRows.length})</span>
                </button>
                {currentUser?.role === ROLES.ADMIN && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openQuotaModal}
                    title="Giao và điều chỉnh chỉ tiêu kết nạp Đảng năm cho từng Chi bộ"
                  >
                    🎯 Chỉ tiêu năm {quotaYear}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Compact Report Summary Ribbon */}
        <div className="report-summary-strip">
          <button
            type="button"
            className={`report-summary-pill ${(filters.statuses || []).length === 0 ? 'active' : ''}`}
            onClick={() => handleFiltersChange({ ...filters, statuses: [] })}
          >
            <span>Phạm vi báo cáo</span>
            <strong>{sortedData.length}/{scopedApplicants.length}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${isStatusActive(['dang_xu_ly', 'da_gui']) ? 'active' : ''}`}
            onClick={() => toggleQuickStatus(['dang_xu_ly', 'da_gui'])}
          >
            <span className="status-dot" style={{ background: 'var(--color-accent)' }} />
            <span>Đang xử lý</span>
            <strong style={{ color: 'var(--color-accent)' }}>{summary.dangXuLy}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${isStatusActive(['hoan_thanh']) ? 'active' : ''}`}
            onClick={() => toggleQuickStatus(['hoan_thanh'])}
          >
            <span className="status-dot" style={{ background: 'var(--color-success)' }} />
            <span>Hoàn thành</span>
            <strong style={{ color: 'var(--color-success)' }}>{summary.daHoanThanh}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${isStatusActive(['cho_xu_ly']) ? 'active' : ''}`}
            onClick={() => toggleQuickStatus(['cho_xu_ly'])}
          >
            <span className="status-dot" style={{ background: 'var(--color-warning)' }} />
            <span>Chờ xử lý</span>
            <strong style={{ color: 'var(--color-warning)' }}>{summary.choXuLy}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${isStatusActive(['huy_ho_so']) ? 'active' : ''}`}
            onClick={() => toggleQuickStatus(['huy_ho_so'])}
          >
            <span className="status-dot" style={{ background: 'var(--color-danger)' }} />
            <span>Từ chối</span>
            <strong style={{ color: 'var(--color-danger)' }}>{summary.daHuy}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${filters.hocNhanThuc === 'da_hoc' ? 'active' : ''}`}
            onClick={() =>
              handleFiltersChange({
                ...filters,
                hocNhanThuc: filters.hocNhanThuc === 'da_hoc' ? '' : 'da_hoc',
              })
            }
          >
            <span>Đã học NTĐ</span>
            <strong>{summary.hocNhanThuc?.daHoc || 0}</strong>
          </button>
          <button
            type="button"
            className={`report-summary-pill ${filters.hanNhanThuc === 'expiring_soon' ? 'active' : ''}`}
            onClick={() =>
              handleFiltersChange({
                ...filters,
                hanNhanThuc: filters.hanNhanThuc === 'expiring_soon' ? '' : 'expiring_soon',
              })
            }
          >
            <span>Sắp hết / Hết hạn</span>
            <strong style={{ color: expiryWarningCount > 0 ? 'var(--color-warning)' : undefined }}>
              {expiryWarningCount}
            </strong>
          </button>
        </div>
      </div>

      {/* 2. Smart Filter Bar */}
      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={scopedApplicants.length}
        filteredCount={sortedData.length}
        chiBoList={chiBoList}
        applicants={scopedApplicants}
        processTemplates={processTemplates}
        hideChiBoFilter={isThanhVien}
        defaultExpanded
        showCompletedDateFilter
        rightActions={
          <div className="report-sort-wrap">
            <SmartCombobox
              compact
              allowCustom={false}
              options={SORT_OPTIONS}
              value={sortBy}
              onChange={(val) => {
                setSortBy(val || 'newest');
                setPage(1);
              }}
              placeholder="Sắp xếp danh sách..."
            />
          </div>
        }
      />

      {/* 3. Report Table Section with 2 Tabbed Views */}
      <div className="danhmuc-panel" style={{ marginTop: '1rem' }}>
        <div className="report-view-bar">
          <div className="dashboard-segmented" role="tablist" aria-label="Chế độ xem báo cáo">
            <button
              type="button"
              role="tab"
              aria-selected={reportView === 'list'}
              className={`dashboard-seg-btn ${reportView === 'list' ? 'active' : ''}`}
              onClick={() => setReportView('list')}
            >
              Danh sách chi tiết ({sortedData.length})
            </button>
            {!isThanhVien && (
              <button
                type="button"
                role="tab"
                aria-selected={reportView === 'units'}
                className={`dashboard-seg-btn ${reportView === 'units' ? 'active' : ''}`}
                onClick={() => setReportView('units')}
              >
                Tổng hợp theo Chi bộ ({unitRows.length})
              </button>
            )}
          </div>

          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            {reportView === 'list'
              ? `Hiển thị ${pagedData.length} / ${sortedData.length} hồ sơ · Trang ${safePage}/${totalPages}`
              : `Tổng cộng ${unitRows.length} đơn vị · ${unitTotals.total} hồ sơ`}
          </span>
        </div>

        {reportView === 'list' ? (
          <>
            <div className="data-table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Họ và tên</th>
                    <th>CCCD</th>
                    <th>Ngày sinh</th>
                    <th>Liên hệ</th>
                    <th>Chi bộ / Đảng bộ</th>
                    <th>Lớp NTĐ &amp; Hạn 5 năm</th>
                    <th>Tiến độ</th>
                    <th>Tình trạng</th>
                    <th>Ngày kết nạp / HT</th>
                    <th>Ngày nộp</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedData.length === 0 ? (
                    <tr>
                      <td colSpan="11" style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                        Không có hồ sơ nào phù hợp với bộ lọc báo cáo.
                      </td>
                    </tr>
                  ) : (
                    pagedData.map((a, i) => {
                      const st = getApplicantStatus(a);
                      const completion = getCompletionInfo(a);
                      const currentStep = getCurrentStep(a);
                      const totalSteps = a.quyTrinh?.length || 9;
                      const pct = getApplicantProgressPct(a);
                      const expDate = getEffectiveExpiryDate(a);
                      const expStatus = getExpiryStatus(expDate);
                      const expBadge = EXPIRY_BADGE[expStatus] || EXPIRY_BADGE.none;

                      return (
                        <tr key={a.id}>
                          <td>{(safePage - 1) * pageSize + i + 1}</td>
                          <td>
                            <button
                              type="button"
                              className="dashboard-name-btn"
                              onClick={() => setViewApplicant(a)}
                              title="Xem chi tiết quy trình"
                            >
                              {a.hoTen}
                            </button>
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.cccd || '—'}</td>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                            {formatDateDDMMYYYY(a.ngaySinh)}
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)' }}>
                            <div>{a.soDienThoai || '—'}</div>
                            {a.email && (
                              <div style={{ color: 'var(--color-text-muted)', fontSize: '11px' }}>{a.email}</div>
                            )}
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)' }}>{a.chiBoDangBo}</td>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                            <div>Học: {formatDateDDMMYYYY(a.thoiGianHocNhanThucDang)}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                              <span style={{ color: 'var(--color-text-muted)' }}>
                                Hạn: {formatDateDDMMYYYY(expDate)}
                              </span>
                              {expStatus !== 'none' && (
                                <span className={`status-badge ${expBadge.cls}`} style={{ fontSize: '10px', padding: '1px 6px' }}>
                                  {expBadge.label}
                                </span>
                              )}
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {st === 'huy_ho_so' ? (
                              <span className="status-badge status-huy_ho_so">✕ Từ chối</span>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '105px' }}>
                                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                                  Bước {currentStep}/{totalSteps} ({pct}%)
                                </span>
                                <div className="dashboard-progress-track" style={{ height: '6px', marginBottom: 0 }}>
                                  <div className="dashboard-progress-fill" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {st === 'hoan_thanh' && <span className="status-badge status-da_nhan_phan_hoi">Hoàn thành</span>}
                            {(st === 'dang_xu_ly' || st === 'da_gui') && <span className="status-badge status-dang_xu_ly">Đang xử lý</span>}
                            {st === 'huy_ho_so' && <span className="status-badge status-huy_ho_so">Bị từ chối</span>}
                            {st === 'cho_xu_ly' && <span className="status-badge status-chua_bat_dau">Chờ xử lý</span>}
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                            {(() => {
                              const pm = getProbationMeta(a);
                              return (
                                <>
                                  {completion.isCompleted ? (
                                    completion.date ? (
                                      <div>
                                        <div style={{ fontWeight: 600, color: '#10b981' }}>
                                          {formatDateDDMMYYYY(completion.date)}
                                        </div>
                                        {completion.time && (
                                          <div style={{ color: 'var(--color-text-muted)', fontSize: '11px' }}>
                                            {completion.time}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span style={{ color: '#10b981' }}>Đã xong</span>
                                    )
                                  ) : (
                                    <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                                  )}
                                  {pm.status === 'official' && (
                                    <div style={{ color: '#15803d', fontSize: '11px', marginTop: '2px' }}>
                                      🎖️ Chính thức: {pm.officialDate}
                                    </div>
                                  )}
                                  {(pm.status === 'overdue' || pm.status === 'due_soon') && (
                                    <div style={{ color: pm.status === 'overdue' ? '#dc2626' : '#d97706', fontSize: '11px', marginTop: '2px' }}>
                                      ⏰ Hạn 12th: {pm.dueDate}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap', color: 'var(--color-text-muted)' }}>
                            {formatDateDDMMYYYY(a.ngayTao)}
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
              totalItems={sortedData.length}
              pageSize={pageSize}
              onPage={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
            />
          </>
        ) : (
          <div className="data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Chi bộ / Đảng bộ</th>
                  <th style={{ textAlign: 'right' }}>Tổng HS</th>
                  <th style={{ textAlign: 'right' }}>Chờ xử lý</th>
                  <th style={{ textAlign: 'right' }}>Đang xử lý</th>
                  <th style={{ textAlign: 'right' }}>Hoàn thành</th>
                  <th style={{ textAlign: 'right' }}>Bị từ chối</th>
                  <th style={{ textAlign: 'right' }}>Tỷ lệ HT</th>
                  <th style={{ textAlign: 'right' }}>Đã học NTĐ</th>
                  <th style={{ textAlign: 'right' }}>Sắp hết / Hết hạn</th>
                  <th style={{ textAlign: 'right' }}>Chỉ tiêu ({quotaYear})</th>
                  <th style={{ textAlign: 'right' }}>Đạt chỉ tiêu</th>
                  <th className="col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {unitRows.length === 0 ? (
                  <tr>
                    <td colSpan="13" style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                      Không có đơn vị nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                ) : (
                  <>
                    {unitRows.map((u, idx) => (
                      <tr key={u.ten}>
                        <td>{idx + 1}</td>
                        <td style={{ fontWeight: 600 }}>{u.ten}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{u.total}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-primary)' }}>{u.choXuLy}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-accent)' }}>{u.dangXuLy}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-success)' }}>{u.daHoanThanh}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-danger)' }}>{u.daHuy}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{u.completionRate}%</td>
                        <td style={{ textAlign: 'right' }}>{u.daHoc}</td>
                        <td style={{ textAlign: 'right', color: u.expiryWarning > 0 ? 'var(--color-warning)' : 'var(--color-text-muted)' }}>
                          {u.expiryWarning}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>
                          {u.quotaTarget > 0 ? u.quotaTarget : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>
                          {u.quotaTarget > 0 ? (
                            <span style={{ color: u.quotaPct >= 100 ? 'var(--color-success)' : u.quotaPct < 50 ? 'var(--color-danger)' : 'var(--color-warning)' }}>
                              {u.quotaActual}/{u.quotaTarget} ({u.quotaPct}%)
                            </span>
                          ) : (
                            <span style={{ color: 'var(--color-text-muted)' }}>{u.quotaActual > 0 ? u.quotaActual : '—'}</span>
                          )}
                        </td>
                        <td className="col-actions">
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={() => {
                                handleFiltersChange({ ...filters, chiBo: u.ten });
                                setReportView('list');
                              }}
                              title="Xem danh sách đơn vị này"
                            >
                              <EyeIcon size={13} />
                              <span className="btn-label-desktop">Xem DS</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <tr className="report-total-row">
                      <td></td>
                      <td><strong>TỔNG CỘNG ({unitRows.length} đơn vị)</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.total}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.choXuLy}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.dangXuLy}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.daHoanThanh}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.daHuy}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.completionRate}%</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.daHoc}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.expiryWarning}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{unitTotals.quotaTarget || 0}</strong></td>
                      <td style={{ textAlign: 'right' }}>
                        <strong>
                          {unitTotals.quotaTarget > 0
                            ? `${unitTotals.quotaActual}/${unitTotals.quotaTarget} (${unitTotals.quotaPct}%)`
                            : unitTotals.quotaActual}
                        </strong>
                      </td>
                      <td className="col-actions"></td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Read-only Process Timeline Modal */}
      {viewApplicant && (
        <div className="modal-overlay" onClick={() => setViewApplicant(null)}>
          <div className="modal" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Quy trình — {viewApplicant.hoTen}</h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  CCCD: {viewApplicant.cccd || 'Chưa cập nhật'} &nbsp;|&nbsp; {viewApplicant.chiBoDangBo}
                </div>
              </div>
              <button className="modal-close" onClick={() => setViewApplicant(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <ProcessTimeline quyTrinh={viewApplicant.quyTrinh} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setViewApplicant(null)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* AI Progress Report Draft Modal */}
      {showDraftModal && (
        <div className="modal-overlay" onClick={() => setShowDraftModal(false)}>
          <div className="modal" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <SparklesIcon size={18} />
                  <span>Dự thảo Báo cáo Tiến độ (Gemini AI)</span>
                </h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  Sinh văn bản báo cáo dựa trên đúng {sortedData.length} hồ sơ đang lọc hiện tại.
                </div>
              </div>
              <button type="button" className="modal-close" onClick={() => setShowDraftModal(false)}>✕</button>
            </div>
            <div className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ flex: '1 1 220px', marginBottom: 0 }}>
                  <label>Kỳ báo cáo</label>
                  <input
                    type="text"
                    className="form-input"
                    value={periodLabel}
                    onChange={(e) => setPeriodLabel(e.target.value)}
                    placeholder="VD: Tháng 12/2026 hoặc Quý IV/2026"
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleGenerateReportDraft}
                  disabled={draftLoading || !periodLabel.trim()}
                >
                  {draftLoading ? '⏳ AI đang tổng hợp...' : draftResult ? '🔄 Tạo lại dự thảo' : '✨ Tạo dự thảo báo cáo'}
                </button>
              </div>

              {draftError && (
                <div className="alert alert-error" style={{ marginBottom: '0.85rem' }}>
                  ❌ {draftError}
                </div>
              )}

              {draftResult && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
                    <span>Thể thức chuẩn Hướng dẫn 05-HD/VPTW (Khổ A4 · Times New Roman · 14pt)</span>
                    <span>{draftResult.model}{draftResult.fallbackUsed ? ' (tự chuyển dự phòng)' : ''}</span>
                  </div>
                  {draftResult.docMeta && (
                    <div
                      style={{
                        padding: '0.65rem 0.8rem',
                        borderRadius: '8px',
                        background: 'var(--color-bg-secondary)',
                        border: '1px solid var(--color-border)',
                        marginBottom: '8px',
                        fontSize: 'var(--text-xs)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
                        <div>
                          <strong>{draftResult.docMeta.parentOrg}</strong> · <strong>{draftResult.docMeta.issuingOrg}</strong> ({draftResult.docMeta.docNumber})
                        </div>
                        <div style={{ fontStyle: 'italic' }}>
                          <strong>ĐẢNG CỘNG SẢN VIỆT NAM</strong> · {draftResult.docMeta.placeAndDate}
                        </div>
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '11px' }}>Trích yếu Báo cáo (hiển thị dưới chữ BÁO CÁO)</label>
                        <input
                          type="text"
                          className="form-input"
                          style={{ fontSize: 'var(--text-xs)', padding: '5px 8px' }}
                          value={draftResult.docMeta.trichYeu || ''}
                          onChange={(e) =>
                            setDraftResult((r) => ({
                              ...r,
                              docMeta: { ...(r.docMeta || {}), trichYeu: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </div>
                  )}
                  <textarea
                    rows={14}
                    className="form-input"
                    value={draftResult.reportText}
                    onChange={(e) => setDraftResult((r) => ({ ...r, reportText: e.target.value }))}
                    style={{ fontSize: 'var(--text-xs)', lineHeight: 1.6 }}
                  />
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  disabled={!draftResult?.reportText}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(draftResult.reportText);
                      setDraftCopied(true);
                      setTimeout(() => setDraftCopied(false), 2000);
                    } catch { /* ignore */ }
                  }}
                >
                  {draftCopied ? '✅ Đã sao chép' : '📋 Sao chép văn bản'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!draftResult?.reportText || docxDownloading}
                  onClick={handleDownloadWordDraft}
                >
                  {docxDownloading ? '⏳ Đang tạo .docx...' : '📄 Tải file Word (.docx)'}
                </button>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setShowDraftModal(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Annual Quota Editor Modal (Admin only) */}
      {showQuotaModal && (
        <div className="modal-overlay" onClick={() => !savingQuotas && setShowQuotaModal(false)}>
          <div className="modal modal-wide" style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>🎯 Giao Chỉ tiêu Kết nạp Đảng năm {quotaYear}</h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  Nhập số lượng chỉ tiêu kết nạp mới cho từng Chi bộ / Đảng bộ trong năm.
                </div>
              </div>
              <button type="button" className="modal-close" onClick={() => !savingQuotas && setShowQuotaModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSaveQuotas}>
              <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600, margin: 0 }}>Năm chỉ tiêu:</label>
                    <input
                      type="number"
                      min="2020"
                      max="2100"
                      className="form-input"
                      style={{ width: '96px' }}
                      value={quotaYear}
                      onChange={(e) => setQuotaYear(Number(e.target.value) || getVNYear())}
                    />
                  </div>
                  <span style={{ fontSize: 'var(--text-xs)' }}>
                    Tổng chỉ tiêu: <strong>{quotaInputs.reduce((s, q) => s + (Number(q.targetCount) || 0), 0)}</strong>
                  </span>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Chi bộ / Đảng bộ</th>
                      <th style={{ width: '95px', textAlign: 'right' }}>Thực đạt</th>
                      <th style={{ width: '120px' }}>Chỉ tiêu năm</th>
                      <th>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quotaInputs.map((row, idx) => (
                      <tr key={row.chiBoDangBo}>
                        <td style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{row.chiBoDangBo}</td>
                        <td style={{ textAlign: 'right', fontSize: 'var(--text-xs)' }}>{row.actualCount}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max="500"
                            className="form-input"
                            style={{ padding: '4px 8px', fontSize: 'var(--text-xs)' }}
                            value={row.targetCount}
                            onChange={(e) => {
                              const next = [...quotaInputs];
                              next[idx] = { ...next[idx], targetCount: Math.max(0, Number(e.target.value) || 0) };
                              setQuotaInputs(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="form-input"
                            style={{ padding: '4px 8px', fontSize: 'var(--text-xs)' }}
                            placeholder="Ghi chú..."
                            value={row.note || ''}
                            onChange={(e) => {
                              const next = [...quotaInputs];
                              next[idx] = { ...next[idx], note: e.target.value };
                              setQuotaInputs(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowQuotaModal(false)} disabled={savingQuotas}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={savingQuotas}>
                  {savingQuotas ? '⏳ Đang lưu...' : '💾 Lưu chỉ tiêu năm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BatchReviewModal
        open={showBatchReview}
        onClose={() => setShowBatchReview(false)}
        applicants={applicants}
        processTemplates={processTemplates}
        defaultPeriodLabel={periodLabel}
        currentUser={currentUser}
      />
    </div>
  );
}
