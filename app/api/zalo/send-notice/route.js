// API: /api/zalo/send-notice — Authenticated direct notice via Zalo Bot (Admin / BTV)
export const dynamic = 'force-dynamic';

import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  getZaloConfigMap,
  sendZaloBotMessage,
} from '../../../lib/zaloBotService';

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!['admin', 'bien_tap_vien'].includes(actor.actorRole) || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên hoặc Biên tập viên mới có quyền gửi thông báo qua Zalo Bot.' },
        { status: 403 }
      );
    }

    const cfg = await getZaloConfigMap();
    if (!cfg.botToken) {
      return Response.json(
        { error: 'Chưa cấu hình Zalo Bot Token! Vui lòng vào Cấu hình → Nhắc hạn, Telegram & Zalo để cài đặt.' },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const applicantId = String(body?.applicantId || '').trim();
    const subject = String(body?.subject || '').trim();
    const message = String(body?.message || '').trim();
    const explicitChatId = String(body?.chatId || '').trim();

    if (!message) {
      return Response.json({ error: 'Nội dung tin nhắn không được để trống.' }, { status: 400 });
    }

    let targetChatId = explicitChatId;
    let applicant = null;
    if (applicantId) {
      applicant = await prisma.applicant.findUnique({
        where: { id: applicantId },
        select: { id: true, hoTen: true, chiBoDangBo: true },
      });
    }

    if (!targetChatId && applicant?.chiBoDangBo) {
      const chiBo = await prisma.chiBo.findUnique({
        where: { ten: applicant.chiBoDangBo },
        select: { zaloChatId: true },
      });
      targetChatId = String(chiBo?.zaloChatId || '').trim();
    }

    let usedFallbackAdmin = false;
    if (!targetChatId && cfg.adminChatId) {
      targetChatId = cfg.adminChatId;
      usedFallbackAdmin = true;
    }

    if (!targetChatId) {
      return Response.json(
        {
          error: `Chi bộ "${applicant?.chiBoDangBo || ''}" chưa gắn Zalo Chat ID và chưa có Chat ID mặc định của Ban Xây dựng Đảng.`,
        },
        { status: 400 }
      );
    }

    const formattedText = subject ? `📌 ${subject}\n\n${message}` : message;
    await sendZaloBotMessage(cfg.botToken, targetChatId, formattedText);

    await recordAuditLog({
      module: 'alert',
      action: 'zalo_notice',
      entityId: applicant?.id || '',
      entityName: applicant?.hoTen || subject || 'Thông báo Zalo',
      chiBoDangBo: applicant?.chiBoDangBo || '',
      actor,
      summary: `Gửi thông báo qua Zalo Bot${applicant ? ` cho hồ sơ "${applicant.hoTen}"` : ''} (Chat ID: ${targetChatId}${usedFallbackAdmin ? ', kênh tổng' : ''})`,
    });

    return Response.json({
      success: true,
      chatId: targetChatId,
      usedFallbackAdmin,
      message: usedFallbackAdmin
        ? `Chi bộ chưa có Zalo Chat ID riêng, đã gửi thông báo qua kênh Zalo mặc định (${targetChatId})!`
        : `Đã gửi thông báo qua Zalo Bot tới Chi bộ (${targetChatId})!`,
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Gửi tin Zalo Bot thất bại.' }, { status: 500 });
  }
}
