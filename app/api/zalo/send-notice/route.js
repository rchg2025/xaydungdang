// API: /api/zalo/send-notice — Authenticated direct notice via Zalo Bot (Admin / BTV)
export const dynamic = 'force-dynamic';

import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  getZaloConfigMap,
  sendZaloBotMessage,
} from '../../../lib/zaloBotService';
import { recordNotificationLog } from '../../../lib/notificationLogger';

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

    let targetIds = explicitChatId ? [explicitChatId] : [];
    let applicant = null;
    if (applicantId) {
      applicant = await prisma.applicant.findUnique({
        where: { id: applicantId },
        select: { id: true, hoTen: true, chiBoDangBo: true, zaloChatId: true },
      });
    }

    if (targetIds.length === 0 && applicant?.chiBoDangBo) {
      const [chiBo, unitMembers] = await Promise.all([
        prisma.chiBo.findUnique({
          where: { ten: applicant.chiBoDangBo },
          select: { zaloChatId: true },
        }),
        prisma.user.findMany({
          where: {
            active: true,
            role: 'thanh_vien',
            chiBoDangBo: applicant.chiBoDangBo,
            zaloChatId: { not: '' },
          },
          select: { zaloChatId: true },
        }),
      ]);
      const set = new Set();
      if (chiBo?.zaloChatId?.trim()) set.add(chiBo.zaloChatId.trim());
      for (const m of unitMembers) {
        if (m.zaloChatId?.trim()) set.add(m.zaloChatId.trim());
      }
      if (applicant?.zaloChatId?.trim()) set.add(applicant.zaloChatId.trim());
      targetIds = Array.from(set);
    }

    let usedFallbackAdmin = false;
    if (targetIds.length === 0 && cfg.adminChatId) {
      targetIds = [cfg.adminChatId];
      usedFallbackAdmin = true;
    }

    if (targetIds.length === 0) {
      return Response.json(
        {
          error: `Chi bộ "${applicant?.chiBoDangBo || ''}" chưa có thành viên/đơn vị nào liên kết Zalo theo SĐT và chưa có Chat ID mặc định.`,
        },
        { status: 400 }
      );
    }

    const formattedText = subject ? `📌 ${subject}\n\n${message}` : message;
    let sentCount = 0;
    const sendErrors = [];
    for (const cid of targetIds) {
      try {
        await sendZaloBotMessage(cfg.botToken, cid, formattedText);
        sentCount += 1;
        await recordNotificationLog({
          channel: 'zalo',
          recipient: cid,
          recipientName: applicant?.hoTen || 'Chi bộ',
          eventType: 'direct_notice',
          subject: subject || 'Thông báo nhắc Chi bộ qua Zalo',
          message: formattedText,
          applicantId: applicant?.id || '',
          chiBoDangBo: applicant?.chiBoDangBo || '',
          status: 'success',
          actorName: actor.actorName || '',
        });
      } catch (sendErr) {
        sendErrors.push(sendErr.message);
        await recordNotificationLog({
          channel: 'zalo',
          recipient: cid,
          recipientName: applicant?.hoTen || 'Chi bộ',
          eventType: 'direct_notice',
          subject: subject || 'Thông báo nhắc Chi bộ qua Zalo',
          message: formattedText,
          applicantId: applicant?.id || '',
          chiBoDangBo: applicant?.chiBoDangBo || '',
          status: 'failed',
          errorMessage: sendErr.message,
          actorName: actor.actorName || '',
        });
      }
    }
    if (sentCount === 0 && sendErrors.length > 0) {
      throw new Error(sendErrors[0]);
    }

    await recordAuditLog({
      module: 'alert',
      action: 'zalo_notice',
      entityId: applicant?.id || '',
      entityName: applicant?.hoTen || subject || 'Thông báo Zalo',
      chiBoDangBo: applicant?.chiBoDangBo || '',
      actor,
      summary: `Gửi thông báo qua Zalo Bot${applicant ? ` cho hồ sơ "${applicant.hoTen}"` : ''} (${targetIds.length} người nhận${usedFallbackAdmin ? ', kênh tổng' : ''})`,
    });

    return Response.json({
      success: true,
      chatIds: targetIds,
      usedFallbackAdmin,
      message: usedFallbackAdmin
        ? `Chi bộ chưa liên kết Zalo, đã gửi thông báo qua kênh Zalo mặc định (${targetIds[0]})!`
        : `Đã gửi thông báo qua Zalo Bot tới ${targetIds.length} người nhận thuộc ${applicant?.chiBoDangBo || 'hệ thống'}!`,
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Gửi tin Zalo Bot thất bại.' }, { status: 500 });
  }
}
