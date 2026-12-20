// =============================================
// Server-side Gemini AI Integration, Auto Model Fallback & PII-Safe Analytics
// =============================================

import { GoogleGenAI } from '@google/genai';
import prisma from './prisma';
import { decryptSecret } from './secretCrypto';
import { STATUSES, STATUS_LABELS } from './constants';
import {
  getEffectiveExpiryDate,
  getProbationMeta,
  getVNDateParts,
  parseFlexibleDate,
} from './dateUtils';
import { getApplicantStatus, getApplicantCertExpiryStatus } from './applicantFilters';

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
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite (Siêu nhẹ)',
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
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Suy luận phức tạp tối đa)',
    tier: 'frontier',
  },
  {
    id: 'gemma-4-31b-it',
    label: 'Gemma 4 31B IT (Model mở dự phòng)',
    tier: 'open',
  },
  {
    id: 'gemma-4-26b-a4b-it',
    label: 'Gemma 4 26B A4B IT (Model mở MoE dự phòng)',
    tier: 'open',
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';

const FAST_PRIORITY_ORDER = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemini-4-carbon',
];

const DEEP_PRIORITY_ORDER = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-carbon',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
];

const CONFIG_KEYS = [
  'GEMINI_ENABLED',
  'GEMINI_API_KEY',
  'GEMINI_DEFAULT_MODEL',
  'GEMINI_FAST_MODEL',
  'AI_SMART_FILTER_ENABLED',
  'AI_INSIGHTS_ENABLED',
  'AI_CHAT_ENABLED',
  'AI_DRAFTING_ENABLED',
  'AI_OCR_ENABLED',
  'AI_RAG_ENABLED',
  'AI_MASK_PII',
  'AI_AUTO_FALLBACK',
  'AI_DAILY_LIMIT',
];

const CONFIG_CACHE_TTL_MS = 30 * 1000;
let cachedConfigEntry = null;
let inflightConfigPromise = null;

export function invalidateGeminiConfigCache() {
  cachedConfigEntry = null;
  inflightConfigPromise = null;
}

