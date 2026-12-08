// =============================================
// API Route: POST /api/send-otp
// Tạo và gửi mã OTP 6 số qua Gmail SMTP
// OTP được lưu server-side với TTL 5 phút
// =============================================

import nodemailer from 'nodemailer';
import prisma from '../../lib/prisma';
import { getVNTimeString, getVNYear } from '../../lib/dateUtils';
import { renderUnifiedSystemEmailHtml } from '../../lib/emailHtmlTemplate';
import { decryptSecret } from '../../lib/secretCrypto';

// In-memory store cho OTP (tồn tại trong Node.js process)
// Key: email, Value: { otp, expiresAt, attempts }
if (!global._otpStore) {
  global._otpStore = new Map();
}

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { email } = body;

    if (!email || !email.includes('@')) {
      return Response.json(
        { error: 'Địa chỉ email không hợp lệ!' },
        { status: 400 }
      );
    }

    const matchedUser = await prisma.user.findFirst({
      where: {
        email: { equals: String(email).trim(), mode: 'insensitive' },
        active: true,
      },
      select: { id: true, email: true },
    });
    if (!matchedUser) {
      return Response.json(
        { error: 'Không tìm thấy tài khoản nào đang hoạt động liên kết với email này!' },
        { status: 404 }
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
    const gmailDisplayName = configMap['GMAIL_DISPLAY_NAME'] || process.env.GMAIL_DISPLAY_NAME || 'Hệ Thống Xây Dựng Đảng';

    if (!gmailUser || !gmailPass || gmailUser === 'your-email@gmail.com') {
      return Response.json(
        { error: 'Chưa cấu hình email server. Vui lòng liên hệ quản trị viên hệ thống!' },
        { status: 500 }
      );
    }

    // Rate limit: Không gửi quá 1 OTP mỗi 60 giây cho cùng email
    const existing = global._otpStore.get(email.toLowerCase());
    if (existing && Date.now() < existing.expiresAt - 4 * 60 * 1000) {
      return Response.json(
        { error: 'Vui lòng chờ ít nhất 60 giây trước khi yêu cầu mã mới!' },
        { status: 429 }
      );
    }

    const otp = generateOTP();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 phút

    // Lưu OTP
    global._otpStore.set(email.toLowerCase(), {
      otp,
      expiresAt,
      attempts: 0,
    });

    // Gửi email
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    const otpBoxHtml = `
      <div style="background:#fdfaf9;border:2px solid #b71c1c;border-radius:10px;padding:24px;text-align:center;margin:16px 0;">
        <p style="margin:0 0 8px;color:#b71c1c;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Mã xác thực OTP</p>
        <div style="font-size:44px;font-weight:800;letter-spacing:10px;color:#111827;font-family:'Courier New',monospace;line-height:1.2;">${otp}</div>
        <p style="margin:10px 0 0;color:#6b7280;font-size:12px;">Có hiệu lực trong <strong>5 phút</strong> (hết hạn lúc <strong>${getVNTimeString(expiresAt)}</strong>)</p>
      </div>
      <div style="background:#fff8e1;border-left:4px solid #d97706;border-radius:4px;padding:12px 14px;margin-top:12px;">
        <p style="margin:0;color:#92400e;font-size:13px;line-height:1.5;">
          ⚠️ <strong>Lưu ý bảo mật:</strong> Không chia sẻ mã này cho bất kỳ ai. Nếu bạn không thực hiện yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.
        </p>
      </div>
    `;

    const otpMessage = [
      'Kính gửi Cán bộ / Quản trị viên,',
      '',
      'Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng đã tiếp nhận yêu cầu cấp mã OTP đặt lại mật khẩu cho tài khoản liên kết với email này:',
      '',
      `- Email tài khoản: ${email.trim()}`,
      `- Thời hạn mã: 5 phút (tới ${getVNTimeString(expiresAt)})`,
    ].join('\n');

    const htmlContent = renderUnifiedSystemEmailHtml({
      message: otpMessage,
      extraHtml: otpBoxHtml,
      subtitle: 'Xác thực đặt lại mật khẩu hệ thống',
      year: getVNYear(),
    });

    await transporter.sendMail({
      from: `"${gmailDisplayName}" <${gmailUser}>`,
      to: email,
      subject: `[Xác thực OTP] Mã đặt lại mật khẩu hệ thống: ${otp}`,
      text: `${otpMessage}\n\nMã OTP của bạn: ${otp}`,
      html: htmlContent,
    });

    return Response.json({
      success: true,
      message: `Mã OTP đã được gửi đến ${email}. Vui lòng kiểm tra hộp thư (kể cả Spam).`,
    });
  } catch (err) {
    console.error('Send OTP error:', err);
    return Response.json(
      { error: err.message || 'Lỗi gửi OTP không xác định' },
      { status: 500 }
    );
  }
}
