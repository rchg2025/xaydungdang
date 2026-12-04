// =============================================
// Shared smart filtering & status helpers for Applicants
// =============================================

import { STATUSES } from './constants';
import { getCurrentStep } from './apiClient';

export const DEFAULT_SMART_FILTERS = {
  searchTerm: '',
  chiBo: '',
  statuses: [],
  step: '',
  hocNhanThuc: '',
  vietLyLich: '',
  thamTra: '',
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
    vietLyLich = '',
    thamTra = '',
    dateFrom = '',
    dateTo = '',
  } = filters;

  return (applicants || []).filter((a) => {
    if (searchTerm) {
      const t = searchTerm.toLowerCase();
      const matchName = (a.hoTen || '').toLowerCase().includes(t);
      const matchCccd = (a.cccd || '').toLowerCase().includes(t);
      const matchChiBo = (a.chiBoDangBo || '').toLowerCase().includes(t);
      const matchSdt = (a.soDienThoai || '').toLowerCase().includes(t);
      const matchEmail = (a.email || '').toLowerCase().includes(t);
      if (!matchName && !matchCccd && !matchChiBo && !matchSdt && !matchEmail) return false;
    }

    if (chiBo) {
      const c = chiBo.toLowerCase().trim();
      if (!(a.chiBoDangBo || '').toLowerCase().includes(c)) return false;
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

    if (vietLyLich) {
      const val = String(a.vietLyLich || '').trim().toLowerCase();
      if (vietLyLich === 'da_viet' && !val.includes('đã viết')) return false;
      if (vietLyLich === 'chua_viet' && val.includes('đã viết')) return false;
    }

    if (thamTra) {
      const val = String(a.thamTraXacMinh || '').trim().toLowerCase();
      if (thamTra === 'dang_xac_minh' && !val.includes('đang xác minh')) return false;
      if (thamTra === 'dang_tham_tra' && !val.includes('đang thẩm tra')) return false;
      if (thamTra === 'da_tham_tra' && !val.includes('đã thẩm tra')) return false;
      if (thamTra === 'chua_co' && isFilledValue(val)) return false;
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
    (filters.vietLyLich ? 1 : 0) +
    (filters.thamTra ? 1 : 0) +
    (filters.dateFrom ? 1 : 0) +
    (filters.dateTo ? 1 : 0)
  );
}
