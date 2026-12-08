'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  fetchProbationReviewsAPI,
  createProbationReviewAPI,
  deleteProbationReviewAPI,
} from '../lib/apiClient';
import { getProbationMeta, getVNTodayISO, formatDateDDMMYYYY } from '../lib/dateUtils';
import SmartCombobox from './SmartCombobox';

const MILESTONE_OPTIONS = [
  { value: '3', label: 'Mốc 3 tháng dự bị' },
  { value: '6', label: 'Mốc 6 tháng dự bị' },
  { value: '9', label: 'Mốc 9 tháng dự bị' },
  { value: '12', label: 'Mốc 12 tháng (Xét chuyển chính thức)' },
];

const RATING_OPTIONS = [
  { value: 'dat', label: '✅ Đạt yêu cầu' },
  { value: 'can_co_gang', label: '⚠️ Cần phấn đấu thêm' },
  { value: 'vi_pham', label: '❌ Có khuyết điểm / vi phạm' },
];

const RATING_BADGE = {
  dat: { label: '✅ Đạt yêu cầu', cls: 'status-da_nhan_phan_hoi' },
  can_co_gang: { label: '⚠️ Cần cố gắng', cls: 'status-da_gui' },
  vi_pham: { label: '❌ Vi phạm', cls: 'status-huy_ho_so' },
};

export default function ProbationReviewModal({ applicant, onClose, onAlert }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [milestoneMonths, setMilestoneMonths] = useState('3');
  const [reviewDate, setReviewDate] = useState(getVNTodayISO());
  const [reviewerName, setReviewerName] = useState('');
  const [rating, setRating] = useState('dat');
  const [content, setContent] = useState('');

  const loadReviews = useCallback(async () => {
    if (!applicant?.id) return;
    setLoading(true);
    try {
      const list = await fetchProbationReviewsAPI(applicant.id);
      setReviews(Array.isArray(list) ? list : []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [applicant?.id, onAlert]);

  useEffect(() => {
    if (!applicant) return;
    setReviewerName([applicant.nguoiHuongDan1, applicant.nguoiHuongDan2].filter(Boolean).join(', '));
    loadReviews();
  }, [applicant, loadReviews]);

  if (!applicant) return null;

  const pm = getProbationMeta(applicant);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim()) {
      onAlert?.({ type: 'error', message: 'Vui lòng nhập nội dung nhận xét định kỳ.' });
      return;
    }
    setSaving(true);
    try {
      await createProbationReviewAPI(applicant.id, {
        milestoneMonths: Number(milestoneMonths || 3),
        reviewDate,
        reviewerName: reviewerName.trim(),
        rating,
        content: content.trim(),
      });
      onAlert?.({ type: 'success', message: `Đã lưu nhật ký nhận xét mốc ${milestoneMonths} tháng!` });
      setContent('');
      await loadReviews();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (reviewId) => {
    try {
      await deleteProbationReviewAPI(applicant.id, reviewId);
      onAlert?.({ type: 'success', message: 'Đã xóa bản ghi nhận xét.' });
      await loadReviews();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" style={{ maxWidth: '780px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>🎖️ Sổ Nhận xét Đảng viên Dự bị — {applicant.hoTen}</h3>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              {applicant.chiBoDangBo} · Kết nạp: {applicant.ngayKetNapDuBi || 'Chưa ghi nhận'}
              {pm?.dueDate ? ` · Đủ 12 tháng: ${pm.dueDate}` : ''}
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
          <form
            onSubmit={handleSubmit}
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.65rem' }}>
              ✍️ Ghi nhận xét định kỳ (3–6–9–12 tháng)
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Mốc đánh giá</label>
                <SmartCombobox
                  compact
                  allowCustom={false}
                  options={MILESTONE_OPTIONS}
                  value={milestoneMonths}
                  onChange={(v) => setMilestoneMonths(v || '3')}
                />
              </div>
              <div className="form-group">
                <label>Xếp loại định kỳ</label>
                <SmartCombobox
                  compact
                  allowCustom={false}
                  options={RATING_OPTIONS}
                  value={rating}
                  onChange={(v) => setRating(v || 'dat')}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Ngày nhận xét *</label>
                <input
                  type="date"
                  className="form-input"
                  value={reviewDate}
                  onChange={(e) => setReviewDate(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Đảng viên hướng dẫn / Người nhận xét</label>
                <input
                  type="text"
                  className="form-input"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder="Họ tên 2 đồng chí hướng dẫn hoặc Bí thư Chi bộ"
                />
              </div>
            </div>
            <div className="form-group">
              <label>Nội dung nhận xét ưu, khuyết điểm *</label>
              <textarea
                rows={3}
                className="form-input"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Ghi nhận lập trường tư tưởng, rèn luyện đạo đức, hoàn thành nhiệm vụ được giao..."
                required
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
                {saving ? '⏳ Đang lưu...' : '💾 Lưu nhật ký nhận xét'}
              </button>
            </div>
          </form>

          <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.5rem' }}>
            📚 Lịch sử nhận xét ({reviews.length})
          </div>
          {loading ? (
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>⏳ Đang tải...</div>
          ) : reviews.length === 0 ? (
            <div className="empty-state" style={{ padding: '1rem' }}>
              <p style={{ margin: 0 }}>Chưa có nhật ký nhận xét định kỳ 3–6–9–12 tháng nào.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {reviews.map((rev) => {
                const badge = RATING_BADGE[rev.rating] || RATING_BADGE.dat;
                return (
                  <div
                    key={rev.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '10px',
                      alignItems: 'flex-start',
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '4px' }}>
                        <span className="status-badge status-dang_xu_ly">Mốc {rev.milestoneMonths} tháng</span>
                        <span className={`status-badge ${badge.cls}`}>{badge.label}</span>
                        <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                          📅 {formatDateDDMMYYYY(rev.reviewDate)}
                        </span>
                        {rev.reviewerName && (
                          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                            · Người nhận xét: {rev.reviewerName}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 'var(--text-xs)', whiteSpace: 'pre-line', lineHeight: 1.5 }}>
                        {rev.content}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-danger"
                      onClick={() => handleDelete(rev.id)}
                      title="Xóa nhận xét này"
                    >
                      🗑️
                    </button>
                  </div>
                );
              })}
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
