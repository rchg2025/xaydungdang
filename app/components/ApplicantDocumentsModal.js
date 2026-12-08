'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  fetchApplicantDocumentsAPI,
  uploadApplicantDocumentAPI,
  deleteApplicantDocumentAPI,
  getApplicantDocumentFileUrl,
  getApplicantDocumentsZipUrl,
} from '../lib/apiClient';
import { DOCUMENT_TYPE_OPTIONS, DOCUMENT_TYPE_LABELS } from '../lib/constants';
import { evaluateApplicantDocCompleteness } from '../lib/docChecklist';
import { getVNDateTimeString } from '../lib/dateUtils';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import SmartCombobox from './SmartCombobox';

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ApplicantDocumentsModal({
  applicant,
  processTemplates = [],
  onClose,
  canPrecheck = false,
  onQuickPrecheck,
  onAlert,
  onDocumentsChanged,
}) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const [stepNum, setStepNum] = useState('0');
  const [docType, setDocType] = useState('don_xin_vao_dang');
  const [docTitle, setDocTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const fileInputRef = useRef(null);

  const loadDocs = useCallback(async () => {
    if (!applicant?.id) return;
    setLoading(true);
    try {
      const list = await fetchApplicantDocumentsAPI(applicant.id);
      setDocs(Array.isArray(list) ? list : []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [applicant?.id, onAlert]);

  useEffect(() => {
    if (!applicant) return;
    setPreviewDoc(null);
    setSelectedFile(null);
    setDocTitle('');
    loadDocs();
  }, [applicant, loadDocs]);

  if (!applicant) return null;

  const stepOptions = [
    { value: '0', label: '📁 Tài liệu chung của hồ sơ' },
    ...(applicant.quyTrinh || [])
      .slice()
      .sort((a, b) => a.soThuTu - b.soThuTu)
      .map((s) => ({
        value: String(s.soThuTu),
        label: `Bước ${s.soThuTu}: ${s.tenQuyTrinh}`,
      })),
  ];

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn tệp PDF hoặc hình ảnh.' });
      return;
    }
    setUploading(true);
    try {
      const fallbackTitle = DOCUMENT_TYPE_LABELS[docType] || selectedFile.name;
      await uploadApplicantDocumentAPI(applicant.id, {
        file: selectedFile,
        tenTaiLieu: docTitle.trim() || fallbackTitle,
        loaiTaiLieu: docType,
        soThuTu: Number(stepNum || 0),
      });
      onAlert?.({ type: 'success', message: 'Đã tải tài liệu lên Google Drive thành công!' });
      setSelectedFile(null);
      setDocTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDocs();
      onDocumentsChanged?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (doc) => {
    setDeletingId(doc.id);
    try {
      await deleteApplicantDocumentAPI(applicant.id, doc.id);
      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      onAlert?.({ type: 'success', message: `Đã xóa tài liệu "${doc.tenTaiLieu}"` });
      await loadDocs();
      onDocumentsChanged?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setDeletingId('');
    }
  };

  const stepNameMap = new Map((applicant.quyTrinh || []).map((s) => [s.soThuTu, s.tenQuyTrinh]));
  const docChecklistSummary = evaluateApplicantDocCompleteness(
    { ...applicant, documents: docs },
    processTemplates
  );

  const handleDownloadZip = async () => {
    if (!applicant?.id || docs.length === 0) return;
    setDownloadingZip(true);
    try {
      const res = await fetch(getApplicantDocumentsZipUrl(applicant.id), { credentials: 'include' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Tải gói ZIP thất bại');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `HoSo_${applicant.hoTen}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onAlert?.({ type: 'success', message: `Đã tải trọn bộ hồ sơ ZIP (${docs.length} tệp)!` });
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" style={{ maxWidth: '860px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>📁 Hồ sơ Số Google Drive — {applicant.hoTen}</h3>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              {applicant.chiBoDangBo} {applicant.cccd ? `· CCCD: ${applicant.cccd}` : ''} · Tự động lưu theo thư mục: <code>Ho-So-Quan-Chung / {applicant.chiBoDangBo} / {applicant.hoTen}</code>
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
          {/* Upload Form */}
          <form
            onSubmit={handleUpload}
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.65rem' }}>
              ⬆️ Tải lên minh chứng / giấy tờ mới (PDF, JPG, PNG, tối đa 10 MB)
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Gắn với bước quy trình</label>
                <SmartCombobox
                  compact
                  allowCustom={false}
                  options={stepOptions}
                  value={stepNum}
                  onChange={(val) => setStepNum(val || '0')}
                />
              </div>
              <div className="form-group">
                <label>Loại tài liệu</label>
                <SmartCombobox
                  compact
                  allowCustom={false}
                  options={DOCUMENT_TYPE_OPTIONS}
                  value={docType}
                  onChange={(val) => setDocType(val || 'khac')}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Tên tài liệu hiển thị (tùy chọn)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Để trống sẽ tự lấy theo loại tài liệu"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Chọn tệp từ máy *</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
                  className="form-input"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                {selectedFile ? `Đã chọn: ${selectedFile.name} (${formatBytes(selectedFile.size)})` : 'Hỗ trợ scan PDF nhiều trang hoặc ảnh chụp sắc nét'}
              </span>
              <button type="submit" className="btn btn-sm btn-primary" disabled={uploading || !selectedFile}>
                {uploading ? '⏳ Đang tải lên Drive...' : '☁️ Tải lên Google Drive'}
              </button>
            </div>
          </form>

          {/* Document Checklist Summary */}
          {docChecklistSummary.totalRequired > 0 && (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '10px',
                background: docChecklistSummary.missingCount === 0 ? 'rgba(16, 185, 129, 0.08)' : 'rgba(217, 119, 6, 0.08)',
                border: `1px solid ${docChecklistSummary.missingCount === 0 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(217, 119, 6, 0.3)'}`,
                marginBottom: '1rem',
                fontSize: 'var(--text-xs)',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '6px' }}>
                {docChecklistSummary.missingCount === 0 ? '✅' : '📋'} Checklist giấy tờ bắt buộc:{' '}
                <strong>{docChecklistSummary.totalCompleted}/{docChecklistSummary.totalRequired}</strong> loại tài liệu đã có
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(processTemplates || [])
                  .map((tpl) => ({ tpl, info: docChecklistSummary.byStep.get(tpl.soThuTu) }))
                  .filter((x) => x.info && x.info.total > 0)
                  .map(({ tpl, info }) => (
                    <span
                      key={tpl.soThuTu}
                      className={`status-badge ${info.missingTypes.length === 0 ? 'status-da_nhan_phan_hoi' : 'status-da_gui'}`}
                      style={{ whiteSpace: 'normal', lineHeight: 1.35 }}
                      title={info.missingLabels.length > 0 ? `Còn thiếu: ${info.missingLabels.join(', ')}` : 'Đã đủ giấy tờ bắt buộc'}
                    >
                      B{tpl.soThuTu}: {info.completed}/{info.total}
                      {info.missingLabels.length > 0 ? ` (Thiếu ${info.missingLabels.join(', ')})` : ''}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {/* Document List */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.5rem' }}>
            <strong style={{ fontSize: 'var(--text-sm)' }}>📚 Tài liệu đã lưu ({docs.length})</strong>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {docs.length > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={handleDownloadZip}
                  disabled={downloadingZip}
                  title="Nén toàn bộ tài liệu Google Drive và tóm tắt thành 1 tệp .zip"
                >
                  {downloadingZip ? '⏳ Đang nén ZIP...' : '📦 Tải trọn bộ (.zip)'}
                </button>
              )}
              {canPrecheck && docs.length > 0 && onQuickPrecheck && (
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => onQuickPrecheck(applicant, docs.slice(0, 4).map((d) => d.id))}
                  title="Chạy AI Tiền kiểm ngay trên các tài liệu đã lưu"
                >
                  📋 Tiền kiểm AI các tệp trên Drive
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              ⏳ Đang tải danh sách tài liệu...
            </div>
          ) : docs.length === 0 ? (
            <div className="empty-state" style={{ padding: '1.5rem' }}>
              <div className="empty-state-icon">📂</div>
              <h4>Chưa có tài liệu nào được lưu cho hồ sơ này</h4>
              <p>Sử dụng khung phía trên để tải đơn xin vào Đảng, lý lịch, giấy chứng nhận NTĐ hoặc nghị quyết Chi bộ lên Google Drive.</p>
            </div>
          ) : (() => {
            const effSize = pageSize >= docs.length ? Math.max(1, docs.length) : pageSize;
            const totalPages = Math.max(1, Math.ceil(docs.length / effSize));
            const safePage = Math.min(page, totalPages);
            const pagedDocs = docs.slice((safePage - 1) * effSize, safePage * effSize);
            return (
            <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {pagedDocs.map((doc) => {
                const isImg = String(doc.mimeType || '').startsWith('image/');
                const isPdf = String(doc.mimeType || '') === 'application/pdf';
                const stepLabel = doc.soThuTu > 0
                  ? `Bước ${doc.soThuTu}${stepNameMap.has(doc.soThuTu) ? `: ${stepNameMap.get(doc.soThuTu)}` : ''}`
                  : 'Tài liệu chung';
                return (
                  <div
                    key={doc.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      background: previewDoc?.id === doc.id ? 'rgba(59, 130, 246, 0.06)' : 'var(--color-surface)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: '220px', flex: '1 1 280px' }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span>{isPdf ? '📕' : isImg ? '🖼️' : '📄'}</span>
                        <span>{doc.tenTaiLieu}</span>
                        <span className="status-badge status-dang_xu_ly" style={{ fontSize: '10px' }}>
                          {stepLabel}
                        </span>
                        <span className="status-badge status-chua_bat_dau" style={{ fontSize: '10px' }}>
                          {DOCUMENT_TYPE_LABELS[doc.loaiTaiLieu] || doc.loaiTaiLieu}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                        {doc.fileName} · {formatBytes(doc.sizeBytes)}
                        {doc.uploadedBy ? ` · 👤 ${doc.uploadedBy}` : ''}
                        {doc.createdAt ? ` · ${getVNDateTimeString(doc.createdAt)}` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() => setPreviewDoc(previewDoc?.id === doc.id ? null : doc)}
                      >
                        {previewDoc?.id === doc.id ? 'Ẩn xem trước' : '👁️ Xem nhanh'}
                      </button>
                      <a
                        href={getApplicantDocumentFileUrl(doc.id, { download: true })}
                        className="btn btn-xs btn-secondary"
                        target="_blank"
                        rel="noreferrer"
                      >
                        ⬇️ Tải về
                      </a>
                      {doc.driveWebViewLink && (
                        <a
                          href={doc.driveWebViewLink}
                          className="btn btn-xs btn-secondary"
                          target="_blank"
                          rel="noreferrer"
                          title="Mở tệp trên Google Drive"
                        >
                          🔗 Drive
                        </a>
                      )}
                      {canPrecheck && onQuickPrecheck && (
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          onClick={() => onQuickPrecheck(applicant, [doc.id], doc.soThuTu)}
                          title="Gửi tệp này cho Gemini AI tiền kiểm"
                        >
                          📋 Tiền kiểm AI
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        disabled={deletingId === doc.id}
                        onClick={() => handleDeleteDoc(doc)}
                      >
                        {deletingId === doc.id ? '⏳' : '🗑️'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pagination
              page={safePage}
              totalItems={docs.length}
              pageSize={pageSize}
              unitLabel="tài liệu"
              onPage={setPage}
              onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
            />
            </>
            );
          })()}

          {/* Inline File Preview */}
          {previewDoc && (
            <div style={{ marginTop: '1rem', borderTop: '1px solid var(--color-border)', paddingTop: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <strong style={{ fontSize: 'var(--text-sm)' }}>👁️ Xem trước: {previewDoc.tenTaiLieu}</strong>
                <button type="button" className="btn btn-xs btn-secondary" onClick={() => setPreviewDoc(null)}>✕ Đóng xem trước</button>
              </div>
              {String(previewDoc.mimeType || '').startsWith('image/') ? (
                <div style={{ textAlign: 'center', background: 'var(--color-bg-secondary)', padding: '0.75rem', borderRadius: '8px' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getApplicantDocumentFileUrl(previewDoc.id)}
                    alt={previewDoc.tenTaiLieu}
                    style={{ maxWidth: '100%', maxHeight: '460px', borderRadius: '6px', objectFit: 'contain' }}
                  />
                </div>
              ) : (
                <iframe
                  src={getApplicantDocumentFileUrl(previewDoc.id)}
                  title={previewDoc.tenTaiLieu}
                  style={{ width: '100%', height: '480px', border: '1px solid var(--color-border)', borderRadius: '8px' }}
                />
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}
