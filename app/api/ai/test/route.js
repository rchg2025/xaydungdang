import { resolveActor } from '../../../lib/auditLog';
import {
  DEFAULT_FAST_MODEL,
  GEMINI_MODELS,
  getGeminiConfigMap,
  testGeminiConnection,
} from '../../../lib/geminiAi';

const VALID_MODELS = new Set(GEMINI_MODELS.map((m) => m.id));

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền kiểm tra kết nối Gemini AI.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const cfg = await getGeminiConfigMap();
    const apiKey = String(body?.GEMINI_API_KEY || '').trim() || cfg.apiKey;
    const model = VALID_MODELS.has(body?.model) ? body.model : cfg.fastModel || DEFAULT_FAST_MODEL;

    if (!apiKey) {
      return Response.json(
        { error: 'Chưa có Gemini API Key. Vui lòng nhập API Key để kiểm tra.' },
        { status: 400 }
      );
    }

    const res = await testGeminiConnection(apiKey, model);
    return Response.json({
      success: true,
      message: `Kết nối Gemini API thành công (${res.model})! Phản hồi: "${res.text || 'OK'}"`,
    });
  } catch (err) {
    return Response.json(
      { error: `Không thể kết nối Gemini API: ${err.message}` },
      { status: 400 }
    );
  }
}
