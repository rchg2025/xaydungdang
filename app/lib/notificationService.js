// =============================================
// SLA, Probation (12m), Certificate Expiry & Pending Approval Notification Engine
// =============================================

import { STATUSES, STATUS_LABELS } from './constants';
import {
  getEffectiveExpiryDate,
  getExpiryStatus,
  getProbationMeta,
  getVNDateParts,
  parseFlexibleDate,
} from './dateUtils';
import { getApplicantStatus, getCompletionInfo } from './applicantFilters';
import { evaluateApplicantDocCompleteness } from './docChecklist';

function getTodayVNDate(now = new Date()) {
  const parts = getVNDateParts(now);
  return new Date(parts.year, parts.month - 1, parts.day);
}

function diffCalendarDays(fromDate, toDate) {
  return Math.floor((toDate - fromDate) / (1000 * 60 * 60 * 24));
}

export function getStepSlaInfo(applicant, templateSlaMap, now = new Date()) {
  const ordered = [...(applicant?.quyTrinh || [])].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  if (ordered.length === 0) return null;

  const cancelled = ordered.find((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (cancelled) return null;

  const activeIndex = ordered.findIndex((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI);
  if (activeIndex < 0) return null;

  const active = ordered[activeIndex];
  const prev = activeIndex > 0 ? ordered[activeIndex - 1] : null;
  const slaDays = Number(templateSlaMap?.get(active.soThuTu) || 0);

  const dateStr = active.ngayCapNhat || prev?.ngayCapNhat || applicant?.ngayTao || '';
  const parsed = parseFlexibleDate(dateStr);
  if (!parsed) return null;

  const today = getTodayVNDate(now);
  const daysElapsed = Math.max(0, diffCalendarDays(parsed.date, today));

  if (slaDays <= 0) {
    return {
      soThuTu: active.soThuTu,
      tenQuyTrinh: active.tenQuyTrinh,
      trangThai: active.trangThai,
      slaDays: 0,
      daysElapsed,
      status: 'none', // no SLA configured
      overdueDays: 0,
    };
  }

  const remaining = slaDays - daysElapsed;
  let status = 'on_track';
  if (remaining < 0) status = 'overdue';
  else if (remaining <= Math.min(3, Math.max(1, Math.floor(slaDays * 0.25)))) status = 'warning';

  return {
    soThuTu: active.soThuTu,
    tenQuyTrinh: active.tenQuyTrinh,
    trangThai: active.trangThai,
    slaDays,
    daysElapsed,
    remainingDays: remaining,
    overdueDays: remaining < 0 ? Math.abs(remaining) : 0,
    status,
  };
}

/**
 * Build comprehensive notification & alert digest from active applicants & templates.
 */
export function isRecentOutcomeDate(applicant, days = 14, now = new Date()) {
  const raw = applicant?.updatedAt || applicant?.createdAt;
  if (!raw) return false;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return false;
  const diffMs = now.getTime() - dt.getTime();
  return diffMs >= -86400000 && diffMs <= days * 86400000;
}

export function buildNotificationDigest({
  applicants = [],
  templates = [],
  now = new Date(),
  includeApprovals = true,
  includeMemberOutcomes = false,
  approvalLogs = [],
} = {}) {
  const templateSlaMap = new Map(
    (templates || []).map((t) => [t.soThuTu, Number(t.slaDays || 0)])
  );
  const approvalLogMap = new Map();
  for (const log of approvalLogs || []) {
    if (log?.entityId && !approvalLogMap.has(log.entityId)) {
      approvalLogMap.set(log.entityId, log);
    }
  }
  const today = getTodayVNDate(now);

  const items = [];
  const counts = {
    slaOverdue: 0,
    slaWarning: 0,
    probationAlert: 0,
    expiryAlert: 0,
    pendingApproval: 0,
    rejectedNotice: 0,
    approvedNotice: 0,
  };

  for (const a of applicants) {
    if (!a || a.deletedAt) continue;

    // 1. Member / Chi bộ outcome notifications (approved recently or rejected by Admin)
    if (includeMemberOutcomes) {
      const outcomeLog = approvalLogMap.get(a.id);
      if (a.trangThaiDuyet === 'tu_choi') {
        counts.rejectedNotice += 1;
        const reasonText = a.lyDoTuChoi
          ? `Lý do: ${a.lyDoTuChoi}`
          : 'Quản trị viên đã từ chối tiếp nhận hồ sơ này.';
        const reviewer = outcomeLog?.actorName ? ` · Người xử lý: ${outcomeLog.actorName}` : '';
        items.push({
          id: `rejected-${a.id}`,
          category: 'rejected',
          severity: 'critical',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'applicants',
          title: `Hồ sơ bị từ chối: ${a.hoTen}`,
          detail: `${reasonText}${reviewer}`,
          sortScore: 97,
        });
      } else if (
        a.trangThaiDuyet === 'da_duyet' &&
        (outcomeLog?.action === 'approve' || isRecentOutcomeDate(a, 14, now))
      ) {
        counts.approvedNotice += 1;
        const reviewer = outcomeLog?.actorName ? ` bởi ${outcomeLog.actorName}` : '';
        items.push({
          id: `approved-${a.id}`,
          category: 'approved',
          severity: 'success',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'applicants',
          title: `Hồ sơ đã được phê duyệt: ${a.hoTen}`,
          detail: `Quản trị viên đã phê duyệt tiếp nhận hồ sơ${reviewer} (${a.chiBoDangBo}).`,
          sortScore: 76,
        });
      }
    }

    const overall = getApplicantStatus(a);
    if (overall === 'huy_ho_so' || a.trangThaiDuyet === 'tu_choi') continue;

    // 1b. Pending approval alert (for admin/bien_tap_vien)
    if (includeApprovals && a.trangThaiDuyet === 'cho_duyet') {
      counts.pendingApproval += 1;
      items.push({
        id: `approve-${a.id}`,
        category: 'pending_approval',
        severity: 'high',
        applicantId: a.id,
        hoTen: a.hoTen,
        chiBoDangBo: a.chiBoDangBo,
        targetTab: 'applicants',
        title: `Hồ sơ chờ duyệt: ${a.hoTen}`,
        detail: `${a.chiBoDangBo} gửi hồ sơ ngày ${a.ngayTao || 'mới'}`,
        sortScore: 70,
      });
    }

    // 2. Step SLA check (for active/in-progress workflows)
    const sla = getStepSlaInfo(a, templateSlaMap, now);
    if (sla && sla.slaDays > 0) {
      if (sla.status === 'overdue') {
        counts.slaOverdue += 1;
        items.push({
          id: `sla-${a.id}-${sla.soThuTu}`,
          category: 'sla_overdue',
          severity: 'critical',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'processes',
          title: `Quá hạn SLA Bước ${sla.soThuTu}: ${a.hoTen}`,
          detail: `${sla.tenQuyTrinh} — đã ${sla.daysElapsed}/${sla.slaDays} ngày (vượt ${sla.overdueDays} ngày · ${STATUS_LABELS[sla.trangThai] || sla.trangThai})`,
          sortScore: 95 + Math.min(sla.overdueDays, 30),
        });
      } else if (sla.status === 'warning') {
        counts.slaWarning += 1;
        items.push({
          id: `sla-warn-${a.id}-${sla.soThuTu}`,
          category: 'sla_warning',
          severity: 'medium',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'processes',
          title: `Sắp chạm SLA Bước ${sla.soThuTu}: ${a.hoTen}`,
          detail: `${sla.tenQuyTrinh} — ${sla.daysElapsed}/${sla.slaDays} ngày (còn ${sla.remainingDays} ngày)`,
          sortScore: 55,
        });
      }
    }

    // 3. Probation 12 months check
    const pm = getProbationMeta(a);
    if (pm.status === 'overdue') {
      counts.probationAlert += 1;
      items.push({
        id: `prob-${a.id}`,
        category: 'probation',
        severity: 'critical',
        applicantId: a.id,
        hoTen: a.hoTen,
        chiBoDangBo: a.chiBoDangBo,
        targetTab: 'applicants',
        title: `Quá hạn chuyển chính thức (12 tháng): ${a.hoTen}`,
        detail: `${a.chiBoDangBo} — Hạn dự kiến ${pm.dueDate} (trễ ${Math.abs(pm.daysRemaining || 0)} ngày)`,
        sortScore: 98,
      });
    } else if (pm.status === 'due_soon') {
      counts.probationAlert += 1;
      items.push({
        id: `prob-${a.id}`,
        category: 'probation',
        severity: 'high',
        applicantId: a.id,
        hoTen: a.hoTen,
        chiBoDangBo: a.chiBoDangBo,
        targetTab: 'applicants',
        title: `Sắp chuyển chính thức (còn ${pm.daysRemaining} ngày): ${a.hoTen}`,
        detail: `${a.chiBoDangBo} — Đủ 12 tháng dự bị vào ${pm.dueDate}`,
        sortScore: 82 - (pm.daysRemaining || 0),
      });
    }

    // 4. Certificate 5-year expiry check (only for not-yet-completed applicants)
    if (overall !== 'hoan_thanh') {
      const effExpiry = getEffectiveExpiryDate(a);
      const expStatus = getExpiryStatus(effExpiry);
      const parsedExp = parseFlexibleDate(effExpiry);
      const daysUntil = parsedExp ? diffCalendarDays(today, parsedExp.date) : null;

      if (expStatus === 'expired') {
        counts.expiryAlert += 1;
        items.push({
          id: `exp-${a.id}`,
          category: 'expiry',
          severity: 'critical',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'applicants',
          title: `Hết hạn Nhận thức Đảng (5 năm): ${a.hoTen}`,
          detail: `${a.chiBoDangBo} — Hết hạn ngày ${effExpiry}`,
          sortScore: 90,
        });
      } else if (expStatus === 'expiring_soon' && daysUntil !== null && daysUntil <= 60) {
        counts.expiryAlert += 1;
        items.push({
          id: `exp-${a.id}`,
          category: 'expiry',
          severity: 'high',
          applicantId: a.id,
          hoTen: a.hoTen,
          chiBoDangBo: a.chiBoDangBo,
          targetTab: 'applicants',
          title: `Sắp hết hạn Nhận thức Đảng (còn ${daysUntil} ngày): ${a.hoTen}`,
          detail: `${a.chiBoDangBo} — Hết hạn ngày ${effExpiry}`,
          sortScore: 72 - Math.min(daysUntil, 60) / 3,
        });
      }
    }
  }

  items.sort((a, b) => b.sortScore - a.sortScore || a.hoTen.localeCompare(b.hoTen, 'vi'));

  return {
    totalAlerts: items.length,
    counts,
    items,
  };
}

/**
 * Count party admissions / completions in a given calendar year for a list of applicants.
 */
export function getApplicantEffectiveYear(applicant) {
  const official = parseFlexibleDate(applicant?.ngayChuyenChinhThuc);
  if (official) return official.year;
  const duBi = parseFlexibleDate(applicant?.ngayKetNapDuBi);
  if (duBi) return duBi.year;
  const completion = getCompletionInfo(applicant);
  if (completion.isCompleted && completion.date) {
    const parsed = parseFlexibleDate(completion.date);
    if (parsed) return parsed.year;
  }
  return null;
}

/**
 * Build a concise 1-click Zalo reminder payload for a Chi bộ / Applicant.
 */
export function buildQuickZaloReminderPayload(applicant, processTemplates = []) {
  const ordered = [...(applicant?.quyTrinh || [])].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  const totalSteps = ordered.length || 10;
  const activeStep = ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI);
  const templateSlaMap = new Map(
    (processTemplates || []).map((t) => [t.soThuTu, Number(t.slaDays || 0)])
  );
  const sla = getStepSlaInfo(applicant, templateSlaMap);
  const docComp = evaluateApplicantDocCompleteness(applicant, processTemplates);
  const allMissingDocs = Array.isArray(docComp?.missingDocs) ? docComp.missingDocs : [];
  const prioritizedMissing = activeStep
    ? [
        ...allMissingDocs.filter((d) => d.soThuTu === activeStep.soThuTu),
        ...allMissingDocs.filter((d) => d.soThuTu !== activeStep.soThuTu),
      ]
    : allMissingDocs;
  const missingLabels = prioritizedMissing.slice(0, 4).map((d) => `${d.label} (B${d.soThuTu})`);

  const lines = [
    `Hồ sơ: ${applicant?.hoTen || ''}`,
    `Đơn vị: ${applicant?.chiBoDangBo || ''}`,
  ];
  if (activeStep) {
    lines.push(
      `Bước hiện tại: Bước ${activeStep.soThuTu}/${totalSteps} — ${activeStep.tenQuyTrinh} (${STATUS_LABELS[activeStep.trangThai] || activeStep.trangThai})`
    );
  } else {
    lines.push('Tiến độ: Đã hoàn thành toàn bộ các bước quy trình.');
  }
  if (sla && sla.slaDays > 0) {
    if (sla.status === 'overdue') {
      lines.push(`⚠️ Cảnh báo SLA: Đã quá hạn ${sla.overdueDays} ngày (định mức ${sla.slaDays} ngày).`);
    } else if (sla.status === 'warning') {
      lines.push(`⏰ Sắp chạm định mức SLA (${sla.daysElapsed}/${sla.slaDays} ngày).`);
    }
  }
  if (missingLabels.length > 0) {
    const extra = docComp.missingCount > missingLabels.length ? ` (+${docComp.missingCount - missingLabels.length} mục khác)` : '';
    lines.push(`📑 Giấy tờ số cần bổ sung: ${missingLabels.join(', ')}${extra}.`);
  }
  lines.push('Đề nghị Chi bộ / Quần chúng rà soát và cập nhật kịp thời.');

  return {
    applicantId: applicant.id,
    subject: `Nhắc tiến độ hồ sơ — ${applicant?.hoTen || ''}`,
    message: lines.join('\n'),
  };
}
