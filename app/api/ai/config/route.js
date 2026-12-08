import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  DEFAULT_FAST_MODEL,
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODELS,
  getGeminiConfigMap,
  getTodayAiUsageCount,
  invalidateGeminiConfigCache,
  maskSecretValue,
} from '../../../lib/geminiAi';
import { encryptSecret } from '../../../lib/secretCrypto';

const VALID_MODELS = new Set(GEMINI_MODELS.map((m) => m.id));

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền xem cấu hình Trợ lý Gemini AI.' },
        { status: 403 }
      );
    }

    const [cfg, todayUsage] = await Promise.all([
      getGeminiConfigMap({ bypassCache: true }),
      getTodayAiUsageCount(),
    ]);

    return Response.json({
      GEMINI_ENABLED: cfg.enabled ? 'true' : 'false',
      GEMINI_API_KEY_MASKED: maskSecretValue(cfg.apiKey),
      hasApiKey: cfg.hasApiKey,
      keySource: cfg.keySource,
      GEMINI_DEFAULT_MODEL: cfg.defaultModel,
      GEMINI_FAST_MODEL: cfg.fastModel,
      AI_SMART_FILTER_ENABLED: cfg.smartFilterEnabled ? 'true' : 'false',
      AI_INSIGHTS_ENABLED: cfg.insightsEnabled ? 'true' : 'false',
      AI_CHAT_ENABLED: cfg.chatEnabled ? 'true' : 'false',
      AI_DRAFTING_ENABLED: cfg.draftingEnabled ? 'true' : 'false',
      AI_OCR_ENABLED: cfg.ocrEnabled ? 'true' : 'false',
      AI_RAG_ENABLED: cfg.ragEnabled ? 'true' : 'false',
      AI_MASK_PII: cfg.maskPii ? 'true' : 'false',
      AI_AUTO_FALLBACK: cfg.autoFallback ? 'true' : 'false',
      AI_DAILY_LIMIT: String(cfg.dailyLimit),
      models: GEMINI_MODELS,
      usage: {
        todayCount: todayUsage,
        dailyLimit: cfg.dailyLimit,
      },
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền lưu cấu hình Trợ lý Gemini AI.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const existingCfg = await getGeminiConfigMap();

    const enabled = body?.GEMINI_ENABLED === true || body?.GEMINI_ENABLED === 'true' ? 'true' : 'false';
    const clearKey = body?.clearApiKey === true;
    const incomingKey = String(body?.GEMINI_API_KEY || '').trim();

    const defaultModel = VALID_MODELS.has(body?.GEMINI_DEFAULT_MODEL)
      ? body.GEMINI_DEFAULT_MODEL
      : DEFAULT_GEMINI_MODEL;
    const fastModel = VALID_MODELS.has(body?.GEMINI_FAST_MODEL)
      ? body.GEMINI_FAST_MODEL
      : DEFAULT_FAST_MODEL;

    const smartFilterEnabled = body?.AI_SMART_FILTER_ENABLED === false || body?.AI_SMART_FILTER_ENABLED === 'false' ? 'false' : 'true';
    const insightsEnabled = body?.AI_INSIGHTS_ENABLED === false || body?.AI_INSIGHTS_ENABLED === 'false' ? 'false' : 'true';
    const chatEnabled = body?.AI_CHAT_ENABLED === false || body?.AI_CHAT_ENABLED === 'false' ? 'false' : 'true';
    const draftingEnabled = body?.AI_DRAFTING_ENABLED === false || body?.AI_DRAFTING_ENABLED === 'false' ? 'false' : 'true';
    const ocrEnabled = body?.AI_OCR_ENABLED === false || body?.AI_OCR_ENABLED === 'false' ? 'false' : 'true';
    const ragEnabled = body?.AI_RAG_ENABLED === false || body?.AI_RAG_ENABLED === 'false' ? 'false' : 'true';
    const maskPii = body?.AI_MASK_PII === false || body?.AI_MASK_PII === 'false' ? 'false' : 'true';
    const autoFallback = body?.AI_AUTO_FALLBACK === false || body?.AI_AUTO_FALLBACK === 'false' ? 'false' : 'true';

    const parsedLimit = Number.parseInt(String(body?.AI_DAILY_LIMIT ?? '150'), 10);
    const dailyLimit = Number.isFinite(parsedLimit) && parsedLimit >= 0 ? String(parsedLimit) : '150';

    const effectiveAfterSave = clearKey
      ? String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()
      : incomingKey || existingCfg.apiKey;

    if (enabled === 'true' && !effectiveAfterSave) {
      return Response.json(
        { error: 'Vui lòng nhập Gemini API Key trước khi bật Trợ lý Gemini AI!' },
        { status: 400 }
      );
    }

    const pairs = [
      ['GEMINI_ENABLED', enabled],
      ['GEMINI_DEFAULT_MODEL', defaultModel],
      ['GEMINI_FAST_MODEL', fastModel],
      ['AI_SMART_FILTER_ENABLED', smartFilterEnabled],
      ['AI_INSIGHTS_ENABLED', insightsEnabled],
      ['AI_CHAT_ENABLED', chatEnabled],
      ['AI_DRAFTING_ENABLED', draftingEnabled],
      ['AI_OCR_ENABLED', ocrEnabled],
      ['AI_RAG_ENABLED', ragEnabled],
      ['AI_MASK_PII', maskPii],
      ['AI_AUTO_FALLBACK', autoFallback],
      ['AI_DAILY_LIMIT', dailyLimit],
    ];

    if (clearKey) {
      pairs.push(['GEMINI_API_KEY', '']);
    } else if (incomingKey) {
      pairs.push(['GEMINI_API_KEY', encryptSecret(incomingKey)]);
    }

    await prisma.$transaction(
      pairs.map(([key, value]) =>
        prisma.systemConfig.upsert({
          where: { key },
          update: { value },
          create: { key, value },
        })
      )
    );
    invalidateGeminiConfigCache();

    await recordAuditLog({
      module: 'config',
      action: 'update',
      entityName: 'Trợ lý Gemini AI',
      actor,
      summary: `Cập nhật cấu hình Trợ lý Gemini AI (${enabled === 'true' ? 'Bật' : 'Tắt'}, model chính: ${defaultModel})`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
