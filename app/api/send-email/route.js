// =============================================
// API Route: POST /api/send-email
// Gửi email qua Gmail SMTP bằng Nodemailer
// =============================================

import nodemailer from 'nodemailer';
import prisma from '../../lib/prisma';
import { getVNYear } from '../../lib/dateUtils';
import { renderUnifiedSystemEmailHtml } from '../../lib/emailHtmlTemplate';
import { resolveActor } from '../../lib/auditLog';
import { recordNotificationLog } from '../../lib/notificationLogger';
import { decryptSecret } from '../../lib/secretCrypto';

export async function POST(request) {
  try {
    const body = await request.json();
    const { to, toName, subject, message, applicantId, chiBoDangBo, eventType } = body;
    const actor = await resolveActor(request);

    // Validate
    if (!to || !subject || !message) {
      return Response.json(
        { error: 'Thiếu thông tin: to, subject, message là bắt buộc' },
        { status: 400 }
      );
    }

    // Fetch config from DB
    const configs = await prisma.systemConfig.findMany({
      where: { key: { in: ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'GMAIL_DISPLAY_NAME'] } }
    });
    const configMap = {};
    configs.forEach(c => configMap[c.key] = c.value);

    const gmailUser = configMap['GMAIL_USER'] || process.env.GMAIL_USER;
    const gmailPass = decryptSecret(configMap['GMAIL_APP_PASSWORD'] || '') || process.env.GMAIL_APP_PASSWORD;
    const gmailDisplayName = configMap['GMAIL_DISPLAY_NAME'] || process.env.GMAIL_DISPLAY_NAME || 'Hệ Thống Tiếp Nhận Và Xử Lý Hồ Sơ Kết Nạp Đảng';

    if (!gmailUser || !gmailPass) {
      return Response.json(
        { error: 'Chưa cấu hình GMAIL_USER và GMAIL_APP_PASSWORD! Vui lòng cấu hình trong Admin.' },
        { status: 500 }
      );
    }

    // Create transporter
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    // Send mail
    const mailOptions = {
      from: `"${gmailDisplayName}" <${gmailUser}>`,
      to: to,
      subject: subject,
      text: message,
      html: renderUnifiedSystemEmailHtml({
        message,
        year: getVNYear(),
      }),
    };

    try {
      await transporter.sendMail(mailOptions);
    } catch (sendErr) {
      await recordNotificationLog({
        channel: 'email',
        recipient: to,
        recipientName: toName || to,
        eventType: eventType || 'manual_email',
        subject,
        message,
        applicantId: applicantId || null,
        chiBoDangBo: chiBoDangBo || '',
        status: 'failed',
        errorMessage: sendErr.message || 'Lỗi gửi email',
        actorName: actor?.actorName || 'Hệ thống',
      });
      throw sendErr;
    }

    await recordNotificationLog({
      channel: 'email',
      recipient: to,
      recipientName: toName || to,
      eventType: eventType || 'manual_email',
      subject,
      message,
      applicantId: applicantId || null,
      chiBoDangBo: chiBoDangBo || '',
      status: 'success',
      actorName: actor?.actorName || 'Hệ thống',
    });

    return Response.json({ success: true, message: `Email đã gửi đến ${to}` });
  } catch (err) {
    console.error('Email send error:', err);
    return Response.json(
      { error: err.message || 'Lỗi gửi email không xác định' },
      { status: 500 }
    );
  }
}
