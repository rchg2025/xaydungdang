// =============================================
// Zalo Bot Platform Integration Service
// Official API: https://bot-api.zaloplatforms.com/bot<BOT_TOKEN>/<method>
// =============================================

import crypto from 'crypto';
import prisma from './prisma';
import { STATUS_LABELS, STATUSES } from './constants';
import {
  getEffectiveExpiryDate,
  getProbationMeta,
  getVNDateString,
  getVNDateTimeString,
} from './dateUtils';
import { computeApplicantDashboardStats, getApplicantStatus } from './applicantFilters';
import { buildNotificationDigest } from './notificationService';
import { recordNotificationLog } from './notificationLogger';
import { decryptSecret } from './secretCrypto';

const ZALO_BOT_API_BASE = 'https://bot-api.zaloplatforms.com';
const PUBLIC_PORTAL_URL = 'https://xaydungdang.phuongchanhhung.vn';
const RECENT_CHATS_KEY = 'ZALO_RECENT_CHATS_JSON';
const MAX_MESSAGE_CHARS = 1900;

export const ZALO_CONFIG_KEYS = [
  'ALERT_ZALO_ENABLED',
  'ALERT_ZALO_NOTIFY_REALTIME',
  'ALERT_ZALO_BOT_TOKEN',
  'ALERT_ZALO_CHAT_ID',
  'ZALO_WEBHOOK_SECRET',
];

