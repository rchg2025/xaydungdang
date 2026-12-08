'use client';

import { useState } from 'react';
import { transferApplicantUnitAPI } from '../lib/apiClient';
import { getVNTodayISO } from '../lib/dateUtils';
import SmartCombobox from './SmartCombobox';

export default function UnitTransferModal({ applicant, chiBoList = [], onClose, onAlert, onTransferred }) {
  const [toChiBo, setToChiBo] = useState('');
  const [transferDate, setTransferDate] = useState(getVNTodayISO());
  const [introLetterNumber, setIntroLetterNumber] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!applicant) return null;

  const chiBoOptions = (chiBoList || [])
    .filter((c) => c.ten && c.ten !== applicant.chiBoDangBo)
    .map((c) => ({ value: c.ten, label: c.ten }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!toChiBo.trim()) {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn Chi bộ / Đảng bộ tiếp nhận mới.' });
      return;
    }
    setSubmitting(true);
    try {
      await transferApplicantUnitAPI(applicant.id, {
        toChiBo: toChiBo.trim(),
        transferDate,
        introLetterNumber: introLetterNumber.trim(),
        reason: reason.trim(),
      });
      onAlert?.({
        type: 'success',
        message: `Đã điều chuyển "${applicant.hoTen}" sang ${toChiBo.trim()} và ghi nhật ký chuyển sinh hoạt!`,
      });
      onTransferred?.();
      onClose?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>🔄 Điều chuyển Chi bộ / Chuyển sinh hoạt</h3>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              {applicant.hoTen} · Hiện tại: <strong>{applicant.chiBoDangBo}</strong>
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label>Chi bộ / Đảng bộ tiếp nhận mới *</label>
              <SmartCombobox
                allowCustom
                options={chiBoOptions}
                value={toChiBo}
                onChange={(val) => setToChiBo(val || '')}
                placeholder="Chọn hoặc gõ tên Chi bộ tiếp nhận..."
              />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Ngày chuyển sinh hoạt</label>
                <input
                  type="date"
                  className="form-input"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Số Giấy giới thiệu chuyển SHĐ</label>
                <input
                  type="text"
                  className="form-input"
                  value={introLetterNumber}
                  onChange={(e) => setIntroLetterNumber(e.target.value)}
                  placeholder="VD: 12-GGT/ĐU"
                />
              </div>
            </div>
            <div className="form-group">
              <label>Lý do điều chuyển / Ghi chú</label>
              <textarea
                rows={3}
                className="form-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Điều động công tác, chuyển nơi cư trú, tách/sáp nhập Chi bộ..."
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>Hủy</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !toChiBo.trim()}>
              {submitting ? '⏳ Đang chuyển...' : '✓ Xác nhận chuyển sinh hoạt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
