// =============================================
// Automated Email & Telegram Weekly / Scheduled Alert Dispatcher
// =============================================

import crypto from 'crypto';
import nodemailer from 'nodemailer';
import prisma from './prisma';
import { getVNDateParts, getVNDateString } from './dateUtils';
import { buildNotificationDigest } from './notificationService';
import { recordAuditLog } from './auditLog';

export const DEFAULT_ALERT_CONFIG = {
  ALERT_CRON_ENABLED: 'false',
  ALERT_CRON_WEEKDAY: '1', // 1 = Thứ Hai
  ALERT_CRON_HOUR: '08',
  ALERT_CRON_MINUTE: '00',
  ALERT_EMAIL_TO_CHIBO: 'true',
  ALERT_ADMIN_EMAIL: '',
  ALERT_TELEGRAM_ENABLED: 'false',
  ALERT_TELEGRAM_BOT_TOKEN: '',
  ALERT_TELEGRAM_CHAT_ID: '',
  ALERT_LAST_RUN_AT: '',
  ALERT_CRON_SECRET: '',
};

const ALERT_KEYS = [
  ...Object.keys(DEFAULT_ALERT_CONFIG),
  'GMAIL_USER',
  'GMAIL_APP_PASSWORD',
  'GMAIL_DISPLAY_NAME',
];

export async function getAlertConfigMap() {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: ALERT_KEYS } },
  });
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function ensureAlertCronSecret() {
  const existing = await prisma.systemConfig.findUnique({ where: { key: 'ALERT_CRON_SECRET' } });
  if (existing?.value) return existing.value;
  const secret = crypto.randomBytes(24).toString('hex');
  await prisma.systemConfig.upsert({
    where: { key: 'ALERT_CRON_SECRET' },
    update: { value: secret },
    create: { key: 'ALERT_CRON_SECRET', value: secret },
  });
  return secret;
}

export function extractAlertSettings(configMap = {}) {
  const merged = {};
  for (const [k, defVal] of Object.entries(DEFAULT_ALERT_CONFIG)) {
    merged[k] = configMap[k] !== undefined && configMap[k] !== '' ? configMap[k] : defVal;
  }
  merged.EMAIL_CONFIGURED = Boolean(
    (configMap.GMAIL_USER || process.env.GMAIL_USER) &&
    (configMap.GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD)
  );
  merged.TELEGRAM_CONFIGURED = Boolean(
    merged.ALERT_TELEGRAM_BOT_TOKEN && merged.ALERT_TELEGRAM_CHAT_ID
  );
  return merged;
}

export function isAlertCronDue(settings, now = new Date()) {
  if (String(settings.ALERT_CRON_ENABLED) !== 'true') return false;

  const vnNow = getVNDateParts(now);
  const targetWeekday = Number(settings.ALERT_CRON_WEEKDAY ?? 1);
  if (vnNow.weekday !== targetWeekday) return false;

  const targetHour = Math.min(23, Math.max(0, Number(settings.ALERT_CRON_HOUR || 8)));
  const targetMinute = Math.min(59, Math.max(0, Number(settings.ALERT_CRON_MINUTE || 0)));
  if (vnNow.hour * 60 + vnNow.minute < targetHour * 60 + targetMinute) return false;

  const lastRun = settings.ALERT_LAST_RUN_AT ? new Date(settings.ALERT_LAST_RUN_AT) : null;
  if (lastRun && !Number.isNaN(lastRun.getTime())) {
    const lastVN = getVNDateParts(lastRun);
    if (lastVN?.dateStr === vnNow.dateStr) return false; // Already sent today
  }

  return true;
}

