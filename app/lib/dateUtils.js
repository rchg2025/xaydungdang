// =============================================
// Shared Date Formatting & Expiry Utilities (dd/mm/yyyy)
// =============================================

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Parse YYYY-MM-DD, DD/MM/YYYY, or DD-MM-YYYY into { day, month, year, date }.
 * Returns null for empty strings, year-only values ("2007"), or text ("Đã học").
 */
export function parseFlexibleDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;

  let year, month, day;
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmyMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    year = Number(dmyMatch[3]);
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return { day, month, year, date };
}

/**
 * Format a date string as dd/mm/yyyy for UI display.
 * Preserves 4-digit years ("1999"), text labels ("Đã học"), and returns "—" when empty.
 */
export function formatDateDDMMYYYY(val) {
  if (!val) return '—';
  const s = String(val).trim();
  if (!s) return '—';
  if (/^\d{4}$/.test(s)) return s;
  const parsed = parseFlexibleDate(s);
  if (parsed) {
    return `${pad2(parsed.day)}/${pad2(parsed.month)}/${parsed.year}`;
  }
  return s;
}

/**
 * Normalize a stored/input date to dd/mm/yyyy when it is a full calendar date,
 * otherwise return trimmed string (e.g. "", "1999", "Đã học").
 */
export function normalizeDateInput(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (!s) return '';
  const parsed = parseFlexibleDate(s);
  if (parsed) {
    return `${pad2(parsed.day)}/${pad2(parsed.month)}/${parsed.year}`;
  }
  return s;
}

/**
 * Calculate expiry date (+5 years by default) formatted as dd/mm/yyyy.
 * Returns "" if input is not a full date.
 */
export function calculateExpiryDate(val, years = 5) {
  const parsed = parseFlexibleDate(val);
  if (!parsed) return '';

  const targetYear = parsed.year + years;
  let targetDay = parsed.day;
  // Handle Feb 29 on non-leap target year
  if (parsed.month === 2 && parsed.day === 29) {
    const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
    if (!isLeap) targetDay = 28;
  }

  return `${pad2(targetDay)}/${pad2(parsed.month)}/${targetYear}`;
}

export function getEffectiveExpiryDate(applicant) {
  const stored = normalizeDateInput(applicant?.thoiGianHetHanNhanThucDang);
  if (stored) return stored;
  return calculateExpiryDate(applicant?.thoiGianHocNhanThucDang);
}

/**
 * Classify expiry date relative to today: 'valid' | 'expiring_soon' | 'expired' | 'none'
 */
export function getExpiryStatus(expiryStr) {
  const parsed = parseFlexibleDate(expiryStr);
  if (!parsed) return 'none';

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((parsed.date - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'expired';
  if (diffDays <= 180) return 'expiring_soon';
  return 'valid';
}
