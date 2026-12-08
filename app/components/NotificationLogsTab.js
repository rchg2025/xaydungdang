'use client';

import { useState, useEffect, useCallback } from 'react';
import { fetchNotificationLogsAPI, retryNotificationLogAPI } from '../lib/apiClient';
import { getVNDateTimeString } from '../lib/dateUtils';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

export default function NotificationLogsTab({ onAlert, onNavigateTab, onOpenApplicant }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [retryingId, setRetryingId] = useState(null);

  const loadLogs = useCallback(async (ch = channelFilter, st = statusFilter) => {
    setLoading(true);
    try {
      const res = await fetchNotificationLogsAPI({ channel: ch, status: st, limit: 80 });
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [channelFilter, statusFilter, onAlert]);

  useEffect(() => {
    loadLogs(channelFilter, statusFilter);
  }, [loadLogs, channelFilter, statusFilter]);

  const handleRetry = async (logItem) => {
    setRetryingId(logItem.id);
    try {
      const res = await retryNotificationLogAPI(logItem.id);
      onAlert?.({ type: 'success', message: res?.message || 'Đã gửi lại thông báo thành công!' });
      await loadLogs(channelFilter, statusFilter);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
      await loadLogs(channelFilter, statusFilter);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="danhmuc-panel">
      <div className="danhmuc-panel-header">
        <div>
          <h3 className="danhmuc-panel-title">📜 Nhật ký Gửi tin (Email / BOT Zalo / Telegram)</h3>
          <p className="danhmuc-panel-desc">
            Theo dõi lịch sử gửi thông báo tức thời và nhắc hạn tự động; hỗ trợ gửi lại ngay các tin lỗi và mở nhanh hồ sơ liên quan.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('alerts')}>
            🔔 Lịch Nhắc hạn
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('zalo')}>
            💬 BOT Zalo
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => loadLogs(channelFilter, statusFilter)}
            disabled={loading}
          >
            {loading ? '⏳ Đang tải...' : '🔄 Làm mới'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '0.85rem' }}>
        {[
          { value: 'all', label: 'Tất cả kênh' },
          { value: 'zalo', label: '💬 Zalo' },
          { value: 'email', label: '📧 Email' },
          { value: 'telegram', label: '✈️ Telegram' },
        ].map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`btn btn-sm ${channelFilter === opt.value ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => { setChannelFilter(opt.value); setPage(1); }}
          >
            {opt.label}
          </button>
        ))}
        <span style={{ width: '1px', background: 'var(--color-border)', margin: '0 4px' }} />
        {[
          { value: 'all', label: 'Mọi trạng thái' },
          { value: 'success', label: '✅ Thành công' },
          { value: 'failed', label: '❌ Thất bại' },
        ].map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`btn btn-sm ${statusFilter === opt.value ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => { setStatusFilter(opt.value); setPage(1); }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', padding: '1rem 0' }}>
          ⏳ Đang tải nhật ký gửi tin...
        </div>
      ) : logs.length === 0 ? (
        <div className="empty-state" style={{ padding: '1.5rem' }}>
          <h4>Chưa có bản ghi nhật ký gửi tin nào khớp bộ lọc hiện tại</h4>
          <p>Mọi lượt gửi thông báo qua Email, BOT Zalo và Telegram sẽ được lưu tự động tại đây.</p>
        </div>
      ) : (() => {
        const effSize = pageSize >= logs.length ? Math.max(1, logs.length) : pageSize;
        const totalPages = Math.max(1, Math.ceil(logs.length / effSize));
        const safePage = Math.min(page, totalPages);
        const pagedLogs = logs.slice((safePage - 1) * effSize, safePage * effSize);
        return (
        <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pagedLogs.map((item) => {
            const isOk = item.status === 'success';
            const channelLabel =
              item.channel === 'zalo' ? '💬 Zalo' : item.channel === 'email' ? '📧 Email' : '✈️ Telegram';
            return (
              <div
                key={item.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'var(--color-surface)',
                  border: `1px solid ${isOk ? 'var(--color-border)' : 'rgba(220, 38, 38, 0.35)'}`,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '4px' }}>
                    <span className="status-badge status-da_gui">{channelLabel}</span>
                    <span className={`status-badge ${isOk ? 'status-da_nhan_phan_hoi' : 'status-huy_ho_so'}`}>
                      {isOk ? '✅ Thành công' : '❌ Thất bại'}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                      {getVNDateTimeString(item.createdAt)}
                    </span>
                    {item.actorName && (
                      <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                        · Bởi: {item.actorName}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, wordBreak: 'break-word' }}>
                    {item.recipientName || item.recipient}{' '}
                    <code style={{ fontWeight: 400, fontSize: '11px', wordBreak: 'break-all' }}>
                      ({item.recipient})
                    </code>
                    {item.chiBoDangBo ? ` · ${item.chiBoDangBo}` : ''}
                  </div>
                  {item.subject && (
                    <div style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px', wordBreak: 'break-word' }}>
                      {item.subject}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--color-text-muted)',
                      marginTop: '3px',
                      whiteSpace: 'pre-line',
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.message}
                  </div>
                  {!isOk && item.errorMessage && (
                    <div style={{ fontSize: '11px', color: 'var(--color-danger, #dc2626)', marginTop: '4px', wordBreak: 'break-word' }}>
                      ⚠️ Lỗi: {item.errorMessage}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flexShrink: 0 }}>
                  {item.applicantId && onOpenApplicant && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => onOpenApplicant(item.applicantId, 'processes')}
                      title="Mở thẳng hồ sơ này trong tab Tiến độ"
                    >
                      🔍 Mở hồ sơ
                    </button>
                  )}
                  {!isOk && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      disabled={retryingId === item.id}
                      onClick={() => handleRetry(item)}
                    >
                      {retryingId === item.id ? '⏳ Đang gửi...' : '↻ Gửi lại'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <Pagination
          page={safePage}
          totalItems={logs.length}
          pageSize={pageSize}
          unitLabel="thông báo"
          onPage={setPage}
          onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
        />
        </>
        );
      })()}
    </div>
  );
}
