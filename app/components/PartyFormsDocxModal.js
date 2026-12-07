'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  APPLICANT_DOCX_TEMPLATES,
  buildApplicantDocxDefaultContent,
  generateApplicantPartyDocxBlob,
} from '../lib/docxReportExport';

function sanitizeFileSegment(text) {
  return String(text || 'ho-so')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export default function PartyFormsDocxModal({ applicant, chiBoList = [], onClose, onAlert }) {
  const [templateType, setTemplateType] = useState(APPLICANT_DOCX_TEMPLATES[0].value);
  const [docMeta, setDocMeta] = useState(null);
  const [bodyText, setBodyText] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const chiBoInfo = useMemo(() => {
    if (!applicant) return null;
    return (chiBoList || []).find((c) => c.ten === applicant.chiBoDangBo) || null;
  }, [applicant, chiBoList]);

  useEffect(() => {
    if (!applicant) return;
    const generated = buildApplicantDocxDefaultContent(templateType, applicant, chiBoInfo);
    setDocMeta(generated.docMeta);
    setBodyText(generated.bodyText);
  }, [applicant, chiBoInfo, templateType]);

  if (!applicant || !docMeta) return null;

  const handleResetTemplate = () => {
    const generated = buildApplicantDocxDefaultContent(templateType, applicant, chiBoInfo);
    setDocMeta(generated.docMeta);
    setBodyText(generated.bodyText);
  };

  const handleDownloadDocx = async () => {
    setIsExporting(true);
    try {
      const blob = await generateApplicantPartyDocxBlob({ docMeta, bodyText });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFileSegment(templateType)}-${sanitizeFileSegment(applicant.hoTen)}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if (onAlert) onAlert({ type: 'success', message: 'Đã xuất file Word (.docx) chuẩn Hướng dẫn 05-HD/VPTW!' });
    } catch (err) {
      if (onAlert) onAlert({ type: 'error', message: `Lỗi xuất file .docx: ${err.message}` });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>📄 Xuất Biểu mẫu Đảng chuẩn 05-HD/VPTW</h3>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Quần chúng: <strong>{applicant.hoTen}</strong> · {applicant.chiBoDangBo}
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
          <div className="form-group">
            <label>Chọn loại biểu mẫu văn bản *</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
              {APPLICANT_DOCX_TEMPLATES.map((tpl) => {
                const active = templateType === tpl.value;
                return (
                  <button
                    key={tpl.value}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px', height: 'auto', whiteSpace: 'normal' }}
                    onClick={() => setTemplateType(tpl.value)}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="chibo-form-grid" style={{ marginTop: '12px' }}>
            <div className="form-group">
              <label>Số / Ký hiệu văn bản</label>
              <input
                type="text"
                className="form-input"
                value={docMeta.docNumber || ''}
                onChange={(e) => setDocMeta({ ...docMeta, docNumber: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Địa danh &amp; Ngày tháng</label>
              <input
                type="text"
                className="form-input"
                value={docMeta.locationDate || ''}
                onChange={(e) => setDocMeta({ ...docMeta, locationDate: e.target.value })}
              />
            </div>
            <div className="form-group chibo-form-full">
              <label>Trích yếu nội dung</label>
              <input
                type="text"
                className="form-input"
                value={docMeta.subtitle || ''}
                onChange={(e) => setDocMeta({ ...docMeta, subtitle: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Kính gửi / Nơi nhận</label>
              <input
                type="text"
                className="form-input"
                value={docMeta.kinhGui || ''}
                onChange={(e) => setDocMeta({ ...docMeta, kinhGui: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Thẩm quyền ký &amp; Chức vụ</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="form-input"
                  value={docMeta.signerHeader || ''}
                  onChange={(e) => setDocMeta({ ...docMeta, signerHeader: e.target.value })}
                  placeholder="T/M BAN THƯỜNG VỤ"
                />
                <input
                  type="text"
                  className="form-input"
                  value={docMeta.signerRole || ''}
                  onChange={(e) => setDocMeta({ ...docMeta, signerRole: e.target.value })}
                  placeholder="PHÓ BÍ THƯ"
                />
              </div>
            </div>
          </div>

          <div className="form-group" style={{ marginTop: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
              <label style={{ margin: 0 }}>Nội dung văn bản (có thể chỉnh sửa trước khi tải)</label>
              <button type="button" className="btn btn-sm btn-secondary" onClick={handleResetTemplate}>
                ↺ Khôi phục mẫu mặc định
              </button>
            </div>
            <textarea
              className="form-input"
              style={{ width: '100%', minHeight: '220px', fontFamily: 'inherit', lineHeight: 1.55 }}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
            />
          </div>

          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            ℹ️ File xuất ra sử dụng khổ giấy A4, Times New Roman cỡ 14pt, căn lề chuẩn văn bản Đảng theo Hướng dẫn 05-HD/VPTW.
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDownloadDocx}
            disabled={isExporting}
          >
            {isExporting ? '⏳ Đang tạo file .docx...' : '⬇️ Tải xuống (.docx)'}
          </button>
        </div>
      </div>
    </div>
  );
}
