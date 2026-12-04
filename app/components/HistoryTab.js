'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { fetchAuditLogs, ROLE_LABELS } from '../lib/apiClient';
import { matchesSmartVietnamese } from '../lib/textUtils';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

const MODULE_OPTIONS = [
  { value: 'applicant', label: '👥 Hồ sơ quần chúng' },
  { value: 'process', label: '⚙️ Tiến độ quy trình' },
  { value: 'chibo', label: '🏛️ Chi bộ / Đảng bộ' },
  { value: 'process_template', label: '📋 Quy trình mẫu' },
  { value: 'user', label: '👤 Thành viên' },
  { value: 'email_template', label: '📧 Mẫu email' },
  { value: 'config', label: '🛠️ Cấu hình hệ thống' },
  { value: 'backup', label: '💾 Sao lưu & Phục hồi' },
];

const ACTION_OPTIONS = [
  { value: 'create', label: '➕ Thêm mới' },
  { value: 'update', label: '✏️ Cập nhật' },
  { value: 'status_change', label: '🔄 Đổi trạng thái' },
  { value: 'approve', label: '✅ Duyệt' },
  { value: 'reject', label: '❌ Từ chối' },
  { value: 'delete', label: '🗑️ Xóa' },
  { value: 'sync', label: '🔁 Đồng bộ' },
  { value: 'reset', label: '↩️ Khôi phục' },
];

const MODULE_BADGES = Object.fromEntries(MODULE_OPTIONS.map((o) => [o.value, o.label]));
const ACTION_BADGES = Object.fromEntries(ACTION_OPTIONS.map((o) => [o.value, o.label]));

