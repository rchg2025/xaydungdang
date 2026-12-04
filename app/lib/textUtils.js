// =============================================
// Vietnamese Text Normalization & Smart Matching
// =============================================

export function normalizeVietnamese(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Accent-insensitive smart match:
 * Matches if normalized target contains normalized query,
 * or if every whitespace-separated token in query appears in normalized target.
 */
export function matchesSmartVietnamese(target, query) {
  const normQuery = normalizeVietnamese(query);
  if (!normQuery) return true;

  const normTarget = normalizeVietnamese(target);
  if (!normTarget) return false;

  if (normTarget.includes(normQuery)) return true;

  const tokens = normQuery.split(' ').filter(Boolean);
  return tokens.length > 1 && tokens.every((token) => normTarget.includes(token));
}
