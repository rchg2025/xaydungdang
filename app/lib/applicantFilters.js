// =============================================
// Shared smart filtering & status helpers for Applicants
// =============================================

import { STATUSES } from './constants';
import { getCurrentStep } from './apiClient';
import { getEffectiveExpiryDate, getExpiryStatus } from './dateUtils';
import { matchesSmartVietnamese, normalizeVietnamese } from './textUtils';

export const DEFAULT_SMART_FILTERS = {
  searchTerm: '',
  chiBo: '',
  statuses: [],
  step: '',
  hocNhanThuc: '',
  hanNhanThuc: '',
  dateFrom: '',
  dateTo: '',
};

export const STATUS_FILTER_OPTIONS = [
  { value: 'dang_xu_ly', label: '🔄 Đang xử lý' },
  { value: 'da_gui', label: '📤 Đã gửi' },
  { value: 'hoan_thanh', label: '✅ Hoàn thành' },
  { value: 'cho_xu_ly', label: '⏳ Chờ xử lý' },
  { value: 'huy_ho_so', label: '❌ Hồ sơ bị từ chối' },
];

export function getApplicantStatus(a) {
  const quyTrinh = a?.quyTrinh || [];
  const hasHuy = quyTrinh.some((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (hasHuy) return 'huy_ho_so';
  const allDone = quyTrinh.length > 0 && quyTrinh.every((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI);
  if (allDone) return 'hoan_thanh';
  const hasDang = quyTrinh.some((s) => s.trangThai === STATUSES.DANG_XU_LY);
  if (hasDang) return 'dang_xu_ly';
  const hasGui = quyTrinh.some((s) => s.trangThai === STATUSES.DA_GUI);
  if (hasGui) return 'da_gui';
  return 'cho_xu_ly';
}

const isFilledValue = (val) => {
  const s = String(val || '').trim();
  return s !== '' && s !== '/';
};

export function filterApplicants(applicants, filters = DEFAULT_SMART_FILTERS) {
  const {
    searchTerm = '',
    chiBo = '',
    statuses = [],
    step = '',
    hocNhanThuc = '',
    hanNhanThuc = '',
    dateFrom = '',
    dateTo = '',
  } = filters;

  return (applicants || []).filter((a) => {
    if (searchTerm) {
      const normSearch = normalizeVietnamese(searchTerm);
      const matchName = matchesSmartVietnamese(a.hoTen, normSearch);
      const matchCccd = (a.cccd || '').toLowerCase().includes(normSearch);
      const matchChiBo = matchesSmartVietnamese(a.chiBoDangBo, normSearch);
      const matchSdt = (a.soDienThoai || '').toLowerCase().includes(normSearch);
      const matchEmail = (a.email || '').toLowerCase().includes(normSearch);
      if (!matchName && !matchCccd && !matchChiBo && !matchSdt && !matchEmail) return false;
    }

    if (chiBo) {
      if (!matchesSmartVietnamese(a.chiBoDangBo, chiBo)) return false;
    }

    if (statuses.length > 0) {
      if (!statuses.includes(getApplicantStatus(a))) return false;
    }

    if (step) {
      const current = getCurrentStep(a);
      if (String(current) !== String(step)) return false;
    }

    if (hocNhanThuc === 'da_hoc' && !isFilledValue(a.thoiGianHocNhanThucDang)) return false;
    if (hocNhanThuc === 'chua_hoc' && isFilledValue(a.thoiGianHocNhanThucDang)) return false;

    if (hanNhanThuc) {
      const expStatus = getExpiryStatus(getEffectiveExpiryDate(a));
      if (expStatus !== hanNhanThuc) return false;
    }

    if (dateFrom && (a.ngayTao || '') < dateFrom) return false;
    if (dateTo && (a.ngayTao || '') > dateTo) return false;

    return true;
  });
}

export function countActiveSmartFilters(filters = DEFAULT_SMART_FILTERS) {
  return (
    (filters.statuses?.length || 0) +
    (filters.chiBo ? 1 : 0) +
    (filters.step ? 1 : 0) +
    (filters.hocNhanThuc ? 1 : 0) +
    (filters.hanNhanThuc ? 1 : 0) +
    (filters.dateFrom ? 1 : 0) +
    (filters.dateTo ? 1 : 0)
  );
}
