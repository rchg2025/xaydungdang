'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchAlertConfigAPI,
  saveAlertConfigAPI,
  testZaloAlertAPI,
  checkZaloStatusAPI,
  fetchZaloRecentChatsAPI,
  registerZaloWebhookAPI,
  deleteZaloWebhookAPI,
} from '../lib/apiClient';
import SmartCombobox from './SmartCombobox';

export default function ZaloBotTab({ onAlert, onNavigateTab }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingZalo, setTestingZalo] = useState(false);
  const [checkingZalo, setCheckingZalo] = useState(false);
  const [fetchingZaloChats, setFetchingZaloChats] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [zaloStatus, setZaloStatus] = useState(null);
  const [zaloChats, setZaloChats] = useState([]);
  const [zaloLinked, setZaloLinked] = useState({ members: [], chiBos: [], applicants: [] });
  const [form, setForm] = useState({
    ALERT_ZALO_ENABLED: 'false',
    ALERT_ZALO_NOTIFY_REALTIME: 'true',
    ALERT_ZALO_BOT_TOKEN: '',
    ALERT_ZALO_CHAT_ID: '',
    HAS_ZALO_TOKEN: false,
  });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAlertConfigAPI();
      if (res?.settings) {
        setForm((prev) => ({
          ...prev,
          ALERT_ZALO_ENABLED: res.settings.ALERT_ZALO_ENABLED || 'false',
          ALERT_ZALO_NOTIFY_REALTIME: res.settings.ALERT_ZALO_NOTIFY_REALTIME || 'true',
          ALERT_ZALO_BOT_TOKEN: res.settings.ALERT_ZALO_BOT_TOKEN || '',
          ALERT_ZALO_CHAT_ID: res.settings.ALERT_ZALO_CHAT_ID || '',
          HAS_ZALO_TOKEN: Boolean(res.settings.HAS_ZALO_TOKEN),
        }));
      }
      if (Array.isArray(res?.zaloRecentChats)) setZaloChats(res.zaloRecentChats);
      setZaloLinked({
        members: Array.isArray(res?.zaloLinkedMembers) ? res.zaloLinkedMembers : [],
        chiBos: Array.isArray(res?.zaloLinkedChiBos) ? res.zaloLinkedChiBos : [],
        applicants: Array.isArray(res?.zaloLinkedApplicants) ? res.zaloLinkedApplicants : [],
      });
      if (res?.zaloStatus) setZaloStatus(res.zaloStatus);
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
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình BOT Zalo!' });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleCheckZaloStatus = async () => {
    setCheckingZalo(true);
    try {
      const res = await checkZaloStatusAPI({ ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN });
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
      const res = await fetchZaloRecentChatsAPI({ ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN });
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

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://xaydungdang.phuongchanhhung.vn';

  const handleRegisterZaloWebhook = async () => {
    setWebhookBusy(true);
    try {
      const res = await registerZaloWebhookAPI({ ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN, origin });
      setZaloStatus((prev) => ({ ...(prev || {}), connected: true, webhookUrl: res.webhookUrl || '' }));
      onAlert?.({ type: 'success', message: res.message || 'Đã bật Webhook Zalo Bot thành công!' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setWebhookBusy(false);
    }
  };

  const handleDeleteZaloWebhook = async () => {
    setWebhookBusy(true);
    try {
      const res = await deleteZaloWebhookAPI({ ALERT_ZALO_BOT_TOKEN: form.ALERT_ZALO_BOT_TOKEN });
      setZaloStatus((prev) => ({ ...(prev || {}), webhookUrl: '' }));
      onAlert?.({ type: 'success', message: res.message || 'Đã tắt Webhook Zalo Bot.' });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setWebhookBusy(false);
    }
  };

  if (loading) {
    return <div className="danhmuc-panel">⏳ Đang tải cấu hình BOT Zalo...</div>;
  }

  return (
    <div className="danhmuc-panel">
      <div className="danhmuc-panel-header">
        <div>
          <h3 className="danhmuc-panel-title">💬 BOT Zalo 2 chiều &amp; Liên kết Số điện thoại</h3>
          <p className="danhmuc-panel-desc">
            Gửi thông báo trạng thái thời gian thực cho Chi bộ/Quần chúng và nhận lệnh tra cứu trực tiếp qua Zalo (`/tracuu`, `/quahan`, `/thongke`).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('alerts')}>
            🔔 Lịch Nhắc hạn
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('notification-logs')}>
            📜 Nhật ký Gửi tin
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab?.('users')}>
            👤 Thành viên (SĐT)
          </button>
        </div>
      </div>

      <form onSubmit={handleSave}>
        <div className="danhmuc-add-card" style={{ marginBottom: '1rem', minWidth: 0, maxWidth: '100%' }}>
          <div className="danhmuc-add-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px', minWidth: 0 }}>
            <span style={{ flex: '1 1 220px', minWidth: 0, lineHeight: 1.4 }}>
              🤖 Trạng thái Kết nối Zalo Bot Platform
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
              <label>Thông báo trạng thái thời gian thực (đổi bước, QR mới, duyệt hồ sơ)</label>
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
              <label>Zalo Bot Token {form.HAS_ZALO_TOKEN ? '(đã lưu — giữ nguyên nếu không đổi)' : ''}</label>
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

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleCheckZaloStatus} disabled={checkingZalo}>
              {checkingZalo ? '⏳ Đang kiểm tra...' : '🩺 Kiểm tra liên kết Bot'}
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleFetchZaloChats} disabled={fetchingZaloChats}>
              {fetchingZaloChats ? '⏳ Đang dò...' : '🔍 Dò Chat ID mới nhắn Bot'}
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleTestZalo} disabled={testingZalo}>
              {testingZalo ? '⏳ Đang gửi...' : '📨 Gửi thử tin nhắn Zalo'}
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleRegisterZaloWebhook} disabled={webhookBusy}>
              {webhookBusy ? '⏳ Đang xử lý...' : '🔗 Bật Webhook (/id, /tracuu tự động)'}
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleDeleteZaloWebhook} disabled={webhookBusy}>
              🔌 Tắt Webhook
            </button>
          </div>

          {zaloChats.length > 0 && (
            <div style={{ marginTop: '0.75rem', padding: '10px 12px', borderRadius: '8px', background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}>
              <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: '6px' }}>
                💬 Các Chat ID gần đây đã tương tác với Bot (bấm để gắn mặc định &amp; chép):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {zaloChats.map((c) => (
                  <button
                    key={c.chatId}
                    type="button"
                    className="btn btn-sm btn-secondary"
                    style={{ fontSize: '11px', padding: '5px 9px', whiteSpace: 'normal', height: 'auto', maxWidth: '100%', textAlign: 'left', lineHeight: 1.4, wordBreak: 'break-word' }}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, ALERT_ZALO_CHAT_ID: c.chatId }));
                      navigator.clipboard?.writeText(c.chatId);
                      onAlert?.({ type: 'success', message: `Đã chọn & sao chép Chat ID của "${c.displayName}": ${c.chatId}` });
                    }}
                  >
                    👤 {c.displayName}: <code style={{ wordBreak: 'break-all' }}>{c.chatId}</code>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(zaloLinked.members.length > 0 || zaloLinked.chiBos.length > 0 || zaloLinked.applicants.length > 0) && (
            <div style={{ marginTop: '0.75rem', padding: '10px 12px', borderRadius: '8px', background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)', fontSize: 'var(--text-xs)' }}>
              <div style={{ fontWeight: 600, marginBottom: '6px' }}>
                🟢 Đã liên kết nhận tin Zalo theo SĐT: Thành viên ({zaloLinked.members.length}) · Chi bộ ({zaloLinked.chiBos.length}) · Quần chúng ({zaloLinked.applicants.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {zaloLinked.members.map((m) => (
                  <span key={`zm-${m.id}`} className="status-badge status-da_nhan_phan_hoi" style={{ whiteSpace: 'normal', maxWidth: '100%', wordBreak: 'break-word' }}>
                    👤 {m.hoTen}{m.soDienThoai ? ` (${m.soDienThoai})` : ''}
                  </span>
                ))}
                {zaloLinked.chiBos.map((c) => (
                  <span key={`zc-${c.id}`} className="status-badge status-da_gui" style={{ whiteSpace: 'normal', maxWidth: '100%', wordBreak: 'break-word' }}>
                    🏛️ {c.ten}
                  </span>
                ))}
                {zaloLinked.applicants.slice(0, 15).map((a) => (
                  <span key={`za-${a.id}`} className="status-badge status-dang_xu_ly" style={{ whiteSpace: 'normal', maxWidth: '100%', wordBreak: 'break-word' }}>
                    📝 {a.hoTen}{a.soDienThoai ? ` (${a.soDienThoai})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.85rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '⏳ Đang lưu...' : '💾 Lưu cấu hình BOT Zalo'}
            </button>
          </div>
        </div>
      </form>

      <div className="danhmuc-info-note" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
        <div style={{ fontWeight: 700 }}>⚡ Hướng dẫn sử dụng Lệnh BOT Zalo 2 chiều &amp; Liên kết SĐT:</div>
        <div>1. <strong>Liên kết tự động theo SĐT:</strong> Thành viên, Bí thư Chi bộ hoặc Quần chúng mở Zalo nhắn chính SĐT của mình (VD: <code>0901234567</code>) cho Bot → Bot tự khớp hồ sơ và lưu quyền truy vấn.</div>
        <div>2. <code>/tracuu [Tên hoặc CCCD]</code>: Quần chúng xem tiến độ của bản thân; Thành viên Chi bộ xem hồ sơ Chi bộ mình; Admin/BTV tra cứu toàn Đảng bộ.</div>
        <div>3. <code>/quahan</code>: Liệt kê nhanh hồ sơ vượt SLA, sắp hết hạn Nhận thức Đảng hoặc sắp đến hạn Dự bị 12 tháng thuộc phạm vi được phép xem.</div>
        <div>4. <code>/thongke</code>: Xem số liệu tổng hợp nhanh trong phạm vi Chi bộ hoặc toàn Đảng bộ.</div>
      </div>
    </div>
  );
}
