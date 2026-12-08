'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import {
  fetchPublicRegisterInfoAPI,
  submitPublicRegisterAPI,
  ocrPublicRegisterDocumentAPI,
} from '../../lib/apiClient';
import { calculateExpiryDate, formatDateDDMMYYYY, normalizeDateInput } from '../../lib/dateUtils';

export default function PublicRegisterPage({ params }) {
  const resolvedParams = use(params);
  const chiBoId = resolvedParams?.chiBoId || '';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [chiBo, setChiBo] = useState(null);
  const [ocrEnabled, setOcrEnabled] = useState(false);

  const [formData, setFormData] = useState({
    hoTen: '',
    cccd: '',
    ngaySinh: '',
    soDienThoai: '',
    email: '',
    thoiGianHocNhanThucDang: '',
    thoiGianHetHanNhanThucDang: '',
    website: '', // honeypot
  });

  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const [ocrFile, setOcrFile] = useState(null);
  const [attachFile, setAttachFile] = useState(null);
  const [attachDocType, setAttachDocType] = useState('don_xin_vao_dang');
  const [uploadedCountResult, setUploadedCountResult] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState(null);

  useEffect(() => {
    if (!chiBoId) return;
    let cancelled = false;
    setLoading(true);
    fetchPublicRegisterInfoAPI(chiBoId)
      .then((res) => {
        if (cancelled) return;
        setChiBo(res.chiBo);
        setOcrEnabled(Boolean(res.ocrEnabled));
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err.message || 'Không tìm thấy đơn vị');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chiBoId]);

  const handleOcrUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsScanningOcr(true);
    setSubmitError('');
    setOcrNote('');
    setOcrFile(file);
    try {
      const res = await ocrPublicRegisterDocumentAPI(chiBoId, file);
      const ex = res.extracted || {};
      setFormData((prev) => {
        const nextHoc = ex.thoiGianHocNhanThucDang ? normalizeDateInput(ex.thoiGianHocNhanThucDang) : prev.thoiGianHocNhanThucDang;
        let nextHetHan = ex.thoiGianHetHanNhanThucDang ? normalizeDateInput(ex.thoiGianHetHanNhanThucDang) : prev.thoiGianHetHanNhanThucDang;
        if (nextHoc && !nextHetHan) {
          nextHetHan = calculateExpiryDate(nextHoc);
        }
        return {
          ...prev,
          hoTen: ex.hoTen || prev.hoTen,
          cccd: ex.cccd || prev.cccd,
          ngaySinh: ex.ngaySinh ? normalizeDateInput(ex.ngaySinh) : prev.ngaySinh,
          soDienThoai: ex.soDienThoai || prev.soDienThoai,
          email: ex.email || prev.email,
          thoiGianHocNhanThucDang: nextHoc,
          thoiGianHetHanNhanThucDang: nextHetHan,
        };
      });
      setOcrNote(ex.confidenceNote || 'Đã điền tự động các trường đọc được từ ảnh/PDF. Vui lòng kiểm tra kỹ trước khi gửi.');
    } catch (err) {
      setSubmitError(err.message || 'Không đọc được tài liệu bằng AI');
    } finally {
      setIsScanningOcr(false);
    }
  };

  const handleHocDateChange = (val) => {
    setFormData((prev) => {
      const autoHetHan = val ? calculateExpiryDate(val) : '';
      return {
        ...prev,
        thoiGianHocNhanThucDang: val,
        thoiGianHetHanNhanThucDang: autoHetHan || prev.thoiGianHetHanNhanThucDang,
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setIsSubmitting(true);
    try {
      let payload = formData;
      if (ocrFile || attachFile) {
        const fd = new FormData();
        Object.entries(formData).forEach(([k, v]) => fd.append(k, String(v ?? '')));
        if (ocrFile) fd.append('ocrFile', ocrFile);
        if (attachFile) {
          fd.append('attachFile', attachFile);
          fd.append('attachDocType', attachDocType);
        }
        payload = fd;
      }
      const res = await submitPublicRegisterAPI(chiBoId, payload);
      setUploadedCountResult(Number(res?.uploadedDocCount || 0));
      setSubmittedRecord(res.applicant);
    } catch (err) {
      setSubmitError(err.message || 'Gửi thông tin thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetNew = () => {
    setSubmittedRecord(null);
    setOcrNote('');
    setOcrFile(null);
    setAttachFile(null);
    setUploadedCountResult(0);
    setSubmitError('');
    setFormData({
      hoTen: '',
      cccd: '',
      ngaySinh: '',
      soDienThoai: '',
      email: '',
      thoiGianHocNhanThucDang: '',
      thoiGianHetHanNhanThucDang: '',
      website: '',
    });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', padding: '20px 14px 40px' }}>
      <div style={{ maxWidth: '580px', margin: '0 auto' }}>
        {/* Header Banner */}
        <div
          style={{
            background: 'linear-gradient(135deg, var(--color-primary) 0%, #8f161b 100%)',
            color: '#fff',
            borderRadius: '14px',
            padding: '20px 20px',
            marginBottom: '16px',
            boxShadow: '0 8px 24px rgba(185, 28, 28, 0.18)',
          }}
        >
          <div style={{ fontSize: '12px', opacity: 0.9, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Đảng bộ Phường Chánh Hưng · Xây dựng Đảng
          </div>
          <h1 style={{ margin: '6px 0 4px', fontSize: '20px', fontWeight: 700, color: '#fff' }}>
            Phiếu tự khai thông tin Quần chúng ưu tú
          </h1>
          {chiBo && (
            <div style={{ fontSize: '14px', marginTop: '6px', opacity: 0.95 }}>
              Đơn vị tiếp nhận: <strong>{chiBo.ten}</strong>
              {chiBo.biThu && <span style={{ display: 'block', fontSize: '12px', marginTop: '2px', opacity: 0.85 }}>Bí thư: {chiBo.biThu}</span>}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: '20px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--color-text-muted)' }}>
              ⏳ Đang tải thông tin biểu mẫu Chi bộ...
            </div>
          ) : loadError ? (
            <div style={{ textAlign: 'center', padding: '24px 12px' }}>
              <div className="alert alert-error" style={{ marginBottom: '16px' }}>
                ⚠️ {loadError}
              </div>
              <Link href="/" className="btn btn-secondary">
                ← Quay về trang chủ
              </Link>
            </div>
          ) : submittedRecord ? (
            <div style={{ textAlign: 'center', padding: '16px 8px' }}>
              <div style={{ fontSize: '42px', marginBottom: '8px' }}>✅</div>
              <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>Đã gửi phiếu tự khai thành công!</h2>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '16px' }}>
                Hồ sơ của <strong>{submittedRecord.hoTen}</strong> đã được chuyển đến <strong>{submittedRecord.chiBoDangBo}</strong> ở trạng thái <strong>Chờ duyệt</strong>. Ban Xây dựng Đảng sẽ kiểm tra và kích hoạt quy trình tiếp theo.
                {uploadedCountResult > 0 && (
                  <span style={{ display: 'block', marginTop: '6px', color: 'var(--color-primary)' }}>
                    📎 Đã lưu kèm <strong>{uploadedCountResult}</strong> tệp minh chứng lên Hồ sơ số Google Drive.
                  </span>
                )}
              </p>
              <button type="button" className="btn btn-primary" onClick={handleResetNew}>
                + Gửi thêm hồ sơ khác
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {submitError && (
                <div className="alert alert-error" style={{ marginBottom: '14px' }}>
                  ⚠️ {submitError}
                </div>
              )}

              {ocrEnabled && (
                <div
                  style={{
                    background: 'var(--color-bg-secondary)',
                    border: '1px dashed var(--color-primary)',
                    borderRadius: '10px',
                    padding: '12px 14px',
                    marginBottom: '16px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px' }}>✨ Quét ảnh CCCD / Giấy chứng nhận Nhận thức Đảng</div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        AI tự điền nhanh thông tin từ ảnh chụp rõ nét (PNG/JPG/PDF ≤ 8MB)
                      </div>
                    </div>
                    <label className="btn btn-sm btn-secondary" style={{ cursor: isScanningOcr ? 'wait' : 'pointer', margin: 0 }}>
                      {isScanningOcr ? '⏳ Đang quét...' : '📷 Chọn ảnh / PDF'}
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleOcrUpload}
                        disabled={isScanningOcr}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>
                  {ocrNote && (
                    <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--color-primary)' }}>
                      💡 {ocrNote}
                    </div>
                  )}
                </div>
              )}

              {/* Honeypot field hidden from users */}
              <div style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }} aria-hidden="true">
                <label htmlFor="hp-website">Website</label>
                <input
                  id="hp-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label>Họ và tên đầy đủ *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ví dụ: Nguyễn Văn An"
                  value={formData.hoTen}
                  onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
                  required
                />
              </div>

              <div className="chibo-form-grid">
                <div className="form-group">
                  <label>Số Căn cước công dân (12 số) *</label>
                  <input
                    type="text"
                    className="form-input"
                    inputMode="numeric"
                    maxLength={12}
                    placeholder="079..."
                    value={formData.cccd}
                    onChange={(e) => setFormData({ ...formData, cccd: e.target.value.replace(/\D/g, '').slice(0, 12) })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Ngày sinh (dd/mm/yyyy)</label>
                  <input
                    type="date"
                    className="form-input"
                    value={formData.ngaySinh}
                    onChange={(e) => setFormData({ ...formData, ngaySinh: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Số điện thoại</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="0901234567"
                    value={formData.soDienThoai}
                    onChange={(e) => setFormData({ ...formData, soDienThoai: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Email</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="quanchung@email.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Ngày cấp GCN Nhận thức về Đảng</label>
                  <input
                    type="date"
                    className="form-input"
                    value={formData.thoiGianHocNhanThucDang}
                    onChange={(e) => handleHocDateChange(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Ngày hết hạn GCN (tự tính +60 tháng)</label>
                  <input
                    type="date"
                    className="form-input"
                    value={formData.thoiGianHetHanNhanThucDang}
                    onChange={(e) => setFormData({ ...formData, thoiGianHetHanNhanThucDang: e.target.value })}
                  />
                  {formData.thoiGianHetHanNhanThucDang && (
                    <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                      Hạn: {formatDateDDMMYYYY(formData.thoiGianHetHanNhanThucDang)}
                    </span>
                  )}
                </div>
              </div>

              <div
                style={{
                  marginTop: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--color-bg-secondary)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '8px' }}>
                  📎 Đính kèm giấy tờ vào Hồ sơ số (tùy chọn, PDF/Ảnh ≤ 8MB)
                </div>
                <div className="chibo-form-grid">
                  <div className="form-group">
                    <label>Loại giấy tờ</label>
                    <select
                      className="form-input"
                      value={attachDocType}
                      onChange={(e) => setAttachDocType(e.target.value)}
                    >
                      <option value="don_xin_vao_dang">Đơn xin vào Đảng</option>
                      <option value="ly_lich">Lý lịch người xin vào Đảng</option>
                      <option value="nhan_thuc_dang">Giấy chứng nhận Nhận thức Đảng</option>
                      <option value="khac">Giấy tờ liên quan khác (CCCD...)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Chọn tệp scan từ máy / điện thoại</label>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="form-input"
                      onChange={(e) => setAttachFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
                {(ocrFile || attachFile) && (
                  <div style={{ fontSize: '11px', color: 'var(--color-primary)', marginTop: '4px' }}>
                    {ocrFile ? `✓ Kèm ảnh quét OCR: ${ocrFile.name}  ` : ''}
                    {attachFile ? `✓ Kèm tệp: ${attachFile.name}` : ''}
                  </div>
                )}
              </div>

              <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? '⏳ Đang gửi thông tin...' : '📤 Gửi phiếu tự khai'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
