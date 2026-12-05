'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { fetchAuditLogs, ROLE_LABELS } from '../lib/apiClient';
import { matchesSmartVietnamese } from '../lib/textUtils';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

const MODULE_LABELS = {
  applicant: '👥 Hồ sơ quần chúng',
  process: '⚙️ Tiến độ quy trình',
  chibo: '🏛️ Chi bộ / Đảng bộ',
  process_template: '📋 Quy trình mẫu',
  user: '👤 Thành viên',
  email_template: '📧 Mẫu email',
  config: '🛠️ Cấu hình hệ thống',
  backup: '💾 Sao lưu & Phục hồi',
};

const ACTION_OPTIONS = [
  { value: 'create', label: '➕ Thêm mới' },
  { value: 'update', label: '✏️ Cập nhật' },
  { value: 'status_change', label: '🔄 Đổi trạng thái' },
  { value: 'approve', label: '✅ Duyệt' },
  { value: 'reject', label: '❌ Từ chối' },
  { value: 'delete', label: '🗑️ Xóa' },
  { value: 'sync', label: '🔁 Đồng bộ' },
  { value: 'restore', label: '♻️ Khôi phục dữ liệu' },
  { value: 'reset', label: '↩️ Đặt lại' },
];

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

export default function HistoryModal({
  open,
  onClose,
  title = '🕒 Lịch sử thay đổi',
  subtitle = '',
  modules = '',
  entityId = '',
  chiBoDangBo = '',
  currentUser,
  chiBoList = [],
}) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [chiBoFilter, setChiBoFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const isThanhVien = currentUser?.role === 'thanh_vien';
  const showChiBoFilter = !isThanhVien && !entityId && !chiBoDangBo && chiBoList.length > 0;

  const loadLogs = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const data = await fetchAuditLogs({
        modules,
        entityId,
        chiBoDangBo: chiBoDangBo || '',
        action: actionFilter,
        dateFrom,
        dateTo,
        limit: 500,
      });
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Load audit logs error:', err);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [open, modules, entityId, chiBoDangBo, actionFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (!open) return;
    loadLogs();
  }, [open, loadLogs]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    return logs.filter((item) => {
      if (chiBoFilter && !matchesSmartVietnamese(item.chiBoDangBo, chiBoFilter)) {
        return false;
      }
      if (!searchTerm.trim()) return true;
      return (
        matchesSmartVietnamese(item.summary, searchTerm) ||
        matchesSmartVietnamese(item.entityName, searchTerm) ||
        matchesSmartVietnamese(item.actorName, searchTerm) ||
        matchesSmartVietnamese(item.chiBoDangBo, searchTerm) ||
        matchesSmartVietnamese(item.changes, searchTerm)
      );
    });
  }, [logs, chiBoFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const hasFilters = Boolean(searchTerm || actionFilter || chiBoFilter || dateFrom || dateTo);

  const resetFilters = () => {
    setSearchTerm('');
    setActionFilter('');
    setChiBoFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal modal-wide history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header history-modal-header">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 style={{ margin: 0, lineHeight: 1.35 }}>{title}</h3>
            {subtitle && (
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={loadLogs}
              disabled={loading}
              title="Tải lại"
            >
              🔄 <span className="btn-label-desktop">Tải lại</span>
            </button>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Đóng">✕</button>
          </div>
        </div>

        <div className="modal-body history-modal-body">
          {/* Clean Responsive Filter Grid */}
          <div className="history-filter-grid">
            <div className="history-search-box">
              <span className="history-search-icon">🔍</span>
              <input
                type="text"
                className="form-input"
                placeholder="Tìm nội dung, người thực hiện, giá trị..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="smart-input-clear"
                  onClick={() => { setSearchTerm(''); setPage(1); }}
                  title="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="history-filter-item">
              <SmartCombobox
                compact
                allowCustom={false}
                emptyOptionLabel="Tất cả hành động"
                options={ACTION_OPTIONS}
                value={actionFilter}
                onChange={(v) => { setActionFilter(v); setPage(1); }}
                placeholder="Tất cả hành động"
              />
            </div>

            {showChiBoFilter && (
              <div className="history-filter-item">
                <SmartCombobox
                  compact
                  allowCustom
                  options={chiBoList.map((cb) => cb.ten)}
                  value={chiBoFilter}
                  onChange={(v) => { setChiBoFilter(v); setPage(1); }}
                  placeholder="Lọc Chi bộ (có/không dấu)..."
                />
              </div>
            )}

            <div className="history-date-pair">
              <div className="history-date-item">
                <span className="history-date-label">Từ</span>
                <input
                  type="date"
                  className="form-input"
                  value={dateFrom}
                  onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
                  title="Từ ngày"
                />
              </div>
              <div className="history-date-item">
                <span className="history-date-label">Đến</span>
                <input
                  type="date"
                  className="form-input"
                  value={dateTo}
                  onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
                  title="Đến ngày"
                />
              </div>
            </div>

            {hasFilters && (
              <div className="history-filter-reset">
                <button type="button" className="btn btn-sm btn-secondary" onClick={resetFilters}>
                  ✕ Xóa lọc
                </button>
              </div>
            )}
          </div>

          {!loading && (
            <div className="history-meta-bar">
              <span>
                Hiển thị <strong>{pageItems.length}</strong> / {filtered.length} bản ghi
                {filtered.length !== logs.length ? ` (lọc từ ${logs.length})` : ''}
              </span>
              {totalPages > 1 && <span>Trang {safePage}/{totalPages}</span>}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
              ⏳ Đang tải lịch sử thay đổi...
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 16px' }}>
              <div className="empty-state-icon">🕒</div>
              <h3>Chưa có lịch sử thay đổi</h3>
              <p>Mọi thao tác thêm, sửa, đổi trạng thái hoặc xóa sẽ được tự động ghi nhận tại đây.</p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="data-table-wrapper history-desktop-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Hành động</th>
                      <th>Đối tượng &amp; Chi tiết thay đổi</th>
                      <th>Người thực hiện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((log) => {
                      const diffs = parseChanges(log.changes);
                      return (
                        <tr key={log.id}>
                          <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                            {formatDateTimeDDMMYYYY(log.createdAt)}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                              {ACTION_BADGES[log.action] || log.action}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                              {MODULE_LABELS[log.module] || log.module}
                            </div>
                          </td>
                          <td style={{ minWidth: '260px' }}>
                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{log.summary}</div>
                            {log.entityName && (
                              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                                Đối tượng: <strong>{log.entityName}</strong>
                                {log.chiBoDangBo ? ` · 🏛️ ${log.chiBoDangBo}` : ''}
                              </div>
                            )}
                            {diffs.length > 0 && (
                              <div className="history-diff-list">
                                {diffs.map((d, idx) => (
                                  <div key={idx} className="history-diff-pill">
                                    <strong>{d.label}:</strong>{' '}
                                    <span className="history-diff-from">{d.from}</span>{' '}
                                    → <span className="history-diff-to">{d.to}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>
                            <div style={{ fontWeight: 600 }}>{log.actorName || 'Hệ thống'}</div>
                            {log.actorRole && (
                              <div style={{ color: 'var(--color-text-secondary)', fontSize: '11px' }}>
                                {ROLE_LABELS[log.actorRole] || log.actorRole}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Timeline Cards */}
              <div className="history-mobile-cards">
                {pageItems.map((log) => {
                  const diffs = parseChanges(log.changes);
                  return (
                    <div key={log.id} className="history-card">
                      <div className="history-card-top">
                        <span className="history-card-action">
                          {ACTION_BADGES[log.action] || log.action}
                        </span>
                        <span className="history-card-time">
                          {formatDateTimeDDMMYYYY(log.createdAt)}
                        </span>
                      </div>

                      <div className="history-card-module">
                        {MODULE_LABELS[log.module] || log.module}
                      </div>

                      <div className="history-card-summary">{log.summary}</div>

                      {log.entityName && (
                        <div className="history-card-entity">
                          Đối tượng: <strong>{log.entityName}</strong>
                          {log.chiBoDangBo ? ` · 🏛️ ${log.chiBoDangBo}` : ''}
                        </div>
                      )}

                      {diffs.length > 0 && (
                        <div className="history-diff-list">
                          {diffs.map((d, idx) => (
                            <div key={idx} className="history-diff-pill">
                              <strong>{d.label}:</strong>{' '}
                              <span className="history-diff-from">{d.from}</span>{' '}
                              → <span className="history-diff-to">{d.to}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="history-card-actor">
                        👤 <strong>{log.actorName || 'Hệ thống'}</strong>
                        {log.actorRole && (
                          <span> · {ROLE_LABELS[log.actorRole] || log.actorRole}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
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

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}
