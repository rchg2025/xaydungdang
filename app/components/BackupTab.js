'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchBackupStatus,
  saveBackupConfig,
  runBackupNow,
  deleteBackupFile,
} from '../lib/apiClient';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import HistoryModal from './HistoryModal';

const FREQUENCY_OPTIONS = [
  { value: 'daily', label: '📅 Hàng ngày (mỗi ngày)' },
  { value: 'weekly', label: '📆 Hàng tuần (1 ngày/tuần)' },
  { value: 'monthly', label: '🗓️ Hàng tháng (1 ngày/tháng)' },
  { value: 'quarterly', label: '📊 Hàng quý (tháng 1, 4, 7, 10)' },
];

const FREQUENCY_LABELS = {
  manual: '⚡ Thủ công',
  daily: '📅 Hàng ngày',
  weekly: '📆 Hàng tuần',
  monthly: '🗓️ Hàng tháng',
  quarterly: '📊 Hàng quý',
};

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Thứ Hai' },
  { value: '2', label: 'Thứ Ba' },
  { value: '3', label: 'Thứ Tư' },
  { value: '4', label: 'Thứ Năm' },
  { value: '5', label: 'Thứ Sáu' },
  { value: '6', label: 'Thứ Bảy' },
  { value: '0', label: 'Chủ Nhật' },
];

const DAY_OF_MONTH_OPTIONS = Array.from({ length: 28 }, (_, i) => ({
  value: String(i + 1),
  label: `Ngày ${i + 1}`,
}));

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => {
  const v = String(i).padStart(2, '0');
  return { value: v, label: `${v} giờ` };
});

const MINUTE_OPTIONS = ['00', '15', '30', '45'].map((v) => ({
  value: v,
  label: `${v} phút`,
}));

