'use client';

import { useEffect, useRef, useState } from 'react';
import {
  LAST_ACTIVITY_KEY,
  LOGOUT_REASON_KEY,
  SESSION_IDLE_TIMEOUT_MS,
  refreshSessionAPI,
} from '../lib/apiClient';

const WARNING_BEFORE_MS = 60 * 1000; // Cảnh báo trước 60 giây (phút thứ 29)
const ACTIVITY_THROTTLE_MS = 10 * 1000;
const SESSION_REFRESH_INTERVAL_MS = 4 * 60 * 1000;
const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'pointerdown',
];

export default function IdleSessionGuard({ currentUser, onIdleLogout, onExternalLogout }) {
  const [warningSecondsLeft, setWarningSecondsLeft] = useState(0);
  const [extending, setExtending] = useState(false);

  const lastActivityRef = useRef(0);
  const lastStorageWriteRef = useRef(0);
  const lastRefreshRef = useRef(0);
  const warningOpenRef = useRef(false);
  const loggedOutRef = useRef(false);

  const onIdleLogoutRef = useRef(onIdleLogout);
  const onExternalLogoutRef = useRef(onExternalLogout);
  useEffect(() => {
    onIdleLogoutRef.current = onIdleLogout;
    onExternalLogoutRef.current = onExternalLogout;
  }, [onIdleLogout, onExternalLogout]);

  useEffect(() => {
    if (!currentUser?.id) return;

    loggedOutRef.current = false;
    warningOpenRef.current = false;

    const triggerIdleLogout = () => {
      if (loggedOutRef.current) return;
      loggedOutRef.current = true;
      warningOpenRef.current = false;
      setWarningSecondsLeft(0);
      onIdleLogoutRef.current?.();
    };

    const syncServerSession = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefreshRef.current < SESSION_REFRESH_INTERVAL_MS) return;
      // Only extend server cookie if user actually had recent activity
      if (!force && now - lastActivityRef.current >= SESSION_IDLE_TIMEOUT_MS) return;
      lastRefreshRef.current = now;
      try {
        const res = await refreshSessionAPI();
        if (res.status === 401) {
          triggerIdleLogout();
        }
      } catch {
        // Ignore transient network hiccup; client timer continues enforcing idle limit
      }
    };

    const rawSavedTs = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
    const nowInit = Date.now();
    if (rawSavedTs > 0 && nowInit - rawSavedTs >= SESSION_IDLE_TIMEOUT_MS) {
      Promise.resolve().then(triggerIdleLogout);
      return;
    }

    const startTs = rawSavedTs > 0 ? rawSavedTs : nowInit;
    lastActivityRef.current = startTs;
    lastStorageWriteRef.current = nowInit;
    if (!rawSavedTs) {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(startTs));
    }
    syncServerSession(true);

    const recordActivity = () => {
      if (loggedOutRef.current || warningOpenRef.current) return;
      const now = Date.now();
      lastActivityRef.current = now;
      if (now - lastStorageWriteRef.current >= ACTIVITY_THROTTLE_MS) {
        lastStorageWriteRef.current = now;
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      }
    };

    const checkIdle = () => {
      if (loggedOutRef.current) return;
      const now = Date.now();
      const storedTs = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      if (storedTs > lastActivityRef.current) {
        lastActivityRef.current = storedTs;
      }

      const elapsed = now - lastActivityRef.current;
      if (elapsed >= SESSION_IDLE_TIMEOUT_MS) {
        triggerIdleLogout();
        return;
      }

      const remaining = SESSION_IDLE_TIMEOUT_MS - elapsed;
      if (remaining <= WARNING_BEFORE_MS) {
        warningOpenRef.current = true;
        setWarningSecondsLeft(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        if (warningOpenRef.current) {
          warningOpenRef.current = false;
          setWarningSecondsLeft(0);
        }
        if (now - lastRefreshRef.current >= SESSION_REFRESH_INTERVAL_MS && elapsed < SESSION_REFRESH_INTERVAL_MS) {
          syncServerSession(false);
        }
      }
    };

    const handleStorage = (e) => {
      if (e.key === 'xaydungdang_session' && !e.newValue) {
        const reason = localStorage.getItem(LOGOUT_REASON_KEY) || 'external';
        loggedOutRef.current = true;
        warningOpenRef.current = false;
        setWarningSecondsLeft(0);
        onExternalLogoutRef.current?.(reason);
        return;
      }
      if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          warningOpenRef.current = false;
          setWarningSecondsLeft(0);
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    for (const ev of ACTIVITY_EVENTS) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', checkIdle);
    document.addEventListener('visibilitychange', handleVisibility);

    const timer = setInterval(checkIdle, 1000);

    return () => {
      clearInterval(timer);
      for (const ev of ACTIVITY_EVENTS) {
        window.removeEventListener(ev, recordActivity);
      }
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', checkIdle);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUser?.id]);

  const handleStaySignedIn = async () => {
    setExtending(true);
    const now = Date.now();
    lastActivityRef.current = now;
    lastStorageWriteRef.current = now;
    warningOpenRef.current = false;
    setWarningSecondsLeft(0);
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    try {
      const res = await refreshSessionAPI();
      if (res.status === 401) {
        onIdleLogoutRef.current?.();
      }
    } catch {
      // ignore transient error
    } finally {
      setExtending(false);
    }
  };

  if (!currentUser?.id || warningSecondsLeft <= 0) return null;

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ margin: 0 }}>⏳ Phiên đăng nhập sắp hết hạn</h3>
        </div>
        <div className="modal-body">
          <p style={{ marginTop: 0 }}>
            Bạn đã không thao tác trong gần <strong>30 phút</strong>. Để đảm bảo an toàn và bảo mật tài khoản,
            hệ thống sẽ tự động đăng xuất sau:
          </p>
          <div
            style={{
              textAlign: 'center',
              fontSize: '28px',
              fontWeight: 800,
              color: 'var(--color-danger)',
              padding: '10px 0',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {warningSecondsLeft} giây
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onExternalLogoutRef.current?.('manual')}
            disabled={extending}
          >
            🚪 Đăng xuất ngay
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleStaySignedIn}
            disabled={extending}
            autoFocus
          >
            {extending ? '⏳ Đang gia hạn...' : '🔄 Tiếp tục làm việc'}
          </button>
        </div>
      </div>
    </div>
  );
}
