// =============================================
// Shared smart filtering & status helpers for Applicants
// =============================================

import { STATUSES } from './constants';
import { getCurrentStep } from './apiClient';
import { getEffectiveExpiryDate, getExpiryStatus, getProbationMeta } from './dateUtils';
import { matchesSmartVietnamese, normalizeVietnamese } from './textUtils';

export const DEFAULT_SMART_FILTERS = {
  searchTerm: '',
  chiBo: '',
  statuses: [],
  step: '',
  hocNhanThuc: '',
  hanNhanThuc: '',
  probationStatus: '',
  dateFrom: '',
  dateTo: '',
  completedFrom: '',
  completedTo: '',
};

export const STATUS_FILTER_OPTIONS = [
  { value: 'dang_xu_ly', label: 'Đang xử lý', dotColor: '#c98f00' },
  { value: 'da_gui', label: 'Đã gửi', dotColor: '#d97706' },
  { value: 'hoan_thanh', label: 'Hoàn thành', dotColor: '#15803d' },
  { value: 'cho_xu_ly', label: 'Chờ xử lý', dotColor: '#c41e2a' },
  { value: 'huy_ho_so', label: 'Hồ sơ bị từ chối', dotColor: '#991b1b' },
];

export function isApprovedApplicant(a) {
  return !a?.trangThaiDuyet || a.trangThaiDuyet === 'da_duyet';
}

export function getApplicantCertExpiryStatus(a) {
  const rawStatus = getExpiryStatus(getEffectiveExpiryDate(a));
  if (getApplicantStatus(a) === 'hoan_thanh' && (rawStatus === 'expired' || rawStatus === 'expiring_soon')) {
    return 'valid';
  }
  return rawStatus;
}

