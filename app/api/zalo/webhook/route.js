// API: /api/zalo/webhook — Receive Zalo Bot events, record Chat IDs & reply to /id /start commands
export const dynamic = 'force-dynamic';

import {
  getZaloConfigMap,
  handleZaloBotCommand,
  linkChatIdByPhone,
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
      const phoneMatch = text.match(/^(?:\/sdt|\/lienket|sdt|lienket)?[\s:]*([+0-9][0-9\s.-]{8,14})$/i);

      if (phoneMatch) {
        const linked = await linkChatIdByPhone(phoneMatch[1], chatId);
        if (linked.matchedUsers.length > 0 || linked.matchedChiBos.length > 0 || linked.matchedApplicants.length > 0) {
          const lines = [
            '✅ LIÊN KẾT BOT ZALO THÀNH CÔNG!',
            `📱 Số điện thoại: ${linked.normalizedPhone}`,
            ...linked.matchedUsers.map((u) => `• Thành viên: ${u.hoTen} (@${u.username})`),
            ...linked.matchedChiBos.map((c) => `• Đơn vị Chi bộ: ${c.ten}`),
            ...linked.matchedApplicants.map((a) => `• Hồ sơ Quần chúng: ${a.hoTen} (${a.chiBoDangBo})`),
            '',
            'Từ nay hệ thống sẽ tự động gửi thông báo trạng thái hồ sơ & nhắc hạn trực tiếp về Zalo này.',
          ];
          await sendZaloBotMessage(cfg.botToken, chatId, lines.join('\n')).catch((err) => {
            console.warn('[Zalo Webhook] phone link reply error:', err.message);
          });
        } else {
          const notFoundReply = [
            `⚠️ Không tìm thấy Thành viên, Chi bộ hoặc Quần chúng nào sử dụng SĐT "${linked.normalizedPhone || text}" trong hệ thống.`,
            '',
            `💬 Chat ID của bạn là: ${chatId}`,
            'Hãy kiểm tra lại Số điện thoại trong hồ sơ hoặc danh sách Thành viên / Chi bộ, rồi gửi lại SĐT.',
          ].join('\n');
          await sendZaloBotMessage(cfg.botToken, chatId, notFoundReply).catch(() => {});
        }
      } else if (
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
          '📌 Cách liên kết theo Số điện thoại:',
          '👉 Nhắn SĐT của bạn (VD: 0901234567) để Bot tự gắn với tài khoản Thành viên, Chi bộ hoặc Quần chúng liên quan.',
          '',
          '⚡ Các lệnh tra cứu 2 chiều sau khi liên kết:',
          '• /tracuu [Tên hoặc CCCD] — Xem tiến độ hồ sơ',
          '• /quahan — Xem cảnh báo SLA, dự bị, hạn NTĐ',
          '• /thongke — Xem thống kê tổng hợp đơn vị',
          '• /id — Xem mã Chat ID',
          '',
          `💬 Chat ID của bạn: ${chatId}`,
        ].join('\n');

        await sendZaloBotMessage(cfg.botToken, chatId, reply).catch((err) => {
          console.warn('[Zalo Webhook] reply error:', err.message);
        });
      } else {
        await handleZaloBotCommand({
          chatId,
          text,
          displayName,
          botToken: cfg.botToken,
        });
      }
    }

    return Response.json({ ok: true });
  } catch (err) {
    console.error('[Zalo Webhook Error]', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
