// =============================================
// API Route: POST /api/reset-password
// Đặt lại mật khẩu trong PostgreSQL sau khi xác thực OTP thành công
// =============================================

import prisma from '../../lib/prisma';
import { hashPassword } from '../../lib/passwordHash';
import { recordAuditLog } from '../../lib/auditLog';

if (!global._otpStore) {
  global._otpStore = new Map();
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { email, otp, newPassword } = body;

    if (!email || !otp || !newPassword) {
      return Response.json(
        { error: 'Thiếu thông tin bắt buộc!' },
        { status: 400 }
      );
    }

    if (String(newPassword).length < 6) {
      return Response.json(
        { error: 'Mật khẩu mới phải có ít nhất 6 ký tự!' },
        { status: 400 }
      );
    }

    const key = String(email).trim().toLowerCase();
    const record = global._otpStore.get(key);

    if (!record) {
      return Response.json(
        { error: 'Phiên xác thực không hợp lệ. Vui lòng bắt đầu lại!' },
        { status: 400 }
      );
    }

    if (!record.verified) {
      return Response.json(
        { error: 'Chưa xác thực OTP. Vui lòng nhập mã OTP trước!' },
        { status: 400 }
      );
    }

    if (Date.now() > record.verifiedAt + 10 * 60 * 1000) {
      global._otpStore.delete(key);
      return Response.json(
        { error: 'Phiên xác thực đã hết hạn. Vui lòng bắt đầu lại!' },
        { status: 400 }
      );
    }

    if (record.otp !== otp.toString().trim()) {
      return Response.json(
        { error: 'Token không hợp lệ!' },
        { status: 400 }
      );
    }

    global._otpStore.delete(key);

    // Update user password directly in PostgreSQL with scrypt hash
    const targetUser = await prisma.user.findFirst({
      where: {
        email: { equals: String(email).trim(), mode: 'insensitive' },
      },
    });

    if (targetUser) {
      await prisma.user.update({
        where: { id: targetUser.id },
        data: { password: hashPassword(newPassword) },
      });

      await recordAuditLog({
        module: 'user',
        action: 'reset',
        entityId: targetUser.id,
        entityName: `${targetUser.hoTen} (${targetUser.username})`,
        chiBoDangBo: targetUser.chiBoDangBo || '',
        actor: {
          actorId: targetUser.id,
          actorName: targetUser.hoTen || targetUser.username,
          actorRole: targetUser.role,
        },
        summary: `Đặt lại mật khẩu qua OTP (${targetUser.username})`,
      });
    }

    return Response.json({
      success: true,
      message: 'Xác thực đặt lại mật khẩu thành công!',
      updated: Boolean(targetUser),
    });
  } catch (err) {
    console.error('Reset Password Error:', err);
    return Response.json(
      { error: `Lỗi đặt lại mật khẩu: ${err.message}` },
      { status: 500 }
    );
  }
}
