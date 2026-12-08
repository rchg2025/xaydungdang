'use client';

import { useState, useEffect } from 'react';
import {
  fetchEmailTemplates,
  saveEmailTemplate,
  resetEmailTemplate,
  saveSystemConfig,
  getActorHeaders,
} from '../lib/apiClient';
import {
  TEMPLATE_TYPES,
  TEMPLATE_LABELS,
  TEMPLATE_VARIABLES,
  processTemplateData,
} from '../lib/emailTemplateStore';
import { formatEmailBodyLinesToHtml } from '../lib/emailHtmlTemplate';
import { testEmailConnection } from '../lib/emailService';
import HistoryModal from './HistoryModal';

// =============================================
// Email Template Tab Component (Admin only)
// =============================================
export default function EmailTemplateTab({ onAlert, currentUser }) {
  const [showHistory, setShowHistory] = useState(false);
  const [activeType, setActiveType] = useState(TEMPLATE_TYPES.HOAN_THANH);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);
  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [showGmailGuide, setShowGmailGuide] = useState(false);
  
  // ---- Config state ----
  const [configData, setConfigData] = useState({
    GMAIL_USER: '',
    GMAIL_APP_PASSWORD: '',
    GMAIL_DISPLAY_NAME: '',
  });
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // ---- Load config ----
  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const res = await fetch('/api/db/config', { headers: getActorHeaders() });
      if (!res.ok) throw new Error('Không thể tải cấu hình');
      const data = await res.json();
      
      const newConfig = { ...configData };
      data.forEach(item => {
        if (newConfig[item.key] !== undefined) {
          newConfig[item.key] = item.value;
        }
      });
      setConfigData(newConfig);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingConfig(false);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await saveSystemConfig(configData);
      onAlert({ type: 'success', message: 'Lưu cấu hình Gmail thành công!' });
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setSavingConfig(false);
    }
  };

  // ---- Load template ----
  useEffect(() => {
    (async () => {
      try {
        const templates = await fetchEmailTemplates();
        const tpl = templates[activeType];
        if (tpl) {
          setSubject(tpl.subject);
          setBody(tpl.body);
        }
        setHasChanges(false);
      } catch (err) { console.error(err); }
    })();
  }, [activeType]);

  // ---- Save template ----
  const handleSave = async () => {
    try {
      await saveEmailTemplate(activeType, subject, body);
      setHasChanges(false);
      setSaveStatus({ type: 'success', message: '✅ Đã lưu thành công!' });
      setTimeout(() => setSaveStatus(null), 3000);
      onAlert({ type: 'success', message: 'Đã lưu template email!' });
    } catch (err) {
      setSaveStatus({ type: 'error', message: `❌ Lỗi: ${err.message}` });
      setTimeout(() => setSaveStatus(null), 3000);
      onAlert({ type: 'error', message: err.message });
    }
  };

  // ---- Reset template ----
  const handleReset = async () => {
    try {
      const tpl = await resetEmailTemplate(activeType);
      setSubject(tpl.subject);
      setBody(tpl.body);
      setHasChanges(false);
      onAlert({ type: 'success', message: 'Đã khôi phục template mặc định!' });
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  // ---- Test send ----
  const handleTest = async () => {
    if (!testEmail.trim()) {
      onAlert({ type: 'error', message: 'Nhập email test!' });
      return;
    }
    setTesting(true);
    try {
      await testEmailConnection(testEmail.trim());
      onAlert({ type: 'success', message: `✅ Gửi email test thành công đến ${testEmail}! Kiểm tra hộp thư.` });
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
    setTesting(false);
  };

  // ---- Preview data ----
  const previewData = processTemplateData({ subject, body }, {
    hoTen: 'Nguyễn Văn An',
    cccd: '079201001234',
    chiBo: 'Chi bộ Trường THPT Nguyễn Trãi',
    buocHienTai: '5',
    tongBuoc: '10',
    nguoiGui: 'Quản trị viên',
  });

  // ---- Insert variable ----
  const insertVar = (varKey) => {
    setBody((prev) => prev + varKey);
    setHasChanges(true);
  };

  return (
    <div className="danhmuc-container">

      {/* ====== GMAIL CONFIG INFO ====== */}
      <div className="danhmuc-panel" style={{ marginBottom: '1.5rem' }}>
        <div className="danhmuc-panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
          <div>
            <h3 className="danhmuc-panel-title">⚙️ Cấu hình Gmail</h3>
            <p className="danhmuc-panel-desc">
              Hệ thống gửi email trực tiếp qua Gmail. Cấu hình tại biến môi trường của server.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowHistory(true)}
            title="Xem lịch sử thay đổi cấu hình Email & mẫu email"
          >
            🕒 Lịch sử
          </button>
        </div>

        {/* Status indicator */}
        <div className="gmail-status-row">
          <div className="gmail-status-item">
            <span className="gmail-status-icon">📧</span>
            <div>
              <div className="gmail-status-label">Giao thức</div>
              <div className="gmail-status-value">Gmail SMTP (Nodemailer)</div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">🔒</span>
            <div>
              <div className="gmail-status-label">Bảo mật</div>
              <div className="gmail-status-value">App Password (không lộ MK chính)</div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">📨</span>
            <div>
              <div className="gmail-status-label">Giới hạn</div>
              <div className="gmail-status-value">500 email/ngày (miễn phí)</div>
            </div>
          </div>
        </div>

        {/* Config Form */}
        <form onSubmit={handleSaveConfig} style={{ marginTop: '1.5rem', background: 'var(--bg-subtle)', padding: '1.25rem', borderRadius: '8px' }}>
          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Email gửi đi (GMAIL_USER)</label>
            <input 
              type="email" 
              className="form-input" 
              placeholder="VD: system.admin@gmail.com"
              value={configData.GMAIL_USER}
              onChange={(e) => setConfigData({ ...configData, GMAIL_USER: e.target.value })}
            />
          </div>
          
          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Mật khẩu ứng dụng (GMAIL_APP_PASSWORD)</label>
            <input 
              type="password" 
              className="form-input" 
              placeholder="16 ký tự, viết liền không khoảng cách"
              value={configData.GMAIL_APP_PASSWORD}
              onChange={(e) => setConfigData({ ...configData, GMAIL_APP_PASSWORD: e.target.value })}
            />
          </div>

          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Tên hiển thị khi gửi (GMAIL_DISPLAY_NAME)</label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="VD: Hệ Thống Tiếp Nhận Và Xử Lý Hồ Sơ Kết Nạp Đảng"
              value={configData.GMAIL_DISPLAY_NAME}
              onChange={(e) => setConfigData({ ...configData, GMAIL_DISPLAY_NAME: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="submit" className="btn btn-primary" disabled={savingConfig || loadingConfig}>
              {savingConfig ? '⏳ Đang lưu...' : '💾 Lưu cấu hình Gmail'}
            </button>
          </div>
        </form>

        {/* Guide toggle */}
        <button
          className="btn btn-secondary"
          onClick={() => setShowGmailGuide(!showGmailGuide)}
          style={{ marginTop: '1rem' }}
        >
          {showGmailGuide ? '🔼 Ẩn hướng dẫn' : '📖 Hướng dẫn cài đặt Gmail'}
        </button>

        {showGmailGuide && (
          <div className="gmail-guide">
            <div className="gmail-guide-title">📋 Cách lấy Gmail App Password</div>
            <ol className="gmail-guide-steps">
              <li>
                Truy cập <a href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">myaccount.google.com/security</a>
              </li>
              <li>Bật <strong>Xác minh 2 bước</strong> (nếu chưa bật)</li>
              <li>Tìm mục <strong>&ldquo;Mật khẩu ứng dụng&rdquo;</strong> → Tạo mới</li>
              <li>Chọn ứng dụng: <em>Mail</em>, thiết bị: <em>Other</em> → đặt tên → <strong>Tạo</strong></li>
              <li>Sao chép mật khẩu 16 ký tự được tạo</li>
            </ol>
            <div className="gmail-guide-title" style={{ marginTop: '1rem' }}>🖥️ Cài đặt biến môi trường</div>
            <div className="gmail-guide-env">
              <div className="gmail-env-row">
                <span className="gmail-env-key">GMAIL_USER</span>
                <span className="gmail-env-val">your-email@gmail.com</span>
              </div>
              <div className="gmail-env-row">
                <span className="gmail-env-key">GMAIL_APP_PASSWORD</span>
                <span className="gmail-env-val">xxxx xxxx xxxx xxxx</span>
              </div>
            </div>
            <div className="danhmuc-info-note" style={{ marginTop: '0.75rem' }}>
              <span>💡</span>
              <span>
                <strong>Local:</strong> Thêm vào file <code>.env.local</code> trong thư mục dự án. &nbsp;
                <strong>Vercel:</strong> Vào Settings → Environment Variables → thêm 2 biến trên.
              </span>
            </div>
          </div>
        )}

        {/* Test connection */}
        <div className="gmail-test-row">
          <input
            type="email"
            className="form-input"
            style={{ flex: 1, maxWidth: '300px' }}
            placeholder="Nhập email để test..."
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
          />
          <button
            className="btn btn-primary"
            onClick={handleTest}
            disabled={testing}
            id="btn-test-email"
          >
            {testing ? '⏳ Đang gửi...' : '📤 Gửi email test'}
          </button>
        </div>
      </div>

      {/* ====== TEMPLATE EDITOR ====== */}
      <div className="danhmuc-panel">
        <div className="danhmuc-panel-header">
          <h3 className="danhmuc-panel-title">📝 Soạn Template Email</h3>
          <p className="danhmuc-panel-desc">
            Soạn nội dung mẫu cho từng loại thông báo. Dùng biến để tự động điền thông tin quần chúng.
          </p>
        </div>

        {/* Template type tabs */}
        <div className="email-type-tabs">
          {Object.entries(TEMPLATE_TYPES).map(([, type]) => (
            <button
              key={type}
              className={`email-type-btn ${activeType === type ? 'active' : ''}`}
              onClick={() => setActiveType(type)}
            >
              {TEMPLATE_LABELS[type]}
            </button>
          ))}
        </div>

        {/* Variables chips */}
        <div className="email-vars">
          <span className="email-vars-label">Biến có sẵn:</span>
          {TEMPLATE_VARIABLES.map((v) => (
            <button
              key={v.key}
              className="email-var-chip"
              onClick={() => insertVar(v.key)}
              title={`Chèn ${v.label}`}
            >
              {v.key}
            </button>
          ))}
        </div>

        {/* Subject */}
        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Tiêu đề email</label>
          <input
            type="text"
            className="form-input"
            value={subject}
            onChange={(e) => { setSubject(e.target.value); setHasChanges(true); }}
            placeholder="Tiêu đề email..."
          />
        </div>

        {/* Body */}
        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Nội dung email</label>
          <textarea
            className="form-input email-body-editor"
            value={body}
            onChange={(e) => { setBody(e.target.value); setHasChanges(true); }}
            placeholder="Nội dung email..."
            rows={10}
          />
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn btn-primary" onClick={handleSave} disabled={!hasChanges}>
            💾 Lưu template
          </button>
          <button className="btn btn-secondary" onClick={() => setShowPreview(!showPreview)}>
            {showPreview ? '🔼 Ẩn preview' : '👁️ Xem trước'}
          </button>
          <button className="btn btn-secondary" onClick={handleReset}>
            ↻ Khôi phục mặc định
          </button>
          {saveStatus && (
            <span style={{ 
              color: saveStatus.type === 'error' ? 'var(--color-danger)' : 'var(--color-success)', 
              fontWeight: '600', 
              marginLeft: '8px',
              animation: 'fadeIn 0.3s ease-in'
            }}>
              {saveStatus.message}
            </span>
          )}
        </div>

        {/* Preview */}
        {showPreview && (
          <div className="email-preview">
            <div className="email-preview-header">
              <span>📧 Xem trước theo mẫu chung hệ thống</span>
              <span className="email-preview-badge">HTML chuẩn</span>
            </div>
            <div className="email-preview-subject">
              <strong>Tiêu đề:</strong> {previewData.subject}
            </div>
            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                overflow: 'hidden',
                background: '#ffffff',
                color: '#333333',
              }}
            >
              <div
                style={{
                  background: '#b71c1c',
                  color: '#ffffff',
                  textAlign: 'center',
                  padding: '14px 16px',
                  borderBottom: '3px solid #ffca28',
                  fontWeight: 700,
                  fontSize: '14px',
                  letterSpacing: '0.4px',
                }}
              >
                ĐẢNG BỘ PHƯỜNG CHÁNH HƯNG, TP.HCM
                <div style={{ fontSize: '11px', color: '#fde68a', fontWeight: 500, marginTop: '2px' }}>
                  Ban Xây dựng Đảng — Hệ thống Theo dõi Hồ sơ Kết nạp Đảng
                </div>
              </div>
              <div
                className="email-preview-body"
                style={{ padding: '18px 20px', fontSize: '13.5px', lineHeight: 1.6, background: '#ffffff', color: '#333333' }}
                dangerouslySetInnerHTML={{ __html: formatEmailBodyLinesToHtml(previewData.body) }}
              />
            </div>
          </div>
        )}
      </div>

      <HistoryModal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title="🕒 Lịch sử thay đổi — Cấu hình & Mẫu Email"
        subtitle="Lịch sử cập nhật SMTP Gmail và các mẫu thông báo email"
        modules="email_template,config"
        currentUser={currentUser}
      />
    </div>
  );
}
