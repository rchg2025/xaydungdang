'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchGoogleAuthConfig,
  saveGoogleAuthConfig,
  testGoogleAuthConfig,
} from '../lib/apiClient';
import SmartCombobox from './SmartCombobox';
import HistoryModal from './HistoryModal';

export default function GoogleAuthTab({ onAlert, currentUser }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUri, setCopiedUri] = useState('');

  const [form, setForm] = useState({
    GOOGLE_LOGIN_ENABLED: 'false',
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    GOOGLE_REDIRECT_URI: '',
  });
  const [defaultRedirectUri, setDefaultRedirectUri] = useState('');
  const [stats, setStats] = useState({ totalUsers: 0, linkedUsers: 0 });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchGoogleAuthConfig();
      setForm({
        GOOGLE_LOGIN_ENABLED: data.GOOGLE_LOGIN_ENABLED || 'false',
        GOOGLE_CLIENT_ID: data.GOOGLE_CLIENT_ID || '',
        GOOGLE_CLIENT_SECRET: data.GOOGLE_CLIENT_SECRET || '',
        GOOGLE_REDIRECT_URI: data.GOOGLE_REDIRECT_URI || '',
      });
      setDefaultRedirectUri(data.defaultRedirectUri || `${window.location.origin}/api/auth/google/callback`);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onAlert]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveGoogleAuthConfig(form);
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình đăng nhập bằng Google!' });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await testGoogleAuthConfig(form);
      onAlert?.({ type: 'success', message: res.message || 'Cấu hình Google OAuth2 hợp lệ!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setTesting(false);
    }
  };

  const copyUri = async (uri) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      setTimeout(() => setCopiedUri(''), 2000);
    } catch {
      onAlert?.({ type: 'error', message: 'Không thể sao chép tự động, vui lòng copy thủ công.' });
    }
  };

  if (loading) {
    return (
      <div className="danhmuc-container">
        <div className="danhmuc-panel" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--color-text-muted)' }}>
          ⏳ Đang tải cấu hình đăng nhập Google...
        </div>
      </div>
    );
  }

  const isEnabled = form.GOOGLE_LOGIN_ENABLED === 'true';

  return (
    <div className="danhmuc-container" id="pane-google-auth" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="danhmuc-panel">
        <div className="danhmuc-panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 className="danhmuc-panel-title">🔑 Cấu hình đăng nhập bằng Google (OAuth 2.0)</h3>
            <p className="danhmuc-panel-desc">
              Cho phép cán bộ, thành viên đăng nhập trang quản trị bằng tài khoản Google. Hệ thống chỉ cho phép đăng nhập khi email Google đã được gắn vào mục Email của một tài khoản đang hoạt động.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowHistory(true)}
              title="Xem lịch sử thay đổi cấu hình"
            >
              🕒 Lịch sử
            </button>
            <span className={`status-badge ${isEnabled ? 'status-da_nhan_phan_hoi' : 'status-chua_bat_dau'}`}>
              {isEnabled ? '🟢 Đang bật đăng nhập Google' : '⏸️ Đang tắt'}
            </span>
          </div>
        </div>

        {/* Summary KPI */}
        <div className="gmail-status-row" style={{ marginTop: 0, marginBottom: '1.5rem' }}>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">🔐</span>
            <div>
              <div className="gmail-status-label">Trạng thái</div>
              <div className="gmail-status-value">{isEnabled ? 'Cho phép đăng nhập Google' : 'Chỉ dùng Tên đăng nhập / MK'}</div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">📧</span>
            <div>
              <div className="gmail-status-label">Tài khoản đã gắn Email</div>
              <div className="gmail-status-value">{stats.linkedUsers} / {stats.totalUsers} tài khoản hoạt động</div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">🛡️</span>
            <div>
              <div className="gmail-status-label">Kiểm soát truy cập</div>
              <div className="gmail-status-value">Chặn email chưa liên kết</div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Trạng thái đăng nhập bằng Google</label>
              <SmartCombobox
                allowCustom={false}
                value={form.GOOGLE_LOGIN_ENABLED}
                onChange={(val) => setForm({ ...form, GOOGLE_LOGIN_ENABLED: val || 'false' })}
                options={[
                  { value: 'true', label: '🟢 Bật nút "Đăng nhập bằng Google"' },
                  { value: 'false', label: '⏸️ Tắt đăng nhập bằng Google' },
                ]}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Google Client ID</label>
              <input
                type="text"
                className="form-input"
                placeholder="xxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
                value={form.GOOGLE_CLIENT_ID}
                onChange={(e) => setForm({ ...form, GOOGLE_CLIENT_ID: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Google Client Secret</label>
              <div className="pwd-input-wrap">
                <input
                  type={showSecret ? 'text' : 'password'}
                  className="form-input"
                  placeholder="GOCSPX-xxxxxxxxxxxxxxxxxxxx"
                  value={form.GOOGLE_CLIENT_SECRET}
                  onChange={(e) => setForm({ ...form, GOOGLE_CLIENT_SECRET: e.target.value })}
                />
                <button
                  type="button"
                  className="pwd-toggle-btn"
                  onClick={() => setShowSecret((v) => !v)}
                  tabIndex={-1}
                  title={showSecret ? 'Ẩn Secret' : 'Hiện Secret'}
                >
                  {showSecret ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Redirect URI tùy chỉnh (để trống nếu tự động theo tên miền)</label>
              <input
                type="url"
                className="form-input"
                placeholder={defaultRedirectUri || 'https://xaydungdang.phuongchanhhung.vn/api/auth/google/callback'}
                value={form.GOOGLE_REDIRECT_URI}
                onChange={(e) => setForm({ ...form, GOOGLE_REDIRECT_URI: e.target.value })}
              />
            </div>
          </div>

          {/* Authorized Redirect URI Box */}
          <div
            style={{
              marginTop: '1.25rem',
              padding: '1rem 1.15rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
              Authorized Redirect URI cần khai báo trên Google Cloud Console
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
              <code style={{ fontSize: 'var(--text-xs)', wordBreak: 'break-all' }}>
                {form.GOOGLE_REDIRECT_URI?.trim() || defaultRedirectUri}
              </code>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyUri(form.GOOGLE_REDIRECT_URI?.trim() || defaultRedirectUri)}
              >
                {copiedUri === (form.GOOGLE_REDIRECT_URI?.trim() || defaultRedirectUri) ? '✓ Đã sao chép' : '📋 Sao chép URI'}
              </button>
            </div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '6px' }}>
              Nếu hệ thống chạy song song nhiều tên miền (<code>xdd.phuongchanhhung.vn</code> và <code>xaydungdang.phuongchanhhung.vn</code>), hãy thêm cả hai callback URI vào Google Cloud Console và để trống ô Redirect URI tùy chỉnh để tự động nhận diện theo tên miền đang truy cập.
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginTop: '1.25rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--color-border)',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowGuide((v) => !v)}
            >
              {showGuide ? '▲ Ẩn hướng dẫn thiết lập' : '📖 Hướng dẫn lấy Google Client ID'}
            </button>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={handleTest} disabled={testing || saving}>
                {testing ? '⏳ Đang kiểm tra...' : '⚡ Kiểm tra cấu hình'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving || testing}>
                {saving ? '⏳ Đang lưu...' : '✓ Lưu cấu hình'}
              </button>
            </div>
          </div>
        </form>

        {showGuide && (
          <div className="gmail-guide" style={{ marginTop: '1.25rem' }}>
            <div className="gmail-guide-title">📋 Cách tạo Google OAuth 2.0 Client ID</div>
            <ol className="gmail-guide-steps">
              <li>
                Truy cập <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Google Cloud Console → APIs &amp; Services → Credentials</a>
              </li>
              <li>Chọn <strong>Create Credentials → OAuth client ID</strong> (cấu hình OAuth consent screen chọn <em>External</em> nếu chưa có)</li>
              <li>Loại ứng dụng chọn <strong>Web application</strong></li>
              <li>
                Ở mục <strong>Authorized redirect URIs</strong>, thêm đầy đủ URI callback:
                <div style={{ marginTop: '4px', fontFamily: 'monospace', fontSize: '12px' }}>
                  • https://xaydungdang.phuongchanhhung.vn/api/auth/google/callback<br />
                  • https://xdd.phuongchanhhung.vn/api/auth/google/callback
                </div>
              </li>
              <li>Sao chép <strong>Client ID</strong> và <strong>Client secret</strong> dán vào biểu mẫu ở trên, bật trạng thái và bấm <strong>Lưu cấu hình</strong></li>
              <li>Vào menu <strong>Thành viên</strong> để đảm bảo mỗi cán bộ đều đã điền đúng <strong>Email</strong> Google cần liên kết</li>
            </ol>
          </div>
        )}
      </div>

      <HistoryModal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title="🕒 Lịch sử thay đổi — Cấu hình Đăng nhập Google"
        subtitle="Lịch sử cập nhật thông số xác thực Google OAuth 2.0"
        modules="config"
        currentUser={currentUser}
      />
    </div>
  );
}
