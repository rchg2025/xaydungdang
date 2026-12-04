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
  { value: 'weekly', label: '📆 Hàng tuần (1 ngày cố định/tuần)' },
  { value: 'monthly', label: '🗓️ Hàng tháng (1 ngày cố định/tháng)' },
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
  { value: '5', label: '5 phiên bản mới nhất' },
  { value: '10', label: '10 phiên bản mới nhất (Khuyến nghị)' },
  { value: '15', label: '15 phiên bản mới nhất' },
  { value: '20', label: '20 phiên bản mới nhất' },
  { value: '30', label: '30 phiên bản mới nhất' },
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

  if (loading) return <div className="loading">Đang tải cấu hình sao lưu...</div>;

  const logTotalPages = Math.max(1, Math.ceil(logs.length / logPageSize));
  const safeLogPage = Math.min(logPage, logTotalPages);
  const paginatedLogs = logs.slice((safeLogPage - 1) * logPageSize, safeLogPage * logPageSize);

  return (
    <div className="tab-pane active" id="pane-backup" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Cảnh báo nếu chưa cấu hình Google Drive */}
      {!form.GDRIVE_CONFIGURED && (
        <div className="alert alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span>⚠️ Chưa cấu hình kết nối Google Drive (Client Email, Private Key hoặc Folder ID). Vui lòng thiết lập trước khi sao lưu.</span>
          {onGoToDrive && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToDrive}>
              ☁️ Mở Cấu hình Drive
            </button>
          )}
        </div>
      )}

      {/* Card 1: Cấu hình lịch sao lưu định kỳ */}
      <div className="card">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ margin: 0 }}>💾 Sao lưu định kỳ lên Google Drive</h2>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Tự động đóng gói Mã nguồn (.tar.gz) &amp; Database PostgreSQL (pg_dump .sql), đẩy lên Google Drive và tự động xoay vòng giữ lại {form.BACKUP_MAX_VERSIONS || 10} phiên bản mới nhất.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowHistory(true)}
              title="Xem lịch sử thao tác sao lưu"
            >
              🕒 Lịch sử
            </button>
            <span className={`badge ${form.BACKUP_ENABLED === 'true' ? 'badge-success' : 'badge-secondary'}`}>
              {form.BACKUP_ENABLED === 'true' ? '🟢 Đang bật tự động' : '⏸️ Đang tắt tự động'}
            </span>
          </div>
        </div>

        <div className="card-body">
          <form onSubmit={handleSave}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '16px' }}>
              <div className="form-group">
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

              <div className="form-group">
                <label>Chu kỳ sao lưu</label>
                <SmartCombobox
                  value={form.BACKUP_FREQUENCY}
                  onChange={(v) => setForm({ ...form, BACKUP_FREQUENCY: v || 'daily' })}
                  options={FREQUENCY_OPTIONS}
                  allowCustom={false}
                />
              </div>

              {form.BACKUP_FREQUENCY === 'weekly' && (
                <div className="form-group">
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
                <div className="form-group">
                  <label>{form.BACKUP_FREQUENCY === 'quarterly' ? 'Ngày chạy (tháng 1, 4, 7, 10)' : 'Ngày chạy trong tháng'}</label>
                  <SmartCombobox
                    value={form.BACKUP_DAY_OF_MONTH}
                    onChange={(v) => setForm({ ...form, BACKUP_DAY_OF_MONTH: v || '1' })}
                    options={DAY_OF_MONTH_OPTIONS}
                    allowCustom={false}
                  />
                </div>
              )}

              <div className="form-group">
                <label>Giờ thực hiện (Giờ Việt Nam UTC+7)</label>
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

              <div className="form-group">
                <label>Số phiên bản lưu trữ tối đa trên Drive</label>
                <SmartCombobox
                  value={form.BACKUP_MAX_VERSIONS}
                  onChange={(v) => setForm({ ...form, BACKUP_MAX_VERSIONS: v || '10' })}
                  options={VERSION_OPTIONS}
                  placeholder="Nhập số bản (mặc định 10)..."
                  allowCustom={true}
                />
              </div>

              <div className="form-group">
                <label>Folder ID Google Drive lưu backup (tùy chọn)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Để trống sẽ dùng chung Folder ID trong Lưu trữ (Drive)"
                  value={form.BACKUP_FOLDER_ID}
                  onChange={(e) => setForm({ ...form, BACKUP_FOLDER_ID: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginTop: '10px', padding: '12px 14px', borderRadius: '8px', background: 'var(--bg-secondary, rgba(255,255,255,0.03))', border: '1px solid var(--border-color)' }}>
              <label style={{ marginBottom: '8px', display: 'block' }}>Thành phần dữ liệu được sao lưu:</label>
              <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={form.BACKUP_INCLUDE_CODE === 'true'}
                    onChange={(e) => setForm({ ...form, BACKUP_INCLUDE_CODE: e.target.checked ? 'true' : 'false' })}
                  />
                  📦 Mã nguồn hệ thống (loại trừ node_modules, .next, .git, .env)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={form.BACKUP_INCLUDE_DB === 'true'}
                    onChange={(e) => setForm({ ...form, BACKUP_INCLUDE_DB: e.target.checked ? 'true' : 'false' })}
                  />
                  🗄️ Database PostgreSQL (toàn bộ hồ sơ, danh mục, người dùng, lịch sử)
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '16px' }}>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Lần sao lưu gần nhất: <strong>{formatDateTimeVN(form.BACKUP_LAST_RUN_AT)}</strong>
                {form.EFFECTIVE_FOLDER_ID && (
                  <> · Thư mục Drive: <code>{form.EFFECTIVE_FOLDER_ID}</code></>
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
      </div>

      {/* Card 2: Danh sách phiên bản đang lưu trên Google Drive */}
      <div className="card">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <h2 style={{ margin: 0 }}>☁️ Phiên bản sao lưu trên Google Drive ({driveFiles.length}/{form.BACKUP_MAX_VERSIONS || 10} bản)</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
            🔄 Làm mới
          </button>
        </div>
        <div className="card-body">
          {driveError && (
            <div className="alert alert-error" style={{ marginBottom: '12px' }}>
              ❌ Không thể đọc danh sách file từ Google Drive: {driveError}
            </div>
          )}
          {driveFiles.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
              Chưa có bản sao lưu nào trên Google Drive. Nhấn &ldquo;⚡ Sao lưu ngay bây giờ&rdquo; để tạo bản sao lưu đầu tiên.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: '50px' }}>STT</th>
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
                        <span style={{ fontFamily: 'monospace', fontSize: '13px' }}>{f.name}</span>
                        {idx === 0 && (
                          <span className="badge badge-success" style={{ marginLeft: '8px', fontSize: '11px' }}>
                            Mới nhất
                          </span>
                        )}
                      </td>
                      <td>{formatBytes(f.size)}</td>
                      <td>{formatDateTimeVN(f.createdTime)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <a
                          href={`/api/backup/file?fileId=${encodeURIComponent(f.id)}`}
                          className="btn btn-secondary btn-sm"
                          style={{ marginRight: '6px' }}
                        >
                          ⬇️ Tải về
                        </a>
                        {f.webViewLink && (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                            style={{ marginRight: '6px' }}
                          >
                            🔗 Drive
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteDriveFile(f)}
                          disabled={deletingId === f.id}
                        >
                          {deletingId === f.id ? '...' : '🗑️'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Card 3: Nhật ký sao lưu */}
      <div className="card">
        <div className="card-header">
          <h2 style={{ margin: 0 }}>📋 Nhật ký thực hiện sao lưu ({logs.length})</h2>
        </div>
        <div className="card-body">
          {logs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>
              Chưa có lịch sử sao lưu nào được ghi nhận.
            </div>
          ) : (
            <>
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Chu kỳ</th>
                      <th>Nội dung</th>
                      <th>Dung lượng</th>
                      <th>Trạng thái</th>
                      <th>Người thực hiện / Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTimeVN(log.createdAt)}</td>
                        <td>{FREQUENCY_LABELS[log.scheduleType] || log.scheduleType}</td>
                        <td>
                          {log.includeCode && <span className="badge badge-info" style={{ marginRight: '4px' }}>Mã nguồn</span>}
                          {log.includeDb && <span className="badge badge-primary">Database</span>}
                        </td>
                        <td>{formatBytes(log.sizeBytes)}</td>
                        <td>
                          <span className={`badge ${log.status === 'success' ? 'badge-success' : 'badge-danger'}`}>
                            {log.status === 'success' ? '✅ Thành công' : '❌ Lỗi'}
                          </span>
                        </td>
                        <td style={{ fontSize: '13px' }}>
                          <div><strong>{log.actorName || 'Hệ thống'}</strong></div>
                          <div style={{ color: 'var(--text-muted)' }}>{log.message}</div>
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
