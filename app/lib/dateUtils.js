// =============================================
// Shared Date Formatting, Timezone (UTC+7 Asia/Ho_Chi_Minh) & Expiry Utilities
// =============================================

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Extract calendar & clock components in UTC+7 (Asia/Ho_Chi_Minh).
 */
export function getVNDateParts(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const weekday = WEEKDAY_MAP[map.weekday] ?? 0;
  const quarter = Math.floor((month - 1) / 3) + 1;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    quarter,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    dmyStr: `${pad2(day)}/${pad2(month)}/${year}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    shortTimeStr: `${pad2(hour)}:${pad2(minute)}`,
    monthStr: `${year}-${pad2(month)}`,
    quarterStr: `${year}-Q${quarter}`,
    stamp: `${year}${pad2(month)}${pad2(day)}-${pad2(hour)}${pad2(minute)}${pad2(second)}`,
  };
}

export function getVNTodayISO(date = new Date()) {
  return getVNDateParts(date)?.dateStr || '';
}

export function getVNDateString(date = new Date()) {
  return getVNDateParts(date)?.dmyStr || '';
}

export function getVNTimeString(date = new Date()) {
  return getVNDateParts(date)?.timeStr || '';
}

export function getVNDateTimeString(input = new Date(), includeSeconds = false) {
  if (!input) return '—';
  const parts = getVNDateParts(input);
  if (!parts) return String(input);
  return includeSeconds
    ? `${parts.dmyStr} ${parts.timeStr}`
    : `${parts.dmyStr} ${parts.shortTimeStr}`;
}

export function getVNYear(date = new Date()) {
  return getVNDateParts(date)?.year || 2026;
}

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
 * Classify expiry date relative to today in Asia/Ho_Chi_Minh (UTC+7):
 * 'valid' | 'expiring_soon' | 'expired' | 'none'
 */
export function getExpiryStatus(expiryStr) {
  const parsed = parseFlexibleDate(expiryStr);
  if (!parsed) return 'none';

  const vnNow = getVNDateParts(new Date());
  const today = new Date(vnNow.year, vnNow.month - 1, vnNow.day);
  const diffDays = Math.floor((parsed.date - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'expired';
  if (diffDays <= 180) return 'expiring_soon';
  return 'valid';
}

/**
 * Add calendar months (default +12 months for party probation period) formatted as dd/mm/yyyy.
 */
export function calculateProbationEndDate(val, months = 12) {
  const parsed = parseFlexibleDate(val);
  if (!parsed) return '';

  const totalMonths = (parsed.month - 1) + months;
  const targetYear = parsed.year + Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDayInMonth = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(parsed.day, maxDayInMonth);

  return `${pad2(targetDay)}/${pad2(targetMonth)}/${targetYear}`;
}

export function getEffectiveProbationEndDate(applicant) {
  const stored = normalizeDateInput(applicant?.ngayChuyenChinhThucDuKien);
  if (stored) return stored;
  return calculateProbationEndDate(applicant?.ngayKetNapDuBi, 12);
}

/**
 * Compute probationary lifecycle status in Asia/Ho_Chi_Minh (UTC+7):
 * - 'official': already became official member (ngayChuyenChinhThuc set)
 * - 'overdue': past expected transfer date without official date
 * - 'due_soon': <= 30 days remaining until 12-month mark
 * - 'approaching': 31..90 days remaining
 * - 'in_probation': > 90 days remaining
 * - 'none': not yet admitted as probationary member
 */
export function getProbationMeta(applicant) {
  const officialDate = normalizeDateInput(applicant?.ngayChuyenChinhThuc);
  const startDate = normalizeDateInput(applicant?.ngayKetNapDuBi);
  const dueDate = getEffectiveProbationEndDate(applicant);

  if (officialDate) {
    return { status: 'official', startDate, dueDate, officialDate, daysRemaining: null };
  }

  const parsedDue = parseFlexibleDate(dueDate);
  if (!parsedDue) {
    if (startDate) {
      return { status: 'in_probation', startDate, dueDate: '', officialDate: '', daysRemaining: null };
    }
    return { status: 'none', startDate: '', dueDate: '', officialDate: '', daysRemaining: null };
  }

  const vnNow = getVNDateParts(new Date());
  const today = new Date(vnNow.year, vnNow.month - 1, vnNow.day);
  const diffDays = Math.floor((parsedDue.date - today) / (1000 * 60 * 60 * 24));

  let status = 'in_probation';
  if (diffDays < 0) status = 'overdue';
  else if (diffDays <= 30) status = 'due_soon';
  else if (diffDays <= 90) status = 'approaching';

  return { status, startDate, dueDate, officialDate: '', daysRemaining: diffDays };
}