export async function getGeminiConfigMap({ bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && cachedConfigEntry && now - cachedConfigEntry.ts < CONFIG_CACHE_TTL_MS) {
    return cachedConfigEntry.value;
  }
  if (!bypassCache && inflightConfigPromise) {
    return inflightConfigPromise;
  }

  const loader = (async () => {
    const rows = await prisma.systemConfig.findMany({
      where: { key: { in: CONFIG_KEYS } },
    });
    const map = {};
    for (const row of rows) {
      map[row.key] = row.value;
    }
    const dbKey = String(decryptSecret(map.GEMINI_API_KEY || '')).trim();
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

    const result = {
      enabled: map.GEMINI_ENABLED === 'true',
      apiKey: effectiveKey,
      hasApiKey: Boolean(effectiveKey),
      keySource: dbKey ? 'db' : envKey ? 'env' : 'none',
      defaultModel,
      fastModel,
      smartFilterEnabled: map.AI_SMART_FILTER_ENABLED !== 'false',
      insightsEnabled: map.AI_INSIGHTS_ENABLED !== 'false',
      chatEnabled: map.AI_CHAT_ENABLED !== 'false',
      draftingEnabled: map.AI_DRAFTING_ENABLED !== 'false',
      ocrEnabled: map.AI_OCR_ENABLED !== 'false',
      ragEnabled: map.AI_RAG_ENABLED !== 'false',
      maskPii: map.AI_MASK_PII !== 'false',
      autoFallback: map.AI_AUTO_FALLBACK !== 'false',
      dailyLimit: Number.isFinite(dailyLimitNum) && dailyLimitNum >= 0 ? dailyLimitNum : 150,
    };

    cachedConfigEntry = { ts: Date.now(), value: result };
    return result;
  })();

  inflightConfigPromise = loader;
  try {
    return await loader;
  } finally {
    inflightConfigPromise = null;
  }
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
  const vnMidnightUtc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0) - 7 * 60 * 60 * 1000);
  return prisma.auditLog.count({
    where: {
      module: 'ai',
      action: { in: ['smart_filter', 'analyze', 'chat', 'draft_email', 'draft_report', 'ocr', 'precheck', 'rag'] },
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
  if (feature === 'chat' && !cfg.chatEnabled) {
    return { ok: false, status: 403, error: 'Tính năng Chatbox Hỏi với AI hiện đang tắt trong Cấu hình.' };
  }
  if (feature === 'drafting' && !cfg.draftingEnabled) {
    return { ok: false, status: 403, error: 'Tính năng AI Soạn thảo Email & Dự thảo Báo cáo đang tắt.' };
  }
  if (feature === 'ocr' && !cfg.ocrEnabled) {
    return { ok: false, status: 403, error: 'Tính năng AI OCR & Tiền kiểm hồ sơ đa phương thức đang tắt.' };
  }
  if (feature === 'rag' && !cfg.ragEnabled) {
    return { ok: false, status: 403, error: 'Tính năng Kho tri thức Nghiệp vụ RAG đang tắt.' };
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
    throw new Error('Không thể phân tích kết quả JSON hoàn chỉnh từ Gemini AI.');
  }
}

export function buildModelFallbackChain(primaryModel, { preferFast = false, autoFallback = true } = {}) {
  const baseOrder = preferFast ? FAST_PRIORITY_ORDER : DEEP_PRIORITY_ORDER;
  if (!autoFallback) {
    return [primaryModel || baseOrder[0]];
  }
  const seen = new Set();
  const chain = [];
  for (const m of [primaryModel, ...baseOrder]) {
    if (m && !seen.has(m)) {
      seen.add(m);
      chain.push(m);
    }
  }
  return chain;
}

function classifyGeminiError(err) {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('free tier is not available for this project') ||
    lower.includes('free_tier_verification_required') ||
    lower.includes('project-unavailable') ||
    (lower.includes('403') && lower.includes('billing'))
  ) {
    return { code: 'PROJECT_FREE_TIER_UNAVAILABLE', stopAfterProbe: true, msg };
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key expired')
  ) {
    return { code: 'INVALID_API_KEY', stopImmediate: true, msg };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return { code: 'RATE_LIMIT', msg };
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('not supported')) {
    return { code: 'MODEL_UNAVAILABLE', msg };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return { code: 'SERVICE_UNAVAILABLE', msg };
  }
  return { code: 'MODEL_ERROR', msg };
}

export class GeminiExecutionError extends Error {
  constructor(message, { errorCode = 'ALL_MODELS_FAILED', attempts = [], status = 502 } = {}) {
    super(message);
    this.name = 'GeminiExecutionError';
    this.errorCode = errorCode;
    this.attempts = attempts;
    this.status = status;
  }
}

function buildDiagnosticError(attempts, apiKey) {
  const keyPrefix = String(apiKey || '').trim().slice(0, 6);
  const testedList = attempts.map((a) => a.model).join(', ');
  const codes = new Set(attempts.map((a) => a.code));

  if (codes.has('INVALID_API_KEY')) {
    return new GeminiExecutionError(
      'Gemini API Key không hợp lệ hoặc đã hết hạn. Vui lòng tạo lại API Key mới trong Google AI Studio.',
      { errorCode: 'INVALID_API_KEY', attempts, status: 400 }
    );
  }

  if (codes.has('PROJECT_FREE_TIER_UNAVAILABLE')) {
    return new GeminiExecutionError(
      `Project Google Cloud chứa API Key (${keyPrefix}...) không khả dụng ở gói Free Tier nên mọi model (${testedList}) đều bị Google từ chối với mã 403. Cách khắc phục: (1) Vào Google AI Studio → Create API key → chọn tạo trong Project mới (New project) để lấy khóa mới, hoặc (2) Bật Cloud Billing cho project này tại aistudio.google.com/billing.`,
      { errorCode: 'PROJECT_FREE_TIER_UNAVAILABLE', attempts, status: 403 }
    );
  }

  const lastReason = attempts[attempts.length - 1]?.reason || 'Không rõ lỗi';
  return new GeminiExecutionError(
    `Đã tự động thử ${attempts.length} model (${testedList}) nhưng đều chưa nhận được phản hồi hoàn chỉnh. Lỗi gần nhất: ${lastReason}`,
    { errorCode: 'ALL_MODELS_FAILED', attempts, status: 502 }
  );
}

async function callSingleModelStructured(client, { model, systemInstruction, input, schema }) {
  // 1. Primary path: Interactions API (GA v1) with JSON schema
  try {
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
    const raw = String(interaction.output_text || '').trim();
    if (raw) {
      return {
        data: extractJsonFromText(raw),
        interactionId: interaction.id || '',
        status: interaction.status || 'completed',
        endpoint: 'interactions',
      };
    }
  } catch (interactionErr) {
    const classified = classifyGeminiError(interactionErr);
    if (classified.stopImmediate || classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
      throw interactionErr;
    }
    // Fall through to models.generateContent for this model (e.g. Gemma 4 or interaction schema quirk)
  }

  // 2. Fallback path on same model: models.generateContent with responseJsonSchema
  try {
    const response = await client.models.generateContent({
      model,
      contents: input,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    });
    const raw = String(response.text || '').trim();
    if (raw) {
      return {
        data: extractJsonFromText(raw),
        interactionId: '',
        status: 'completed',
        endpoint: 'generateContent',
      };
    }
  } catch (genErr) {
    const classified = classifyGeminiError(genErr);
    if (classified.stopImmediate || classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
      throw genErr;
    }
    // 3. Final fallback for open models (like Gemma 4) that may reject responseMimeType JSON enforcement
    if (model.startsWith('gemma-')) {
      const promptWithSchema = `${input}\n\nYÊU CẦU ĐỊNH DẠNG: Chỉ trả về duy nhất 1 JSON object hợp lệ khớp cấu trúc sau, không giải thích thêm:\n${JSON.stringify(schema)}`;
      const plainResp = await client.models.generateContent({
        model,
        contents: promptWithSchema,
        config: { systemInstruction },
      });
      const rawPlain = String(plainResp.text || '').trim();
      return {
        data: extractJsonFromText(rawPlain),
        interactionId: '',
        status: 'completed',
        endpoint: 'generateContent-plain',
      };
    }
    throw genErr;
  }

  throw new Error(`Model ${model} không trả về dữ liệu hoàn chỉnh.`);
}

export async function runStructuredGeminiInteraction({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  preferFast = false,
  autoFallback = true,
  systemInstruction,
  input,
  schema,
  validateData = null,
}) {
  const client = new GoogleGenAI({ apiKey });
  const candidates = buildModelFallbackChain(model, { preferFast, autoFallback });
  const attempts = [];
  let projectTierFailures = 0;

  for (const candidateModel of candidates) {
    try {
      const result = await callSingleModelStructured(client, {
        model: candidateModel,
        systemInstruction,
        input,
        schema,
      });

      if (typeof validateData === 'function') {
        const check = validateData(result.data);
        if (!check?.ok) {
          attempts.push({
            model: candidateModel,
            ok: false,
            code: 'INCOMPLETE_OUTPUT',
            reason: check?.reason || 'Phản hồi JSON chưa đầy đủ',
          });
          continue;
        }
      }

      attempts.push({ model: candidateModel, ok: true, endpoint: result.endpoint });
      return {
        data: result.data,
        modelUsed: candidateModel,
        requestedModel: model,
        fallbackUsed: candidateModel !== model,
        attemptedModels: attempts,
        interactionId: result.interactionId,
        status: result.status,
      };
    } catch (err) {
      const classified = classifyGeminiError(err);
      attempts.push({
        model: candidateModel,
        ok: false,
        code: classified.code,
        reason: classified.msg.slice(0, 260),
      });
      if (classified.stopImmediate) {
        break;
      }
      if (classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
        projectTierFailures += 1;
        // Probe at most 2 different model tiers before short-circuiting project billing block
        if (projectTierFailures >= 2) {
          break;
        }
      }
    }
  }

  throw buildDiagnosticError(attempts, apiKey);
}

export async function testGeminiConnection(
  apiKey,
  model = DEFAULT_FAST_MODEL,
  { autoFallback = true } = {}
) {
  const client = new GoogleGenAI({ apiKey });
  const candidates = buildModelFallbackChain(model, { preferFast: true, autoFallback });
  const attempts = [];
  let projectTierFailures = 0;

  for (const candidateModel of candidates) {
    let raw = '';
    try {
      const interaction = await client.interactions.create({
        model: candidateModel,
        input: 'Trả về đúng chuỗi OK để xác nhận kết nối.',
        system_instruction: 'Reply concisely with OK.',
        store: false,
      });
      raw = String(interaction.output_text || '').trim();
    } catch (interactionErr) {
      const classified = classifyGeminiError(interactionErr);
      if (classified.stopImmediate) {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        break;
      }
      if (classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        projectTierFailures += 1;
        if (projectTierFailures >= 2) break;
        continue;
      }

      // Try models.generateContent on this candidate model as well
      try {
        const resp = await client.models.generateContent({
          model: candidateModel,
          contents: 'Trả về đúng chuỗi OK để xác nhận kết nối.',
        });
        raw = String(resp.text || '').trim();
      } catch (genErr) {
        const genClass = classifyGeminiError(genErr);
        attempts.push({
          model: candidateModel,
          ok: false,
          code: genClass.code,
          reason: genClass.msg.slice(0, 260),
        });
        if (genClass.stopImmediate) break;
        if (genClass.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
          projectTierFailures += 1;
          if (projectTierFailures >= 2) break;
        }
        continue;
      }
    }

    if (raw) {
      attempts.push({ model: candidateModel, ok: true });
      return {
        success: true,
        text: raw,
        model: candidateModel,
        requestedModel: model,
        fallbackUsed: candidateModel !== model,
        attempts,
      };
    }

    attempts.push({
      model: candidateModel,
      ok: false,
      code: 'EMPTY_OUTPUT',
      reason: 'Model không trả về nội dung.',
    });
  }

  throw buildDiagnosticError(attempts, apiKey);
}

export async function runTextGeminiInteraction({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  preferFast = false,
  autoFallback = true,
  systemInstruction,
  input,
}) {
  const client = new GoogleGenAI({ apiKey });
  const candidates = buildModelFallbackChain(model, { preferFast, autoFallback });
  const attempts = [];
  let projectTierFailures = 0;

  for (const candidateModel of candidates) {
    let raw = '';
    try {
      const interaction = await client.interactions.create({
        model: candidateModel,
        input,
        system_instruction: systemInstruction,
        store: false,
      });
      raw = String(interaction.output_text || '').trim();
    } catch (interactionErr) {
      const classified = classifyGeminiError(interactionErr);
      if (classified.stopImmediate) {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        break;
      }
      if (classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        projectTierFailures += 1;
        if (projectTierFailures >= 2) break;
        continue;
      }

      try {
        const resp = await client.models.generateContent({
          model: candidateModel,
          contents: input,
          config: { systemInstruction },
        });
        raw = String(resp.text || '').trim();
      } catch (genErr) {
        const genClass = classifyGeminiError(genErr);
        attempts.push({
          model: candidateModel,
          ok: false,
          code: genClass.code,
          reason: genClass.msg.slice(0, 260),
        });
        if (genClass.stopImmediate) break;
        if (genClass.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
          projectTierFailures += 1;
          if (projectTierFailures >= 2) break;
        }
        continue;
      }
    }

    if (raw && raw.length >= 2) {
      attempts.push({ model: candidateModel, ok: true });
      return {
        text: raw,
        modelUsed: candidateModel,
        requestedModel: model,
        fallbackUsed: candidateModel !== model,
        attemptedModels: attempts,
      };
    }

    attempts.push({
      model: candidateModel,
      ok: false,
      code: 'INCOMPLETE_OUTPUT',
      reason: 'Model trả về phản hồi trống hoặc chưa hoàn chỉnh.',
    });
  }

  throw buildDiagnosticError(attempts, apiKey);
}

/**
 * Multimodal structured JSON call with automatic Interactions -> generateContent -> model chain fallback.
 * Supports images (image/png, image/jpeg, image/webp) and PDFs (application/pdf).
 */
export async function runMultimodalStructuredGemini({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  preferFast = false,
  autoFallback = true,
  systemInstruction,
  promptText,
  files = [], // [{ mimeType, base64, name }]
  schema,
  validateData = null,
}) {
  const client = new GoogleGenAI({ apiKey });
  const candidates = buildModelFallbackChain(model, { preferFast, autoFallback }).filter(
    (m) => !m.startsWith('gemma-') // Keep multimodal PDF/OCR on Gemini models first
  );
  const finalCandidates = candidates.length > 0 ? candidates : [DEFAULT_GEMINI_MODEL];
  const attempts = [];
  let projectTierFailures = 0;

  for (const candidateModel of finalCandidates) {
    let rawText = '';
    let endpoint = 'interactions-multimodal';
    try {
      const interactionInput = [
        { type: 'text', text: promptText },
        ...files.map((f) =>
          f.mimeType === 'application/pdf'
            ? { type: 'document', data: f.base64, mime_type: f.mimeType }
            : { type: 'image', data: f.base64, mime_type: f.mimeType }
        ),
      ];
      const interaction = await client.interactions.create({
        model: candidateModel,
        input: interactionInput,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });
      rawText = String(interaction.output_text || '').trim();
    } catch (interactionErr) {
      const classified = classifyGeminiError(interactionErr);
      if (classified.stopImmediate) {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        break;
      }
      if (classified.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
        attempts.push({ model: candidateModel, ok: false, code: classified.code, reason: classified.msg.slice(0, 260) });
        projectTierFailures += 1;
        if (projectTierFailures >= 2) break;
        continue;
      }

      // Fallback on same model to models.generateContent inlineData
      endpoint = 'generateContent-multimodal';
      try {
        const parts = [
          { text: promptText },
          ...files.map((f) => ({
            inlineData: {
              mimeType: f.mimeType,
              data: f.base64,
            },
          })),
        ];
        const resp = await client.models.generateContent({
          model: candidateModel,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseJsonSchema: schema,
          },
        });
        rawText = String(resp.text || '').trim();
      } catch (genErr) {
        const genClass = classifyGeminiError(genErr);
        attempts.push({
          model: candidateModel,
          ok: false,
          code: genClass.code,
          reason: genClass.msg.slice(0, 260),
        });
        if (genClass.stopImmediate) break;
        if (genClass.code === 'PROJECT_FREE_TIER_UNAVAILABLE') {
          projectTierFailures += 1;
          if (projectTierFailures >= 2) break;
        }
        continue;
      }
    }

    if (!rawText) {
      attempts.push({
        model: candidateModel,
        ok: false,
        code: 'EMPTY_OUTPUT',
        reason: 'Model không trích xuất được nội dung từ tài liệu.',
      });
      continue;
    }

    try {
      const parsed = extractJsonFromText(rawText);
      if (typeof validateData === 'function') {
        const check = validateData(parsed);
        if (!check?.ok) {
          attempts.push({
            model: candidateModel,
            ok: false,
            code: 'INCOMPLETE_OUTPUT',
            reason: check?.reason || 'JSON trích xuất chưa đầy đủ.',
          });
          continue;
        }
      }
      attempts.push({ model: candidateModel, ok: true, endpoint });
      return {
        data: parsed,
        modelUsed: candidateModel,
        requestedModel: model,
        fallbackUsed: candidateModel !== model,
        attemptedModels: attempts,
      };
    } catch (parseErr) {
      attempts.push({
        model: candidateModel,
        ok: false,
        code: 'INVALID_JSON',
        reason: parseErr.message,
      });
    }
  }

  throw buildDiagnosticError(attempts, apiKey);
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
  const probationSummary = { inProbation: 0, approaching: 0, dueSoon: 0, overdue: 0, official: 0 };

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
    const expStatus = getApplicantCertExpiryStatus(a);
    if (expStatus === 'valid') expirySummary.valid += 1;
    else if (expStatus === 'expiring_soon') expirySummary.expiringSoon += 1;
    else if (expStatus === 'expired') expirySummary.expired += 1;
    else expirySummary.none += 1;

    const parsedExp = parseFlexibleDate(effExpiry);
    const daysUntilExpiry = parsedExp ? diffDaysBetween(today, parsedExp.date) : null;

    const probation = getProbationMeta(a);
    if (probation.status === 'official') probationSummary.official += 1;
    else if (probation.status === 'overdue') probationSummary.overdue += 1;
    else if (probation.status === 'due_soon') probationSummary.dueSoon += 1;
    else if (probation.status === 'approaching') probationSummary.approaching += 1;
    else if (probation.status === 'in_probation') probationSummary.inProbation += 1;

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
      if (expStatus === 'expired' || expStatus === 'expiring_soon' || probation.status === 'overdue' || probation.status === 'due_soon') {
        cbEntry.expiryRiskCount += 1;
      }

      let riskScore = 0;
      if (expStatus === 'expired') riskScore += 100;
      else if (expStatus === 'expiring_soon') riskScore += 60;
      if (probation.status === 'overdue') riskScore += 95;
      else if (probation.status === 'due_soon') riskScore += 55;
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
    probationSummary,
    stepBottlenecks,
    chiBoMetrics,
    topRiskForAi,
    hydrationMap,
  };
}
