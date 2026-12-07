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
    const [configMap, applicants, templates] = await Promise.all([
      getAlertConfigMap(),
      prisma.applicant.findMany({
        where: { deletedAt: null },
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    const settings = extractAlertSettings(configMap);
    const preview = buildNotificationDigest({ applicants, templates, includeApprovals: true });

    return Response.json({
      settings: {
        ...settings,
        ALERT_TELEGRAM_BOT_TOKEN: settings.ALERT_TELEGRAM_BOT_TOKEN ? maskSecret(settings.ALERT_TELEGRAM_BOT_TOKEN) : '',
        HAS_TELEGRAM_TOKEN: Boolean(settings.ALERT_TELEGRAM_BOT_TOKEN),
      },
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

    await recordAuditLog({
      module: 'alert',
      action: 'update',
      entityName: 'Cấu hình Nhắc hạn & Telegram',
      actor,
      summary: `Cập nhật lịch nhắc hạn tự động (${body.ALERT_CRON_ENABLED === 'true' ? 'Bật' : 'Tắt'}, Telegram: ${body.ALERT_TELEGRAM_ENABLED === 'true' ? 'Bật' : 'Tắt'})`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
