// =============================================
// Automated Email & Telegram Weekly / Scheduled Alert Dispatcher
// =============================================

import crypto from 'crypto';
import nodemailer from 'nodemailer';
import prisma from './prisma';
import { getVNDateParts, getVNDateString, getVNYear } from './dateUtils';
import { buildNotificationDigest } from './notificationService';
import { recordAuditLog } from './auditLog';
import { DEFAULT_EMAIL_TEMPLATES, processTemplateData } from './emailTemplateStore';
import { escapeHtml, renderUnifiedSystemEmailHtml } from './emailHtmlTemplate';
import { formatZaloDigestMessage, sendZaloBotMessage } from './zaloBotService';
import { recordNotificationLog } from './notificationLogger';
import { decryptSecret, SENSITIVE_CONFIG_KEYS } from './secretCrypto';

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
  ALERT_ZALO_ENABLED: 'false',
  ALERT_ZALO_NOTIFY_REALTIME: 'true',
  ALERT_ZALO_BOT_TOKEN: '',
  ALERT_ZALO_CHAT_ID: '',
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
  for (const r of rows) {
    map[r.key] = SENSITIVE_CONFIG_KEYS.has(r.key) ? decryptSecret(r.value) : r.value;
  }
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
  merged.ZALO_CONFIGURED = Boolean(merged.ALERT_ZALO_BOT_TOKEN);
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

function buildDigestEmailPayload(templateObj, scopeLabel, unitName, items, todayStr) {
  const counts = items.reduce(
    (acc, it) => {
      if (it.category === 'sla_overdue' || it.category === 'sla_warning') acc.sla += 1;
      else if (it.category === 'probation') acc.probation += 1;
      else if (it.category === 'expiry') acc.expiry += 1;
      else if (it.category === 'pending_approval') acc.pending += 1;
      return acc;
    },
    { sla: 0, probation: 0, expiry: 0, pending: 0 }
  );

  const tpl = templateObj || DEFAULT_EMAIL_TEMPLATES.nhac_han;
  const rendered = processTemplateData(tpl, {
    chiBo: unitName || 'Thường trực / Ban Xây dựng Đảng',
    nguoiGui: 'Ban Xây dựng Đảng',
  });

  const statsBullets = [
    `- Phạm vi tổng hợp: ${scopeLabel}${unitName ? ` — ${unitName}` : ''}`,
    `- Tổng số cảnh báo: ${items.length} đầu việc cần lưu ý`,
    `- Quá / sắp chạm SLA bước: ${counts.sla} hồ sơ`,
    `- Hạn 12 tháng Đảng viên dự bị: ${counts.probation} hồ sơ`,
    `- Hạn 05 năm Giấy chứng nhận Nhận thức Đảng: ${counts.expiry} hồ sơ`,
  ];
  if (!unitName && counts.pending > 0) {
    statsBullets.push(`- Hồ sơ mới chờ duyệt: ${counts.pending} hồ sơ`);
  }

  const baseBody = rendered.body;
  const fullMessage = `${baseBody}\n\n${statsBullets.join('\n')}`;

  const rowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #e5e7eb;text-align:center;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #e5e7eb;"><strong>${escapeHtml(it.hoTen)}</strong><br/><span style="color:#6b7280;font-size:12px;">${escapeHtml(it.chiBoDangBo)}</span></td>
        <td style="padding:8px;border:1px solid #e5e7eb;"><strong style="color:#b71c1c;">${escapeHtml(it.title)}</strong><br/><span style="color:#374151;font-size:12px;">${escapeHtml(it.detail)}</span></td>
      </tr>`
    )
    .join('');

  const tableHtml = items.length > 0
    ? `
      <div style="margin-top:16px;">
        <div style="font-weight:700;color:#b71c1c;margin-bottom:6px;font-size:13.5px;">DANH SÁCH CHI TIẾT CẦN RÀ SOÁT (${todayStr})</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#fdfaf9;">
              <th style="padding:8px;border:1px solid #e5e7eb;width:40px;color:#b71c1c;">STT</th>
              <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;color:#b71c1c;">Quần chúng / Đơn vị</th>
              <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;color:#b71c1c;">Nội dung cảnh báo</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`
    : '';

  return {
    subject: rendered.subject,
    text: fullMessage,
    html: renderUnifiedSystemEmailHtml({
      message: fullMessage,
      extraHtml: tableHtml,
      subtitle: `Cảnh báo & Nhắc hạn Tiến độ (${todayStr})`,
      year: getVNYear(),
    }),
  };
}

