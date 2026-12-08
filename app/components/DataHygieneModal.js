'use client';

import { useMemo, useState } from 'react';
import { HYGIENE_CATEGORY_META, scanApplicantsDataHygiene } from '../lib/dataHygiene';
import Pagination from './Pagination';

export default function DataHygieneModal({
  open,
  onClose,
  applicants = [],
  onEditApplicant,
  onOpenProcess,
}) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const report = useMemo(() => {
    if (!open) return { scannedCount: 0, totalIssues: 0, counts: {}, issues: [] };
    return scanApplicantsDataHygiene(applicants);
  }, [open, applicants]);

  const filteredIssues = useMemo(() => {
    if (selectedCategory === 'all') return report.issues;
    return report.issues.filter((i) => i.category === selectedCategory);
  }, [report.issues, selectedCategory]);

  if (!open) return null;

  const totalPages = Math.max(1, Math.ceil(filteredIssues.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredIssues.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: '780px', width: '95%' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0 }}>🧹 Rà soát chất lượng Dữ liệu ({report.scannedCount} hồ sơ)</h3>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Tự động phát hiện trùng lặp CCCD / SĐT, thiếu Đảng viên giúp đỡ và Giấy CN Nhận thức Đảng hết hạn
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
          {/* Category filter pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <button
              type="button"
              className={`btn btn-sm ${selectedCategory === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setSelectedCategory('all'); setPage(1); }}
            >
              Tất cả ({report.totalIssues})
            </button>
            {Object.entries(HYGIENE_CATEGORY_META).map(([catKey, meta]) => (
              <button
                key={catKey}
                type="button"
                className={`btn btn-sm ${selectedCategory === catKey ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => { setSelectedCategory(catKey); setPage(1); }}
              >
                {meta.icon} {meta.label} ({report.counts[catKey] || 0})
              </button>
            ))}
          </div>

          {filteredIssues.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 16px' }}>
              <div className="empty-state-icon">✅</div>
              <h3>Dữ liệu sạch!</h3>
              <p>Không phát hiện bất thường nào trong nhóm tiêu chí đang chọn.</p>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {pageItems.map((issue) => {
                  const sevClass =
                    issue.severity === 'critical'
                      ? 'status-huy_ho_so'
                      : issue.severity === 'high'
                      ? 'status-da_gui'
                      : 'status-dang_xu_ly';
                  return (
                    <div
                      key={issue.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'var(--color-bg-secondary)',
                        border: '1px solid var(--color-border)',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '220px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span className={`status-badge ${sevClass}`} style={{ fontSize: '10px', padding: '1px 6px' }}>
                            {issue.label}
                          </span>
                          <strong style={{ fontSize: 'var(--text-sm)' }}>{issue.applicant?.hoTen}</strong>
                          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            · {issue.applicant?.chiBoDangBo}
                          </span>
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                          {issue.detail}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                        {onEditApplicant && (
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={() => {
                              onClose();
                              onEditApplicant(issue.applicant);
                            }}
                          >
                            ✏️ Sửa hồ sơ
                          </button>
                        )}
                        {onOpenProcess && issue.applicant?.trangThaiDuyet === 'da_duyet' && (
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={() => {
                              onClose();
                              onOpenProcess(issue.applicant);
                            }}
                          >
                            📋 Tiến độ
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <Pagination
                page={safePage}
                totalItems={filteredIssues.length}
                pageSize={pageSize}
                onPage={setPage}
                onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
                pageSizeOptions={[10, 20, 50]}
              />
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
