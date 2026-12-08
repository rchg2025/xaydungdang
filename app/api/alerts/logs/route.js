// API: /api/alerts/logs — GET persistent NotificationLog & POST retry failed notifications
import nodemailer from 'nodemailer';
import prisma from '../../../lib/prisma';
import { resolveActor } from '../../../lib/auditLog';
import { getVNYear } from '../../../lib/dateUtils';
import { renderUnifiedSystemEmailHtml } from '../../../lib/emailHtmlTemplate';
import { getAlertConfigMap, sendTelegramAlertMessage } from '../../../lib/alertService';
import { getZaloConfigMap, sendZaloBotMessage } from '../../../lib/zaloBotService';
import { recordNotificationLog } from '../../../lib/notificationLogger';

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền xem nhật ký gửi tin.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const channel = String(searchParams.get('channel') || '').trim();
    const status = String(searchParams.get('status') || '').trim();
    const rawLimit = Number(searchParams.get('limit') || 60);
    const take = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 60;

    const where = {};
    if (channel && channel !== 'all') where.channel = channel;
    if (status && status !== 'all') where.status = status;

    const [logs, stats] = await Promise.all([
      prisma.notificationLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
      }),
      prisma.notificationLog.groupBy({
        by: ['channel', 'status'],
        _count: { _all: true },
      }),
    ]);

    return Response.json({ logs, stats });
  } catch (err) {
    console.error('GET /api/alerts/logs error:', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới có quyền gửi lại thông báo.' }, { status: 403 });
    }

    const body = await request.json();
    if (body?.action !== 'retry' || !body?.id) {
      return Response.json({ error: 'Thiếu action=retry hoặc id nhật ký.' }, { status: 400 });
    }

    const logItem = await prisma.notificationLog.findUnique({ where: { id: Number(body.id) } });
    if (!logItem) {
      return Response.json({ error: 'Không tìm thấy bản ghi nhật ký.' }, { status: 404 });
    }

    const actorName = actor.actorName || 'Quản trị viên';
    let retryOk = false;
    let errorMsg = '';

    try {
      if (logItem.channel === 'zalo') {
        const zaloCfg = await getZaloConfigMap();
        if (!zaloCfg.botToken) throw new Error('Chưa cấu hình Zalo Bot Token.');
        await sendZaloBotMessage(zaloCfg.botToken, logItem.recipient, logItem.message);
        retryOk = true;
      } else if (logItem.channel === 'telegram') {
        const cfg = await getAlertConfigMap();
        const tgToken = String(cfg.ALERT_TELEGRAM_BOT_TOKEN || '').trim();
        if (!tgToken) throw new Error('Chưa cấu hình Telegram Bot Token.');
        await sendTelegramAlertMessage(tgToken, logItem.recipient, logItem.message);
        retryOk = true;
      } else if (logItem.channel === 'email') {
        const cfg = await getAlertConfigMap();
        const gmailUser = cfg.GMAIL_USER || process.env.GMAIL_USER;
        const gmailPass = cfg.GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD;
        const displayName = cfg.GMAIL_DISPLAY_NAME || process.env.GMAIL_DISPLAY_NAME || 'Hệ thống Xây dựng Đảng';
        if (!gmailUser || !gmailPass) throw new Error('Chưa cấu hình GMAIL_USER hoặc GMAIL_APP_PASSWORD.');
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: gmailUser, pass: gmailPass },
        });
        await transporter.sendMail({
          from: `"${displayName}" <${gmailUser}>`,
          to: logItem.recipient,
          subject: logItem.subject || 'Thông báo từ Hệ thống Xây dựng Đảng',
          text: logItem.message,
          html: renderUnifiedSystemEmailHtml({
            message: logItem.message,
            year: getVNYear(),
          }),
        });
        retryOk = true;
      } else {
        throw new Error(`Không hỗ trợ gửi lại kênh "${logItem.channel}".`);
      }
    } catch (err) {
      errorMsg = err.message || 'Lỗi gửi lại không xác định';
    }

    const createdLog = await recordNotificationLog({
      channel: logItem.channel,
      recipient: logItem.recipient,
      recipientName: logItem.recipientName,
      eventType: logItem.eventType || 'retry',
      subject: logItem.subject,
      message: logItem.message,
      applicantId: logItem.applicantId,
      chiBoDangBo: logItem.chiBoDangBo,
      status: retryOk ? 'success' : 'failed',
      errorMessage: errorMsg,
      actorName: `${actorName} (Gửi lại #${logItem.id})`,
    });

    if (!retryOk) {
      return Response.json({ error: `Gửi lại thất bại: ${errorMsg}`, log: createdLog }, { status: 500 });
    }

    return Response.json({ success: true, message: `Đã gửi lại qua ${logItem.channel.toUpperCase()} đến ${logItem.recipientName || logItem.recipient}!`, log: createdLog });
  } catch (err) {
    console.error('POST /api/alerts/logs error:', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
