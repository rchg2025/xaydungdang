import prisma from './prisma';

export const PUBLIC_MASK_PII_KEY = 'PUBLIC_MASK_PII';
export const PUBLIC_REQUIRE_LAST4_KEY = 'PUBLIC_REQUIRE_LAST4_CCCD';

export async function getPublicSecuritySettings() {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: [PUBLIC_MASK_PII_KEY, PUBLIC_REQUIRE_LAST4_KEY] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const maskPii = map.has(PUBLIC_MASK_PII_KEY) ? map.get(PUBLIC_MASK_PII_KEY) !== 'false' : true;
  const requireLast4 = map.get(PUBLIC_REQUIRE_LAST4_KEY) === 'true';
  return { maskPii, requireLast4 };
}

export function maskCccd(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  if (s.length <= 8) return `••••${s.slice(-4)}`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function maskPhone(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return `${s.slice(0, 3)}••••${s.slice(-3)}`;
}

export function sanitizeApplicantForPublic(applicant, { maskPii = true } = {}) {
  if (!applicant) return applicant;
  const sanitized = {
    id: applicant.id,
    hoTen: applicant.hoTen,
    cccd: maskPii ? maskCccd(applicant.cccd) : (applicant.cccd || ''),
    ngaySinh: applicant.ngaySinh || '',
    soDienThoai: maskPii ? maskPhone(applicant.soDienThoai) : (applicant.soDienThoai || ''),
    chiBoDangBo: applicant.chiBoDangBo || '',
    ngayTao: applicant.ngayTao,
    updatedAt: applicant.updatedAt,
    createdAt: applicant.createdAt,
    trangThaiDuyet: applicant.trangThaiDuyet,
    quyTrinh: Array.isArray(applicant.quyTrinh) ? applicant.quyTrinh : [],
  };
  return sanitized;
}
