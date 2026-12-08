'use client';

import { useState } from 'react';
import { fetchAiBottleneckInsights } from '../lib/apiClient';
import { DEFAULT_SMART_FILTERS } from '../lib/applicantFilters';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import { SparklesIcon } from './Icons';

const SEVERITY_STYLE = {
  high: { label: 'Nghiêm trọng', bg: 'rgba(220, 38, 38, 0.12)', color: '#ef4444', border: 'rgba(220, 38, 38, 0.35)' },
  critical: { label: 'Khẩn cấp', bg: 'rgba(220, 38, 38, 0.15)', color: '#ef4444', border: 'rgba(220, 38, 38, 0.4)' },
  medium: { label: 'Cần chú ý', bg: 'rgba(217, 119, 6, 0.12)', color: '#f59e0b', border: 'rgba(217, 119, 6, 0.35)' },
  low: { label: 'Theo dõi', bg: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.35)' },
};

export default function AiInsightsPanel({
  onApplyFilter,
  onSelectApplicantName,
  hideChiBoActions = false,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [collapsed, setCollapsed] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const handleAnalyze = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAiBottleneckInsights();
      setResult(res);
      setCollapsed(false);
    } catch (err) {
      setError(err.message || 'Không thể chạy phân tích AI.');
    } finally {
      setLoading(false);
    }
  };

  const insights = result?.insights;

  return (
    <div
      style={{
        marginTop: '1rem',
        borderRadius: '14px',
        border: '1px solid var(--color-border)',
        background: 'var(--color-bg-card)',
        padding: '1rem 1.2rem',
        boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, rgba(220,38,38,0.16), rgba(245,158,11,0.18))',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <SparklesIcon size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--text-base)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span>Radar Điểm nghẽn & Cảnh báo Rủi ro (Gemini AI)</span>
              {result?.piiMasked && (
                <span className="badge status-da_nhan_phan_hoi" style={{ fontSize: '11px', padding: '2px 8px' }}>
                  🛡️ Đã ẩn danh PII
                </span>
              )}
            </div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
              Tự động nhận diện bước kẹt lâu, Chi bộ cần đôn đốc và hồ sơ sắp hết hạn 5 năm Nhận thức Đảng.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {result && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? '▼ Mở rộng' : '▲ Thu gọn'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={handleAnalyze}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <SparklesIcon size={14} />
            <span>{loading ? 'Đang phân tích...' : result ? 'Phân tích lại' : 'Phân tích tiến độ ngay'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
          ❌ {error}
        </div>
      )}

      {insights && !collapsed && (
        <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Executive Summary */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: 'var(--color-bg-secondary)',
              borderLeft: '3px solid var(--color-primary)',
              fontSize: 'var(--text-sm)',
              lineHeight: 1.6,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              <strong>📋 Nhận định tổng quan</strong>
              <span>
                Ngày {result.generatedAtVN} · Model: {result.model}
                {result.fallbackUsed ? ' (tự động chuyển dự phòng)' : ''}
              </span>
            </div>
            <div>{insights.executiveSummary}</div>
          </div>

          {/* Bottlenecks + Unit Highlights Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.9rem' }}>
            {/* Bottlenecks */}
            <div style={{ border: '1px solid var(--color-border)', borderRadius: '10px', padding: '0.85rem' }}>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.6rem' }}>
                ⏳ Điểm nghẽn theo bước quy trình
              </div>
              {insights.bottlenecks?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {insights.bottlenecks.map((b, i) => {
                    const st = SEVERITY_STYLE[b.severity] || SEVERITY_STYLE.medium;
                    return (
                      <div
                        key={i}
                        style={{
                          padding: '0.65rem 0.75rem',
                          borderRadius: '8px',
                          background: 'var(--color-bg-secondary)',
                          border: `1px solid ${st.border}`,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                          <strong style={{ fontSize: 'var(--text-xs)' }}>
                            Bước {b.stepNumber}: {b.title}
                          </strong>
                          <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 7px', borderRadius: '999px', background: st.bg, color: st.color }}>
                            {st.label}
                          </span>
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                          {b.detail}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '11px', color: 'var(--color-primary)' }}>
                            💡 {b.recommendation}
                          </span>
                          {onApplyFilter && b.stepNumber > 0 && (
                            <button
                              type="button"
                              className="btn btn-xs btn-secondary"
                              onClick={() => onApplyFilter({ ...DEFAULT_SMART_FILTERS, step: String(b.stepNumber) })}
                            >
                              Lọc bước {b.stepNumber}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  Chưa ghi nhận điểm nghẽn nghiêm trọng.
                </div>
              )}
            </div>

            {/* Unit Highlights */}
            {!hideChiBoActions && (
              <div style={{ border: '1px solid var(--color-border)', borderRadius: '10px', padding: '0.85rem' }}>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.6rem' }}>
                  🏛️ Tình hình theo Chi bộ / Đảng bộ
                </div>
                {insights.unitHighlights?.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {insights.unitHighlights.map((u, i) => {
                      const needAttn = u.status === 'needs_attention';
                      return (
                        <div
                          key={i}
                          style={{
                            padding: '0.6rem 0.75rem',
                            borderRadius: '8px',
                            background: 'var(--color-bg-secondary)',
                            border: '1px solid var(--color-border)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>{needAttn ? '🟡' : '🟢'}</span>
                              <span>{u.chiBo}</span>
                            </div>
                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                              {u.note}
                            </div>
                          </div>
                          {onApplyFilter && (
                            <button
                              type="button"
                              className="btn btn-xs btn-secondary"
                              onClick={() => onApplyFilter({ ...DEFAULT_SMART_FILTERS, chiBo: u.chiBo })}
                              style={{ flexShrink: 0 }}
                            >
                              Lọc
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                    Các Chi bộ đều đang giữ tiến độ ổn định.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Priority Cases */}
          {insights.priorityCases?.length > 0 && (() => {
            const totalCases = insights.priorityCases.length;
            const effSize = pageSize >= totalCases ? Math.max(1, totalCases) : pageSize;
            const totalPages = Math.max(1, Math.ceil(totalCases / effSize));
            const safePage = Math.min(page, totalPages);
            const pagedCases = insights.priorityCases.slice((safePage - 1) * effSize, safePage * effSize);
            return (
            <div style={{ border: '1px solid var(--color-border)', borderRadius: '10px', padding: '0.85rem' }}>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '0.6rem' }}>
                🚨 Hồ sơ cần ưu tiên rà soát ({totalCases})
              </div>
              <div className="data-table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mức độ</th>
                      <th>Họ và tên</th>
                      <th>Chi bộ / Đảng bộ</th>
                      <th>Bước hiện tại</th>
                      <th>Vấn đề & Đề xuất</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedCases.map((c, idx) => {
                      const st = SEVERITY_STYLE[c.urgency] || SEVERITY_STYLE.medium;
                      return (
                        <tr key={c.applicantId || c.refId || idx}>
                          <td>
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: st.bg, color: st.color, whiteSpace: 'nowrap' }}>
                              {st.label}
                            </span>
                          </td>
                          <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{c.hoTen}</td>
                          <td>{c.chiBoDangBo}</td>
                          <td style={{ fontSize: 'var(--text-xs)' }}>
                            Bước {c.currentStep}: {c.currentStepName}
                            {c.daysInStep != null && (
                              <div style={{ color: 'var(--color-text-muted)' }}>{c.daysInStep} ngày tại bước</div>
                            )}
                          </td>
                          <td style={{ fontSize: 'var(--text-xs)' }}>
                            <div>{c.reason}</div>
                            <div style={{ color: 'var(--color-primary)', marginTop: '2px' }}>→ {c.nextAction}</div>
                          </td>
                          <td>
                            {onSelectApplicantName && (
                              <button
                                type="button"
                                className="btn btn-xs btn-secondary"
                                onClick={() => onSelectApplicantName(c.hoTen)}
                              >
                                Xem hồ sơ
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={safePage}
                totalItems={totalCases}
                pageSize={pageSize}
                unitLabel="hồ sơ"
                onPage={setPage}
                onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
              />
            </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
