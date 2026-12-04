'use client';

export const DEFAULT_PAGE_SIZE = 10;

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
}) {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);
  const pageNumbers = getPageNumbers(safePage, totalPages);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
        Hiển thị {start}–{end} / {totalItems} {unitLabel}
      </span>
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
    </div>
  );
}
