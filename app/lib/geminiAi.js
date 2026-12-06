// =============================================
// Server-side Gemini AI Integration & PII-Safe Analytics Helpers
// =============================================

import { GoogleGenAI } from '@google/genai';
import prisma from './prisma';
import { STATUSES, STATUS_LABELS } from './constants';
import {
  getEffectiveExpiryDate,
  getExpiryStatus,
  getVNDateParts,
  parseFlexibleDate,
} from './dateUtils';
import { getApplicantStatus } from './applicantFilters';

export const GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Cân bằng — Khuyên dùng)',
    tier: 'balanced',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Nhanh, tiết kiệm chi phí)',
    tier: 'fast',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Phân tích chuyên sâu nhanh)',
    tier: 'reasoning',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Suy luận nâng cao)',
    tier: 'frontier',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite (Siêu nhẹ)',
    tier: 'fast',
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';

const CONFIG_KEYS = [
  'GEMINI_ENABLED',
  'GEMINI_API_KEY',
  'GEMINI_DEFAULT_MODEL',
  'GEMINI_FAST_MODEL',
  'AI_SMART_FILTER_ENABLED',
  'AI_INSIGHTS_ENABLED',
  'AI_MASK_PII',
  'AI_DAILY_LIMIT',
];

export async function getGeminiConfigMap() {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: CONFIG_KEYS } },
  });
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  const dbKey = String(map.GEMINI_API_KEY || '').trim();
  const envKey = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  const effectiveKey = dbKey || envKey;

  const validModelIds = new Set(GEMINI_MODELS.map((m) => m.id));
  const defaultModel = validModelIds.has(map.GEMINI_DEFAULT_MODEL)
    ? map.GEMINI_DEFAULT_MODEL
    : DEFAULT_GEMINI_MODEL;
  const fastModel = validModelIds.has(map.GEMINI_FAST_MODEL)
    ? map.GEMINI_FAST_MODEL
    : DEFAULT_FAST_MODEL;

  const dailyLimitNum = Number.parseInt(map.AI_DAILY_LIMIT || '150', 10);

  return {
    enabled: map.GEMINI_ENABLED === 'true',
    apiKey: effectiveKey,
    hasApiKey: Boolean(effectiveKey),
    keySource: dbKey ? 'db' : envKey ? 'env' : 'none',
    defaultModel,
    fastModel,
    smartFilterEnabled: map.AI_SMART_FILTER_ENABLED !== 'false',
    insightsEnabled: map.AI_INSIGHTS_ENABLED !== 'false',
    maskPii: map.AI_MASK_PII !== 'false',
    dailyLimit: Number.isFinite(dailyLimitNum) && dailyLimitNum >= 0 ? dailyLimitNum : 150,
  };
}

