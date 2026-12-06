import { getGeminiConfigMap } from '../../../lib/geminiAi';

export async function GET() {
  try {
    const cfg = await getGeminiConfigMap();
    return Response.json({
      enabled: cfg.enabled,
      configured: cfg.hasApiKey,
      smartFilterEnabled: cfg.smartFilterEnabled,
      insightsEnabled: cfg.insightsEnabled,
      chatEnabled: cfg.chatEnabled,
      draftingEnabled: cfg.draftingEnabled,
      ocrEnabled: cfg.ocrEnabled,
      ragEnabled: cfg.ragEnabled,
      autoFallback: cfg.autoFallback,
      defaultModel: cfg.defaultModel,
      fastModel: cfg.fastModel,
    });
  } catch {
    return Response.json({
      enabled: false,
      configured: false,
      smartFilterEnabled: false,
      insightsEnabled: false,
    });
  }
}
