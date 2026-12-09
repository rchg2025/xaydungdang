'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  fetchGeminiAiStatus,
  fetchAnnualQuotasAPI,
  fetchNotificationsAPI,
  getCurrentStep,
  ROLES,
} from '../lib/apiClient';
import { formatDateDDMMYYYY, getVNYear } from '../lib/dateUtils';
import {
  DEFAULT_SMART_FILTERS,
  filterApplicants,
  computeApplicantDashboardStats,
  isApprovedApplicant,
} from '../lib/applicantFilters';
import ProcessTimeline from './ProcessTimeline';
import SmartFilterBar from './SmartFilterBar';
import DashboardVisuals from './DashboardVisuals';
import AiInsightsPanel from './AiInsightsPanel';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

// =============================================
// Dashboard Tab Component
// =============================================
export default function DashboardTab({
  applicants,
  stats,
  chiBoList = [],
  processTemplates = [],
  currentUser,
  onNavigateTab,
  onOpenApplicant,
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [viewApplicant, setViewApplicant] = useState(null);
  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });
  const [aiStatus, setAiStatus] = useState({ enabled: false, configured: false, insightsEnabled: false });
  const [quotaData, setQuotaData] = useState(null);
  const [urgentDigest, setUrgentDigest] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchGeminiAiStatus()
      .then((st) => {
        if (!cancelled && st) setAiStatus(st);
      })
      .catch(() => {});
    fetchAnnualQuotasAPI(getVNYear())
      .then((q) => {
        if (!cancelled && q) setQuotaData(q);
      })
      .catch(() => {});
    fetchNotificationsAPI()
      .then((d) => {
        if (!cancelled && d) setUrgentDigest(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const isThanhVien = currentUser?.role === ROLES.THANH_VIEN;

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  // Sort newest first + smart filter (only count/display approved hồ sơ on Overview stats)
  const userChiBo = currentUser?.chiBoDangBo || '';
  const scopedApplicants = useMemo(() => {
    const approved = (applicants || []).filter(isApprovedApplicant);
    if (!isThanhVien) return approved;
    if (!userChiBo) return [];
    return approved.filter((a) => a.chiBoDangBo === userChiBo);
  }, [applicants, isThanhVien, userChiBo]);

  const sorted = useMemo(
    () => [...scopedApplicants].sort((a, b) => new Date(b.ngayTao) - new Date(a.ngayTao)),
    [scopedApplicants]
  );
  const filtered = useMemo(() => filterApplicants(sorted, filters), [sorted, filters]);
  const filteredStats = useMemo(
    () => computeApplicantDashboardStats(filtered, processTemplates),
    [filtered, processTemplates]
  );

  if (!stats) return null;

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <>
      {/* Smart Filter Bar (updates KPI cards, charts & table below) */}
      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={sorted.length}
        filteredCount={filtered.length}
        chiBoList={chiBoList}
        applicants={scopedApplicants}
        processTemplates={processTemplates}
        hideChiBoFilter={isThanhVien}
        defaultExpanded
      />

      {/* Dynamic KPI Cards & Overview Charts */}
      <div style={{ marginTop: '1rem' }}>
        <DashboardVisuals
          stats={filteredStats}
          filters={filters}
          onFiltersChange={handleFiltersChange}
          hideChiBoChart={isThanhVien}
          quotaData={quotaData}
        />
      </div>

      {/* Quick Navigation Strip linking separated modules */}
      <div
        style={{
          marginTop: '1rem',
          padding: '0.75rem 1rem',
          borderRadius: '10px',
          background: 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          🧭 Truy cập nhanh các phân hệ nghiệp vụ:
        </span>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('applicants')}>
            👥 Danh sách Quần chúng
          </button>
          {!isThanhVien && (
            <>
              <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('processes')}>
                ⚡ Tiến độ Hồ sơ
              </button>
              <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('batch-review')}>
                🏛️ Phiên họp Xét duyệt
              </button>
            </>
          )}
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('quotas')}>
            🎯 Chỉ tiêu năm
          </button>
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('report')}>
            📑 Báo cáo - Thống kê
          </button>
        </div>
      </div>

      {/* Top 5 Urgent Action Items Card (3A) */}
      {urgentDigest && (
        <div
          className="card"
          style={{
            marginTop: '1rem',
            padding: '0.875rem 1rem',
            borderLeft: urgentDigest.totalAlerts > 0 ? '4px solid var(--color-danger)' : '4px solid var(--color-success)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: urgentDigest.items?.length > 0 ? '0.65rem' : 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                ⏰ Việc cần chú ý tuần này (Top 5)
              </span>
              {urgentDigest.totalAlerts > 0 ? (
                <span className="status-badge status-huy_ho_so">
                  {urgentDigest.totalAlerts} cảnh báo đang mở
                </span>
              ) : (
                <span className="status-badge status-da_nhan_phan_hoi">
                  ✅ Không có hồ sơ trễ hạn
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', fontSize: '11px', color: 'var(--color-text-muted)' }}>
              {(urgentDigest.counts?.slaOverdue || 0) > 0 && <span>⏱️ Quá SLA: <strong>{urgentDigest.counts.slaOverdue}</strong></span>}
              {(urgentDigest.counts?.probationAlert || 0) > 0 && <span>🎖️ Dự bị 12th: <strong>{urgentDigest.counts.probationAlert}</strong></span>}
              {(urgentDigest.counts?.expiryAlert || 0) > 0 && <span>📚 Hạn NTĐ: <strong>{urgentDigest.counts.expiryAlert}</strong></span>}
              {(urgentDigest.counts?.pendingApproval || 0) > 0 && <span>⏳ Chờ duyệt: <strong>{urgentDigest.counts.pendingApproval}</strong></span>}
            </div>
          </div>

          {urgentDigest.items?.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {urgentDigest.items.slice(0, 5).map((item) => {
                const sevBadge =
                  item.severity === 'critical'
                    ? 'status-huy_ho_so'
                    : item.severity === 'high'
                    ? 'status-da_gui'
                    : 'status-dang_xu_ly';
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'var(--color-bg-secondary)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <div style={{ minWidth: '200px', flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className={`status-badge ${sevBadge}`} style={{ fontSize: '10px', padding: '1px 6px' }}>
                          {item.category === 'sla'
                            ? '⏱️ SLA'
                            : item.category === 'probation'
                            ? '🎖️ Dự bị'
                            : item.category === 'expiry'
                            ? '📚 Hạn NTĐ'
                            : '⏳ Duyệt'}
                        </span>
                        <strong style={{ fontSize: 'var(--text-xs)' }}>{item.title}</strong>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        {item.detail}
                      </div>
                    </div>
                    {onOpenApplicant && item.applicantId && (
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() =>
                          onOpenApplicant(
                            item.applicantId,
                            isThanhVien ? 'applicants' : (item.targetTab || 'processes'),
                            item.hoTen
                          )
                        }
                      >
                        Mở hồ sơ ↗
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Gemini AI Bottleneck & Risk Radar */}
      {aiStatus.enabled && aiStatus.configured && aiStatus.insightsEnabled && (
        <AiInsightsPanel
          onApplyFilter={handleFiltersChange}
          onSelectApplicantName={(name) =>
            handleFiltersChange({ ...DEFAULT_SMART_FILTERS, searchTerm: name })
          }
          hideChiBoActions={isThanhVien}
        />
      )}

      {/* Filtered Applicant List */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1.5rem 0 0.75rem', flexWrap: 'wrap', gap: '8px' }}>
        <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 700, margin: 0 }}>Hồ sơ gần đây</h3>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
          {filtered.length} / {sorted.length} hồ sơ &nbsp;·&nbsp; Trang {safePage}/{totalPages}
        </span>
      </div>

      {pageItems.length === 0 ? (
        <div className="empty-state">
          <h3>Không tìm thấy hồ sơ phù hợp</h3>
          <p>Thử điều chỉnh từ khóa hoặc bộ lọc thông minh ở trên</p>
        </div>
      ) : (
        <>
          <div className="data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Họ tên</th>
                  <th>CCCD</th>
                  <th>Chi bộ/Đảng bộ</th>
                  <th>Tiến độ</th>
                  <th>Ngày tạo</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((a, i) => {
                  const step = getCurrentStep(a);
                  const isCancelled = step === -1;

                  return (
                    <tr key={a.id}>
                      <td>{(safePage - 1) * pageSize + i + 1}</td>
                      <td>
                        <button
                          className="dashboard-name-btn"
                          onClick={() => setViewApplicant(a)}
                          title="Xem nhanh quy trình"
                        >
                          {a.hoTen}
                        </button>
                        {onOpenApplicant && (
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            style={{ marginLeft: '6px', padding: '1px 6px', fontSize: '11px' }}
                            onClick={() => onOpenApplicant(a.id, isThanhVien ? 'applicants' : 'processes', a.hoTen)}
                            title={isThanhVien ? 'Mở trong Danh sách Quần chúng' : 'Mở trong Tiến độ Hồ sơ'}
                          >
                            ↗
                          </button>
                        )}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{a.cccd || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{a.chiBoDangBo}</td>
                      <td>
                        {isCancelled ? (
                          <span className="status-badge status-huy_ho_so">✕ Hồ sơ bị từ chối</span>
                        ) : (
                          <span className="status-badge status-dang_xu_ly">
                            Bước {step}/{(a.quyTrinh || []).length}
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                        {formatDateDDMMYYYY(a.ngayTao)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={safePage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPage={setPage}
            onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
          />
        </>
      )}

      {/* ====== VIEW PROCESS MODAL (read-only) ====== */}
      {viewApplicant && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>📋 Quy trình — {viewApplicant.hoTen}</h3>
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
    </>
  );
}
