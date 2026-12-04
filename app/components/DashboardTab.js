'use client';

import { useState, useMemo } from 'react';
import { getCurrentStep, ROLES } from '../lib/apiClient';
import { formatDateDDMMYYYY } from '../lib/dateUtils';
import { DEFAULT_SMART_FILTERS, filterApplicants } from '../lib/applicantFilters';
import ProcessTimeline from './ProcessTimeline';
import SmartFilterBar from './SmartFilterBar';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

// =============================================
// Dashboard Tab Component
// =============================================
export default function DashboardTab({ applicants, stats, chiBoList = [], currentUser }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [viewApplicant, setViewApplicant] = useState(null);
  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });

  const isThanhVien = currentUser?.role === ROLES.THANH_VIEN;

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  const toggleQuickStatus = (statusList) => {
    const current = filters.statuses || [];
    const same =
      current.length === statusList.length &&
      statusList.every((s) => current.includes(s));
    handleFiltersChange({
      ...filters,
      statuses: same ? [] : statusList,
    });
  };

  // Sort newest first + smart filter
  const userChiBo = currentUser?.chiBoDangBo || '';
  const scopedApplicants = useMemo(() => {
    if (!isThanhVien) return applicants || [];
    if (!userChiBo) return [];
    return (applicants || []).filter((a) => a.chiBoDangBo === userChiBo);
  }, [applicants, isThanhVien, userChiBo]);

  const sorted = useMemo(
    () => [...scopedApplicants].sort((a, b) => new Date(b.ngayTao) - new Date(a.ngayTao)),
    [scopedApplicants]
  );
  const filtered = useMemo(() => filterApplicants(sorted, filters), [sorted, filters]);

  if (!stats) return null;

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const isStatusActive = (list) =>
    (filters.statuses || []).length === list.length && list.every((s) => filters.statuses.includes(s));

  return (
    <>
      {/* Stats (clickable quick filter) */}
      <div className="stats-grid">
        <button
          type="button"
          className={`stat-card stat-card-clickable ${(filters.statuses || []).length === 0 ? 'active' : ''}`}
          onClick={() => handleFiltersChange({ ...filters, statuses: [] })}
          title="Hiển thị tất cả hồ sơ"
        >
          <div className="stat-card-icon" style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa', boxShadow: '0 0 0 1px rgba(59,130,246,0.2)' }}>📁</div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: '#60a5fa' }}>{stats.tongSo}</div>
            <div className="stat-card-label">Tổng hồ sơ</div>
          </div>
        </button>
        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusActive(['dang_xu_ly', 'da_gui']) ? 'active' : ''}`}
          onClick={() => toggleQuickStatus(['dang_xu_ly', 'da_gui'])}
          title="Lọc nhanh hồ sơ đang xử lý"
        >
          <div className="stat-card-icon" style={{ background: 'rgba(99,102,241,0.12)', color: '#818cf8', boxShadow: '0 0 0 1px rgba(99,102,241,0.2)' }}>🔄</div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: '#818cf8' }}>{stats.dangXuLy}</div>
            <div className="stat-card-label">Đang xử lý</div>
          </div>
        </button>
        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusActive(['hoan_thanh']) ? 'active' : ''}`}
          onClick={() => toggleQuickStatus(['hoan_thanh'])}
          title="Lọc nhanh hồ sơ hoàn thành"
        >
          <div className="stat-card-icon" style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399', boxShadow: '0 0 0 1px rgba(16,185,129,0.2)' }}>✅</div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: '#10b981' }}>{stats.daHoanThanh}</div>
            <div className="stat-card-label">Hoàn thành</div>
          </div>
        </button>
        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusActive(['cho_xu_ly']) ? 'active' : ''}`}
          onClick={() => toggleQuickStatus(['cho_xu_ly'])}
          title="Lọc nhanh hồ sơ chờ xử lý"
        >
          <div className="stat-card-icon" style={{ background: 'rgba(245,158,11,0.12)', color: '#fbbf24', boxShadow: '0 0 0 1px rgba(245,158,11,0.2)' }}>⏳</div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: '#f59e0b' }}>{stats.choXuLy}</div>
            <div className="stat-card-label">Chờ xử lý</div>
          </div>
        </button>
        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusActive(['huy_ho_so']) ? 'active' : ''}`}
          onClick={() => toggleQuickStatus(['huy_ho_so'])}
          title="Lọc nhanh hồ sơ bị từ chối"
        >
          <div className="stat-card-icon" style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', boxShadow: '0 0 0 1px rgba(239,68,68,0.2)' }}>❌</div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: '#ef4444' }}>{stats.daHuy}</div>
            <div className="stat-card-label">Hồ sơ bị từ chối</div>
          </div>
        </button>
      </div>

      {/* Header + Smart Filter */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1.5rem 0 0.75rem', flexWrap: 'wrap', gap: '8px' }}>
        <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 700, margin: 0 }}>Hồ sơ gần đây</h3>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
          {filtered.length} / {sorted.length} hồ sơ &nbsp;·&nbsp; Trang {safePage}/{totalPages}
        </span>
      </div>

      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={sorted.length}
        filteredCount={filtered.length}
        chiBoList={chiBoList}
        applicants={applicants}
        hideChiBoFilter={isThanhVien}
      />

      {pageItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📊</div>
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
                          title="Xem quy trình"
                        >
                          {a.hoTen}
                        </button>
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