export async function sendTelegramAlertMessage(botToken, chatId, text) {
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(text || '').slice(0, 4000),
      disable_web_page_preview: true,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram API trả về HTTP ${res.status}`);
  }
  return data.result;
}

function formatTelegramSummary(digest, todayStr) {
  const lines = [
    `🔔 CẢNH BÁO TIẾN ĐỘ PHÁT TRIỂN ĐẢNG (${todayStr})`,
    `Tổng hồ sơ cần xử lý: ${digest.totalAlerts}`,
    `• Quá hạn SLA bước: ${digest.counts.slaOverdue}`,
    `• Sắp/quá hạn 12 tháng Dự bị: ${digest.counts.probationAlert}`,
    `• Hạn Nhận thức Đảng: ${digest.counts.expiryAlert}`,
    `• Chờ duyệt: ${digest.counts.pendingApproval}`,
  ];
  if (digest.items.length > 0) {
    lines.push('', '📌 Top hồ sơ ưu tiên:');
    digest.items.slice(0, 12).forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.title} — ${item.detail}`);
    });
    if (digest.items.length > 12) {
      lines.push(`... và ${digest.items.length - 12} cảnh báo khác trên hệ thống.`);
    }
  }
  return lines.join('\n');
}

function buildDigestHtmlEmail(title, unitName, items, todayStr) {
  const rowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #e5e7eb;text-align:center;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #e5e7eb;"><strong>${it.hoTen}</strong><br/><span style="color:#6b7280;font-size:12px;">${it.chiBoDangBo}</span></td>
        <td style="padding:8px;border:1px solid #e5e7eb;"><strong>${it.title}</strong><br/><span style="color:#374151;font-size:12px;">${it.detail}</span></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="font-family:Segoe UI,Arial,sans-serif;background:#f4f6f9;padding:24px;margin:0;">
  <div style="max-width:680px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#b71c1c;color:#fff;padding:18px 24px;border-bottom:4px solid #ffca28;">
      <h2 style="margin:0;font-size:18px;">ĐẢNG BỘ PHƯỜNG CHÁNH HƯNG — THÔNG BÁO NHẮC HẠN (${todayStr})</h2>
      <div style="font-size:13px;opacity:.92;margin-top:4px;">${title}${unitName ? ` · ${unitName}` : ''}</div>
    </div>
    <div style="padding:20px 24px;font-size:14px;color:#1f2937;">
      <p>Kính gửi ${unitName ? `Cấp ủy ${unitName}` : 'Thường trực / Văn phòng Đảng ủy'},</p>
      <p>Hệ thống theo dõi tiến độ phát triển Đảng tổng hợp <strong>${items.length}</strong> đầu việc / hồ sơ cần quan tâm xử lý ngay:</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
        <thead>
          <tr style="background:#f9fafb;">
            <th style="padding:8px;border:1px solid #e5e7eb;width:40px;">STT</th>
            <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;">Quần chúng / Đơn vị</th>
            <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;">Nội dung cảnh báo</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="margin-top:16px;color:#4b5563;font-size:12px;">Email được gửi tự động từ Hệ thống Theo dõi Tiến độ Phát triển Đảng.</p>
    </div>
  </div>
</body></html>`;
}

export async function dispatchAutomatedAlerts({ actor = null, forceTelegramTest = false } = {}) {
  const configMap = await getAlertConfigMap();
  const settings = extractAlertSettings(configMap);

  const [applicants, templates, chiBoList] = await Promise.all([
    prisma.applicant.findMany({
      where: { deletedAt: null },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    }),
    prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    prisma.chiBo.findMany(),
  ]);

  const digest = buildNotificationDigest({ applicants, templates, includeApprovals: true });
  const todayStr = getVNDateString();

  const summary = {
    totalAlerts: digest.totalAlerts,
    counts: digest.counts,
    emailsSent: 0,
    emailErrors: [],
    telegramSent: false,
    telegramError: '',
  };

  if (digest.totalAlerts === 0 && !forceTelegramTest) {
    await prisma.systemConfig.upsert({
      where: { key: 'ALERT_LAST_RUN_AT' },
      update: { value: new Date().toISOString() },
      create: { key: 'ALERT_LAST_RUN_AT', value: new Date().toISOString() },
    });
    return summary;
  }

  // 1. Send Telegram if enabled
  if (settings.ALERT_TELEGRAM_ENABLED === 'true' && settings.TELEGRAM_CONFIGURED) {
    try {
      const msg = formatTelegramSummary(digest, todayStr);
      await sendTelegramAlertMessage(
        settings.ALERT_TELEGRAM_BOT_TOKEN,
        settings.ALERT_TELEGRAM_CHAT_ID,
        msg
      );
      summary.telegramSent = true;
    } catch (err) {
      summary.telegramError = err.message;
    }
  }

  // 2. Send Emails via Gmail SMTP
  const gmailUser = configMap.GMAIL_USER || process.env.GMAIL_USER;
  const gmailPass = configMap.GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD;
  const displayName = configMap.GMAIL_DISPLAY_NAME || process.env.GMAIL_DISPLAY_NAME || 'Hệ thống Xây dựng Đảng';

  if (gmailUser && gmailPass && digest.totalAlerts > 0) {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: gmailUser, pass: gmailPass },
    });

    // Per-Chi bo emails
    if (settings.ALERT_EMAIL_TO_CHIBO === 'true') {
      const chiBoEmailMap = new Map(
        chiBoList.filter((c) => String(c.email || '').trim()).map((c) => [c.ten, c.email.trim()])
      );
      const byChiBo = new Map();
      for (const item of digest.items) {
        if (item.category === 'pending_approval') continue;
        if (!byChiBo.has(item.chiBoDangBo)) byChiBo.set(item.chiBoDangBo, []);
        byChiBo.get(item.chiBoDangBo).push(item);
      }

      for (const [chiBoName, unitItems] of byChiBo.entries()) {
        const to = chiBoEmailMap.get(chiBoName);
        if (!to || unitItems.length === 0) continue;
        try {
          await transporter.sendMail({
            from: `"${displayName}" <${gmailUser}>`,
            to,
            subject: `[Nhắc hạn ${todayStr}] ${chiBoName}: ${unitItems.length} hồ sơ cần xử lý`,
            html: buildDigestHtmlEmail('Danh sách hồ sơ cần Chi bộ rà soát', chiBoName, unitItems, todayStr),
          });
          summary.emailsSent += 1;
        } catch (err) {
          summary.emailErrors.push(`${chiBoName}: ${err.message}`);
        }
      }
    }

    // Overall Admin digest
    const adminRecipient = String(settings.ALERT_ADMIN_EMAIL || '').trim();
    if (adminRecipient) {
      try {
        await transporter.sendMail({
          from: `"${displayName}" <${gmailUser}>`,
          to: adminRecipient,
          subject: `[Tổng hợp Đảng bộ ${todayStr}] ${digest.totalAlerts} cảnh báo SLA / Dự bị / Nhận thức Đảng`,
          html: buildDigestHtmlEmail('Tổng hợp toàn Đảng bộ', '', digest.items.slice(0, 50), todayStr),
        });
        summary.emailsSent += 1;
      } catch (err) {
        summary.emailErrors.push(`Admin: ${err.message}`);
      }
    }
  }

  await prisma.systemConfig.upsert({
    where: { key: 'ALERT_LAST_RUN_AT' },
    update: { value: new Date().toISOString() },
    create: { key: 'ALERT_LAST_RUN_AT', value: new Date().toISOString() },
  });

  await recordAuditLog({
    module: 'alert',
    action: 'dispatch',
    entityName: 'Nhắc hạn tự động',
    actor: actor || { actorId: '', actorName: 'Cron Nhắc hạn', actorRole: 'admin' },
    summary: `Gửi nhắc hạn: ${summary.totalAlerts} cảnh báo (${summary.emailsSent} email, Telegram: ${summary.telegramSent ? 'OK' : 'Không'})`,
  });

  return summary;
}