export async function dispatchAutomatedAlerts({ actor = null, forceTelegramTest = false } = {}) {
  const configMap = await getAlertConfigMap();
  const settings = extractAlertSettings(configMap);

  const [applicants, templates, chiBoList, customAlertTemplate, linkedUsers] = await Promise.all([
    prisma.applicant.findMany({
      where: { deletedAt: null },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    }),
    prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    prisma.chiBo.findMany(),
    prisma.emailTemplate.findUnique({ where: { type: 'nhac_han' } }),
    prisma.user.findMany({
      where: { active: true, zaloChatId: { not: '' } },
      select: { role: true, chiBoDangBo: true, zaloChatId: true },
    }),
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
    zaloSentCount: 0,
    zaloErrors: [],
  };

  if (digest.totalAlerts === 0 && !forceTelegramTest) {
    await prisma.systemConfig.upsert({
      where: { key: 'ALERT_LAST_RUN_AT' },
      update: { value: new Date().toISOString() },
      create: { key: 'ALERT_LAST_RUN_AT', value: new Date().toISOString() },
    });
    return summary;
  }

  const actorName = actor?.actorName || 'Cron Nhắc hạn';

  // 1. Send Telegram if enabled
  if (settings.ALERT_TELEGRAM_ENABLED === 'true' && settings.TELEGRAM_CONFIGURED) {
    const msg = formatTelegramSummary(digest, todayStr);
    try {
      await sendTelegramAlertMessage(
        settings.ALERT_TELEGRAM_BOT_TOKEN,
        settings.ALERT_TELEGRAM_CHAT_ID,
        msg
      );
      summary.telegramSent = true;
      await recordNotificationLog({
        channel: 'telegram',
        recipient: settings.ALERT_TELEGRAM_CHAT_ID,
        recipientName: 'Telegram Ban Xây dựng Đảng',
        eventType: 'cron_digest',
        subject: `Nhắc hạn Telegram (${todayStr})`,
        message: msg,
        status: 'success',
        actorName,
      });
    } catch (err) {
      summary.telegramError = err.message;
      await recordNotificationLog({
        channel: 'telegram',
        recipient: settings.ALERT_TELEGRAM_CHAT_ID,
        recipientName: 'Telegram Ban Xây dựng Đảng',
        eventType: 'cron_digest',
        subject: `Nhắc hạn Telegram (${todayStr})`,
        message: msg,
        status: 'failed',
        errorMessage: err.message,
        actorName,
      });
    }
  }

  // 1b. Send Zalo Bot Alerts if enabled (Chi bộ Chat ID + linked Member phones + Admin channel)
  if (settings.ALERT_ZALO_ENABLED === 'true' && settings.ZALO_CONFIGURED && digest.totalAlerts > 0) {
    const zaloToken = settings.ALERT_ZALO_BOT_TOKEN;
    const sentZaloIds = new Set();

    // Build per-Chi bộ recipient sets (ChiBo.zaloChatId + thanh_vien Users linked by phone)
    const chiBoZaloTargets = new Map();
    for (const c of chiBoList) {
      const cid = String(c.zaloChatId || '').trim();
      if (cid) {
        if (!chiBoZaloTargets.has(c.ten)) chiBoZaloTargets.set(c.ten, new Set());
        chiBoZaloTargets.get(c.ten).add(cid);
      }
    }
    const adminZaloIds = new Set();
    if (String(settings.ALERT_ZALO_CHAT_ID || '').trim()) {
      adminZaloIds.add(String(settings.ALERT_ZALO_CHAT_ID).trim());
    }
    for (const u of linkedUsers) {
      const cid = String(u.zaloChatId || '').trim();
      if (!cid) continue;
      if (u.role === 'admin' || u.role === 'bien_tap_vien') {
        adminZaloIds.add(cid);
      } else if (u.role === 'thanh_vien' && u.chiBoDangBo) {
        if (!chiBoZaloTargets.has(u.chiBoDangBo)) chiBoZaloTargets.set(u.chiBoDangBo, new Set());
        chiBoZaloTargets.get(u.chiBoDangBo).add(cid);
      }
    }

    const byChiBoZalo = new Map();
    for (const item of digest.items) {
      if (item.category === 'pending_approval') continue;
      if (!byChiBoZalo.has(item.chiBoDangBo)) byChiBoZalo.set(item.chiBoDangBo, []);
      byChiBoZalo.get(item.chiBoDangBo).push(item);
    }
    for (const [chiBoName, unitItems] of byChiBoZalo.entries()) {
      const unitTargets = chiBoZaloTargets.get(chiBoName);
      if (!unitTargets || unitItems.length === 0) continue;
      const msg = formatZaloDigestMessage('Chi bộ', chiBoName, unitItems, todayStr);
      for (const targetChatId of unitTargets) {
        try {
          await sendZaloBotMessage(zaloToken, targetChatId, msg);
          sentZaloIds.add(targetChatId);
          summary.zaloSentCount += 1;
          await recordNotificationLog({
            channel: 'zalo',
            recipient: targetChatId,
            recipientName: chiBoName,
            eventType: 'cron_digest',
            subject: `Nhắc hạn Zalo Chi bộ ${chiBoName} (${todayStr})`,
            message: msg,
            chiBoDangBo: chiBoName,
            status: 'success',
            actorName,
          });
        } catch (err) {
          summary.zaloErrors.push(`${chiBoName} (${targetChatId}): ${err.message}`);
          await recordNotificationLog({
            channel: 'zalo',
            recipient: targetChatId,
            recipientName: chiBoName,
            eventType: 'cron_digest',
            subject: `Nhắc hạn Zalo Chi bộ ${chiBoName} (${todayStr})`,
            message: msg,
            chiBoDangBo: chiBoName,
            status: 'failed',
            errorMessage: err.message,
            actorName,
          });
        }
      }
    }

    // Overall Admin / BTV Zalo digest
    const overallMsg = formatZaloDigestMessage('Tổng hợp toàn Đảng bộ', '', digest.items, todayStr);
    for (const adminZaloId of adminZaloIds) {
      if (sentZaloIds.has(adminZaloId)) continue;
      try {
        await sendZaloBotMessage(zaloToken, adminZaloId, overallMsg);
        sentZaloIds.add(adminZaloId);
        summary.zaloSentCount += 1;
        await recordNotificationLog({
          channel: 'zalo',
          recipient: adminZaloId,
          recipientName: 'Ban Xây dựng Đảng',
          eventType: 'cron_digest',
          subject: `Nhắc hạn tổng hợp Zalo (${todayStr})`,
          message: overallMsg,
          status: 'success',
          actorName,
        });
      } catch (err) {
        summary.zaloErrors.push(`Admin Zalo (${adminZaloId}): ${err.message}`);
        await recordNotificationLog({
          channel: 'zalo',
          recipient: adminZaloId,
          recipientName: 'Ban Xây dựng Đảng',
          eventType: 'cron_digest',
          subject: `Nhắc hạn tổng hợp Zalo (${todayStr})`,
          message: overallMsg,
          status: 'failed',
          errorMessage: err.message,
          actorName,
        });
      }
    }

    // Per-Applicant direct Zalo reminder (for applicants who linked their Zalo by phone number)
    const applicantZaloMap = new Map(
      applicants.filter((a) => String(a.zaloChatId || '').trim()).map((a) => [a.id, a.zaloChatId.trim()])
    );
    const itemsByApplicantZalo = new Map();
    for (const item of digest.items) {
      if (item.category === 'pending_approval') continue;
      const appChatId = applicantZaloMap.get(item.applicantId);
      if (!appChatId) continue;
      if (!itemsByApplicantZalo.has(appChatId)) itemsByApplicantZalo.set(appChatId, []);
      itemsByApplicantZalo.get(appChatId).push(item);
    }
    for (const [appChatId, appItems] of itemsByApplicantZalo.entries()) {
      if (sentZaloIds.has(appChatId)) continue;
      const msg = formatZaloDigestMessage('Hồ sơ cá nhân', appItems[0]?.hoTen || 'Quần chúng', appItems, todayStr);
      try {
        await sendZaloBotMessage(zaloToken, appChatId, msg);
        sentZaloIds.add(appChatId);
        summary.zaloSentCount += 1;
        await recordNotificationLog({
          channel: 'zalo',
          recipient: appChatId,
          recipientName: appItems[0]?.hoTen || 'Quần chúng',
          eventType: 'cron_digest',
          subject: `Nhắc hạn hồ sơ cá nhân (${todayStr})`,
          message: msg,
          applicantId: appItems[0]?.applicantId || null,
          chiBoDangBo: appItems[0]?.chiBoDangBo || '',
          status: 'success',
          actorName,
        });
      } catch (err) {
        summary.zaloErrors.push(`Quần chúng (${appChatId}): ${err.message}`);
        await recordNotificationLog({
          channel: 'zalo',
          recipient: appChatId,
          recipientName: appItems[0]?.hoTen || 'Quần chúng',
          eventType: 'cron_digest',
          subject: `Nhắc hạn hồ sơ cá nhân (${todayStr})`,
          message: msg,
          applicantId: appItems[0]?.applicantId || null,
          chiBoDangBo: appItems[0]?.chiBoDangBo || '',
          status: 'failed',
          errorMessage: err.message,
          actorName,
        });
      }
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
        const mailPayload = buildDigestEmailPayload(
          customAlertTemplate,
          'Danh sách hồ sơ cần Chi bộ rà soát',
          chiBoName,
          unitItems,
          todayStr
        );
        try {
          await transporter.sendMail({
            from: `"${displayName}" <${gmailUser}>`,
            to,
            subject: mailPayload.subject,
            text: mailPayload.text,
            html: mailPayload.html,
          });
          summary.emailsSent += 1;
          await recordNotificationLog({
            channel: 'email',
            recipient: to,
            recipientName: chiBoName,
            eventType: 'cron_digest',
            subject: mailPayload.subject,
            message: mailPayload.text,
            chiBoDangBo: chiBoName,
            status: 'success',
            actorName,
          });
        } catch (err) {
          summary.emailErrors.push(`${chiBoName}: ${err.message}`);
          await recordNotificationLog({
            channel: 'email',
            recipient: to,
            recipientName: chiBoName,
            eventType: 'cron_digest',
            subject: mailPayload.subject,
            message: mailPayload.text,
            chiBoDangBo: chiBoName,
            status: 'failed',
            errorMessage: err.message,
            actorName,
          });
        }
      }
    }

    // Overall Admin digest
    const adminRecipient = String(settings.ALERT_ADMIN_EMAIL || '').trim();
    if (adminRecipient) {
      const adminSubject = `[Tổng hợp Đảng bộ ${todayStr}] ${digest.totalAlerts} cảnh báo SLA / Dự bị / Nhận thức Đảng`;
      const adminPayload = buildDigestEmailPayload(
        customAlertTemplate,
        'Tổng hợp toàn Đảng bộ',
        '',
        digest.items.slice(0, 50),
        todayStr
      );
      try {
        await transporter.sendMail({
          from: `"${displayName}" <${gmailUser}>`,
          to: adminRecipient,
          subject: adminSubject,
          text: adminPayload.text,
          html: adminPayload.html,
        });
        summary.emailsSent += 1;
        await recordNotificationLog({
          channel: 'email',
          recipient: adminRecipient,
          recipientName: 'Ban Thường vụ / Quản trị viên',
          eventType: 'cron_digest',
          subject: adminSubject,
          message: adminPayload.text,
          status: 'success',
          actorName,
        });
      } catch (err) {
        summary.emailErrors.push(`Admin: ${err.message}`);
        await recordNotificationLog({
          channel: 'email',
          recipient: adminRecipient,
          recipientName: 'Ban Thường vụ / Quản trị viên',
          eventType: 'cron_digest',
          subject: adminSubject,
          message: adminPayload.text,
          status: 'failed',
          errorMessage: err.message,
          actorName,
        });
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
    summary: `Gửi nhắc hạn: ${summary.totalAlerts} cảnh báo (${summary.emailsSent} email, Telegram: ${summary.telegramSent ? 'OK' : 'Không'}, Zalo: ${summary.zaloSentCount} tin)`,
  });

  return summary;
}
