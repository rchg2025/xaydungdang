'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchDeletedApplicants,
  restoreApplicantAPI,
  deleteApplicantAPI,
  bulkRestoreApplicantsAPI,
  bulkPurgeApplicantsAPI,
} from '../lib/apiClient';
import { formatDateDDMMYYYY, getVNDateTimeString } from '../lib/dateUtils';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

export default function TrashModal({
  open,
  onClose,
  userIsAdmin,
  onAlert,
  onRestored,
}) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState([]);
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [purgeConfirmTarget, setPurgeConfirmTarget] = useState(null); // null | { type: 'single' | 'bulk', item? }

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchDeletedApplicants();
      setItems(Array.isArray(list) ? list : []);
      setSelectedIds([]);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onAlert]);

  useEffect(() => {
    if (open) loadTrash();
  }, [open, loadTrash]);

  if (!open) return null;

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  };

  const handleRestoreOne = async (item) => {
    setBusyId(item.id);
    try {
      await restoreApplicantAPI(item.id);
      onAlert?.({ type: 'success', message: `Đã khôi phục hồ sơ "${item.hoTen}"!` });
      await loadTrash();
      onRestored?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setBusyId('');
    }
  };

  const handleBulkRestore = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await bulkRestoreApplicantsAPI(selectedIds);
      onAlert?.({ type: 'success', message: `Đã khôi phục ${res.restoredCount} hồ sơ!` });
      await loadTrash();
      onRestored?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setBulkBusy(false);
    }
  };

  const executePurge = async () => {
    if (!purgeConfirmTarget) return;
    setBulkBusy(true);
    try {
      if (purgeConfirmTarget.type === 'single' && purgeConfirmTarget.item) {
        await deleteApplicantAPI(purgeConfirmTarget.item.id, { permanent: true });
        onAlert?.({ type: 'success', message: `Đã xóa vĩnh viễn "${purgeConfirmTarget.item.hoTen}".` });
      } else if (purgeConfirmTarget.type === 'bulk') {
        const res = await bulkPurgeApplicantsAPI(selectedIds);
        onAlert?.({ type: 'success', message: `Đã xóa vĩnh viễn ${res.purgedCount} hồ sơ.` });
      }
      setPurgeConfirmTarget(null);
      await loadTrash();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>🗑️ Thùng rác — Hồ sơ đã xóa ({items.length})</h3>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
              Hồ sơ bị xóa được lưu tạm tại đây để khôi phục nếu xóa nhầm. Chỉ Quản trị viên mới có quyền xóa vĩnh viễn.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button type="button" className="btn btn-sm btn-secondary" onClick={loadTrash} disabled={loading}>
              🔄 Tải lại
            </button>
            <button type="button" className="modal-close" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {selectedIds.length > 0 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '8px 12px',
                marginBottom: '10px',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                fontSize: 'var(--text-xs)',
              }}
            >
              <span>Đã chọn <strong>{selectedIds.length}</strong> hồ sơ trong Thùng rác</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  disabled={bulkBusy}
                  onClick={handleBulkRestore}
                >
                  ♻️ Khôi phục ({selectedIds.length})
                </button>
                {userIsAdmin && (
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    disabled={bulkBusy}
                    onClick={() => setPurgeConfirmTarget({ type: 'bulk' })}
                  >
                    🔥 Xóa vĩnh viễn ({selectedIds.length})
                  </button>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
              ⏳ Đang tải danh sách Thùng rác...
            </div>
          ) : items.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem' }}>
              <div className="empty-state-icon">✨</div>
              <h3>Thùng rác đang trống</h3>
              <p>Chưa có hồ sơ nào bị xóa tạm thời.</p>
            </div>
          ) : (() => {
            const effSize = pageSize >= items.length ? Math.max(1, items.length) : pageSize;
            const totalPages = Math.max(1, Math.ceil(items.length / effSize));
            const safePage = Math.min(page, totalPages);
            const pagedItems = items.slice((safePage - 1) * effSize, safePage * effSize);
            return (
            <>
            <div className="data-table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '36px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={items.length > 0 && selectedIds.length === items.length}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th>Họ và tên</th>
                    <th>CCCD</th>
                    <th>Chi bộ / Đảng bộ</th>
                    <th>Người xóa</th>
                    <th>Thời gian xóa</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedItems.map((item) => (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelect(item.id)}
                        />
                      </td>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{item.hoTen}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{item.cccd || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{item.chiBoDangBo}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{item.deletedBy || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        {item.deletedAt ? getVNDateTimeString(item.deletedAt) : formatDateDDMMYYYY(item.updatedAt)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn btn-xs btn-primary"
                            disabled={busyId === item.id}
                            onClick={() => handleRestoreOne(item)}
                          >
                            {busyId === item.id ? '⏳' : '♻️ Khôi phục'}
                          </button>
                          {userIsAdmin && (
                            <button
                              type="button"
                              className="btn btn-xs btn-secondary"
                              style={{ color: '#ef4444' }}
                              onClick={() => setPurgeConfirmTarget({ type: 'single', item })}
                            >
                              🔥 Xóa hẳn
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={safePage}
              totalItems={items.length}
              pageSize={pageSize}
              unitLabel="hồ sơ"
              onPage={setPage}
              onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
            />
            </>
            );
          })()}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button>
        </div>

        {purgeConfirmTarget && (
          <div className="modal-overlay" onClick={() => !bulkBusy && setPurgeConfirmTarget(null)}>
            <div className="modal" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>⚠️ Xác nhận xóa vĩnh viễn</h3>
                <button type="button" className="modal-close" onClick={() => !bulkBusy && setPurgeConfirmTarget(null)}>✕</button>
              </div>
              <div className="modal-body">
                <p style={{ margin: 0 }}>
                  {purgeConfirmTarget.type === 'single'
                    ? `Xóa vĩnh viễn hồ sơ "${purgeConfirmTarget.item?.hoTen}" khỏi cơ sở dữ liệu? Thao tác này không thể khôi phục.`
                    : `Xóa vĩnh viễn ${selectedIds.length} hồ sơ đã chọn khỏi cơ sở dữ liệu? Thao tác này không thể khôi phục.`}
                </p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPurgeConfirmTarget(null)} disabled={bulkBusy}>
                  Hủy
                </button>
                <button type="button" className="btn btn-danger" onClick={executePurge} disabled={bulkBusy}>
                  {bulkBusy ? '⏳ Đang xóa...' : '🔥 Xóa vĩnh viễn'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