export function getApplicantStatus(a) {
  const quyTrinh = a?.quyTrinh || [];
  if (quyTrinh.length === 0) return 'cho_xu_ly';
  const hasHuy = quyTrinh.some((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (hasHuy) return 'huy_ho_so';
  const allDone = quyTrinh.every((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI);
  if (allDone) return 'hoan_thanh';
  const hasDang = quyTrinh.some((s) => s.trangThai === STATUSES.DANG_XU_LY);
  if (hasDang) return 'dang_xu_ly';
  const hasGui = quyTrinh.some((s) => s.trangThai === STATUSES.DA_GUI);
  if (hasGui) return 'da_gui';
  const hasDone = quyTrinh.some((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI);
  if (hasDone) return 'dang_xu_ly';
  return 'cho_xu_ly';
}

const isFilledValue = (val) => {
  const s = String(val || '').trim();
  return s !== '' && s !== '/';
};

function toComparableISODate(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

/**
 * Return completion (party admission) timestamp info from the final process step
 * when an applicant has completed every step in their workflow.
 */
export function getCompletionInfo(applicant) {
  const quyTrinh = applicant?.quyTrinh || [];
  if (quyTrinh.length === 0) {
    return { isCompleted: false, date: '', time: '', stepNumber: null, stepName: '', updater: '' };
  }
  const allDone = quyTrinh.every((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI);
  if (!allDone) {
    return { isCompleted: false, date: '', time: '', stepNumber: null, stepName: '', updater: '' };
  }

  const ordered = [...quyTrinh].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  const finalStep = ordered[ordered.length - 1];
  let date = toComparableISODate(finalStep?.ngayCapNhat);
  let time = String(finalStep?.gioCapNhat || '').trim();
  let updater = String(finalStep?.nguoiCapNhat || '').trim();

  if (!date) {
    let best = null;
    ordered.forEach((s) => {
      const iso = toComparableISODate(s?.ngayCapNhat);
      if (iso && (!best || iso > best.date)) {
        best = {
          date: iso,
          time: String(s?.gioCapNhat || '').trim(),
          updater: String(s?.nguoiCapNhat || '').trim(),
        };
      }
    });
    if (best) {
      date = best.date;
      if (!time) time = best.time;
      if (!updater) updater = best.updater;
    }
  }

  return {
    isCompleted: true,
    date,
    time,
    stepNumber: finalStep?.soThuTu ?? ordered.length,
    stepName: finalStep?.tenQuyTrinh || '',
    updater,
  };
}

export function filterApplicants(applicants, filters = DEFAULT_SMART_FILTERS) {
  const {
    searchTerm = '',
    chiBo = '',
    statuses = [],
    step = '',
    hocNhanThuc = '',
    hanNhanThuc = '',
    probationStatus = '',
    dateFrom = '',
    dateTo = '',
    completedFrom = '',
    completedTo = '',
  } = filters;

  return (applicants || []).filter((a) => {
    if (searchTerm) {
      const normSearch = normalizeVietnamese(searchTerm);
      const matchName = matchesSmartVietnamese(a.hoTen, normSearch);
      const matchCccd = (a.cccd || '').toLowerCase().includes(normSearch);
      const matchChiBo = matchesSmartVietnamese(a.chiBoDangBo, normSearch);
      const matchSdt = (a.soDienThoai || '').toLowerCase().includes(normSearch);
      const matchEmail = (a.email || '').toLowerCase().includes(normSearch);
      const matchMentor = matchesSmartVietnamese(a.nguoiHuongDan1 || '', normSearch) || matchesSmartVietnamese(a.nguoiHuongDan2 || '', normSearch);
      const matchDecision = (a.soTheDangQuyetDinh || '').toLowerCase().includes(normSearch);
      if (!matchName && !matchCccd && !matchChiBo && !matchSdt && !matchEmail && !matchMentor && !matchDecision) return false;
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
      const expStatus = getApplicantCertExpiryStatus(a);
      if (expStatus !== hanNhanThuc) return false;
    }

    if (probationStatus) {
      const pm = getProbationMeta(a);
      if (probationStatus === 'due_or_overdue') {
        if (pm.status !== 'due_soon' && pm.status !== 'overdue') return false;
      } else if (pm.status !== probationStatus) {
        return false;
      }
    }

    if (dateFrom && (a.ngayTao || '') < dateFrom) return false;
    if (dateTo && (a.ngayTao || '') > dateTo) return false;

    if (completedFrom || completedTo) {
      const completion = getCompletionInfo(a);
      if (!completion.isCompleted || !completion.date) return false;
      if (completedFrom && completion.date < completedFrom) return false;
      if (completedTo && completion.date > completedTo) return false;
    }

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
    (filters.probationStatus ? 1 : 0) +
    (filters.dateFrom ? 1 : 0) +
    (filters.dateTo ? 1 : 0) +
    (filters.completedFrom ? 1 : 0) +
    (filters.completedTo ? 1 : 0)
  );
}

/**
 * Compute comprehensive aggregate statistics for applicants & process steps.
 */
export function computeApplicantDashboardStats(applicants = [], templates = []) {
  const approvedApplicants = (applicants || []).filter(isApprovedApplicant);
  const stepMap = new Map();
  (templates || []).forEach((t) => {
    stepMap.set(t.soThuTu, {
      soThuTu: t.soThuTu,
      shortLabel: `B${t.soThuTu}`,
      stepLabel: `Bước ${t.soThuTu}`,
      tenQuyTrinh: t.tenQuyTrinh,
      currentCount: 0,
      daXong: 0,
      dangXuLy: 0,
      daGui: 0,
      chuaBatDau: 0,
      tuChoi: 0,
      total: 0,
    });
  });

  const tongSo = approvedApplicants.length;
  let dangXuLy = 0;
  let daGui = 0;
  let daHoanThanh = 0;
  let choXuLy = 0;
  let daHuy = 0;
  let totalProgressSum = 0;
  let daHoc = 0;
  let chuaHoc = 0;
  const hanNhanThuc = { valid: 0, expiring_soon: 0, expired: 0, none: 0 };
  const probationCounts = { in_probation: 0, approaching: 0, due_soon: 0, overdue: 0, official: 0, none: 0 };
  const chiBoMap = new Map();

  approvedApplicants.forEach((a) => {
    const quyTrinh = a?.quyTrinh || [];
    const st = getApplicantStatus(a);

    if (st === 'huy_ho_so') daHuy++;
    else if (st === 'hoan_thanh') daHoanThanh++;
    else if (st === 'dang_xu_ly') dangXuLy++;
    else if (st === 'da_gui') {
      dangXuLy++;
      daGui++;
    } else choXuLy++;

    if (quyTrinh.length > 0) {
      const doneSteps = quyTrinh.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
      totalProgressSum += (doneSteps / quyTrinh.length) * 100;
    }

    if (isFilledValue(a.thoiGianHocNhanThucDang)) daHoc++;
    else chuaHoc++;

    const expStatus = getApplicantCertExpiryStatus(a);
    hanNhanThuc[expStatus] = (hanNhanThuc[expStatus] || 0) + 1;

    const probStatus = getProbationMeta(a).status;
    probationCounts[probStatus] = (probationCounts[probStatus] || 0) + 1;

    const cbName = (a.chiBoDangBo || 'Chưa phân loại').trim();
    if (!chiBoMap.has(cbName)) {
      chiBoMap.set(cbName, {
        ten: cbName,
        total: 0,
        daHoanThanh: 0,
        dangXuLy: 0,
        choXuLy: 0,
        daHuy: 0,
      });
    }
    const cbEntry = chiBoMap.get(cbName);
    cbEntry.total++;
    if (st === 'huy_ho_so') cbEntry.daHuy++;
    else if (st === 'hoan_thanh') cbEntry.daHoanThanh++;
    else if (st === 'dang_xu_ly' || st === 'da_gui') cbEntry.dangXuLy++;
    else cbEntry.choXuLy++;

    // Ensure every step in applicant exists in stepMap
    quyTrinh.forEach((s) => {
      if (!stepMap.has(s.soThuTu)) {
        stepMap.set(s.soThuTu, {
          soThuTu: s.soThuTu,
          shortLabel: `B${s.soThuTu}`,
          stepLabel: `Bước ${s.soThuTu}`,
          tenQuyTrinh: s.tenQuyTrinh || `Bước ${s.soThuTu}`,
          currentCount: 0,
          daXong: 0,
          dangXuLy: 0,
          daGui: 0,
          chuaBatDau: 0,
          tuChoi: 0,
          total: 0,
        });
      }
      const entry = stepMap.get(s.soThuTu);
      entry.total++;
      if (s.trangThai === STATUSES.DA_NHAN_PHAN_HOI) entry.daXong++;
      else if (s.trangThai === STATUSES.DANG_XU_LY) entry.dangXuLy++;
      else if (s.trangThai === STATUSES.DA_GUI) entry.daGui++;
      else if (s.trangThai === STATUSES.HUY_HO_SO) entry.tuChoi++;
      else entry.chuaBatDau++;
    });

    if (st !== 'huy_ho_so' && st !== 'hoan_thanh' && quyTrinh.length > 0) {
      const curStep = getCurrentStep(a);
      if (curStep > 0 && stepMap.has(curStep)) {
        stepMap.get(curStep).currentCount++;
      }
    }
  });

  const stepStats = Array.from(stepMap.values()).sort((a, b) => a.soThuTu - b.soThuTu);
  const chiBoStats = Array.from(chiBoMap.values()).sort(
    (a, b) => b.total - a.total || a.ten.localeCompare(b.ten, 'vi')
  );

  return {
    tongSo,
    dangXuLy,
    daGui,
    daHoanThanh,
    choXuLy,
    daHuy,
    avgProgress: tongSo > 0 ? Math.round(totalProgressSum / tongSo) : 0,
    hocNhanThuc: { daHoc, chuaHoc },
    hanNhanThuc,
    probationCounts,
    stepStats,
    chiBoStats,
  };
}
