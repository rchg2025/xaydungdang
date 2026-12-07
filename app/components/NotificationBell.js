'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchNotificationsAPI } from '../lib/apiClient';
import { BellIcon } from './Icons';

const CATEGORY_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'sla', label: 'Quá SLA' },
  { id: 'probation', label: 'Dự bị 12th' },
  { id: 'expiry', label: 'Hạn NTĐ' },
  { id: 'pending_approval', label: 'Chờ duyệt' },
];

const SEVERITY_COLORS = {
  critical: { bg: 'rgba(220, 38, 38, 0.12)', text: '#dc2626', dot: '#dc2626' },
  high: { bg: 'rgba(217, 119, 6, 0.12)', text: '#d97706', dot: '#d97706' },
  medium: { bg: 'rgba(59, 130, 246, 0.12)', text: '#2563eb', dot: '#2563eb' },
};

export default function NotificationBell({ refreshTrigger = 0, onNavigateTab }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filterCat, setFilterCat] = useState('all');
  const [digest, setDigest] = useState({
    totalAlerts: 0,
    counts: { slaOverdue: 0, slaWarning: 0, probationAlert: 0, expiryAlert: 0, pendingApproval: 0 },
    items: [],
  });
  const containerRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotificationsAPI();
      if (res && typeof res.totalAlerts === 'number') {
        setDigest(res);
      }
    } catch {
      // silent fail for header polling
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, refreshTrigger]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const filteredItems = (digest.items || []).filter((item) => {
    if (filterCat === 'all') return true;
    if (filterCat === 'sla') return item.category === 'sla_overdue' || item.category === 'sla_warning';
    return item.category === filterCat;
  });

  const totalBadge = digest.totalAlerts || 0;

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        className="btn btn-sm btn-secondary"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        title="Thông báo nhắc hạn SLA, Dự bị 12 tháng, Hết hạn Nhận thức Đảng"
        aria-label="Thông báo"
        style={{ position: 'relative', padding: '6px 10px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
      >
        <BellIcon size={16} />
        {totalBadge > 0 && (
          <span
            style={{
              background: '#dc2626',
              color: '#fff',
              fontSize: '10px',
              fontWeight: 700,
              borderRadius: '999px',
              minWidth: '18px',
              height: '18px',
              padding: '0 5px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            {totalBadge > 99 ? '99+' : totalBadge}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: 'min(420px, 92vw)',
            maxHeight: '75vh',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '12px',
            boxShadow: '0 16px 40px rgba(0,0,0,0.18)',
            zIndex: 2000,
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--color-bg-secondary)',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                🔔 Cảnh báo &amp; Nhắc việc ({totalBadge})
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                SLA: {digest.counts?.slaOverdue || 0} · Dự bị: {digest.counts?.probationAlert || 0} · NTĐ: {digest.counts?.expiryAlert || 0}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              onClick={loadNotifications}
              disabled={loading}
              title="Làm mới thông báo"
            >
              {loading ? '⏳' : '🔄'}
            </button>
          </div>

          {/* Filter pills */}
          <div
            style={{
              padding: '8px 10px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            {CATEGORY_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn btn-xs ${filterCat === t.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilterCat(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* List */}
          <div style={{ overflowY: 'auto', maxHeight: '420px', padding: '8px' }}>
            {filteredItems.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
                ✅ Không có hồ sơ nào cảnh báo trong mục này.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {filteredItems.map((it) => {
                  const sev = SEVERITY_COLORS[it.severity] || SEVERITY_COLORS.medium;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onNavigateTab?.(it.targetTab || 'processes');
                      }}
                      style={{
                        textAlign: 'left',
                        width: '100%',
                        padding: '9px 11px',
                        borderRadius: '8px',
                        border: '1px solid var(--color-border)',
                        background: sev.bg,
                        cursor: 'pointer',
                        display: 'flex',
                        gap: '8px',
                        alignItems: 'flex-start',
                      }}
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: sev.dot,
                          marginTop: '6px',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)', color: sev.text }}>
                          {it.title}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>
                          {it.detail}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
