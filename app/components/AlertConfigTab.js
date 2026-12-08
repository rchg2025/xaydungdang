'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchAlertConfigAPI,
  saveAlertConfigAPI,
  testTelegramAlertAPI,
  dispatchAlertsNowAPI,
} from '../lib/apiClient';
import { getVNDateTimeString } from '../lib/dateUtils';
import SmartCombobox from './SmartCombobox';

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Thứ Hai (Khuyến nghị đầu tuần)' },
  { value: '2', label: 'Thứ Ba' },
  { value: '3', label: 'Thứ Tư' },
  { value: '4', label: 'Thứ Năm' },
  { value: '5', label: 'Thứ Sáu' },
  { value: '6', label: 'Thứ Bảy' },
  { value: '0', label: 'Chủ Nhật' },
];

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => {
  const v = String(i).padStart(2, '0');
  return { value: v, label: `${v} giờ` };
});

const MINUTE_OPTIONS = ['00', '15', '30', '45'].map((v) => ({ value: v, label: `${v} phút` }));

export default function AlertConfigTab({ onAlert, onNavigateTab }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [sendingNow, setSendingNow] = useState(false);
  const [preview, setPreview] = useState({ totalAlerts: 0, counts: {} });
  const [form, setForm] = useState({
    ALERT_CRON_ENABLED: 'false',
    ALERT_CRON_WEEKDAY: '1',
    ALERT_CRON_HOUR: '08',
    ALERT_CRON_MINUTE: '00',
    ALERT_EMAIL_TO_CHIBO: 'true',
    ALERT_ADMIN_EMAIL: '',
    ALERT_TELEGRAM_ENABLED: 'false',
    ALERT_TELEGRAM_BOT_TOKEN: '',
    ALERT_TELEGRAM_CHAT_ID: '',
    ALERT_LAST_RUN_AT: '',
    ALERT_CRON_SECRET: '',
    EMAIL_CONFIGURED: false,
    HAS_TELEGRAM_TOKEN: false,
  });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAlertConfigAPI();
      if (res?.settings) {
        setForm((prev) => ({ ...prev, ...res.settings }));
      }
      if (res?.preview) setPreview(res.preview);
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
      await saveAlertConfigAPI(form);
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình lịch nhắc hạn Email & Telegram!' });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTg(true);
    try {
      const res = await testTelegramAlertAPI({
        ALERT_TELEGRAM_BOT_TOKEN: form.ALERT_TELEGRAM_BOT_TOKEN,
        ALERT_TELEGRAM_CHAT_ID: form.ALERT_TELEGRAM_CHAT_ID,
      });
      onAlert?.({ type: 'success', message: res.message || 'Đã gửi tin nhắn kiểm tra Telegram!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setTestingTg(false);
    }
  };

  const handleDispatchNow = async () => {
    setSendingNow(true);
    try {
      const res = await dispatchAlertsNowAPI();
      const r = res.result || {};
      onAlert?.({
        type: 'success',
        message: `Đã gửi nhắc hạn: ${r.totalAlerts || 0} cảnh báo (${r.emailsSent || 0} email, Telegram: ${r.telegramSent ? 'Đã gửi' : 'Tắt'}, Zalo: ${r.zaloSentCount || 0} tin)`,
      });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSendingNow(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://xaydungdang.phuongchanhhung.vn';
  const cronSnippet = `*/15 * * * * curl -s -X POST "${origin}/api/alerts/cron" -H "x-alert-cron-secret: ${form.ALERT_CRON_SECRET || '...'}" > /dev/null 2>&1`;

  if (loading) {
    return <div className="danhmuc-panel">⏳ Đang tải cấu hình nhắc hạn tự động...</div>;
  }

  return (
    <div className="danhmuc-panel">
      <div className="danhmuc-panel-header">
        <div>
          <h3 className="danhmuc-panel-title">🔔 Lịch Nhắc hạn Tự động (Email Chi bộ &amp; Telegram)</h3>
          <p className="danhmuc-panel-desc">
            Tự động tổng hợp hồ sơ vượt SLA, sắp/quá hạn 12 tháng Dự bị, sắp hết hạn Nhận thức Đảng gửi Chi bộ và Ban Thường vụ theo lịch định kỳ.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('zalo')}>
            💬 Cấu hình BOT Zalo
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('notification-logs')}>
            📜 Nhật ký Gửi tin
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleDispatchNow}
            disabled={sendingNow}
          >
            {sendingNow ? '⏳ Đang gửi...' : '🚀 Gửi nhắc hạn ngay'}
          </button>
        </div>
      </div>

      {/* Live Preview Banner */}
      <div
        style={{
          padding: '0.85rem 1rem',
          borderRadius: '10px',
          background: 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border)',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ fontSize: 'var(--text-xs)' }}>
          <strong>📊 Cảnh báo hiện tại trên hệ thống:</strong>{' '}
          <strong style={{ color: 'var(--color-primary)' }}>{preview.totalAlerts}</strong> hồ sơ cần xử lý ·{' '}
          Quá SLA: <strong>{preview.counts?.slaOverdue || 0}</strong> ·{' '}
          Dự bị 12th: <strong>{preview.counts?.probationAlert || 0}</strong> ·{' '}
          Hạn NTĐ: <strong>{preview.counts?.expiryAlert || 0}</strong> ·{' '}
          Chờ duyệt: <strong>{preview.counts?.pendingApproval || 0}</strong>
        </div>
        <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
          Lần gửi gần nhất: <strong>{form.ALERT_LAST_RUN_AT ? getVNDateTimeString(form.ALERT_LAST_RUN_AT) : 'Chưa từng chạy'}</strong>
        </div>
      </div>

      <form onSubmit={handleSave}>
        <div className="danhmuc-add-card" style={{ marginBottom: '1rem' }}>
          <div className="danhmuc-add-card-title">⏰ Lịch gửi định kỳ hàng tuần (Giờ Việt Nam UTC+7)</div>
          <div className="chibo-form-grid">
            <div className="form-group">
              <label>Trạng thái gửi tự động</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={[
                  { value: 'true', label: '🟢 Bật — Tự động gửi theo lịch' },
                  { value: 'false', label: '⚪ Tắt — Chỉ gửi khi bấm thủ công' },
                ]}
                value={form.ALERT_CRON_ENABLED}
                onChange={(val) => setForm({ ...form, ALERT_CRON_ENABLED: val || 'false' })}
              />
            </div>
            <div className="form-group">
              <label>Thứ gửi trong tuần</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={WEEKDAY_OPTIONS}
                value={form.ALERT_CRON_WEEKDAY}
                onChange={(val) => setForm({ ...form, ALERT_CRON_WEEKDAY: val || '1' })}
              />
            </div>
            <div className="form-group">
              <label>Giờ gửi</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={HOUR_OPTIONS}
                value={form.ALERT_CRON_HOUR}
                onChange={(val) => setForm({ ...form, ALERT_CRON_HOUR: val || '08' })}
              />
            </div>
            <div className="form-group">
              <label>Phút gửi</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={MINUTE_OPTIONS}
                value={form.ALERT_CRON_MINUTE}
                onChange={(val) => setForm({ ...form, ALERT_CRON_MINUTE: val || '00' })}
              />
            </div>
          </div>
        </div>

        <div className="danhmuc-add-card" style={{ marginBottom: '1rem' }}>
          <div className="danhmuc-add-card-title" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <span>📧 Kênh Email (Gmail SMTP: {form.EMAIL_CONFIGURED ? '🟢 Đã cấu hình' : '🔴 Chưa cấu hình'})</span>
            <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab?.('email')}>
              ✉️ Mở Cấu hình Email &amp; Mẫu
            </button>
          </div>
          <div className="chibo-form-grid">
            <div className="form-group">
              <label>Gửi danh sách riêng cho từng Chi bộ (theo Email Chi bộ)</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={[
                  { value: 'true', label: '✅ Bật — Gửi đúng danh sách của từng Chi bộ' },
                  { value: 'false', label: '⛔ Không gửi riêng cho Chi bộ' },
                ]}
                value={form.ALERT_EMAIL_TO_CHIBO}
                onChange={(val) => setForm({ ...form, ALERT_EMAIL_TO_CHIBO: val || 'true' })}
              />
            </div>
            <div className="form-group">
              <label>Email Văn phòng / Ban Thường vụ nhận bảng tổng hợp</label>
              <input
                type="email"
                className="form-input"
                placeholder="vanphongdanguy@example.com"
                value={form.ALERT_ADMIN_EMAIL}
                onChange={(e) => setForm({ ...form, ALERT_ADMIN_EMAIL: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="danhmuc-add-card" style={{ marginBottom: '1rem' }}>
          <div className="danhmuc-add-card-title">✈️ Kênh Telegram Bot (Thông báo nhanh vào nhóm Ban Xây dựng Đảng)</div>
          <div className="chibo-form-grid">
            <div className="form-group">
              <label>Bật thông báo Telegram</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={[
                  { value: 'true', label: '🟢 Bật — Gửi tin tổng hợp qua Telegram' },
                  { value: 'false', label: '⚪ Tắt' },
                ]}
                value={form.ALERT_TELEGRAM_ENABLED}
                onChange={(val) => setForm({ ...form, ALERT_TELEGRAM_ENABLED: val || 'false' })}
              />
            </div>
            <div className="form-group">
              <label>Telegram Chat ID / Group ID</label>
              <input
                type="text"
                className="form-input"
                placeholder="VD: -1001234567890"
                value={form.ALERT_TELEGRAM_CHAT_ID}
                onChange={(e) => setForm({ ...form, ALERT_TELEGRAM_CHAT_ID: e.target.value })}
              />
            </div>
            <div className="form-group chibo-form-full">
              <label>
                Telegram Bot Token {form.HAS_TELEGRAM_TOKEN ? '(đã lưu — giữ nguyên nếu không đổi)' : ''}
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="123456789:AAEh..."
                value={form.ALERT_TELEGRAM_BOT_TOKEN}
                onChange={(e) => setForm({ ...form, ALERT_TELEGRAM_BOT_TOKEN: e.target.value })}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleTestTelegram}
              disabled={testingTg}
            >
              {testingTg ? '⏳ Đang gửi thử...' : '📨 Gửi thử tin nhắn Telegram'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? '⏳ Đang lưu...' : '💾 Lưu cấu hình nhắc hạn'}
          </button>
        </div>
      </form>

      <div className="danhmuc-info-note" style={{ marginTop: '1rem', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
        <div style={{ fontWeight: 600 }}>🖥️ Lệnh Crontab kích hoạt trên máy chủ VPS (chạy mỗi 15 phút):</div>
        <code style={{ fontSize: '11px', wordBreak: 'break-all', userSelect: 'all' }}>{cronSnippet}</code>
      </div>
    </div>
  );
}
