'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchAlertConfigAPI,
  saveAlertConfigAPI,
  testTelegramAlertAPI,
  testZaloAlertAPI,
  checkZaloStatusAPI,
  fetchZaloRecentChatsAPI,
  registerZaloWebhookAPI,
  deleteZaloWebhookAPI,
  dispatchAlertsNowAPI,
  fetchNotificationLogsAPI,
  retryNotificationLogAPI,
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

export default function AlertConfigTab({ onAlert }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [testingZalo, setTestingZalo] = useState(false);
  const [checkingZalo, setCheckingZalo] = useState(false);
  const [zaloStatus, setZaloStatus] = useState(null);
  const [fetchingZaloChats, setFetchingZaloChats] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [zaloChats, setZaloChats] = useState([]);
  const [zaloLinked, setZaloLinked] = useState({ members: [], chiBos: [], applicants: [] });
  const [sendingNow, setSendingNow] = useState(false);
  const [preview, setPreview] = useState({ totalAlerts: 0, counts: {} });
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logChannelFilter, setLogChannelFilter] = useState('all');
  const [logStatusFilter, setLogStatusFilter] = useState('all');
  const [retryingLogId, setRetryingLogId] = useState(null);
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
    ALERT_ZALO_ENABLED: 'false',
    ALERT_ZALO_NOTIFY_REALTIME: 'true',
    ALERT_ZALO_BOT_TOKEN: '',
    ALERT_ZALO_CHAT_ID: '',
    ALERT_LAST_RUN_AT: '',
    ALERT_CRON_SECRET: '',
    EMAIL_CONFIGURED: false,
    HAS_TELEGRAM_TOKEN: false,
    HAS_ZALO_TOKEN: false,
  });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAlertConfigAPI();
      if (res?.settings) {
        setForm((prev) => ({ ...prev, ...res.settings }));
      }
      if (Array.isArray(res?.zaloRecentChats)) {
        setZaloChats(res.zaloRecentChats);
      }
      setZaloLinked({
        members: Array.isArray(res?.zaloLinkedMembers) ? res.zaloLinkedMembers : [],
        chiBos: Array.isArray(res?.zaloLinkedChiBos) ? res.zaloLinkedChiBos : [],
        applicants: Array.isArray(res?.zaloLinkedApplicants) ? res.zaloLinkedApplicants : [],
      });
      if (res?.zaloStatus) {
        setZaloStatus(res.zaloStatus);
      }
      if (res?.preview) setPreview(res.preview);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onAlert]);

  const loadLogs = useCallback(async (ch = logChannelFilter, st = logStatusFilter) => {
    setLogsLoading(true);
    try {
      const res = await fetchNotificationLogsAPI({ channel: ch, status: st, limit: 60 });
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLogsLoading(false);
    }
  }, [logChannelFilter, logStatusFilter, onAlert]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadLogs(logChannelFilter, logStatusFilter);
  }, [loadLogs, logChannelFilter, logStatusFilter]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAlertConfigAPI(form);
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình lịch nhắc hạn Email & Telegram!' });
      await loadConfig();
      await loadLogs(logChannelFilter, logStatusFilter);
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

  const handleCheckZaloStatus = async () => {
    setCheckingZalo(true);
    try {
      const res = await checkZaloStatusAPI({
        ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN,
      });
      if (res?.zaloStatus) setZaloStatus(res.zaloStatus);
      onAlert?.({ type: 'success', message: res.message || 'Đã kết nối Zalo Bot thành công!' });
    } catch (err) {
      setZaloStatus({ connected: false, botName: '', botId: '', webhookUrl: '', error: err.message });
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setCheckingZalo(false);
    }
  };

  const handleTestZalo = async () => {
    setTestingZalo(true);
    try {
      const res = await testZaloAlertAPI({
        ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN,
        ALERT_ZALO_CHAT_ID: form.ALERT_ZALO_CHAT_ID,
      });
      onAlert?.({ type: 'success', message: res.message || 'Đã gửi tin nhắn kiểm tra Zalo Bot!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setTestingZalo(false);
    }
  };

  const handleFetchZaloChats = async () => {
    setFetchingZaloChats(true);
    try {
      const res = await fetchZaloRecentChatsAPI({
        ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN,
      });
      const list = Array.isArray(res?.chats) ? res.chats : [];
      setZaloChats(list);
      onAlert?.({
        type: list.length > 0 ? 'success' : 'info',
        message: list.length > 0
          ? `Tìm thấy ${list.length} cuộc trò chuyện Zalo gần đây! Nhấn vào Chat ID để chọn.`
          : 'Chưa thấy tin nhắn mới. Hãy mở Zalo nhắn /id hoặc "Xin chào" cho Bot rồi thử lại.',
      });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setFetchingZaloChats(false);
    }
  };

  const handleRegisterZaloWebhook = async () => {
    setWebhookBusy(true);
    try {
      const res = await registerZaloWebhookAPI({
        ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN,
        origin,
      });
      onAlert?.({ type: 'success', message: res.message || 'Đã bật Webhook Zalo Bot!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setWebhookBusy(false);
    }
  };

  const handleDeleteZaloWebhook = async () => {
    setWebhookBusy(true);
    try {
      const res = await deleteZaloWebhookAPI({
        ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN,
      });
      onAlert?.({ type: 'success', message: res.message || 'Đã tắt Webhook Zalo Bot.' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setWebhookBusy(false);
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
      await loadLogs(logChannelFilter, logStatusFilter);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSendingNow(false);
    }
  };

  const handleRetryLog = async (logItem) => {
    setRetryingLogId(logItem.id);
    try {
      const res = await retryNotificationLogAPI(logItem.id);
      onAlert?.({ type: 'success', message: res?.message || 'Đã gửi lại thông báo thành công!' });
      await loadLogs(logChannelFilter, logStatusFilter);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
      await loadLogs(logChannelFilter, logStatusFilter);
    } finally {
      setRetryingLogId(null);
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
          <h3 className="danhmuc-panel-title">🔔 Lịch Nhắc hạn Tự động (Email Chi bộ, Telegram &amp; Zalo Bot)</h3>
          <p className="danhmuc-panel-desc">
            Tự động tổng hợp hồ sơ vượt SLA, sắp/quá hạn 12 tháng Dự bị, sắp hết hạn Nhận thức Đảng gửi Bí thư Chi bộ và Ban Thường vụ.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleDispatchNow}
          disabled={sendingNow}
        >
          {sendingNow ? '⏳ Đang gửi...' : '🚀 Gửi nhắc hạn ngay'}
        </button>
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
          <div className="danhmuc-add-card-title">
            📧 Kênh Email (Gmail SMTP: {form.EMAIL_CONFIGURED ? '🟢 Đã cấu hình' : '🔴 Chưa cấu hình'})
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

        {/* ====== ZALO BOT CARD ====== */}
        <div className="danhmuc-add-card" style={{ marginBottom: '1rem', minWidth: 0, maxWidth: '100%' }}>
          <div className="danhmuc-add-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px', minWidth: 0 }}>
            <span style={{ flex: '1 1 220px', minWidth: 0, lineHeight: 1.4 }}>
              💬 Kênh Zalo Bot (Thông báo trạng thái tức thì &amp; Nhắc hạn Chi bộ qua Zalo Bot Platform)
            </span>
            {form.HAS_ZALO_TOKEN && zaloStatus && (
              <span
                className={`status-badge ${zaloStatus.connected ? 'status-da_nhan_phan_hoi' : 'status-huy_ho_so'}`}
                style={{
                  fontSize: '11px',
                  whiteSpace: 'normal',
                  maxWidth: '100%',
                  lineHeight: 1.4,
                  borderRadius: '10px',
                  padding: '5px 10px',
                  wordBreak: 'break-word',
                  flex: '0 1 auto',
                }}
              >
                {zaloStatus.connected ? (
                  <span>
                    🟢 <strong>Đã kết nối Bot:</strong> {zaloStatus.botName}{' '}
                    <span style={{ whiteSpace: 'nowrap' }}>
                      ({zaloStatus.webhookUrl ? 'Webhook Bật' : 'Webhook Chưa bật'})
                    </span>
                  </span>
                ) : (
                  '🔴 Chưa liên kết được Bot'
                )}
              </span>
            )}
          </div>
          {zaloStatus && !zaloStatus.connected && zaloStatus.error && (
            <div className="alert alert-error" style={{ marginBottom: '0.75rem', fontSize: 'var(--text-xs)' }}>
              ⚠️ {zaloStatus.error}
            </div>
          )}
          <div className="chibo-form-grid">
            <div className="form-group">
              <label>Bật thông báo qua Zalo Bot</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={[
                  { value: 'true', label: '🟢 Bật — Gửi thông báo & nhắc hạn qua Zalo Bot' },
                  { value: 'false', label: '⚪ Tắt' },
                ]}
                value={form.ALERT_ZALO_ENABLED}
                onChange={(val) => setForm({ ...form, ALERT_ZALO_ENABLED: val || 'false' })}
              />
            </div>
            <div className="form-group">
              <label>Thông báo trạng thái thời gian thực (đổi bước, QR mới, duyệt chuyển bước)</label>
              <SmartCombobox
                compact
                allowCustom={false}
                options={[
                  { value: 'true', label: '⚡ Bật — Báo ngay khi cập nhật trạng thái / hồ sơ mới' },
                  { value: 'false', label: '🔕 Tắt — Chỉ gửi tổng hợp theo lịch / bấm tay' },
                ]}
                value={form.ALERT_ZALO_NOTIFY_REALTIME}
                onChange={(val) => setForm({ ...form, ALERT_ZALO_NOTIFY_REALTIME: val || 'true' })}
              />
            </div>
            <div className="form-group">
              <label>
                Zalo Bot Token {form.HAS_ZALO_TOKEN ? '(đã lưu — giữ nguyên nếu không đổi)' : ''}
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Dán Token từ bot.zaloplatforms.com..."
                value={form.ALERT_ZALO_BOT_TOKEN}
                onChange={(e) => setForm({ ...form, ALERT_ZALO_BOT_TOKEN: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Zalo Chat ID mặc định (Nhóm / Cán bộ Ban Xây dựng Đảng)</label>
              <input
                type="text"
                className="form-input"
                placeholder="VD: 6ede9afa66b88fe6d6a9"
                value={form.ALERT_ZALO_CHAT_ID}
                onChange={(e) => setForm({ ...form, ALERT_ZALO_CHAT_ID: e.target.value })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleCheckZaloStatus}
              disabled={checkingZalo}
            >
              {checkingZalo ? '⏳ Đang kiểm tra...' : '🩺 Kiểm tra liên kết Bot'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleFetchZaloChats}
              disabled={fetchingZaloChats}
            >
              {fetchingZaloChats ? '⏳ Đang dò...' : '🔍 Dò Chat ID mới nhắn Bot'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleTestZalo}
              disabled={testingZalo}
            >
              {testingZalo ? '⏳ Đang gửi thử...' : '📨 Gửi thử tin nhắn Zalo'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleRegisterZaloWebhook}
              disabled={webhookBusy}
              title="Đăng ký Webhook để Bot tự trả lời Chat ID khi người dùng nhắn /id"
            >
              {webhookBusy ? '⏳ Đang xử lý...' : '🔗 Bật Webhook (/id tự động)'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleDeleteZaloWebhook}
              disabled={webhookBusy}
              title="Tắt Webhook để dùng chế độ dò getUpdates thủ công"
            >
              🔌 Tắt Webhook
            </button>
          </div>

          {zaloChats.length > 0 && (
            <div style={{ marginTop: '0.75rem', padding: '10px 12px', borderRadius: '8px', background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}>
              <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: '6px' }}>
                💬 Các Chat ID gần đây đã tương tác với Bot (bấm để chọn hoặc chép gắn cho Chi bộ trong Danh mục):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {zaloChats.map((c) => (
                  <button
                    key={c.chatId}
                    type="button"
                    className="btn btn-sm btn-secondary"
                    style={{
                      fontSize: '11px',
                      padding: '5px 9px',
                      whiteSpace: 'normal',
                      height: 'auto',
                      maxWidth: '100%',
                      textAlign: 'left',
                      lineHeight: 1.4,
                      wordBreak: 'break-word',
                    }}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, ALERT_ZALO_CHAT_ID: c.chatId }));
                      navigator.clipboard?.writeText(c.chatId);
                      onAlert?.({ type: 'success', message: `Đã chọn & sao chép Chat ID của "${c.displayName}": ${c.chatId}` });
                    }}
                    title={`Nhấn để gắn mặc định & sao chép (${c.lastText || 'Không có tin nhắn'})`}
                  >
                    👤 {c.displayName}: <code style={{ wordBreak: 'break-all' }}>{c.chatId}</code>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: '0.65rem', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
            💡 <strong>Cách liên kết tự động theo Số điện thoại:</strong> Bật Webhook ở trên → Thành viên, Bí thư Chi bộ hoặc Quần chúng mở Zalo nhắn chính <strong>Số điện thoại</strong> (VD: <code>0901234567</code>) cho Bot → Hệ thống tự khớp SĐT trong danh sách Thành viên / Chi bộ / Quần chúng và tự động gửi thông báo trạng thái &amp; nhắc hạn về Zalo đó.
          </div>

          {(zaloLinked.members.length > 0 || zaloLinked.chiBos.length > 0 || zaloLinked.applicants.length > 0) && (
            <div style={{ marginTop: '0.75rem', padding: '10px 12px', borderRadius: '8px', background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)', fontSize: 'var(--text-xs)' }}>
              <div style={{ fontWeight: 600, marginBottom: '6px' }}>
                🟢 Đã liên kết nhận tin Zalo theo SĐT: Thành viên ({zaloLinked.members.length}) · Chi bộ ({zaloLinked.chiBos.length}) · Quần chúng ({zaloLinked.applicants.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {zaloLinked.members.map((m) => (
                  <span
                    key={`zm-${m.id}`}
                    className="status-badge status-da_nhan_phan_hoi"
                    style={{ whiteSpace: 'normal', maxWidth: '100%', lineHeight: 1.35, wordBreak: 'break-word' }}
                  >
                    👤 {m.hoTen}{m.soDienThoai ? ` (${m.soDienThoai})` : ''}
                  </span>
                ))}
                {zaloLinked.chiBos.map((c) => (
                  <span
                    key={`zc-${c.id}`}
                    className="status-badge status-da_gui"
                    style={{ whiteSpace: 'normal', maxWidth: '100%', lineHeight: 1.35, wordBreak: 'break-word' }}
                  >
                    🏛️ {c.ten}
                  </span>
                ))}
                {zaloLinked.applicants.slice(0, 12).map((a) => (
                  <span
                    key={`za-${a.id}`}
                    className="status-badge status-dang_xu_ly"
                    style={{ whiteSpace: 'normal', maxWidth: '100%', lineHeight: 1.35, wordBreak: 'break-word' }}
                  >
                    📝 {a.hoTen}{a.soDienThoai ? ` (${a.soDienThoai})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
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

      {/* Persistent Notification Delivery Log */}
      <div
        style={{
          marginTop: '1.25rem',
          padding: '1rem',
          borderRadius: '10px',
          background: 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '0.75rem',
          }}
        >
          <div>
            <h4 style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 700 }}>
              📜 Nhật ký gửi tin (Email / Zalo Bot / Telegram)
            </h4>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              Theo dõi lịch sử gửi thông báo &amp; nhắc hạn tự động; cho phép gửi lại ngay các tin bị lỗi.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => loadLogs(logChannelFilter, logStatusFilter)}
            disabled={logsLoading}
          >
            {logsLoading ? '⏳ Đang tải...' : '🔄 Làm mới nhật ký'}
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '0.75rem' }}>
          {[
            { value: 'all', label: 'Tất cả kênh' },
            { value: 'zalo', label: '💬 Zalo' },
            { value: 'email', label: '📧 Email' },
            { value: 'telegram', label: '✈️ Telegram' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn btn-sm ${logChannelFilter === opt.value ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setLogChannelFilter(opt.value)}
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
              className={`btn btn-sm ${logStatusFilter === opt.value ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setLogStatusFilter(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {logsLoading ? (
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', padding: '0.75rem 0' }}>
            ⏳ Đang tải nhật ký gửi tin...
          </div>
        ) : logs.length === 0 ? (
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', padding: '0.75rem 0' }}>
            Chưa có bản ghi nhật ký gửi tin nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
            {logs.map((item) => {
              const isOk = item.status === 'success';
              const channelLabel =
                item.channel === 'zalo' ? '💬 Zalo' : item.channel === 'email' ? '📧 Email' : '✈️ Telegram';
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '9px 11px',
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
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '4px' }}>
                      <span className="status-badge status-da_gui">{channelLabel}</span>
                      <span className={`status-badge ${isOk ? 'status-da_nhan_phan_hoi' : 'status-tu_choi'}`}>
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
                        maxHeight: '56px',
                        overflow: 'hidden',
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
                  {!isOk && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      disabled={retryingLogId === item.id}
                      onClick={() => handleRetryLog(item)}
                      style={{ flexShrink: 0 }}
                    >
                      {retryingLogId === item.id ? '⏳ Đang gửi...' : '↻ Gửi lại'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
