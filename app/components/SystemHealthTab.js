'use client';

import { useState, useEffect, useCallback } from 'react';
import { fetchSystemHealthAPI, savePublicSecurityConfigAPI } from '../lib/apiClient';
import { getVNDateTimeString } from '../lib/dateUtils';

function StatusPill({ status }) {
  if (status === 'ok') {
    return <span className="status-badge status-da_nhan_phan_hoi">🟢 Hoạt động tốt</span>;
  }
  if (status === 'error') {
    return <span className="status-badge status-huy_ho_so">🔴 Lỗi / Gián đoạn</span>;
  }
  return <span className="status-badge status-da_gui">🟡 Chưa bật / Thiếu</span>;
}

export default function SystemHealthTab({ onAlert, onNavigateTab }) {
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [health, setHealth] = useState(null);
  const [maskPii, setMaskPii] = useState(true);
  const [requireLast4, setRequireLast4] = useState(false);

  const loadHealth = useCallback(async ({ verify = false } = {}) => {
    if (verify) setVerifying(true);
    else setLoading(true);
    try {
      const data = await fetchSystemHealthAPI({ verify });
      setHealth(data);
      if (data?.publicSecurity) {
        setMaskPii(data.publicSecurity.maskPii !== false);
        setRequireLast4(Boolean(data.publicSecurity.requireLast4));
      }
      if (verify) {
        onAlert?.({ type: 'success', message: 'Đã kiểm tra kết nối thực tế tới Database, Drive, Gmail & Zalo!' });
      }
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message || 'Không tải được dữ liệu Sức khỏe Hệ thống' });
    } finally {
      setLoading(false);
      setVerifying(false);
    }
  }, [onAlert]);

  useEffect(() => {
    loadHealth({ verify: false });
  }, [loadHealth]);

  const handleSaveSecurity = async (e) => {
    e.preventDefault();
    setSavingSecurity(true);
    try {
      const res = await savePublicSecurityConfigAPI({ maskPii, requireLast4 });
      if (res?.publicSecurity) {
        setMaskPii(res.publicSecurity.maskPii !== false);
        setRequireLast4(Boolean(res.publicSecurity.requireLast4));
      }
      onAlert?.({ type: 'success', message: 'Đã cập nhật cấu hình bảo mật trang tra cứu công khai!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message || 'Lưu bảo mật thất bại' });
    } finally {
      setSavingSecurity(false);
    }
  };

  if (loading && !health) {
    return (
      <div className="empty-state" style={{ padding: '48px 16px' }}>
        <p>⏳ Đang kiểm tra sức khỏe các phân hệ...</p>
      </div>
    );
  }

  const checks = health?.checks || {};
  const dbCounts = checks.database?.counts || {};

  const serviceCards = [
    { key: 'database', icon: '🗄️', title: 'Cơ sở dữ liệu PostgreSQL', data: checks.database, tab: null },
    { key: 'drive', icon: '☁️', title: 'Google Drive (Hồ sơ số)', data: checks.drive, tab: 'drive' },
    { key: 'email', icon: '📧', title: 'Gmail SMTP (Email & OTP)', data: checks.email, tab: 'email' },
    { key: 'zalo', icon: '💬', title: 'Zalo Bot 2 chiều', data: checks.zalo, tab: 'zalo' },
    { key: 'gemini', icon: '✨', title: 'Trợ lý Gemini AI & OCR', data: checks.gemini, tab: 'gemini' },
    { key: 'googleAuth', icon: '🔑', title: 'Đăng nhập Google OAuth 2.0', data: checks.googleAuth, tab: 'google' },
    { key: 'cron', icon: '⏰', title: 'Lịch tự động (Nhắc hạn & Sao lưu)', data: checks.cron, tab: 'alerts' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Top Action Banner */}
      <div
        className="card"
        style={{
          padding: '14px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 'var(--text-base)' }}>🩺 Giám sát Sức khỏe Hệ thống &amp; Bảo mật</h3>
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
            Lần kiểm tra gần nhất: {health?.checkedAt ? getVNDateTimeString(new Date(health.checkedAt)) : '—'}
            {health?.verifiedLive ? ' (Đã ping trực tiếp tới API ngoài)' : ' (Kiểm tra nhanh cấu hình & DB)'}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={verifying}
          onClick={() => loadHealth({ verify: true })}
        >
          {verifying ? '⏳ Đang ping thực tế...' : '🔄 Kiểm tra kết nối thực tế'}
        </button>
      </div>

      {/* DB Summary KPI Strip */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-body">
            <div className="stat-card-value">{dbCounts.applicants ?? 0}</div>
            <div className="stat-card-label">Hồ sơ đang quản lý</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-body">
            <div className="stat-card-value">{dbCounts.chiBo ?? 0}</div>
            <div className="stat-card-label">Chi bộ / Đảng bộ</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-body">
            <div className="stat-card-value">{dbCounts.documents ?? 0}</div>
            <div className="stat-card-label">Tài liệu số trên Drive</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-body">
            <div className="stat-card-value">{dbCounts.pendingStepRequests ?? 0}</div>
            <div className="stat-card-label">Đề xuất bước chờ duyệt</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-body">
            <div className="stat-card-value">{dbCounts.users ?? 0}</div>
            <div className="stat-card-label">Tài khoản đang hoạt động</div>
          </div>
        </div>
      </div>

      {/* Integration Diagnostic Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '12px',
        }}
      >
        {serviceCards.map((card) => (
          <div
            key={card.key}
            className="card"
            style={{
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 'var(--text-sm)' }}>
                  {card.icon} {card.title}
                </strong>
                <StatusPill status={card.data?.status} />
              </div>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '8px', marginBottom: 0 }}>
                {card.data?.message || '—'}
              </p>
              {card.key === 'cron' && (
                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '6px' }}>
                  <div>• Nhắc hạn chạy lần cuối: {checks.cron?.alertLastRunAt || 'Chưa chạy'}</div>
                  <div>• Sao lưu chạy lần cuối: {checks.cron?.backupLastRunAt || 'Chưa chạy'}</div>
                </div>
              )}
            </div>

            {card.tab && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                {card.key === 'cron' && (
                  <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('backup')}>
                    💾 Sao lưu
                  </button>
                )}
                <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.(card.tab)}>
                  ⚙️ Mở cấu hình
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 3B Public Lookup Privacy & Security Settings */}
      <form onSubmit={handleSaveSecurity} className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 'var(--text-base)' }}>🔒 Bảo mật Tra cứu Công khai (Trang chủ /)</h4>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              Bảo vệ thông tin cá nhân (CCCD, Số điện thoại, Email) khỏi bị thu thập công khai khi người dân tra cứu.
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={savingSecurity}>
            {savingSecurity ? '⏳ Đang lưu...' : '💾 Lưu bảo mật'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={maskPii}
              onChange={(e) => setMaskPii(e.target.checked)}
              style={{ marginTop: '3px', width: '16px', height: '16px' }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                Che một phần số CCCD &amp; SĐT trên trang tra cứu công khai (Khuyến nghị)
              </div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                API và giao diện công khai sẽ hiển thị dạng <code>0790••••1234</code>, đồng thời ẩn hoàn toàn Email, Zalo ID và SĐT đầy đủ.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={requireLast4}
              onChange={(e) => setRequireLast4(e.target.checked)}
              style={{ marginTop: '3px', width: '16px', height: '16px' }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                Yêu cầu nhập thêm 4 số cuối CCCD khi tra cứu theo Họ tên hoặc Chi bộ
              </div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                Khi bật, người tra cứu không nhập đủ số CCCD (9-12 số) phải nhập đúng 4 chữ số cuối CCCD để xem kết quả.
              </div>
            </div>
          </label>
        </div>
      </form>
    </div>
  );
}
