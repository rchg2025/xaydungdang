// API: /api/alerts/config — GET & POST automated Email + Telegram alert settings
import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  getAlertConfigMap,
  ensureAlertCronSecret,
  extractAlertSettings,
  sendTelegramAlertMessage,
  dispatchAutomatedAlerts,
} from '../../../lib/alertService';
import {
  getZaloBotInfo,
  sendZaloBotMessage,
  fetchZaloBotRecentChats,
  getStoredRecentZaloChats,
  ensureZaloWebhookSecret,
  setZaloWebhook,
  deleteZaloWebhook,
  getZaloWebhookInfo,
} from '../../../lib/zaloBotService';
import { buildNotificationDigest } from '../../../lib/notificationService';

function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 10) return '••••••••';
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền cấu hình nhắc hạn tự động.' }, { status: 403 });
    }

    await ensureAlertCronSecret();
    const [configMap, applicants, templates, recentZaloChats] = await Promise.all([
      getAlertConfigMap(),
      prisma.applicant.findMany({
        where: { deletedAt: null },
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
      getStoredRecentZaloChats(),
    ]);

    const settings = extractAlertSettings(configMap);
    const preview = buildNotificationDigest({ applicants, templates, includeApprovals: true });

    return Response.json({
      settings: {
        ...settings,
        ALERT_TELEGRAM_BOT_TOKEN: settings.ALERT_TELEGRAM_BOT_TOKEN ? maskSecret(settings.ALERT_TELEGRAM_BOT_TOKEN) : '',
        HAS_TELEGRAM_TOKEN: Boolean(settings.ALERT_TELEGRAM_BOT_TOKEN),
        ALERT_ZALO_BOT_TOKEN: settings.ALERT_ZALO_BOT_TOKEN ? maskSecret(settings.ALERT_ZALO_BOT_TOKEN) : '',
        HAS_ZALO_TOKEN: Boolean(settings.ALERT_ZALO_BOT_TOKEN),
      },
      zaloRecentChats: recentZaloChats,
      preview: {
        totalAlerts: preview.totalAlerts,
        counts: preview.counts,
      },
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền thao tác cấu hình nhắc hạn.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action || 'save';

    if (action === 'test_telegram') {
      const configMap = await getAlertConfigMap();
      const rawInputToken = String(body.ALERT_TELEGRAM_BOT_TOKEN || '').trim();
      const token =
        rawInputToken && !rawInputToken.includes('••••')
          ? rawInputToken
          : configMap.ALERT_TELEGRAM_BOT_TOKEN || '';
      const chatId = String(body.ALERT_TELEGRAM_CHAT_ID || configMap.ALERT_TELEGRAM_CHAT_ID || '').trim();

      if (!token || !chatId) {
        return Response.json({ error: 'Vui lòng nhập đủ Telegram Bot Token và Chat ID.' }, { status: 400 });
      }
      await sendTelegramAlertMessage(
        token,
        chatId,
        '✅ Kết nối Telegram Bot với Hệ thống Theo dõi Tiến độ Phát triển Đảng đã thành công!'
      );
      return Response.json({ success: true, message: 'Đã gửi tin nhắn kiểm tra tới Telegram thành công!' });
    }

    if (action === 'test_zalo' || action === 'fetch_zalo_chats' || action === 'register_zalo_webhook' || action === 'delete_zalo_webhook') {
      const configMap = await getAlertConfigMap();
      const rawInputToken = String(body.ALERT_ZALO_BOT_TOKEN || '').trim();
      const token =
        rawInputToken && !rawInputToken.includes('••••')
          ? rawInputToken
          : configMap.ALERT_ZALO_BOT_TOKEN || '';

      if (!token) {
        return Response.json({ error: 'Vui lòng nhập Zalo Bot Token trước.' }, { status: 400 });
      }

      if (action === 'fetch_zalo_chats') {
        const botInfo = await getZaloBotInfo(token);
        const recent = await fetchZaloBotRecentChats(token);
        return Response.json({
          success: true,
          botInfo,
          chats: recent.chats || [],
          source: recent.source,
          note: recent.note || '',
        });
      }

      if (action === 'register_zalo_webhook') {
        const origin = String(body.origin || '').trim().replace(/\/$/, '') || request.nextUrl.origin;
        const secret = await ensureZaloWebhookSecret();
        const webhookUrl = `${origin}/api/zalo/webhook?secret=${encodeURIComponent(secret)}`;
        await setZaloWebhook(token, webhookUrl, secret);
        const info = await getZaloWebhookInfo(token).catch(() => null);
        return Response.json({
          success: true,
          webhookUrl,
          webhookInfo: info,
          message: `Đã đăng ký Zalo Bot Webhook thành công! Khi nhắn /id cho Bot, Bot sẽ tự trả về Chat ID.`,
        });
      }

      if (action === 'delete_zalo_webhook') {
        await deleteZaloWebhook(token);
        return Response.json({
          success: true,
          message: 'Đã tắt Webhook Zalo Bot (đã chuyển sang chế độ dò getUpdates).',
        });
      }

      const chatId = String(body.ALERT_ZALO_CHAT_ID || configMap.ALERT_ZALO_CHAT_ID || '').trim();
      if (!chatId) {
        return Response.json({ error: 'Vui lòng nhập Zalo Chat ID hoặc bấm Dò Chat ID sau khi nhắn tin cho Bot.' }, { status: 400 });
      }
      const botInfo = await getZaloBotInfo(token);
      await sendZaloBotMessage(
        token,
        chatId,
        [
          '✅ KẾT NỐI ZALO BOT THÀNH CÔNG!',
          `Bot: ${botInfo?.display_name || botInfo?.name || 'Zalo Bot Xây dựng Đảng'}`,
          'Hệ thống Theo dõi Hồ sơ Kết nạp Đảng — Đảng bộ Phường Chánh Hưng đã sẵn sàng gửi thông báo trạng thái và nhắc hạn qua kênh Zalo này.',
        ].join('\n')
      );
      return Response.json({
        success: true,
        botInfo,
        message: `Đã gửi tin nhắn kiểm tra tới Zalo (${chatId}) thành công!`,
      });
    }

    if (action === 'send_now') {
      const result = await dispatchAutomatedAlerts({ actor, forceTelegramTest: false });
      return Response.json({ success: true, result });
    }

    // Default: save config
    const plainKeys = [
      'ALERT_CRON_ENABLED',
      'ALERT_CRON_WEEKDAY',
      'ALERT_CRON_HOUR',
      'ALERT_CRON_MINUTE',
      'ALERT_EMAIL_TO_CHIBO',
      'ALERT_ADMIN_EMAIL',
      'ALERT_TELEGRAM_ENABLED',
      'ALERT_TELEGRAM_CHAT_ID',
      'ALERT_ZALO_ENABLED',
      'ALERT_ZALO_NOTIFY_REALTIME',
      'ALERT_ZALO_CHAT_ID',
    ];

    for (const key of plainKeys) {
      if (key in body) {
        const val = String(body[key] ?? '').trim();
        await prisma.systemConfig.upsert({
          where: { key },
          update: { value: val },
          create: { key, value: val },
        });
      }
    }

    if (body.clearTelegramToken) {
      await prisma.systemConfig.upsert({
        where: { key: 'ALERT_TELEGRAM_BOT_TOKEN' },
        update: { value: '' },
        create: { key: 'ALERT_TELEGRAM_BOT_TOKEN', value: '' },
      });
    } else if (typeof body.ALERT_TELEGRAM_BOT_TOKEN === 'string') {
      const tok = body.ALERT_TELEGRAM_BOT_TOKEN.trim();
      if (tok && !tok.includes('••••')) {
        await prisma.systemConfig.upsert({
          where: { key: 'ALERT_TELEGRAM_BOT_TOKEN' },
          update: { value: tok },
          create: { key: 'ALERT_TELEGRAM_BOT_TOKEN', value: tok },
        });
      }
    }

    if (body.clearZaloToken) {
      await prisma.systemConfig.upsert({
        where: { key: 'ALERT_ZALO_BOT_TOKEN' },
        update: { value: '' },
        create: { key: 'ALERT_ZALO_BOT_TOKEN', value: '' },
      });
    } else if (typeof body.ALERT_ZALO_BOT_TOKEN === 'string') {
      const zTok = body.ALERT_ZALO_BOT_TOKEN.trim();
      if (zTok && !zTok.includes('••••')) {
        await prisma.systemConfig.upsert({
          where: { key: 'ALERT_ZALO_BOT_TOKEN' },
          update: { value: zTok },
          create: { key: 'ALERT_ZALO_BOT_TOKEN', value: zTok },
        });
      }
    }

    await recordAuditLog({
      module: 'alert',
      action: 'update',
      entityName: 'Cấu hình Nhắc hạn, Telegram & Zalo',
      actor,
      summary: `Cập nhật lịch nhắc hạn (Lịch: ${body.ALERT_CRON_ENABLED === 'true' ? 'Bật' : 'Tắt'}, Telegram: ${body.ALERT_TELEGRAM_ENABLED === 'true' ? 'Bật' : 'Tắt'}, Zalo Bot: ${body.ALERT_ZALO_ENABLED === 'true' ? 'Bật' : 'Tắt'})`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
