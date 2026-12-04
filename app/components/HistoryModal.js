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
  { value: 'reset', label: '↩️ Khôi phục' },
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
  modules = '', // comma-separated module names e.g. 'applicant,process'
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
        chiBoDangBo: chiBoDangBo || chiBoFilter,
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
  }, [open, modules, entityId, chiBoDangBo, chiBoFilter, actionFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (open) {
      setPage(1);
      loadLogs();
    }
  }, [open, loadLogs]);

  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return logs;
    return logs.filter(
      (item) =>
        matchesSmartVietnamese(item.summary, searchTerm) ||
        matchesSmartVietnamese(item.entityName, searchTerm) ||
        matchesSmartVietnamese(item.actorName, searchTerm) ||
        matchesSmartVietnamese(item.chiBoDangBo, searchTerm) ||
        matchesSmartVietnamese(item.changes, searchTerm)
    );
  }, [logs, searchTerm]);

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
      <div className="modal modal-wide" style={{ maxWidth: '1000px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>{title}</h3>
            {subtitle && (
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button type="button" className="btn btn-sm btn-secondary" onClick={loadLogs} title="Tải lại">
              🔄
            </button>
            <button type="button" className="modal-close" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="modal-body" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
          {/* Compact Filter Bar */}
          <div className="toolbar" style={{ marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
            <div className="toolbar-search" style={{ flex: '1 1 220px' }}>
              <span className="toolbar-search-icon">🔍</span>
              <input
                type="text"
                placeholder="Tìm nội dung, người thực hiện, giá trị..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              />
            </div>

            <div style={{ minWidth: '175px' }}>
              <SmartCombobox
                compact
                allowCustom={false}
                emptyOptionLabel="Tất cả hành động"
                options={ACTION_OPTIONS}
                value={actionFilter}
                onChange={(v) => { setActionFilter(v); setPage(1); }}
                placeholder="Hành động"
              />
            </div>

            {showChiBoFilter && (
              <div style={{ minWidth: '200px' }}>
                <SmartCombobox
                  compact
                  allowCustom={false}
                  emptyOptionLabel="Tất cả Chi bộ / Đảng bộ"
                  options={chiBoList.map((cb) => cb.ten)}
                  value={chiBoFilter}
                  onChange={(v) => { setChiBoFilter(v); setPage(1); }}
                  placeholder="Chi bộ / Đảng bộ"
                />
              </div>
            )}

            <input
              type="date"
              className="form-input"
              style={{ width: '140px', padding: '6px 8px', fontSize: 'var(--text-xs)' }}
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              title="Từ ngày"
            />
            <input
              type="date"
              className="form-input"
              style={{ width: '140px', padding: '6px 8px', fontSize: 'var(--text-xs)' }}
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
              title="Đến ngày"
            />

            {hasFilters && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={resetFilters}>
                ✕ Xóa lọc
              </button>
            )}
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-muted)' }}>
              ⏳ Đang tải lịch sử thay đổi...
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <div className="empty-state-icon">🕒</div>
              <h3>Chưa có lịch sử thay đổi</h3>
              <p>Mọi thao tác thêm, sửa, đổi trạng thái hoặc xóa sẽ được tự động ghi nhận tại đây.</p>
            </div>
          ) : (
            <>
              <div className="data-table-wrapper">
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
                            <div style={{ fontSize: '10px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                              {MODULE_LABELS[log.module] || log.module}
                            </div>
                          </td>
                          <td style={{ minWidth: '280px' }}>
                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{log.summary}</div>
                            {log.entityName && (
                              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                                Đối tượng: <strong>{log.entityName}</strong>
                                {log.chiBoDangBo ? ` · 🏛️ ${log.chiBoDangBo}` : ''}
                              </div>
                            )}
                            {diffs.length > 0 && (
                              <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                {diffs.map((d, idx) => (
                                  <div
                                    key={idx}
                                    style={{
                                      fontSize: '11px',
                                      padding: '3px 8px',
                                      borderRadius: '6px',
                                      background: 'var(--color-surface)',
                                      border: '1px solid var(--color-border)',
                                    }}
                                  >
                                    <strong>{d.label}:</strong>{' '}
                                    <span style={{ color: 'var(--color-danger)', textDecoration: 'line-through' }}>{d.from}</span>{' '}
                                    → <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{d.to}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>
                            <div style={{ fontWeight: 600 }}>{log.actorName || 'Hệ thống'}</div>
                            {log.actorRole && (
                              <div style={{ color: 'var(--color-text-muted)', fontSize: '11px' }}>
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
