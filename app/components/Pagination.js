'use client';

import SmartCombobox from './SmartCombobox';

export const DEFAULT_PAGE_SIZE = 10;
export const ALL_PAGE_SIZE = 999999;

const PAGE_SIZE_OPTIONS = [
  { value: '10', label: '10 dòng' },
  { value: '20', label: '20 dòng' },
  { value: '50', label: '50 dòng' },
  { value: '100', label: '100 dòng' },
  { value: String(ALL_PAGE_SIZE), label: 'Tất cả' },
];

function getPageNumbers(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis-left');
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < total - 1) pages.push('ellipsis-right');
  pages.push(total);
  return pages;
}

export default function Pagination({
  page,
  totalItems,
  pageSize = DEFAULT_PAGE_SIZE,
  unitLabel = 'hồ sơ',
  onPage,
  onPageSizeChange,
}) {
  if (totalItems <= DEFAULT_PAGE_SIZE) return null;

  const effectiveSize = pageSize >= totalItems ? totalItems : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * effectiveSize + 1;
  const end = Math.min(safePage * effectiveSize, totalItems);
  const pageNumbers = getPageNumbers(safePage, totalPages);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
          Hiển thị {start}–{end} / {totalItems} {unitLabel}
        </span>
        {onPageSizeChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
              Hiển thị:
            </span>
            <div style={{ width: '115px' }}>
              <SmartCombobox
                compact
                allowCustom={false}
                options={PAGE_SIZE_OPTIONS}
                value={String(pageSize)}
                onChange={(val) => {
                  const next = Number(val) || DEFAULT_PAGE_SIZE;
                  onPageSizeChange(next);
                }}
                placeholder="10 dòng"
              />
            </div>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="pagination" style={{ padding: '0', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="page-btn"
            onClick={() => onPage(Math.max(1, safePage - 1))}
            disabled={safePage === 1}
          >
            ← Trước
          </button>
          {pageNumbers.map((item) =>
            typeof item === 'string' ? (
              <span key={item} style={{ padding: '0 4px', color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className={`page-btn ${safePage === item ? 'active' : ''}`}
                onClick={() => onPage(item)}
              >
                {item}
              </button>
            )
          )}
          <button
            type="button"
            className="page-btn"
            onClick={() => onPage(Math.min(totalPages, safePage + 1))}
            disabled={safePage === totalPages}
          >
            Tiếp →
          </button>
        </div>
      )}
    </div>
  );
}