function formatDateTimeDDMMYYYY(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function parseChanges(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function HistoryTab({ currentUser, chiBoList = [] }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [chiBoFilter, setChiBoFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const isThanhVien = currentUser?.role === 'thanh_vien';

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAuditLogs({ limit: 500 });
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Load audit logs error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (moduleFilter && log.module !== moduleFilter) return false;
      if (actionFilter && log.action !== actionFilter) return false;
      if (chiBoFilter && !matchesSmartVietnamese(log.chiBoDangBo, chiBoFilter)) return false;

      if (dateFrom || dateTo) {
        const day = log.createdAt ? new Date(log.createdAt).toISOString().slice(0, 10) : '';
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
      }

      if (searchTerm) {
        const hit =
          matchesSmartVietnamese(log.summary, searchTerm) ||
          matchesSmartVietnamese(log.actorName, searchTerm) ||
          matchesSmartVietnamese(log.entityName, searchTerm) ||
          matchesSmartVietnamese(log.chiBoDangBo, searchTerm) ||
          matchesSmartVietnamese(log.changes, searchTerm);
        if (!hit) return false;
      }
      return true;
    });
  }, [logs, moduleFilter, actionFilter, chiBoFilter, dateFrom, dateTo, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const clearFilters = () => {
    setSearchTerm('');
    setModuleFilter('');
    setActionFilter('');
    setChiBoFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const hasFilter = Boolean(searchTerm || moduleFilter || actionFilter || chiBoFilter || dateFrom || dateTo);

  return (
    <div className="danhmuc-container">
      <div className="danhmuc-panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 className="danhmuc-panel-title">📜 Lịch sử thay đổi hệ thống</h3>
          <p className="danhmuc-panel-desc">
            Ghi nhận toàn bộ thay đổi trạng thái tiến độ, thông tin quần chúng, danh mục, tài khoản và cấu hình.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadLogs} disabled={loading}>
          {loading ? '⏳ Đang tải...' : '🔄 Làm mới'}
        </button>
      </div>

      {/* Filters */}
      <div className="toolbar" style={{ marginBottom: '1rem', flexWrap: 'wrap' }}>
        <div className="toolbar-search">
          <span className="toolbar-search-icon">🔍</span>
          <input
            type="text"
            placeholder="Tìm theo người thực hiện, đối tượng, nội dung (không dấu)..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
          />
        </div>
        {hasFilter && (
          <button type="button" className="btn btn-sm btn-secondary" onClick={clearFilters}>
            ✕ Xóa bộ lọc
          </button>
        )}
      </div>

      <div className="smart-filter-grid" style={{ marginBottom: '1rem' }}>
        <div className="filter-bar-section">
          <label className="filter-bar-label">🧩 Phân hệ</label>
          <SmartCombobox
            compact
            allowCustom={false}
            emptyOptionLabel="Tất cả phân hệ"
            options={isThanhVien ? MODULE_OPTIONS.filter((m) => ['applicant', 'process'].includes(m.value)) : MODULE_OPTIONS}
            value={moduleFilter}
            onChange={(val) => { setModuleFilter(val); setPage(1); }}
            placeholder="Tất cả phân hệ"
          />
        </div>

        <div className="filter-bar-section">
          <label className="filter-bar-label">⚡ Hành động</label>
          <SmartCombobox
            compact
            allowCustom={false}
            emptyOptionLabel="Tất cả hành động"
            options={ACTION_OPTIONS}
            value={actionFilter}
            onChange={(val) => { setActionFilter(val); setPage(1); }}
            placeholder="Tất cả hành động"
          />
        </div>

        {!isThanhVien && (
          <div className="filter-bar-section">
            <label className="filter-bar-label">🏛️ Chi bộ / Đảng bộ</label>
            <SmartCombobox
              compact
              allowCustom
              options={chiBoList.map((cb) => cb.ten)}
              value={chiBoFilter}
              onChange={(val) => { setChiBoFilter(val); setPage(1); }}
              placeholder="Tất cả đơn vị..."
            />
          </div>
        )}

        <div className="filter-bar-section">
          <label className="filter-bar-label">📅 Từ ngày → Đến ngày</label>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="date"
              className="form-input smart-filter-control"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            />
            <span style={{ color: 'var(--color-text-muted)' }}>→</span>
            <input
              type="date"
              className="form-input smart-filter-control"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {loading && logs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">⏳</div>
          <h3>Đang tải lịch sử...</h3>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📜</div>
          <h3>Chưa có lịch sử phù hợp</h3>
          <p>Các thao tác thêm, sửa, xóa, đổi trạng thái sẽ được tự động ghi nhận tại đây.</p>
        </div>
      ) : (
        <>
          <div className="data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Thời gian</th>
                  <th>Người thực hiện</th>
                  <th>Phân hệ</th>
                  <th>Hành động</th>
                  <th>Đơn vị</th>
                  <th>Chi tiết thay đổi</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((log, i) => {
                  const diffs = parseChanges(log.changes);
                  return (
                    <tr key={log.id}>
                      <td>{(safePage - 1) * pageSize + i + 1}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        {formatDateTimeDDMMYYYY(log.createdAt)}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', minWidth: '140px' }}>
                        <div style={{ fontWeight: 600 }}>{log.actorName || 'Hệ thống'}</div>
                        {log.actorRole && (
                          <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                            {ROLE_LABELS[log.actorRole] || log.actorRole}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        <span className="status-badge" style={{ background: 'var(--color-surface-active)', color: 'var(--color-text-primary)' }}>
                          {MODULE_BADGES[log.module] || log.module}
                        </span>
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        <span className={`status-badge ${log.action === 'delete' || log.action === 'reject' ? 'status-huy_ho_so' : log.action === 'create' || log.action === 'approve' ? 'status-da_nhan_phan_hoi' : 'status-dang_xu_ly'}`}>
                          {ACTION_BADGES[log.action] || log.action}
                        </span>
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', minWidth: '130px' }}>
                        {log.chiBoDangBo || '—'}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', minWidth: '280px' }}>
                        <div style={{ fontWeight: 600, marginBottom: diffs.length > 0 ? '6px' : 0 }}>
                          {log.summary}
                        </div>
                        {diffs.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {diffs.map((d, idx) => (
                              <div key={idx} style={{ fontSize: '11px', color: 'var(--color-text-secondary)', background: 'var(--color-bg-primary)', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--color-border)' }}>
                                <strong>{d.label}:</strong>{' '}
                                <span style={{ color: 'var(--color-danger)', textDecoration: 'line-through' }}>{d.from}</span>
                                {' → '}
                                <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{d.to}</span>
                              </div>
                            ))}
                          </div>
                        )}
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
            unitLabel="bản ghi"
            onPage={setPage}
            onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
          />
        </>
      )}
    </div>
  );
}
