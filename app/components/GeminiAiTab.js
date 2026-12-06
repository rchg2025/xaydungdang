'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchGeminiAiConfig,
  saveGeminiAiConfig,
  testGeminiAiConfig,
} from '../lib/apiClient';
import SmartCombobox from './SmartCombobox';
import HistoryModal from './HistoryModal';
import AiKnowledgePanel from './AiKnowledgePanel';

export default function GeminiAiTab({ onAlert, currentUser }) {
  const [subTab, setSubTab] = useState('config'); // 'config' | 'knowledge'
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [testDiag, setTestDiag] = useState(null);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [maskedKey, setMaskedKey] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [keySource, setKeySource] = useState('none');
  const [models, setModels] = useState([]);
  const [usage, setUsage] = useState({ todayCount: 0, dailyLimit: 150 });

  const [form, setForm] = useState({
    GEMINI_ENABLED: 'false',
    GEMINI_DEFAULT_MODEL: 'gemini-4-hydrogen',
    GEMINI_FAST_MODEL: 'gemini-3.5-flash-lite',
    AI_SMART_FILTER_ENABLED: 'true',
    AI_INSIGHTS_ENABLED: 'true',
    AI_CHAT_ENABLED: 'true',
    AI_MASK_PII: 'true',
    AI_AUTO_FALLBACK: 'true',
    AI_DAILY_LIMIT: '150',
  });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchGeminiAiConfig();
      setForm({
        GEMINI_ENABLED: data.GEMINI_ENABLED || 'false',
        GEMINI_DEFAULT_MODEL: data.GEMINI_DEFAULT_MODEL || 'gemini-4-hydrogen',
        GEMINI_FAST_MODEL: data.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite',
        AI_SMART_FILTER_ENABLED: data.AI_SMART_FILTER_ENABLED || 'true',
        AI_INSIGHTS_ENABLED: data.AI_INSIGHTS_ENABLED || 'true',
        AI_CHAT_ENABLED: data.AI_CHAT_ENABLED || 'true',
        AI_MASK_PII: data.AI_MASK_PII || 'true',
        AI_AUTO_FALLBACK: data.AI_AUTO_FALLBACK || 'true',
        AI_DAILY_LIMIT: data.AI_DAILY_LIMIT || '150',
      });
      setMaskedKey(data.GEMINI_API_KEY_MASKED || '');
      setHasApiKey(Boolean(data.hasApiKey));
      setKeySource(data.keySource || 'none');
      setModels(Array.isArray(data.models) ? data.models : []);
      if (data.usage) setUsage(data.usage);
      setApiKeyInput('');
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
      await saveGeminiAiConfig({
        ...form,
        GEMINI_API_KEY: apiKeyInput.trim(),
      });
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình Trợ lý Gemini AI!' });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    try {
      await saveGeminiAiConfig({
        ...form,
        GEMINI_ENABLED: 'false',
        clearApiKey: true,
      });
      onAlert?.({ type: 'success', message: 'Đã xóa Gemini API Key đã lưu trong hệ thống.' });
      await loadConfig();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestDiag(null);
    try {
      const res = await testGeminiAiConfig({
        GEMINI_API_KEY: apiKeyInput.trim(),
        model: form.GEMINI_FAST_MODEL,
        autoFallback: form.AI_AUTO_FALLBACK === 'true',
      });
      setTestDiag({
        ok: true,
        message: res.message,
        winningModel: res.winningModel,
        fallbackUsed: res.fallbackUsed,
        attempts: res.attempts || [],
      });
      onAlert?.({ type: 'success', message: res.message || 'Kết nối Gemini API thành công!' });
    } catch (err) {
      setTestDiag({
        ok: false,
        message: err.message,
        errorCode: err.errorCode || '',
        attempts: err.attempts || [],
      });
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="danhmuc-container">
        <div className="danhmuc-panel" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--color-text-muted)' }}>
          ⏳ Đang tải cấu hình Trợ lý Gemini AI...
        </div>
      </div>
    );
  }

  const isEnabled = form.GEMINI_ENABLED === 'true';
  const modelOptions = models.map((m) => ({ value: m.id, label: m.label }));

  return (
    <div className="danhmuc-container">
      <div className="danhmuc-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🤖 Cấu hình Trợ lý Gemini AI</span>
            </h3>
            <p className="panel-desc" style={{ marginTop: '4px', marginBottom: 0 }}>
              Tích hợp Google Gemini AI để lọc hồ sơ bằng ngôn ngữ tự nhiên tiếng Việt và phân tích điểm nghẽn tiến độ, cảnh báo sắp hết hạn nhận thức Đảng.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setShowHistory(true)}
              title="Xem lịch sử sử dụng & cấu hình Gemini AI"
            >
              🕒 Lịch sử
            </button>
            <span
              className={`badge ${isEnabled && hasApiKey ? 'status-da_nhan_phan_hoi' : 'status-chua_bat_dau'}`}
              style={{ fontSize: 'var(--text-xs)', padding: '5px 12px' }}
            >
              {isEnabled && hasApiKey ? '🟢 Đang kích hoạt' : isEnabled ? '🟡 Thiếu API Key' : '⚪ Đang tắt'}
            </span>
          </div>
        </div>

        {/* Sub-tab Switcher */}
        <div className="dashboard-segmented" style={{ marginBottom: '1.1rem' }}>
          <button
            type="button"
            className={`dashboard-seg-btn ${subTab === 'config' ? 'active' : ''}`}
            onClick={() => setSubTab('config')}
          >
            ⚙️ Cấu hình &amp; Model
          </button>
          <button
            type="button"
            className={`dashboard-seg-btn ${subTab === 'knowledge' ? 'active' : ''}`}
            onClick={() => setSubTab('knowledge')}
          >
            📚 Kho văn bản Quy định (RAG)
          </button>
        </div>

        {subTab === 'knowledge' ? (
          <AiKnowledgePanel onAlert={onAlert} />
        ) : (
          <>

        {/* Status Bar */}
        <div className="gmail-status-row" style={{ marginBottom: '1.25rem' }}>
          <div className="gmail-status-item">
            <span className="gmail-status-label">Trạng thái API Key</span>
            <span className="gmail-status-val" style={{ color: hasApiKey ? '#16a34a' : '#d97706' }}>
              {hasApiKey
                ? keySource === 'db'
                  ? `✅ Đã cấu hình (${maskedKey})`
                  : '✅ Dùng từ biến môi trường (.env)'
                : '⚠️ Chưa có API Key'}
            </span>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-label">Lượt gọi AI hôm nay</span>
            <span className="gmail-status-val">
              {usage.todayCount} / {usage.dailyLimit === 0 ? 'Không giới hạn' : `${usage.dailyLimit} lượt`}
            </span>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-label">Bảo vệ dữ liệu (PII & Cloud Retention)</span>
            <span className="gmail-status-val">
              {form.AI_MASK_PII === 'true'
                ? '🛡️ Ẩn danh CCCD/Tên + store=false'
                : '🔒 Chỉ store=false (không ẩn tên)'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="danhmuc-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label>Trạng thái Trợ lý Gemini AI</label>
              <SmartCombobox
                allowCustom={false}
                options={[
                  { value: 'true', label: '🟢 Bật — Cho phép cán bộ dùng AI' },
                  { value: 'false', label: '⚪ Tắt — Tạm ngưng tính năng AI' },
                ]}
                value={form.GEMINI_ENABLED}
                onChange={(val) => setForm((f) => ({ ...f, GEMINI_ENABLED: val || 'false' }))}
              />
            </div>

            <div className="form-group">
              <label>Giới hạn lượt gọi AI / ngày (0 = không giới hạn)</label>
              <input
                type="number"
                min={0}
                max={10000}
                className="form-input"
                value={form.AI_DAILY_LIMIT}
                onChange={(e) => setForm((f) => ({ ...f, AI_DAILY_LIMIT: e.target.value }))}
              />
            </div>
          </div>

          <div className="form-group">
            <label>
              Gemini API Key (Google AI Studio){' '}
              {hasApiKey && (
                <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
                  — Hiện đang dùng: <code>{maskedKey}</code> (để trống nếu giữ nguyên)
                </span>
              )}
            </label>
            <div className="pwd-input-wrap" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                type={showKey ? 'text' : 'password'}
                className="form-input"
                placeholder={hasApiKey ? 'Nhập API Key mới để thay thế (hoặc để trống)...' : 'AIzaSy...'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                autoComplete="off"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? '🙈 Ẩn' : '👁️ Hiện'}
              </button>
              {keySource === 'db' && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={handleClearKey}
                  disabled={saving}
                  style={{ color: '#ef4444' }}
                >
                  🗑️ Xóa Key
                </button>
              )}
            </div>
          </div>

          <div className="danhmuc-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label>Model phân tích chuyên sâu (Radar điểm nghẽn)</label>
              <SmartCombobox
                allowCustom={false}
                options={modelOptions}
                value={form.GEMINI_DEFAULT_MODEL}
                onChange={(val) => setForm((f) => ({ ...f, GEMINI_DEFAULT_MODEL: val || 'gemini-4-hydrogen' }))}
              />
            </div>

            <div className="form-group">
              <label>Model phản hồi nhanh (Lọc ngôn ngữ tự nhiên)</label>
              <SmartCombobox
                allowCustom={false}
                options={modelOptions}
                value={form.GEMINI_FAST_MODEL}
                onChange={(val) => setForm((f) => ({ ...f, GEMINI_FAST_MODEL: val || 'gemini-3.5-flash-lite' }))}
              />
            </div>
          </div>

          {/* Module Toggles */}
          <div
            style={{
              marginTop: '0.5rem',
              marginBottom: '1rem',
              padding: '0.9rem 1rem',
              borderRadius: '10px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)', textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--color-text-secondary)' }}>
              Phạm vi & Quy tắc An toàn Dữ liệu
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_SMART_FILTER_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_SMART_FILTER_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Lọc thông minh AI:</strong> Cho phép nhập câu hỏi tiếng Việt trên thanh tìm kiếm để tự động thiết lập bộ lọc hồ sơ.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_INSIGHTS_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_INSIGHTS_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Radar Điểm nghẽn AI:</strong> Phân tích bước kẹt lâu, Chi bộ chậm tiến độ và hồ sơ sắp hết hạn trên trang Tổng quan.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_CHAT_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_CHAT_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Chatbox Hỏi với AI:</strong> Hiển thị hộp thoại trò chuyện dựa trên dữ liệu Database (tự động lọc theo đơn vị đối với tài khoản Thành viên).</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_DRAFTING_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_DRAFTING_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>AI Soạn Email &amp; Dự thảo Báo cáo:</strong> Gợi ý nội dung nhắc việc Chi bộ và lập dự thảo báo cáo định kỳ từ số liệu thật.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_OCR_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_OCR_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>AI OCR &amp; Tiền kiểm Đa phương thức:</strong> Quét ảnh/PDF Giấy chứng nhận/CCCD điền form và rà soát tính đầy đủ hồ sơ trước khi duyệt bước.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_RAG_ENABLED === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_RAG_ENABLED: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Kho tri thức Nghiệp vụ RAG:</strong> Chatbox tự động tra cứu và trích dẫn nguồn văn bản quy định phát triển Đảng đã nạp.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_AUTO_FALLBACK === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_AUTO_FALLBACK: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Tự động đổi Model dự phòng (Khuyên dùng):</strong> Khi model đang chọn gặp lỗi quá tải (429/503), không hỗ trợ hoặc trả về kết quả chưa hoàn chỉnh, hệ thống tự động chuyển lần lượt qua các model khác cho đến khi có câu trả lời hoàn chỉnh.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
              <input
                type="checkbox"
                checked={form.AI_MASK_PII === 'true'}
                onChange={(e) => setForm((f) => ({ ...f, AI_MASK_PII: e.target.checked ? 'true' : 'false' }))}
              />
              <span><strong>Ẩn danh PII nghiêm ngặt (Khuyên dùng):</strong> Không gửi Họ tên, số CCCD, SĐT hay email cá nhân ra Gemini; chỉ dùng mã tham chiếu nội bộ (<code>HS-xxx</code>) và gắn <code>store: false</code>.</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setShowGuide((v) => !v)}
            >
              {showGuide ? '▲ Ẩn hướng dẫn lấy Key' : '📖 Hướng dẫn lấy Gemini API Key'}
            </button>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleTest}
                disabled={testing || (!apiKeyInput.trim() && !hasApiKey)}
              >
                {testing ? '⏳ Đang kiểm tra...' : '🔌 Kiểm tra kết nối'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? '⏳ Đang lưu...' : '💾 Lưu cấu hình AI'}
              </button>
            </div>
          </div>
        </form>

        {testDiag && (
          <div
            style={{
              marginTop: '1.1rem',
              padding: '0.95rem 1.1rem',
              borderRadius: '10px',
              background: testDiag.ok ? 'rgba(22, 163, 74, 0.08)' : 'rgba(220, 38, 38, 0.08)',
              border: `1px solid ${testDiag.ok ? 'rgba(22, 163, 74, 0.35)' : 'rgba(220, 38, 38, 0.35)'}`,
              fontSize: 'var(--text-sm)',
              lineHeight: 1.55,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: '6px' }}>
              {testDiag.ok
                ? `✅ Kết nối thành công qua model: ${testDiag.winningModel}${testDiag.fallbackUsed ? ' (đã tự động chuyển model dự phòng)' : ''}`
                : '❌ Chẩn đoán kết nối Gemini API'}
            </div>
            <div>{testDiag.message}</div>
            {testDiag.errorCode === 'PROJECT_FREE_TIER_UNAVAILABLE' && (
              <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed rgba(220, 38, 38, 0.3)', fontSize: 'var(--text-xs)' }}>
                <strong>Gợi ý xử lý nhanh (theo quy định của Google AI Studio):</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: '1.2rem' }}>
                  <li>
                    <strong>Cách 1 (Miễn phí):</strong> Mở{' '}
                    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                      aistudio.google.com/apikey
                    </a>{' '}
                    → nhấn <strong>Create API key</strong> → chọn <strong>Create API key in new project</strong> (không chọn lại Project Google Cloud cũ bị hạn chế free tier).
                  </li>
                  <li>
                    <strong>Cách 2 (Giữ nguyên key hiện tại):</strong> Mở{' '}
                    <a href="https://aistudio.google.com/billing" target="_blank" rel="noreferrer">
                      aistudio.google.com/billing
                    </a>{' '}
                    và gắn tài khoản thanh toán (Cloud Billing) cho project đang liên kết với API Key này.
                  </li>
                </ul>
              </div>
            )}
            {Array.isArray(testDiag.attempts) && testDiag.attempts.length > 0 && (
              <div style={{ marginTop: '8px', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                <strong>Chuỗi model đã kiểm tra:</strong>{' '}
                {testDiag.attempts.map((a) => `${a.model} (${a.ok ? 'OK' : a.code || 'Lỗi'})`).join(' → ')}
              </div>
            )}
          </div>
        )}

        {showGuide && (
          <div
            style={{
              marginTop: '1.25rem',
              padding: '1rem 1.15rem',
              borderRadius: '10px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              fontSize: 'var(--text-sm)',
              lineHeight: 1.6,
            }}
          >
            <h4 style={{ margin: '0 0 8px' }}>Hướng dẫn tạo Gemini API Key</h4>
            <ol style={{ margin: 0, paddingLeft: '1.25rem' }}>
              <li>Truy cập <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio (aistudio.google.com/apikey)</a> và đăng nhập tài khoản Google.</li>
              <li>Nhấn <strong>Create API key</strong> → ưu tiên chọn <strong>Create API key in new project</strong> (nếu dùng project cũ chưa bật thanh toán có thể bị Google báo lỗi <code>403 free tier is not available</code>).</li>
              <li>Sao chép khóa (dạng <code>AIza...</code> hoặc <code>AQ...</code>), dán vào ô <strong>Gemini API Key</strong> ở trên, nhấn <strong>Kiểm tra kết nối</strong> rồi bấm <strong>Lưu cấu hình AI</strong>.</li>
            </ol>
          </div>
        )}
          </>
        )}
      </div>

      <HistoryModal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title="🕒 Lịch sử Trợ lý Gemini AI"
        subtitle="Ghi nhận các thay đổi cấu hình và lượt cán bộ sử dụng tính năng AI"
        modules="config,ai"
        currentUser={currentUser}
      />
    </div>
  );
}
