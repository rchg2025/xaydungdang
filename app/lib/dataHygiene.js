import { normalizeVietnamese } from './textUtils';
import { getApplicantStatus } from './applicantFilters';
import { getEffectiveExpiryDate, getExpiryStatus, normalizeDateInput } from './dateUtils';
import { getCurrentStep } from './apiClient';

export const HYGIENE_CATEGORY_META = {
  duplicate_identity: {
    label: 'Trùng CCCD / Họ tên + Ngày sinh',
    icon: '🪪',
    severity: 'critical',
  },
  duplicate_phone: {
    label: 'Trùng Số điện thoại',
    icon: '📞',
    severity: 'high',
  },
  missing_cccd: {
    label: 'Thiếu / Sai định dạng CCCD',
    icon: '⚠️',
    severity: 'high',
  },
  missing_mentors: {
    label: 'Thiếu 2 Đảng viên giúp đỡ',
    icon: '🤝',
    severity: 'medium',
  },
  expired_ntd: {
    label: 'Hết hạn / Sắp hết hạn NTĐ (5 năm)',
    icon: '📚',
    severity: 'high',
  },
};

function normalizePhoneDigits(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

export function scanApplicantsDataHygiene(applicants = []) {
  const active = (applicants || []).filter((a) => a && a.trangThaiDuyet !== 'tu_choi');
  const issues = [];
  const counts = {
    duplicate_identity: 0,
    duplicate_phone: 0,
    missing_cccd: 0,
    missing_mentors: 0,
    expired_ntd: 0,
  };

  // 1. Group by normalized CCCD & normalized (hoTen + ngaySinh)
  const cccdMap = new Map();
  const nameDobMap = new Map();
  const phoneMap = new Map();

  for (const a of active) {
    const cccd = String(a.cccd || '').replace(/\s+/g, '');
    if (cccd) {
      if (!cccdMap.has(cccd)) cccdMap.set(cccd, []);
      cccdMap.get(cccd).push(a);
    }

    const normName = normalizeVietnamese(a.hoTen || '');
    const dob = normalizeDateInput(a.ngaySinh || '');
    if (normName && dob) {
      const key = `${normName}__${dob}`;
      if (!nameDobMap.has(key)) nameDobMap.set(key, []);
      nameDobMap.get(key).push(a);
    }

    const phone = normalizePhoneDigits(a.soDienThoai);
    if (phone.length >= 9) {
      if (!phoneMap.has(phone)) phoneMap.set(phone, []);
      phoneMap.get(phone).push(a);
    }
  }

  const flaggedDupIds = new Set();

  for (const [cccd, group] of cccdMap.entries()) {
    if (group.length < 2) continue;
    for (const a of group) {
      flaggedDupIds.add(a.id);
      counts.duplicate_identity += 1;
      const others = group.filter((x) => x.id !== a.id).map((x) => `${x.hoTen} (${x.chiBoDangBo})`);
      issues.push({
        id: `dup-cccd-${a.id}`,
        category: 'duplicate_identity',
        severity: 'critical',
        applicant: a,
        label: 'Trùng số CCCD',
        detail: `CCCD ${cccd} trùng với: ${others.slice(0, 2).join(', ')}`,
      });
    }
  }

  for (const group of nameDobMap.values()) {
    if (group.length < 2) continue;
    for (const a of group) {
      if (flaggedDupIds.has(a.id)) continue;
      counts.duplicate_identity += 1;
      const others = group.filter((x) => x.id !== a.id).map((x) => `${x.chiBoDangBo}`);
      issues.push({
        id: `dup-namedob-${a.id}`,
        category: 'duplicate_identity',
        severity: 'critical',
        applicant: a,
        label: 'Nghi trùng Họ tên + Ngày sinh',
        detail: `Cùng họ tên & ngày sinh (${a.ngaySinh}) với hồ sơ tại: ${others.slice(0, 2).join(', ')}`,
      });
    }
  }

  for (const [phone, group] of phoneMap.entries()) {
    if (group.length < 2) continue;
    for (const a of group) {
      counts.duplicate_phone += 1;
      const others = group.filter((x) => x.id !== a.id).map((x) => `${x.hoTen} (${x.chiBoDangBo})`);
      issues.push({
        id: `dup-phone-${a.id}`,
        category: 'duplicate_phone',
        severity: 'high',
        applicant: a,
        label: 'Trùng số điện thoại',
        detail: `SĐT ${phone} trùng với: ${others.slice(0, 2).join(', ')}`,
      });
    }
  }

  // 2. Per-record completeness & expiry checks
  for (const a of active) {
    const overall = getApplicantStatus(a);
    if (overall === 'huy_ho_so') continue;

    const cleanCccd = String(a.cccd || '').trim();
    if (!cleanCccd) {
      counts.missing_cccd += 1;
      issues.push({
        id: `no-cccd-${a.id}`,
        category: 'missing_cccd',
        severity: 'high',
        applicant: a,
        label: 'Thiếu số CCCD',
        detail: 'Chưa cập nhật số CCCD / CMND trong hồ sơ.',
      });
    } else if (!/^\d{9}$|^\d{12}$/.test(cleanCccd)) {
      counts.missing_cccd += 1;
      issues.push({
        id: `bad-cccd-${a.id}`,
        category: 'missing_cccd',
        severity: 'medium',
        applicant: a,
        label: 'CCCD sai định dạng',
        detail: `Giá trị "${cleanCccd}" không đúng 9 hoặc 12 chữ số.`,
      });
    }

    const currentStep = getCurrentStep(a);
    if (overall !== 'hoan_thanh' && currentStep >= 2) {
      const m1 = String(a.nguoiHuongDan1 || '').trim();
      const m2 = String(a.nguoiHuongDan2 || '').trim();
      if (!m1 || !m2) {
        const missingCount = !m1 && !m2 ? 2 : 1;
        counts.missing_mentors += 1;
        issues.push({
          id: `no-mentor-${a.id}`,
          category: 'missing_mentors',
          severity: 'medium',
          applicant: a,
          label: `Thiếu ${missingCount} Đảng viên giúp đỡ`,
          detail: !m1 && !m2
            ? 'Đang ở bước >= 2 nhưng chưa phân công 2 Đảng viên chính thức giúp đỡ.'
            : `Mới có 1 Đảng viên giúp đỡ (${m1 || m2}), cần đủ 2 người theo HD 05-HD/VPTW.`,
        });
      }
    }

    if (overall !== 'hoan_thanh') {
      const effExp = getEffectiveExpiryDate(a);
      const expStatus = getExpiryStatus(effExp);
      if (expStatus === 'expired' || expStatus === 'expiring_soon') {
        counts.expired_ntd += 1;
        issues.push({
          id: `exp-ntd-${a.id}`,
          category: 'expired_ntd',
          severity: expStatus === 'expired' ? 'critical' : 'high',
          applicant: a,
          label: expStatus === 'expired' ? 'Quá hạn Giấy CN Nhận thức Đảng' : 'Sắp hết hạn Nhận thức Đảng',
          detail: `Hạn 5 năm: ${effExp}. Cần kiểm tra gia hạn / học bồi dưỡng lại.`,
        });
      }
    }
  }

  const sevRank = { critical: 3, high: 2, medium: 1 };
  issues.sort((x, y) => (sevRank[y.severity] || 0) - (sevRank[x.severity] || 0));

  return {
    scannedCount: active.length,
    totalIssues: issues.length,
    counts,
    issues,
  };
}
