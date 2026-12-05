'use client';

import { useState, useMemo } from 'react';
import { ROLES, getCurrentStep } from '../lib/apiClient';
import { formatDateDDMMYYYY } from '../lib/dateUtils';
import {
  DEFAULT_SMART_FILTERS,
  getApplicantStatus,
  filterApplicants,
  computeApplicantDashboardStats,
} from '../lib/applicantFilters';
import { exportApplicantsToXlsx } from '../lib/excelUtils';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import SmartFilterBar from './SmartFilterBar';
import DashboardVisuals from './DashboardVisuals';

export default function ReportTab({
  applicants,
  chiBoList = [],
  processTemplates = [],
  currentUser,
}) {
  const isThanhVien = currentUser?.role === ROLES.THANH_VIEN;
  const userChiBo = currentUser?.chiBoDangBo || '';

  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const scopedApplicants = useMemo(() => {
    if (!isThanhVien) return applicants || [];
    if (!userChiBo) return [];
    return (applicants || []).filter((a) => a.chiBoDangBo === userChiBo);
  }, [applicants, isThanhVien, userChiBo]);

  const filteredData = useMemo(
    () => filterApplicants(scopedApplicants, filters),
    [scopedApplicants, filters]
  );

  const filteredStats = useMemo(
    () => computeApplicantDashboardStats(filteredData, processTemplates),
    [filteredData, processTemplates]
  );

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  const handleExport = async () => {
    await exportApplicantsToXlsx(filteredData);
  };

  const totalPages = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedData = filteredData.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="tab-pane active" id="pane-report">
      {/* 1. Smart Filter Bar */}
      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={scopedApplicants.length}
        filteredCount={filteredData.length}
        chiBoList={chiBoList}
        applicants={scopedApplicants}
        processTemplates={processTemplates}
        hideChiBoFilter={isThanhVien}
        defaultExpanded
        rightActions={
          <button type="button" className="btn btn-primary" onClick={handleExport}>
            📥 Xuất File Excel
          </button>
        }
      />

      {/* 2. KPI Cards & Overview Charts (synced with filteredData) */}
      <div style={{ marginTop: '1rem' }}>
        <DashboardVisuals
          stats={filteredStats}
          filters={filters}
          onFiltersChange={handleFiltersChange}
          hideChiBoChart={isThanhVien}
        />
      </div>

      {/* 3. Detailed Table */}
      <div className="danhmuc-container" style={{ marginTop: '1.25rem' }}>
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
          <h2 style={{ margin: 0 }}>📈 Báo cáo - Thống kê chi tiết</h2>
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            {filteredData.length} / {scopedApplicants.length} hồ sơ &nbsp;·&nbsp; Trang {safePage}/{totalPages}
          </span>
        </div>

        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>HỌ TÊN</th>
                <th>CCCD</th>
                <th>CHI BỘ/ĐẢNG BỘ</th>
                <th>NGÀY NỘP</th>
                <th>TIẾN ĐỘ</th>
                <th>TÌNH TRẠNG</th>
              </tr>
            </thead>
            <tbody>
              {pagedData.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '20px', color: 'var(--color-text-muted)' }}>
                    Không có dữ liệu phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                pagedData.map((a, i) => {
                  const st = getApplicantStatus(a);
                  const currentStep = getCurrentStep(a);
                  const totalSteps = a.quyTrinh?.length || 9;
                  return (
                    <tr key={a.id}>
                      <td>{(safePage - 1) * pageSize + i + 1}</td>
                      <td style={{ fontWeight: '600' }}>{a.hoTen}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{a.cccd || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{a.chiBoDangBo}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{formatDateDDMMYYYY(a.ngayTao)}</td>
                      <td>
                        {st === 'huy_ho_so' ? (
                          <span className="status-badge status-huy_ho_so">✕ Bị từ chối</span>
                        ) : (
                          <div className="step-progress-cell">
                            <span className="status-badge status-dang_xu_ly">
                              Bước {currentStep}/{totalSteps}
                            </span>
                          </div>
                        )}
                      </td>
                      <td>
                        {st === 'hoan_thanh' && <span className="status-badge status-done">Hoàn thành</span>}
                        {(st === 'dang_xu_ly' || st === 'da_gui') && <span className="status-badge status-processing">Đang xử lý</span>}
                        {st === 'huy_ho_so' && <span className="status-badge status-rejected">Bị từ chối</span>}
                        {st === 'cho_xu_ly' && <span className="status-badge status-pending">Chờ xử lý</span>}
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
          totalItems={filteredData.length}
          pageSize={pageSize}
          onPage={setPage}
          onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
        />
      </div>
    </div>
  );
}
