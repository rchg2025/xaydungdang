// API: /api/zalo/webhook — Receive Zalo Bot events, record Chat IDs & reply to /id /start commands
export const dynamic = 'force-dynamic';

import {
  getZaloConfigMap,
  recordRecentZaloChat,
  sendZaloBotMessage,
} from '../../../lib/zaloBotService';

export async function GET() {
  return Response.json({ ok: true, service: 'Zalo Bot Webhook — Xây dựng Đảng' });
}

export async function POST(request) {
  try {
    const cfg = await getZaloConfigMap();
    const { searchParams } = new URL(request.url);
    const querySecret = searchParams.get('secret') || '';
    const headerSecret = request.headers.get('x-bot-api-secret-token') || '';

    if (cfg.webhookSecret) {
      if (querySecret !== cfg.webhookSecret && headerSecret !== cfg.webhookSecret) {
        return Response.json({ error: 'Invalid Zalo webhook secret' }, { status: 403 });
      }
    }

    const body = await request.json().catch(() => ({}));
    const msg = body?.message || body?.result?.message || body;
    const chatId = msg?.chat?.id || msg?.from?.id || '';
    const displayName = msg?.from?.display_name || msg?.chat?.title || '';
    const chatType = msg?.chat?.chat_type || 'PRIVATE';
    const text = String(msg?.text || '').trim();

    if (chatId) {
      await recordRecentZaloChat({
        chatId,
        displayName,
        chatType,
        lastText: text,
      });
    }

    if (chatId && cfg.botToken) {
      const lower = text.toLowerCase();
      if (
        lower === '/start' ||
        lower === '/id' ||
        lower === 'id' ||
        lower === 'chatid' ||
        lower === '/chatid' ||
        lower === '/help'
      ) {
        const reply = [
          '🏛️ HỆ THỐNG XÂY DỰNG ĐẢNG — PHƯỜNG CHÁNH HƯNG',
          `👋 Xin chào${displayName ? ` ${displayName}` : ''}!`,
          '',
          `💬 Chat ID của cuộc trò chuyện này là:`,
          `${chatId}`,
          '',
          '📌 Cách gắn nhận thông báo tự động:',
          '1. Sao chép mã Chat ID phía trên.',
          '2. Dán vào ô "Zalo Chat ID" trong mục Cấu hình → Nhắc hạn, Telegram & Zalo (cho Ban Xây dựng Đảng) hoặc Danh mục → Sửa Chi bộ (cho riêng từng Chi bộ).',
        ].join('\n');

        await sendZaloBotMessage(cfg.botToken, chatId, reply).catch((err) => {
          console.warn('[Zalo Webhook] reply error:', err.message);
        });
      }
    }

    return Response.json({ ok: true });
  } catch (err) {
    console.error('[Zalo Webhook Error]', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
