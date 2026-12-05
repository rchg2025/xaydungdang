'use client';

import { useState, useEffect } from 'react';
import AuditHistoryView from './AuditHistoryView';

export default function HistoryModal({
  open,
  onClose,
  title = '🕒 Lịch sử thay đổi',
  subtitle = '',
  modules = '',
  entityId = '',
  actorId = '',
  userId = '',
  chiBoDangBo = '',
  currentUser,
  chiBoList = [],
  usersList = [],
  showModuleFilter = false,
  showUserFilter = false,
}) {
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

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
              onClick={() => setReloadToken((t) => t + 1)}
              title="Tải lại"
            >
              🔄 <span className="btn-label-desktop">Tải lại</span>
            </button>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Đóng">✕</button>
          </div>
        </div>

        <div className="modal-body history-modal-body">
          <AuditHistoryView
            active={open}
            modules={modules}
            entityId={entityId}
            actorId={actorId}
            userId={userId}
            chiBoDangBo={chiBoDangBo}
            currentUser={currentUser}
            chiBoList={chiBoList}
            usersList={usersList}
            showModuleFilter={showModuleFilter}
            showUserFilter={showUserFilter}
            hideReloadButton
            reloadToken={reloadToken}
          />
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}