export function maskSecretValue(secret) {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 6)}••••••••${s.slice(-4)}`;
}

export async function getTodayAiUsageCount() {
  const parts = getVNDateParts(new Date());
  if (!parts) return 0;
  // VN midnight in UTC (UTC+7 => subtract 7 hours)
  const vnMidnightUtc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0) - 7 * 60 * 60 * 1000);
  return prisma.auditLog.count({
    where: {
      module: 'ai',
      action: { in: ['smart_filter', 'analyze'] },
      createdAt: { gte: vnMidnightUtc },
    },
  });
}

export async function checkAiAvailability({ feature = 'general' } = {}) {
  const cfg = await getGeminiConfigMap();
  if (!cfg.enabled) {
    return { ok: false, status: 403, error: 'Tính năng Trợ lý Gemini AI hiện đang tắt trong Cấu hình.' };
  }
  if (!cfg.hasApiKey) {
    return {
      ok: false,
      status: 400,
      error: 'Chưa cấu hình Gemini API Key. Vui lòng thiết lập trong Cấu hình → Trợ lý Gemini AI.',
    };
  }
  if (feature === 'smart_filter' && !cfg.smartFilterEnabled) {
    return { ok: false, status: 403, error: 'Tính năng Lọc thông minh bằng ngôn ngữ tự nhiên đang tắt.' };
  }
  if (feature === 'insights' && !cfg.insightsEnabled) {
    return { ok: false, status: 403, error: 'Tính năng Radar phân tích điểm nghẽn AI đang tắt.' };
  }
  if (cfg.dailyLimit > 0) {
    const usedToday = await getTodayAiUsageCount();
    if (usedToday >= cfg.dailyLimit) {
      return {
        ok: false,
        status: 429,
        error: `Đã đạt hạn mức ${cfg.dailyLimit} lượt gọi AI trong ngày hôm nay. Quản trị viên có thể điều chỉnh trong Cấu hình.`,
      };
    }
  }
  return { ok: true, config: cfg };
}

export function extractJsonFromText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('Gemini API không trả về nội dung.');
  }
  try {
    return JSON.parse(text);
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Không thể phân tích kết quả JSON từ Gemini AI.');
  }
}

export async function runStructuredGeminiInteraction({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  systemInstruction,
  input,
  schema,
}) {
  const client = new GoogleGenAI({ apiKey });
  const interaction = await client.interactions.create({
    model,
    input,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const data = extractJsonFromText(interaction.output_text);
  return {
    data,
    interactionId: interaction.id || '',
    status: interaction.status || 'completed',
  };
}

export async function testGeminiConnection(apiKey, model = DEFAULT_FAST_MODEL) {
  const client = new GoogleGenAI({ apiKey });
  const interaction = await client.interactions.create({
    model,
    input: 'Trả về đúng chuỗi OK để xác nhận kết nối.',
    system_instruction: 'Reply concisely with OK.',
    store: false,
  });
  return {
    text: String(interaction.output_text || '').trim(),
    model,
  };
}

function getTodayVNDate() {
  const parts = getVNDateParts(new Date());
  return new Date(parts.year, parts.month - 1, parts.day);
}

function diffDaysBetween(fromDate, toDate) {
  if (!fromDate || !toDate) return null;
  return Math.floor((toDate - fromDate) / (1000 * 60 * 60 * 24));
}

function getApplicantCurrentStepInfo(applicant) {
  const ordered = [...(applicant?.quyTrinh || [])].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  if (ordered.length === 0) {
    return {
      isCancelled: false,
      isCompleted: false,
      soThuTu: 1,
      tenQuyTrinh: 'Chưa khởi tạo bước',
      trangThai: STATUSES.CHUA_BAT_DAU,
      lastDateStr: applicant?.ngayTao || '',
    };
  }
  const cancelled = ordered.find((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (cancelled) {
    return {
      isCancelled: true,
      isCompleted: false,
      soThuTu: cancelled.soThuTu,
      tenQuyTrinh: cancelled.tenQuyTrinh,
      trangThai: cancelled.trangThai,
      lastDateStr: cancelled.ngayCapNhat || applicant?.ngayTao || '',
    };
  }
  const active = ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI);
  if (!active) {
    const last = ordered[ordered.length - 1];
    return {
      isCancelled: false,
      isCompleted: true,
      soThuTu: last.soThuTu,
      tenQuyTrinh: last.tenQuyTrinh,
      trangThai: last.trangThai,
      lastDateStr: last.ngayCapNhat || applicant?.ngayTao || '',
    };
  }

  // Determine anchor date: active step's ngayCapNhat, or previous completed step's ngayCapNhat, or applicant.ngayTao
  const idx = ordered.findIndex((s) => s.soThuTu === active.soThuTu);
  const prevStep = idx > 0 ? ordered[idx - 1] : null;
  const lastDateStr = active.ngayCapNhat || prevStep?.ngayCapNhat || applicant?.ngayTao || '';

  return {
    isCancelled: false,
    isCompleted: false,
    soThuTu: active.soThuTu,
    tenQuyTrinh: active.tenQuyTrinh,
    trangThai: active.trangThai,
    lastDateStr,
  };
}

/**
 * Compute aggregate bottleneck, expiry, and anonymized risk data from applicants.
 * Returns both AI-safe anonymized payloads (no CCCD/phone/email/name) and
 * a local hydration map so the authenticated Admin UI can inspect flagged cases.
 */
export function buildBottleneckSnapshot(applicants = [], processTemplates = [], { maskPii = true } = {}) {
  const today = getTodayVNDate();
  const statusSummary = {
    total: applicants.length,
    hoanThanh: 0,
    dangXuLy: 0,
    daGui: 0,
    choXuLy: 0,
    huyHoSo: 0,
    choDuyet: 0,
  };

  const expirySummary = { valid: 0, expiringSoon: 0, expired: 0, none: 0 };

  const stepMap = new Map();
  for (const tpl of processTemplates) {
    stepMap.set(tpl.soThuTu, {
      soThuTu: tpl.soThuTu,
      tenQuyTrinh: tpl.tenQuyTrinh,
      activeCount: 0,
      daysList: [],
      staleOver14Days: 0,
      staleOver30Days: 0,
    });
  }

  const chiBoMap = new Map();
  const riskCandidates = [];
  const hydrationMap = new Map();

  applicants.forEach((a, idx) => {
    const overall = getApplicantStatus(a);
    if (overall === 'hoan_thanh') statusSummary.hoanThanh += 1;
    else if (overall === 'dang_xu_ly') statusSummary.dangXuLy += 1;
    else if (overall === 'da_gui') statusSummary.daGui += 1;
    else if (overall === 'huy_ho_so') statusSummary.huyHoSo += 1;
    else statusSummary.choXuLy += 1;

    if (a.trangThaiDuyet === 'cho_duyet') statusSummary.choDuyet += 1;

    const effExpiry = getEffectiveExpiryDate(a);
    const expStatus = getExpiryStatus(effExpiry);
    if (expStatus === 'valid') expirySummary.valid += 1;
    else if (expStatus === 'expiring_soon') expirySummary.expiringSoon += 1;
    else if (expStatus === 'expired') expirySummary.expired += 1;
    else expirySummary.none += 1;

    const parsedExp = parseFlexibleDate(effExpiry);
    const daysUntilExpiry = parsedExp ? diffDaysBetween(today, parsedExp.date) : null;

    const stepInfo = getApplicantCurrentStepInfo(a);
    const parsedStepDate = parseFlexibleDate(stepInfo.lastDateStr) || parseFlexibleDate(a.ngayTao);
    const daysInStep = parsedStepDate ? Math.max(0, diffDaysBetween(parsedStepDate.date, today) ?? 0) : null;

    const chiBoName = a.chiBoDangBo || 'Chưa phân chi bộ';
    if (!chiBoMap.has(chiBoName)) {
      chiBoMap.set(chiBoName, {
        ten: chiBoName,
        total: 0,
        hoanThanh: 0,
        active: 0,
        huyHoSo: 0,
        staleCount: 0,
        expiryRiskCount: 0,
        progressSum: 0,
      });
    }
    const cbEntry = chiBoMap.get(chiBoName);
    cbEntry.total += 1;
    if (overall === 'hoan_thanh') cbEntry.hoanThanh += 1;
    else if (overall === 'huy_ho_so') cbEntry.huyHoSo += 1;
    else cbEntry.active += 1;

    const qt = a.quyTrinh || [];
    const doneSteps = qt.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
    const pct = qt.length > 0 ? Math.round((doneSteps / qt.length) * 100) : 0;
    cbEntry.progressSum += pct;

    const isFinished = stepInfo.isCompleted || stepInfo.isCancelled;
    if (!isFinished) {
      if (!stepMap.has(stepInfo.soThuTu)) {
        stepMap.set(stepInfo.soThuTu, {
          soThuTu: stepInfo.soThuTu,
          tenQuyTrinh: stepInfo.tenQuyTrinh,
          activeCount: 0,
          daysList: [],
          staleOver14Days: 0,
          staleOver30Days: 0,
        });
      }
      const stEntry = stepMap.get(stepInfo.soThuTu);
      stEntry.activeCount += 1;
      if (daysInStep !== null) {
        stEntry.daysList.push(daysInStep);
        if (daysInStep >= 14) stEntry.staleOver14Days += 1;
        if (daysInStep >= 30) {
          stEntry.staleOver30Days += 1;
          cbEntry.staleCount += 1;
        }
      }
      if (expStatus === 'expired' || expStatus === 'expiring_soon') {
        cbEntry.expiryRiskCount += 1;
      }

      // Score urgency locally so we send top risk items cleanly within context
      let riskScore = 0;
      if (expStatus === 'expired') riskScore += 100;
      else if (expStatus === 'expiring_soon') riskScore += 60;
      if (daysInStep !== null && daysInStep >= 30) riskScore += 45 + Math.min(daysInStep, 180) / 10;
      else if (daysInStep !== null && daysInStep >= 14) riskScore += 20;
      if (a.trangThaiDuyet === 'cho_duyet') riskScore += 15;

      if (riskScore > 0) {
        const refId = `HS-${String(idx + 1).padStart(3, '0')}`;
        const localRecord = {
          id: a.id,
          refId,
          hoTen: a.hoTen,
          chiBoDangBo: chiBoName,
          currentStep: stepInfo.soThuTu,
          currentStepName: stepInfo.tenQuyTrinh,
          stepStatusLabel: STATUS_LABELS[stepInfo.trangThai] || stepInfo.trangThai,
          daysInStep,
          expiryDate: effExpiry || '',
          expiryStatus: expStatus,
          daysUntilExpiry,
          riskScore,
        };
        hydrationMap.set(refId, localRecord);
        riskCandidates.push({
          refId,
          label: maskPii ? refId : `${refId} (${a.hoTen})`,
          chiBoDangBo: chiBoName,
          currentStep: stepInfo.soThuTu,
          currentStepName: stepInfo.tenQuyTrinh,
          stepStatus: STATUS_LABELS[stepInfo.trangThai] || stepInfo.trangThai,
          daysInStep,
          expiryStatus: expStatus,
          daysUntilExpiry,
          trangThaiDuyet: a.trangThaiDuyet || 'da_duyet',
          riskScore,
        });
      }
    }
  });

  const stepBottlenecks = Array.from(stepMap.values())
    .sort((a, b) => a.soThuTu - b.soThuTu)
    .map((s) => ({
      soThuTu: s.soThuTu,
      tenQuyTrinh: s.tenQuyTrinh,
      activeCount: s.activeCount,
      avgDaysInStep:
        s.daysList.length > 0
          ? Math.round(s.daysList.reduce((acc, v) => acc + v, 0) / s.daysList.length)
          : 0,
      maxDaysInStep: s.daysList.length > 0 ? Math.max(...s.daysList) : 0,
      staleOver14Days: s.staleOver14Days,
      staleOver30Days: s.staleOver30Days,
    }));

  const chiBoMetrics = Array.from(chiBoMap.values())
    .map((cb) => ({
      ten: cb.ten,
      total: cb.total,
      hoanThanh: cb.hoanThanh,
      active: cb.active,
      huyHoSo: cb.huyHoSo,
      avgProgressPct: cb.total > 0 ? Math.round(cb.progressSum / cb.total) : 0,
      staleOver30Days: cb.staleCount,
      expiryRiskCount: cb.expiryRiskCount,
    }))
    .sort((a, b) => b.staleOver30Days + b.expiryRiskCount - (a.staleOver30Days + a.expiryRiskCount) || b.total - a.total);

  const topRiskForAi = riskCandidates
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 25)
    .map(({ riskScore: _ignored, ...rest }) => rest);

  return {
    generatedAtVN: getVNDateParts(new Date())?.dmyStr || '',
    statusSummary,
    expirySummary,
    stepBottlenecks,
    chiBoMetrics,
    topRiskForAi,
    hydrationMap,
  };
}