const VERSION_OPTIONS = [
  { value: '5', label: '5 phiên bản' },
  { value: '10', label: '10 phiên bản (Khuyến nghị)' },
  { value: '15', label: '15 phiên bản' },
  { value: '20', label: '20 phiên bản' },
  { value: '30', label: '30 phiên bản' },
];

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (!num) return '—';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeVN(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function BackupTab({ onAlert, onGoToDrive, currentUser }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const [form, setForm] = useState({
    BACKUP_ENABLED: 'false',
    BACKUP_FREQUENCY: 'daily',
    BACKUP_HOUR: '02',
    BACKUP_MINUTE: '00',
    BACKUP_DAY_OF_WEEK: '1',
    BACKUP_DAY_OF_MONTH: '1',
    BACKUP_INCLUDE_CODE: 'true',
    BACKUP_INCLUDE_DB: 'true',
    BACKUP_MAX_VERSIONS: '10',
    BACKUP_FOLDER_ID: '',
    BACKUP_LAST_RUN_AT: '',
    GDRIVE_CONFIGURED: false,
    EFFECTIVE_FOLDER_ID: '',
  });

  const [driveFiles, setDriveFiles] = useState([]);
  const [driveError, setDriveError] = useState('');
  const [logs, setLogs] = useState([]);
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(DEFAULT_PAGE_SIZE);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchBackupStatus();
      if (data.settings) {
        setForm((prev) => ({ ...prev, ...data.settings }));
      }
      setDriveFiles(data.driveFiles || []);
      setDriveError(data.driveError || '');
      setLogs(data.logs || []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onAlert]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.BACKUP_INCLUDE_CODE !== 'true' && form.BACKUP_INCLUDE_DB !== 'true') {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn sao lưu ít nhất Mã nguồn hoặc Database dữ liệu!' });
      return;
    }
    setSaving(true);
    try {
      await saveBackupConfig({
        BACKUP_ENABLED: form.BACKUP_ENABLED === 'true',
        BACKUP_FREQUENCY: form.BACKUP_FREQUENCY,
        BACKUP_HOUR: form.BACKUP_HOUR,
        BACKUP_MINUTE: form.BACKUP_MINUTE,
        BACKUP_DAY_OF_WEEK: form.BACKUP_DAY_OF_WEEK,
        BACKUP_DAY_OF_MONTH: form.BACKUP_DAY_OF_MONTH,
        BACKUP_INCLUDE_CODE: form.BACKUP_INCLUDE_CODE === 'true',
        BACKUP_INCLUDE_DB: form.BACKUP_INCLUDE_DB === 'true',
        BACKUP_MAX_VERSIONS: Number(form.BACKUP_MAX_VERSIONS || 10),
        BACKUP_FOLDER_ID: form.BACKUP_FOLDER_ID,
      });
      onAlert?.({ type: 'success', message: 'Đã lưu cấu hình sao lưu định kỳ lên Google Drive!' });
      await loadData();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    if (form.BACKUP_INCLUDE_CODE !== 'true' && form.BACKUP_INCLUDE_DB !== 'true') {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn sao lưu ít nhất Mã nguồn hoặc Database dữ liệu!' });
      return;
    }
    setRunning(true);
    try {
      const res = await runBackupNow({
        includeCode: form.BACKUP_INCLUDE_CODE === 'true',
        includeDb: form.BACKUP_INCLUDE_DB === 'true',
        maxVersions: Number(form.BACKUP_MAX_VERSIONS || 10),
      });
      onAlert?.({
        type: 'success',
        message: res?.backup?.message || 'Sao lưu mã nguồn & database lên Google Drive thành công!',
      });
      await loadData();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteDriveFile = async (file) => {
    if (!window.confirm(`Bạn có chắc muốn xóa bản sao lưu "${file.name}" khỏi Google Drive?`)) return;
    setDeletingId(file.id);
    try {
      await deleteBackupFile(file.id, file.name);
      onAlert?.({ type: 'success', message: `Đã xóa bản sao lưu ${file.name} khỏi Google Drive.` });
      await loadData();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setDeletingId('');
    }
  };

  if (loading) {
    return (
      <div className="danhmuc-container">
        <div className="danhmuc-panel" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--color-text-muted)' }}>
          ⏳ Đang tải cấu hình sao lưu...
        </div>
      </div>
    );
  }

  const logTotalPages = Math.max(1, Math.ceil(logs.length / logPageSize));
  const safeLogPage = Math.min(logPage, logTotalPages);
  const paginatedLogs = logs.slice((safeLogPage - 1) * logPageSize, safeLogPage * logPageSize);

  return (
    <div className="danhmuc-container" id="pane-backup" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Cảnh báo nếu chưa cấu hình Google Drive */}
      {!form.GDRIVE_CONFIGURED && (
        <div className="alert alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', margin: 0 }}>
          <span>⚠️ Chưa cấu hình kết nối Google Drive (Client Email, Private Key hoặc Folder ID). Vui lòng thiết lập trước khi sao lưu.</span>
          {onGoToDrive && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToDrive}>
              ☁️ Mở Cấu hình Drive
            </button>
          )}
        </div>
      )}

      {/* Panel 1: Cấu hình lịch sao lưu định kỳ */}
      <div className="danhmuc-panel">
        <div className="danhmuc-panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 className="danhmuc-panel-title">💾 Sao lưu định kỳ lên Google Drive</h3>
            <p className="danhmuc-panel-desc">
              Đóng gói Mã nguồn (<code>.tar.gz</code>) &amp; Database PostgreSQL (<code>pg_dump .sql</code>), tự động xoay vòng giữ lại tối đa <strong>{form.BACKUP_MAX_VERSIONS || 10}</strong> phiên bản mới nhất trên Google Drive.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowHistory(true)}
              title="Xem lịch sử thao tác sao lưu"
            >
              🕒 Lịch sử
            </button>
            <span className={`status-badge ${form.BACKUP_ENABLED === 'true' ? 'status-da_nhan_phan_hoi' : 'status-chua_bat_dau'}`}>
              {form.BACKUP_ENABLED === 'true' ? '🟢 Đang bật tự động' : '⏸️ Đang tắt tự động'}
            </span>
          </div>
        </div>

        {/* Summary cards */}
        <div className="gmail-status-row" style={{ marginTop: 0, marginBottom: '1.5rem' }}>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">☁️</span>
            <div>
              <div className="gmail-status-label">Phiên bản trên Drive</div>
              <div className="gmail-status-value">{driveFiles.length} / {form.BACKUP_MAX_VERSIONS || 10} bản lưu</div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">⏰</span>
            <div>
              <div className="gmail-status-label">Lịch chạy hiện tại</div>
              <div className="gmail-status-value">
                {form.BACKUP_ENABLED === 'true'
                  ? `${FREQUENCY_LABELS[form.BACKUP_FREQUENCY] || form.BACKUP_FREQUENCY} · ${form.BACKUP_HOUR}:${form.BACKUP_MINUTE}`
                  : 'Chỉ chạy thủ công'}
              </div>
            </div>
          </div>
          <div className="gmail-status-item">
            <span className="gmail-status-icon">🕒</span>
            <div>
              <div className="gmail-status-label">Lần sao lưu gần nhất</div>
              <div className="gmail-status-value">{formatDateTimeVN(form.BACKUP_LAST_RUN_AT)}</div>
            </div>
          </div>
        </div>

        {/* Config Form */}
        <form onSubmit={handleSave}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1rem',
              alignItems: 'end',
            }}
          >
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Trạng thái sao lưu tự động</label>
              <SmartCombobox
                value={form.BACKUP_ENABLED}
                onChange={(v) => setForm({ ...form, BACKUP_ENABLED: v || 'false' })}
                options={[
                  { value: 'true', label: '🟢 Bật sao lưu định kỳ tự động' },
                  { value: 'false', label: '⏸️ Tắt (chỉ sao lưu thủ công)' },
                ]}
                allowCustom={false}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Chu kỳ sao lưu</label>
              <SmartCombobox
                value={form.BACKUP_FREQUENCY}
                onChange={(v) => setForm({ ...form, BACKUP_FREQUENCY: v || 'daily' })}
                options={FREQUENCY_OPTIONS}
                allowCustom={false}
              />
            </div>

            {form.BACKUP_FREQUENCY === 'weekly' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Ngày chạy trong tuần</label>
                <SmartCombobox
                  value={form.BACKUP_DAY_OF_WEEK}
                  onChange={(v) => setForm({ ...form, BACKUP_DAY_OF_WEEK: v || '1' })}
                  options={WEEKDAY_OPTIONS}
                  allowCustom={false}
                />
              </div>
            )}

            {(form.BACKUP_FREQUENCY === 'monthly' || form.BACKUP_FREQUENCY === 'quarterly') && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>{form.BACKUP_FREQUENCY === 'quarterly' ? 'Ngày chạy (tháng 1, 4, 7, 10)' : 'Ngày chạy trong tháng'}</label>
                <SmartCombobox
                  value={form.BACKUP_DAY_OF_MONTH}
                  onChange={(v) => setForm({ ...form, BACKUP_DAY_OF_MONTH: v || '1' })}
                  options={DAY_OF_MONTH_OPTIONS}
                  allowCustom={false}
                />
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Giờ thực hiện (UTC+7)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <SmartCombobox
                  value={form.BACKUP_HOUR}
                  onChange={(v) => setForm({ ...form, BACKUP_HOUR: v || '02' })}
                  options={HOUR_OPTIONS}
                  allowCustom={false}
                />
                <SmartCombobox
                  value={form.BACKUP_MINUTE}
                  onChange={(v) => setForm({ ...form, BACKUP_MINUTE: v || '00' })}
                  options={MINUTE_OPTIONS}
                  allowCustom={false}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Số phiên bản tối đa trên Drive</label>
              <SmartCombobox
                value={form.BACKUP_MAX_VERSIONS}
                onChange={(v) => setForm({ ...form, BACKUP_MAX_VERSIONS: v || '10' })}
                options={VERSION_OPTIONS}
                placeholder="Nhập số bản (mặc định 10)..."
                allowCustom={true}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Folder ID Google Drive (tùy chọn)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Để trống nếu dùng Folder ID ở Cấu hình Drive"
                value={form.BACKUP_FOLDER_ID}
                onChange={(e) => setForm({ ...form, BACKUP_FOLDER_ID: e.target.value })}
              />
            </div>
          </div>

          <div
            style={{
              marginTop: '1.25rem',
              padding: '1rem 1.15rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>
              Thành phần dữ liệu được sao lưu
            </div>
            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)', color: 'var(--color-text-primary)', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={form.BACKUP_INCLUDE_CODE === 'true'}
                  onChange={(e) => setForm({ ...form, BACKUP_INCLUDE_CODE: e.target.checked ? 'true' : 'false' })}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                📦 Mã nguồn hệ thống (loại trừ node_modules, .next, .git, .env)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)', color: 'var(--color-text-primary)', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={form.BACKUP_INCLUDE_DB === 'true'}
                  onChange={(e) => setForm({ ...form, BACKUP_INCLUDE_DB: e.target.checked ? 'true' : 'false' })}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                🗄️ Database PostgreSQL (hồ sơ, quy trình, chi bộ, thành viên, lịch sử)
              </label>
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
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              {form.EFFECTIVE_FOLDER_ID && (
                <span>
                  Thư mục Drive đang dùng: <code style={{ color: 'var(--color-text-primary)' }}>{form.EFFECTIVE_FOLDER_ID}</code>
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRunNow}
                disabled={running || saving || !form.GDRIVE_CONFIGURED}
              >
                {running ? '⏳ Đang đóng gói & tải lên Drive...' : '⚡ Sao lưu ngay bây giờ'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving || running}>
                {saving ? '⏳ Đang lưu...' : '✓ Lưu cấu hình sao lưu'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Panel 2: Danh sách phiên bản đang lưu trên Google Drive */}
      <div className="danhmuc-panel">
        <div className="danhmuc-panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 className="danhmuc-panel-title">☁️ Phiên bản sao lưu trên Google Drive ({driveFiles.length}/{form.BACKUP_MAX_VERSIONS || 10} bản)</h3>
            <p className="danhmuc-panel-desc">
              Các tệp nén <code>.tar.gz</code> đang lưu trữ trên Google Drive (tự động xóa bản cũ nhất khi vượt quá giới hạn).
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
            🔄 Làm mới
          </button>
        </div>

        {driveError && (
          <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
            ❌ Không thể đọc danh sách file từ Google Drive: {driveError}
          </div>
        )}

        {driveFiles.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <div className="empty-state-icon">☁️</div>
            <h3>Chưa có bản sao lưu nào trên Google Drive</h3>
            <p>Nhấn &ldquo;⚡ Sao lưu ngay bây giờ&rdquo; để tạo bản sao lưu đầu tiên.</p>
          </div>
        ) : (
          <div className="data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '56px' }}>STT</th>
                  <th>Tên tệp sao lưu</th>
                  <th>Dung lượng</th>
                  <th>Thời gian tạo</th>
                  <th style={{ textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {driveFiles.map((f, idx) => (
                  <tr key={f.id}>
                    <td>{idx + 1}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{f.name}</span>
                        {idx === 0 && (
                          <span className="status-badge status-da_nhan_phan_hoi">Mới nhất</span>
                        )}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>{formatBytes(f.size)}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>{formatDateTimeVN(f.createdTime)}</td>
                    <td>
                      <div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                        <a
                          href={`/api/backup/file?fileId=${encodeURIComponent(f.id)}`}
                          className="btn btn-secondary btn-sm"
                          title="Tải tệp sao lưu về máy"
                        >
                          ⬇️ Tải về
                        </a>
                        {f.webViewLink && (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                            title="Mở trên Google Drive"
                          >
                            🔗 Drive
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteDriveFile(f)}
                          disabled={deletingId === f.id}
                          title="Xóa bản sao lưu khỏi Drive"
                        >
                          {deletingId === f.id ? '...' : '🗑️'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Panel 3: Nhật ký sao lưu */}
      <div className="danhmuc-panel">
        <div className="danhmuc-panel-header">
          <h3 className="danhmuc-panel-title">📋 Nhật ký thực hiện sao lưu ({logs.length})</h3>
          <p className="danhmuc-panel-desc">
            Theo dõi chi tiết từng lần sao lưu tự động và thủ công cùng trạng thái xoay vòng phiên bản.
          </p>
        </div>

        {logs.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <div className="empty-state-icon">📋</div>
            <h3>Chưa có lịch sử sao lưu</h3>
            <p>Các lần thực hiện sao lưu sẽ được ghi nhận đầy đủ tại đây.</p>
          </div>
        ) : (
          <>
            <div className="data-table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Chu kỳ</th>
                    <th>Nội dung</th>
                    <th>Dung lượng</th>
                    <th>Trạng thái</th>
                    <th>Người thực hiện / Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>{formatDateTimeVN(log.createdAt)}</td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>
                        {FREQUENCY_LABELS[log.scheduleType] || log.scheduleType}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {log.includeCode && <span className="status-badge status-dang_xu_ly">📦 Mã nguồn</span>}
                          {log.includeDb && <span className="status-badge status-da_gui">🗄️ Database</span>}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-xs)' }}>{formatBytes(log.sizeBytes)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className={`status-badge ${log.status === 'success' ? 'status-da_nhan_phan_hoi' : 'status-huy_ho_so'}`}>
                          {log.status === 'success' ? '✅ Thành công' : '❌ Lỗi'}
                        </span>
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', minWidth: '240px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '2px' }}>
                          {log.actorName || 'Hệ thống'}
                        </div>
                        <div style={{ color: 'var(--color-text-muted)' }}>{log.message}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={safeLogPage}
              totalItems={logs.length}
              pageSize={logPageSize}
              unitLabel="bản ghi"
              onPage={setLogPage}
              onPageSizeChange={(sz) => { setLogPageSize(sz); setLogPage(1); }}
            />
          </>
        )}
      </div>

      <HistoryModal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title="🕒 Lịch sử thao tác — Sao lưu & Phục hồi"
        subtitle="Lịch sử cấu hình lịch sao lưu và thực hiện sao lưu lên Google Drive"
        modules="backup"
        currentUser={currentUser}
      />
    </div>
  );
}
