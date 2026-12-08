// =============================================
// Shared Notification Dispatch Logger (Email / Zalo / Telegram)
// =============================================

import prisma from './prisma';

export async function recordNotificationLog({
  channel = 'email',
  recipient = '',
  recipientName = '',
  eventType = 'general',
  subject = '',
  message = '',
  applicantId = '',
  chiBoDangBo = '',
  status = 'success',
  errorMessage = '',
  actorName = '',
} = {}) {
  try {
    if (!recipient) return null;
    return await prisma.notificationLog.create({
      data: {
        channel: String(channel || 'email'),
        recipient: String(recipient).slice(0, 240),
        recipientName: String(recipientName || '').slice(0, 200),
        eventType: String(eventType || 'general').slice(0, 60),
        subject: String(subject || '').slice(0, 300),
        message: String(message || '').slice(0, 2500),
        applicantId: String(applicantId || '').slice(0, 100),
        chiBoDangBo: String(chiBoDangBo || '').slice(0, 200),
        status: status === 'failed' ? 'failed' : 'success',
        errorMessage: String(errorMessage || '').slice(0, 500),
        actorName: String(actorName || '').slice(0, 120),
      },
    });
  } catch (err) {
    console.warn('[NotificationLog] failed to write log:', err.message);
    return null;
  }
}