function splitMessageChunks(text, maxLen = MAX_MESSAGE_CHARS) {
  const str = String(text || '').trim();
  if (!str) return [];
  if (str.length <= maxLen) return [str];

  const chunks = [];
  const lines = str.split('\n');
  let buf = '';
  for (const line of lines) {
    const candidate = buf ? `${buf}\n${line}` : line;
    if (candidate.length <= maxLen) {
      buf = candidate;
    } else {
      if (buf) chunks.push(buf);
      if (line.length <= maxLen) {
        buf = line;
      } else {
        for (let i = 0; i < line.length; i += maxLen) {
          chunks.push(line.slice(i, i + maxLen));
        }
        buf = '';
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function normalizePhoneVN(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  if (!digits.startsWith('0') && digits.length === 9) {
    digits = `0${digits}`;
  }
  return digits.length >= 9 && digits.length <= 11 ? digits : '';
}

export async function linkChatIdByPhone(rawPhone, chatId) {
  const norm = normalizePhoneVN(rawPhone);
  const cleanChatId = String(chatId || '').trim();
  if (!norm || !cleanChatId) {
    return { normalizedPhone: norm, matchedUsers: [], matchedChiBos: [], matchedApplicants: [] };
  }

  const [allUsers, allChiBos, allApplicants] = await Promise.all([
    prisma.user.findMany({
      where: { active: true },
      select: { id: true, hoTen: true, username: true, role: true, chiBoDangBo: true, soDienThoai: true, zaloChatId: true },
    }),
    prisma.chiBo.findMany({
      select: { id: true, ten: true, soDienThoai: true, zaloChatId: true },
    }),
    prisma.applicant.findMany({
      where: { deletedAt: null },
      select: { id: true, hoTen: true, chiBoDangBo: true, soDienThoai: true, zaloChatId: true },
    }),
  ]);

  const matchedUsers = allUsers.filter((u) => normalizePhoneVN(u.soDienThoai) === norm);
  const matchedChiBos = allChiBos.filter((cb) => normalizePhoneVN(cb.soDienThoai) === norm);
  const matchedApplicants = allApplicants.filter((a) => normalizePhoneVN(a.soDienThoai) === norm);

  const updates = [];
  for (const u of matchedUsers) {
    if (u.zaloChatId !== cleanChatId) {
      updates.push(
        prisma.user.update({
          where: { id: u.id },
          data: { zaloChatId: cleanChatId },
        })
      );
    }
  }
  for (const cb of matchedChiBos) {
    if (cb.zaloChatId !== cleanChatId) {
      updates.push(
        prisma.chiBo.update({
          where: { id: cb.id },
          data: { zaloChatId: cleanChatId },
        })
      );
    }
  }
  for (const a of matchedApplicants) {
    if (a.zaloChatId !== cleanChatId) {
      updates.push(
        prisma.applicant.update({
          where: { id: a.id },
          data: { zaloChatId: cleanChatId },
        })
      );
    }
  }

  if (updates.length > 0) {
    await prisma.$transaction(updates);
  }

  return { normalizedPhone: norm, matchedUsers, matchedChiBos, matchedApplicants };
}

export function normalizeZaloBotToken(rawToken) {
  let s = String(rawToken || '').trim();
  if (!s) return '';

  // Handle full Zalo Bot API URLs such as https://bot-api.zaloplatforms.com/bot123:abc/sendMessage
  const botUrlMatch = s.match(/bot-api\.zaloplatforms\.com\/bot([^/?#\s]+)/i);
  if (botUrlMatch && botUrlMatch[1]) {
    s = botUrlMatch[1].trim();
  } else {
    s = s.replace(/^bot(?=\d+:)/i, '');
  }

  return s;
}

export async function callZaloBotApi(botToken, method, payload = {}) {
  const rawToken = String(botToken || '').trim();
  const token = normalizeZaloBotToken(rawToken);
  if (!token) {
    throw new Error('Chưa cấu hình Zalo Bot Token.');
  }
  if (/^https?:\/\//i.test(token)) {
    throw new Error('Giá trị đang lưu là đường dẫn URL web, không phải Bot Token. Hãy vào bot.zaloplatforms.com → chọn Bot → sao chép Bot Token (dạng số:chuỗi_ký_tự) rồi dán lại.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const url = `${ZALO_BOT_API_BASE}/bot${encodeURIComponent(token)}/${method}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const desc = data.description || data.message || `Zalo Bot API trả về HTTP ${res.status}`;
      throw new Error(desc);
    }
    return data.result ?? data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getZaloBotInfo(botToken) {
  return callZaloBotApi(botToken, 'getMe', {});
}

export async function getZaloWebhookInfo(botToken) {
  return callZaloBotApi(botToken, 'getWebhookInfo', {});
}

export async function setZaloWebhook(botToken, webhookUrl, secretToken = '') {
  const payload = { url: webhookUrl };
  if (secretToken) payload.secret_token = secretToken;
  return callZaloBotApi(botToken, 'setWebhook', payload);
}

export async function deleteZaloWebhook(botToken) {
  return callZaloBotApi(botToken, 'deleteWebhook', {});
}

export async function sendZaloBotMessage(botToken, chatId, text) {
  const targetId = String(chatId || '').trim();
  if (!targetId) {
    throw new Error('Thiếu Zalo Chat ID người nhận.');
  }
  const chunks = splitMessageChunks(text);
  let lastRes = null;
  for (const chunk of chunks) {
    lastRes = await callZaloBotApi(botToken, 'sendMessage', {
      chat_id: targetId,
      text: chunk,
    });
  }
  return lastRes;
}

export async function ensureZaloWebhookSecret() {
  const existing = await prisma.systemConfig.findUnique({ where: { key: 'ZALO_WEBHOOK_SECRET' } });
  if (existing?.value) return existing.value;
  const secret = crypto.randomBytes(18).toString('hex');
  await prisma.systemConfig.upsert({
    where: { key: 'ZALO_WEBHOOK_SECRET' },
    update: { value: secret },
    create: { key: 'ZALO_WEBHOOK_SECRET', value: secret },
  });
  return secret;
}

export async function getStoredRecentZaloChats() {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { key: RECENT_CHATS_KEY } });
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function recordRecentZaloChat({ chatId, displayName = '', chatType = '', lastText = '' }) {
  const cleanId = String(chatId || '').trim();
  if (!cleanId) return [];
  const current = await getStoredRecentZaloChats();
  const filtered = current.filter((item) => item.chatId !== cleanId);
  const next = [
    {
      chatId: cleanId,
      displayName: String(displayName || '').trim() || `Chat ${cleanId.slice(0, 8)}`,
      chatType: String(chatType || 'PRIVATE').trim(),
      lastText: String(lastText || '').trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 25);

  await prisma.systemConfig.upsert({
    where: { key: RECENT_CHATS_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: RECENT_CHATS_KEY, value: JSON.stringify(next) },
  });
  return next;
}

export async function fetchZaloBotRecentChats(botToken) {
  const stored = await getStoredRecentZaloChats();
  try {
    const updateRes = await callZaloBotApi(botToken, 'getUpdates', { timeout: 1 });
    const events = Array.isArray(updateRes) ? updateRes : updateRes ? [updateRes] : [];
    let merged = stored;
    for (const ev of events) {
      const msg = ev?.message || ev;
      const chatId = msg?.chat?.id || msg?.from?.id;
      const text = String(msg?.text || '').trim();
      if (chatId) {
        merged = await recordRecentZaloChat({
          chatId,
          displayName: msg?.from?.display_name || msg?.chat?.title || '',
          chatType: msg?.chat?.chat_type || 'PRIVATE',
          lastText: text,
        });
        const phoneMatch = text.match(/^(?:\/sdt|\/lienket|sdt|lienket)?[\s:]*([+0-9][0-9\s.-]{8,14})$/i);
        if (phoneMatch) {
          const linked = await linkChatIdByPhone(phoneMatch[1], chatId);
          if (linked.matchedUsers.length > 0 || linked.matchedChiBos.length > 0 || linked.matchedApplicants.length > 0) {
            const labels = [
              ...linked.matchedUsers.map((u) => `Thành viên: ${u.hoTen}`),
              ...linked.matchedChiBos.map((c) => `Đơn vị: ${c.ten}`),
              ...linked.matchedApplicants.map((a) => `Quần chúng: ${a.hoTen} (${a.chiBoDangBo})`),
            ];
            await sendZaloBotMessage(
              botToken,
              chatId,
              `✅ LIÊN KẾT THÀNH CÔNG (${linked.normalizedPhone})\n• ${labels.join('\n• ')}\nTừ nay hệ thống sẽ tự động gửi thông báo trạng thái về Zalo này.`
            ).catch(() => {});
          }
        }
      }
    }
    return { chats: merged, source: events.length > 0 ? 'getUpdates+stored' : 'getUpdates' };
  } catch (err) {
    // If webhook is enabled, getUpdates is intentionally blocked by Zalo; return webhook-captured chats cleanly
    return { chats: stored, source: 'webhook_stored', note: err.message };
  }
}

export async function getZaloConfigMap() {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: ZALO_CONFIG_KEYS } },
  });
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    enabled: map.ALERT_ZALO_ENABLED === 'true',
    notifyRealtime: map.ALERT_ZALO_NOTIFY_REALTIME !== 'false',
    botToken: normalizeZaloBotToken(decryptSecret(map.ALERT_ZALO_BOT_TOKEN || '')),
    adminChatId: String(map.ALERT_ZALO_CHAT_ID || '').trim(),
    webhookSecret: String(map.ZALO_WEBHOOK_SECRET || '').trim(),
  };
}

export async function resolveZaloTargetsForUnit(chiBoName = '', adminChatId = '', applicantChatId = '') {
  const targets = new Set();
  if (adminChatId) targets.add(adminChatId);
  if (applicantChatId && String(applicantChatId).trim()) {
    targets.add(String(applicantChatId).trim());
  }

  const [chiBo, linkedUsers] = await Promise.all([
    chiBoName
      ? prisma.chiBo.findUnique({
          where: { ten: chiBoName },
          select: { zaloChatId: true },
        })
      : Promise.resolve(null),
    prisma.user.findMany({
      where: {
        active: true,
        zaloChatId: { not: '' },
      },
      select: { role: true, chiBoDangBo: true, zaloChatId: true },
    }),
  ]);

  const unitChatId = String(chiBo?.zaloChatId || '').trim();
  if (unitChatId) targets.add(unitChatId);

  for (const u of linkedUsers) {
    const cid = String(u.zaloChatId || '').trim();
    if (!cid) continue;
    if (u.role === 'admin' || u.role === 'bien_tap_vien') {
      targets.add(cid);
    } else if (u.role === 'thanh_vien' && chiBoName && u.chiBoDangBo === chiBoName) {
      targets.add(cid);
    }
  }

  return Array.from(targets);
}

export function formatZaloStatusMessage({
  type,
  applicant = {},
  step = {},
  fromLabel = '',
  toLabel = '',
  actorName = '',
  note = '',
  extraCount = 0,
}) {
  const name = applicant.hoTen || 'Quần chúng';
  const unit = applicant.chiBoDangBo || 'Chưa rõ đơn vị';
  const when = getVNDateTimeString(new Date(), false);

  if (type === 'step_update') {
    const stepText = step?.soThuTu
      ? `Bước ${step.soThuTu}${step.tenQuyTrinh ? `: ${step.tenQuyTrinh}` : ''}`
      : 'Quy trình';
    const lines = [
      '🔔 CẬP NHẬT TRẠNG THÁI HỒ SƠ ĐẢNG',
      `• Họ tên: ${name}`,
      `• Đơn vị: ${unit}`,
      `• Nội dung: ${stepText}`,
      `• Trạng thái: ${fromLabel ? `${fromLabel} → ` : ''}${toLabel || ''}`,
      actorName ? `• Cán bộ cập nhật: ${actorName}` : '',
      note ? `• Ghi chú: ${note}` : '',
      `• Thời gian: ${when}`,
      `🔗 ${PUBLIC_PORTAL_URL}/admin#processes`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (type === 'bulk_step_update') {
    const lines = [
      `📢 CẬP NHẬT ĐỒNG LOẠT TIẾN ĐỘ (${extraCount} HỒ SƠ)`,
      `• Bước: ${step?.soThuTu ? `Bước ${step.soThuTu}` : 'Quy trình'}${step?.tenQuyTrinh ? ` — ${step.tenQuyTrinh}` : ''}`,
      `• Trạng thái mới: ${toLabel || ''}`,
      actorName ? `• Cán bộ thực hiện: ${actorName}` : '',
      note ? `• Ghi chú: ${note}` : '',
      `• Thời gian: ${when}`,
      `🔗 ${PUBLIC_PORTAL_URL}/admin#processes`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (type === 'step_request_created') {
    const lines = [
      '📥 ĐỀ NGHỊ CHUYỂN BƯỚC TỪ CHI BỘ',
      `• Quần chúng: ${name}`,
      `• Chi bộ: ${unit}`,
      `• Bước đề nghị: Bước ${step?.soThuTu || ''} — ${step?.tenQuyTrinh || ''}`,
      `• Trạng thái đề xuất: ${toLabel || STATUS_LABELS[step?.targetStatus] || ''}`,
      actorName ? `• Người gửi: ${actorName}` : '',
      note ? `• Ghi chú: ${note}` : '',
      `👉 Duyệt ngay tại: ${PUBLIC_PORTAL_URL}/admin#processes`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (type === 'step_request_reviewed') {
    const approved = step?.decision === 'approve';
    const lines = [
      approved ? '✅ ĐÃ DUYỆT ĐỀ NGHỊ CHUYỂN BƯỚC' : '❌ TỪ CHỐI ĐỀ NGHỊ CHUYỂN BƯỚC',
      `• Quần chúng: ${name}`,
      `• Chi bộ: ${unit}`,
      `• Bước: Bước ${step?.soThuTu || ''} — ${step?.tenQuyTrinh || ''}`,
      `• Kết quả: ${approved ? `Chuyển sang "${toLabel}"` : 'Không phê duyệt'}`,
      actorName ? `• Cán bộ duyệt: ${actorName}` : '',
      note ? `• Phản hồi: ${note}` : '',
      `🔗 ${PUBLIC_PORTAL_URL}/admin#applicants`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (type === 'public_qr_register') {
    const lines = [
      '📱 HỒ SƠ TỰ KHAI QUA MÃ QR (CHỜ DUYỆT)',
      `• Họ tên: ${name}`,
      `• Đơn vị tiếp nhận: ${unit}`,
      `• Thời gian gửi: ${when}`,
      `👉 Kiểm tra & duyệt tại: ${PUBLIC_PORTAL_URL}/admin#applicants`,
    ];
    return lines.join('\n');
  }

  if (type === 'applicant_approval') {
    const approved = Boolean(step?.approved);
    const lines = [
      approved ? '✅ HỒ SƠ ĐÃ ĐƯỢC DUYỆT TIẾP NHẬN' : '❌ HỒ SƠ KHÔNG ĐƯỢC DUYỆT',
      `• Họ tên: ${name}`,
      `• Đơn vị: ${unit}`,
      `• Kết quả: ${approved ? 'Đã duyệt — Kích hoạt quy trình theo dõi' : 'Từ chối tiếp nhận'}`,
      actorName ? `• Cán bộ xử lý: ${actorName}` : '',
      !approved && note ? `• Lý do: ${note}` : '',
      `• Thời gian: ${when}`,
      `🔗 ${PUBLIC_PORTAL_URL}/admin#applicants`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  return note || `Thông báo từ Hệ thống Xây dựng Đảng (${getVNDateString()})`;
}

export async function notifyZaloStatusEvent(event) {
  try {
    const cfg = await getZaloConfigMap();
    if (!cfg.enabled || !cfg.notifyRealtime || !cfg.botToken) {
      return { sent: 0, skipped: true };
    }

    const message = event.customMessage || formatZaloStatusMessage(event);
    const unitName = event.type === 'bulk_step_update' ? '' : event.applicant?.chiBoDangBo || '';
    const includeApplicant =
      event.type === 'step_update' ||
      event.type === 'applicant_approval' ||
      (event.type === 'step_request_reviewed' && event.step?.decision === 'approve');
    let applicantChatId = includeApplicant ? String(event.applicant?.zaloChatId || '').trim() : '';

    if (includeApplicant && !applicantChatId && event.applicant?.id) {
      const appRow = await prisma.applicant.findUnique({
        where: { id: event.applicant.id },
        select: { zaloChatId: true },
      });
      applicantChatId = String(appRow?.zaloChatId || '').trim();
    }

    const targets = await resolveZaloTargetsForUnit(unitName, cfg.adminChatId, applicantChatId);
    if (Array.isArray(event.extraChatIds)) {
      for (const cid of event.extraChatIds) {
        if (cid && String(cid).trim()) targets.push(String(cid).trim());
      }
    }
    const uniqueTargets = Array.from(new Set(targets));
    if (uniqueTargets.length === 0) {
      return { sent: 0, skipped: true };
    }

    const firstLine = message.split('\n')[0] || 'Thông báo Zalo Bot';
    let sent = 0;
    const errors = [];
    for (const chatId of uniqueTargets) {
      try {
        await sendZaloBotMessage(cfg.botToken, chatId, message);
        sent += 1;
        await recordNotificationLog({
          channel: 'zalo',
          recipient: chatId,
          recipientName: event.applicant?.hoTen || unitName || 'Zalo Bot',
          eventType: event.type || 'status_event',
          subject: firstLine,
          message,
          applicantId: event.applicant?.id || '',
          chiBoDangBo: unitName,
          status: 'success',
          actorName: event.actorName || '',
        });
      } catch (err) {
        errors.push(`${chatId}: ${err.message}`);
        await recordNotificationLog({
          channel: 'zalo',
          recipient: chatId,
          recipientName: event.applicant?.hoTen || unitName || 'Zalo Bot',
          eventType: event.type || 'status_event',
          subject: firstLine,
          message,
          applicantId: event.applicant?.id || '',
          chiBoDangBo: unitName,
          status: 'failed',
          errorMessage: err.message,
          actorName: event.actorName || '',
        });
      }
    }
    return { sent, errors };
  } catch (err) {
    console.warn('[ZaloBot] notifyZaloStatusEvent error:', err.message);
    return { sent: 0, errors: [err.message] };
  }
}

export function formatZaloDigestMessage(scopeLabel, unitName, items, todayStr) {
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

  const lines = [
    `🔔 NHẮC HẠN TIẾN ĐỘ ĐẢNG (${todayStr})`,
    `Đơn vị: ${unitName || scopeLabel}`,
    `Tổng cần xử lý: ${items.length} hồ sơ`,
    `• SLA bước: ${counts.sla} · Dự bị 12th: ${counts.probation} · Hạn NTĐ: ${counts.expiry}${!unitName && counts.pending > 0 ? ` · Chờ duyệt: ${counts.pending}` : ''}`,
  ];

  if (items.length > 0) {
    lines.push('', '📌 Chi tiết cần rà soát:');
    items.slice(0, 12).forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.title} — ${item.detail}`);
    });
    if (items.length > 12) {
      lines.push(`... và ${items.length - 12} cảnh báo khác.`);
    }
  }

  lines.push('', `🔗 Xem hệ thống: ${PUBLIC_PORTAL_URL}/admin`);
  return lines.join('\n');
}

function formatApplicantSummaryLine(a, idx = null) {
  const ordered = [...(a.quyTrinh || [])].sort((x, y) => (x.soThuTu || 0) - (y.soThuTu || 0));
  const doneCount = ordered.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
  const current =
    ordered.find((s) => s.trangThai === STATUSES.HUY_HO_SO) ||
    ordered.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI) ||
    ordered[ordered.length - 1];
  const approvalLabel =
    a.trangThaiDuyet === 'cho_duyet'
      ? '⏳ Chờ duyệt'
      : a.trangThaiDuyet === 'tu_choi'
      ? '❌ Từ chối'
      : '✅ Đã duyệt';
  const stepText = current
    ? `Bước ${current.soThuTu}/${ordered.length} (${current.tenQuyTrinh} · ${STATUS_LABELS[current.trangThai] || current.trangThai})`
    : `${doneCount}/${ordered.length}`;
  const effExp = getEffectiveExpiryDate(a);
  const pm = getProbationMeta(a);

  const prefix = idx !== null ? `${idx + 1}. ` : '';
  const parts = [
    `${prefix}${a.hoTen} — ${a.chiBoDangBo}`,
    `   • Trạng thái: ${approvalLabel}`,
    `   • Tiến độ: ${stepText}`,
  ];
  if (effExp) parts.push(`   • Hạn Nhận thức Đảng: ${effExp}`);
  if (pm?.dueDate) parts.push(`   • Dự bị → Chính thức: ${pm.dueDate}`);
  return parts.join('\n');
}

export async function resolveZaloChatScope(chatId) {
  const cleanChatId = String(chatId || '').trim();
  if (!cleanChatId) return { roleScope: 'unlinked' };

  const cfg = await getZaloConfigMap();
  const [users, chiBos, ownApplicants] = await Promise.all([
    prisma.user.findMany({
      where: { active: true, zaloChatId: cleanChatId },
      select: { id: true, hoTen: true, role: true, chiBoDangBo: true },
    }),
    prisma.chiBo.findMany({
      where: { zaloChatId: cleanChatId },
      select: { id: true, ten: true },
    }),
    prisma.applicant.findMany({
      where: { deletedAt: null, zaloChatId: cleanChatId },
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
    }),
  ]);

  const isAdmin =
    (cfg.adminChatId && cfg.adminChatId === cleanChatId) ||
    users.some((u) => u.role === 'admin' || u.role === 'bien_tap_vien');

  if (isAdmin) {
    return {
      roleScope: 'admin',
      label: users[0]?.hoTen || 'Quản trị / Ban Xây dựng Đảng',
      allowedChiBos: null,
      ownApplicants,
    };
  }

  const unitNames = new Set();
  for (const u of users) {
    if (u.role === 'thanh_vien' && u.chiBoDangBo) unitNames.add(u.chiBoDangBo);
  }
  for (const c of chiBos) {
    if (c.ten) unitNames.add(c.ten);
  }

  if (unitNames.size > 0) {
    return {
      roleScope: 'unit',
      label: Array.from(unitNames).join(', '),
      allowedChiBos: Array.from(unitNames),
      ownApplicants,
    };
  }

  if (ownApplicants.length > 0) {
    return {
      roleScope: 'applicant',
      label: ownApplicants.map((a) => a.hoTen).join(', '),
      allowedChiBos: [],
      ownApplicants,
    };
  }

  return { roleScope: 'unlinked' };
}

export async function handleZaloBotCommand({ chatId, text, displayName = '', botToken }) {
  const cleanText = String(text || '').trim();
  if (!cleanText || !chatId || !botToken) return false;

  const lower = cleanText.toLowerCase();
  const isLookup =
    lower === '/tracuu' ||
    lower.startsWith('/tracuu ') ||
    lower === '/trangthai' ||
    lower.startsWith('/trangthai ') ||
    lower === '/hoso' ||
    lower.startsWith('/hoso ');
  const isOverdue = lower === '/quahan' || lower === '/canhbao';
  const isStats = lower === '/thongke';

  if (!isLookup && !isOverdue && !isStats) {
    return false;
  }

  const scope = await resolveZaloChatScope(chatId);
  if (scope.roleScope === 'unlinked') {
    await sendZaloBotMessage(
      botToken,
      chatId,
      [
        `⚠️ Tài khoản Zalo của bạn chưa được liên kết với Thành viên, Chi bộ hoặc Quần chúng nào.`,
        `👉 Hãy nhắn chính Số điện thoại của bạn (VD: 0901234567) vào đây để liên kết trước khi tra cứu.`,
        `💬 Hoặc Chat ID của bạn: ${chatId}`,
      ].join('\n')
    ).catch(() => {});
    return true;
  }

  if (isLookup) {
    if (scope.roleScope === 'applicant') {
      const blocks = scope.ownApplicants.map((a, idx) => formatApplicantSummaryLine(a, scope.ownApplicants.length > 1 ? idx : null));
      await sendZaloBotMessage(
        botToken,
        chatId,
        [
          '🔍 THÔNG TIN TIẾN ĐỘ HỒ SƠ CỦA BẠN',
          '',
          blocks.join('\n\n'),
          '',
          `🔗 Tra cứu chi tiết tại: ${PUBLIC_PORTAL_URL}`,
        ].join('\n')
      ).catch(() => {});
      return true;
    }

    const keyword = cleanText.replace(/^\/(tracuu|trangthai|hoso)\s*/i, '').trim().toLowerCase();
    const whereClause =
      scope.roleScope === 'unit'
        ? { deletedAt: null, chiBoDangBo: { in: scope.allowedChiBos } }
        : { deletedAt: null };

    const allScoped = await prisma.applicant.findMany({
      where: whereClause,
      include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    });

    const matches = keyword
      ? allScoped.filter(
          (a) =>
            (a.hoTen || '').toLowerCase().includes(keyword) ||
            (a.cccd || '').toLowerCase().includes(keyword) ||
            (a.chiBoDangBo || '').toLowerCase().includes(keyword)
        )
      : allScoped.filter((a) => getApplicantStatus(a) !== 'hoan_thanh');

    if (matches.length === 0) {
      await sendZaloBotMessage(
        botToken,
        chatId,
        keyword
          ? `🔎 Không tìm thấy hồ sơ nào khớp "${keyword}" trong phạm vi quản lý (${scope.roleScope === 'unit' ? scope.label : 'Toàn Đảng bộ'}).`
          : `✅ Hiện không có hồ sơ đang xử lý nào trong phạm vi ${scope.label}.`
      ).catch(() => {});
      return true;
    }

    const header = keyword
      ? `🔍 KẾT QUẢ TRA CỨU "${keyword}" (${matches.length} hồ sơ)`
      : `📋 HỒ SƠ ĐANG XỬ LÝ — ${scope.roleScope === 'unit' ? scope.label : 'TOÀN ĐẢNG BỘ'} (${matches.length})`;
    const bodyBlocks = matches.slice(0, 5).map((a, idx) => formatApplicantSummaryLine(a, idx));
    const tail = matches.length > 5
      ? `\n... còn ${matches.length - 5} hồ sơ khác. Gõ "/tracuu <Họ tên>" để lọc chính xác hơn.`
      : '';

    await sendZaloBotMessage(
      botToken,
      chatId,
      `${header}\n\n${bodyBlocks.join('\n\n')}${tail}\n\n🔗 ${PUBLIC_PORTAL_URL}/admin`
    ).catch(() => {});
    return true;
  }

  if (isOverdue) {
    const [scopedApplicants, templates] = await Promise.all([
      scope.roleScope === 'applicant'
        ? Promise.resolve(scope.ownApplicants)
        : prisma.applicant.findMany({
            where:
              scope.roleScope === 'unit'
                ? { deletedAt: null, chiBoDangBo: { in: scope.allowedChiBos } }
                : { deletedAt: null },
            include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
          }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    const digest = buildNotificationDigest({
      applicants: scopedApplicants,
      templates,
      includeApprovals: scope.roleScope !== 'applicant',
    });

    if (digest.totalAlerts === 0) {
      await sendZaloBotMessage(
        botToken,
        chatId,
        `✅ Tuyệt vời! Không có hồ sơ nào quá hạn SLA, sắp hết hạn Nhận thức Đảng hay dự bị 12 tháng trong phạm vi ${scope.label}.`
      ).catch(() => {});
      return true;
    }

    const msg = formatZaloDigestMessage(
      scope.roleScope === 'admin' ? 'Toàn Đảng bộ' : scope.label,
      scope.roleScope === 'unit' ? scope.label : '',
      digest.items,
      getVNDateString()
    );
    await sendZaloBotMessage(botToken, chatId, msg).catch(() => {});
    return true;
  }

  if (isStats) {
    if (scope.roleScope === 'applicant') {
      await sendZaloBotMessage(
        botToken,
        chatId,
        'ℹ️ Bạn đang liên kết với tư cách Quần chúng. Vui lòng nhắn /tracuu để xem chi tiết tiến độ hồ sơ của bạn.'
      ).catch(() => {});
      return true;
    }

    const [scopedApplicants, templates] = await Promise.all([
      prisma.applicant.findMany({
        where:
          scope.roleScope === 'unit'
            ? { deletedAt: null, chiBoDangBo: { in: scope.allowedChiBos } }
            : { deletedAt: null },
        include: { quyTrinh: { orderBy: { soThuTu: 'asc' } } },
      }),
      prisma.processTemplate.findMany({ orderBy: { soThuTu: 'asc' } }),
    ]);

    const st = computeApplicantDashboardStats(scopedApplicants, templates);
    const lines = [
      `📊 THỐNG KÊ TIẾN ĐỘ — ${scope.roleScope === 'admin' ? 'TOÀN ĐẢNG BỘ' : scope.label}`,
      `• Tổng số hồ sơ: ${st.tongSo}`,
      `• Đang xử lý: ${st.dangXuLy}`,
      `• Đã hoàn thành: ${st.daHoanThanh}`,
      `• Chờ xử lý: ${st.choXuLy}`,
      `• Đã hủy / từ chối: ${st.daHuy}`,
      `• Tiến độ trung bình: ${st.avgProgress || 0}%`,
      `• Đã học Nhận thức Đảng: ${st.hocNhanThuc?.daHoc || 0}/${st.tongSo}`,
      `🔗 Xem biểu đồ chi tiết: ${PUBLIC_PORTAL_URL}/admin`,
    ];
    await sendZaloBotMessage(botToken, chatId, lines.join('\n')).catch(() => {});
    return true;
  }

  return false;
}
