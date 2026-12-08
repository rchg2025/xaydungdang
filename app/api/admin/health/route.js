export const dynamic = 'force-dynamic';

import nodemailer from 'nodemailer';
import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { decryptSecret } from '../../../lib/secretCrypto';
import { getDriveConfig, createDriveClient } from '../../../lib/driveClient';
import { getGeminiConfigMap } from '../../../lib/geminiAi';
import { getGoogleConfigMap } from '../../../lib/googleAuth';
import { getAlertConfigMap, extractAlertSettings } from '../../../lib/alertService';
import { getZaloConfigMap, getZaloBotInfo, getZaloWebhookInfo } from '../../../lib/zaloBotService';
import { getConfigMap as getBackupConfigMap, extractBackupSettings } from '../../../lib/backupService';
import {
  getPublicSecuritySettings,
  PUBLIC_MASK_PII_KEY,
  PUBLIC_REQUIRE_LAST4_KEY,
} from '../../../lib/publicSecurity';

function withTimeout(promise, ms = 4500, label = 'Timeout') {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} (>${ms}ms)`)), ms)),
  ]);
}

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền xem Sức khỏe Hệ thống.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const verify = searchParams.get('verify') === '1' || searchParams.get('verify') === 'true';

    // 1. Database connectivity + core metrics
    let dbCheck = { status: 'ok', message: 'PostgreSQL kết nối ổn định', latencyMs: 0, counts: {} };
    const dbStart = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      const [applicants, users, chiBo, documents, pendingStepRequests, auditLogs] = await Promise.all([
        prisma.applicant.count({ where: { deletedAt: null } }),
        prisma.user.count({ where: { active: true } }),
        prisma.chiBo.count(),
        prisma.applicantDocument.count(),
        prisma.stepChangeRequest.count({ where: { status: 'pending' } }),
        prisma.auditLog.count(),
      ]);
      dbCheck = {
        status: 'ok',
        message: 'PostgreSQL hoạt động bình thường',
        latencyMs: Date.now() - dbStart,
        counts: { applicants, users, chiBo, documents, pendingStepRequests, auditLogs },
      };
    } catch (err) {
      dbCheck = {
        status: 'error',
        message: err.message || 'Lỗi kết nối PostgreSQL',
        latencyMs: Date.now() - dbStart,
        counts: {},
      };
    }

    // Load config maps in parallel
    const [
      driveCfg,
      geminiCfg,
      googleAuthCfg,
      alertMap,
      zaloCfg,
      backupMap,
      gmailRows,
      publicSecurity,
    ] = await Promise.all([
      getDriveConfig().catch((e) => ({ configured: false, error: e.message })),
      getGeminiConfigMap().catch(() => ({ enabled: false, hasApiKey: false })),
      getGoogleConfigMap().catch(() => ({})),
      getAlertConfigMap().catch(() => ({})),
      getZaloConfigMap().catch(() => ({})),
      getBackupConfigMap().catch(() => ({})),
      prisma.systemConfig.findMany({
        where: { key: { in: ['GMAIL_USER', 'GMAIL_APP_PASSWORD'] } },
      }),
      getPublicSecuritySettings(),
    ]);

    const gmailMap = {};
    for (const r of gmailRows) {
      gmailMap[r.key] = r.key === 'GMAIL_APP_PASSWORD' ? decryptSecret(r.value) : r.value;
    }
    const gmailUser = String(gmailMap.GMAIL_USER || process.env.GMAIL_USER || '').trim();
    const gmailPass = String(gmailMap.GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD || '').trim();

    // 2. Drive check
    let driveCheck = {
      status: driveCfg.configured ? 'ok' : 'warning',
      configured: Boolean(driveCfg.configured),
      verified: false,
      folderName: '',
      message: driveCfg.configured
        ? `Đã cấu hình Service Account (${driveCfg.clientEmail})`
        : driveCfg.error || 'Chưa cấu hình Google Drive',
    };
    if (driveCfg.configured && verify) {
      try {
        const { drive, rootFolderId } = await createDriveClient({ readonly: true });
        const folderMeta = await withTimeout(
          drive.files.get({ fileId: rootFolderId, fields: 'id, name', supportsAllDrives: true }),
          5000,
          'Drive timeout'
        );
        driveCheck = {
          ...driveCheck,
          status: 'ok',
          verified: true,
          folderName: folderMeta.data?.name || rootFolderId,
          message: `Kết nối Drive thành công — Thư mục gốc: "${folderMeta.data?.name || rootFolderId}"`,
        };
      } catch (err) {
        driveCheck = {
          ...driveCheck,
          status: 'error',
          verified: true,
          message: `Lỗi kết nối Google Drive: ${err.message}`,
        };
      }
    }

    // 3. Gmail SMTP check
    let emailCheck = {
      status: gmailUser && gmailPass ? 'ok' : 'warning',
      configured: Boolean(gmailUser && gmailPass),
      verified: false,
      sender: gmailUser ? `${gmailUser.slice(0, 3)}••••@${gmailUser.split('@')[1] || ''}` : '',
      message:
        gmailUser && gmailPass
          ? `Đã cấu hình Gmail SMTP (${gmailUser})`
          : 'Chưa cấu hình Gmail SMTP (Email thông báo & OTP chưa hoạt động)',
    };
    if (emailCheck.configured && verify) {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: gmailUser, pass: gmailPass },
        });
        await withTimeout(transporter.verify(), 5000, 'SMTP timeout');
        emailCheck = {
          ...emailCheck,
          status: 'ok',
          verified: true,
          message: `Xác thực Gmail SMTP thành công (${gmailUser})`,
        };
      } catch (err) {
        emailCheck = {
          ...emailCheck,
          status: 'error',
          verified: true,
          message: `Lỗi xác thực Gmail SMTP: ${err.message}`,
        };
      }
    }

    // 4. Zalo Bot check
    const hasZaloToken = Boolean(zaloCfg?.botToken);
    let zaloCheck = {
      status: !hasZaloToken ? 'warning' : zaloCfg.enabled ? 'ok' : 'warning',
      configured: hasZaloToken,
      enabled: Boolean(zaloCfg.enabled),
      verified: false,
      botName: '',
      webhookUrl: '',
      message: !hasZaloToken
        ? 'Chưa cấu hình Zalo Bot Token'
        : zaloCfg.enabled
        ? 'Đã bật Zalo Bot 2 chiều'
        : 'Đã có Token nhưng chưa bật gửi Zalo',
    };
    if (hasZaloToken && verify) {
      try {
        const [botInfo, whInfo] = await withTimeout(
          Promise.all([
            getZaloBotInfo(zaloCfg.botToken),
            getZaloWebhookInfo(zaloCfg.botToken).catch(() => null),
          ]),
          5000,
          'Zalo timeout'
        );
        const botName = botInfo?.display_name || botInfo?.name || botInfo?.username || 'Zalo Bot';
        zaloCheck = {
          ...zaloCheck,
          status: 'ok',
          verified: true,
          botName,
          webhookUrl: String(whInfo?.url || ''),
          message: `Kết nối Bot "${botName}" thành công${whInfo?.url ? ' (Webhook đang bật)' : ''}`,
        };
      } catch (err) {
        zaloCheck = {
          ...zaloCheck,
          status: 'error',
          verified: true,
          message: `Lỗi kết nối Zalo Bot: ${err.message}`,
        };
      }
    }

    // 5. Gemini AI
    const geminiOk = Boolean(geminiCfg.enabled && geminiCfg.hasApiKey);
    const geminiCheck = {
      status: geminiOk ? 'ok' : 'warning',
      configured: Boolean(geminiCfg.hasApiKey),
      enabled: Boolean(geminiCfg.enabled),
      defaultModel: geminiCfg.defaultModel || '',
      message: geminiOk
        ? `Đang bật (${geminiCfg.defaultModel || 'Gemini'})`
        : geminiCfg.hasApiKey
        ? 'Đã có API Key nhưng đang tắt'
        : 'Chưa nhập Gemini API Key',
    };

    // 6. Google OAuth
    const googleOAuthConfigured = Boolean(
      googleAuthCfg.GOOGLE_CLIENT_ID?.trim() && googleAuthCfg.GOOGLE_CLIENT_SECRET?.trim()
    );
    const googleOAuthEnabled = googleAuthCfg.GOOGLE_LOGIN_ENABLED === 'true';
    const googleAuthCheck = {
      status: googleOAuthEnabled && googleOAuthConfigured ? 'ok' : 'warning',
      configured: googleOAuthConfigured,
      enabled: googleOAuthEnabled,
      message:
        googleOAuthEnabled && googleOAuthConfigured
          ? 'Đăng nhập Google OAuth 2.0 đang bật'
          : googleOAuthConfigured
          ? 'Đã cấu hình OAuth nhưng đang tắt'
          : 'Chưa cấu hình Google OAuth 2.0',
    };

    // 7. Cron & Backup status
    const alertSettings = extractAlertSettings(alertMap);
    const backupSettings = extractBackupSettings(backupMap);
    const cronCheck = {
      status:
        alertSettings.ALERT_CRON_ENABLED === 'true' || backupSettings.BACKUP_ENABLED === 'true'
          ? 'ok'
          : 'warning',
      alertCronEnabled: alertSettings.ALERT_CRON_ENABLED === 'true',
      alertLastRunAt: alertSettings.ALERT_LAST_RUN_AT || '',
      backupEnabled: backupSettings.BACKUP_ENABLED === 'true',
      backupLastRunAt: backupSettings.BACKUP_LAST_RUN_AT || '',
      message: `Nhắc hạn tự động: ${alertSettings.ALERT_CRON_ENABLED === 'true' ? 'Bật' : 'Tắt'} · Sao lưu tự động: ${backupSettings.BACKUP_ENABLED === 'true' ? 'Bật' : 'Tắt'}`,
    };

    return Response.json({
      checkedAt: new Date().toISOString(),
      verifiedLive: verify,
      checks: {
        database: dbCheck,
        drive: driveCheck,
        email: emailCheck,
        zalo: zaloCheck,
        gemini: geminiCheck,
        googleAuth: googleAuthCheck,
        cron: cronCheck,
      },
      publicSecurity,
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Không kiểm tra được sức khỏe hệ thống' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền thay đổi bảo mật tra cứu công khai.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const updates = [];
    if ('maskPii' in body) {
      const val = body.maskPii === false || body.maskPii === 'false' ? 'false' : 'true';
      updates.push([PUBLIC_MASK_PII_KEY, val]);
    }
    if ('requireLast4' in body) {
      const val = body.requireLast4 === true || body.requireLast4 === 'true' ? 'true' : 'false';
      updates.push([PUBLIC_REQUIRE_LAST4_KEY, val]);
    }

    for (const [key, value] of updates) {
      await prisma.systemConfig.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
    }

    const publicSecurity = await getPublicSecuritySettings();
    await recordAuditLog({
      module: 'config',
      action: 'update',
      entityName: 'Bảo mật Tra cứu Công khai',
      actor,
      summary: `Cập nhật bảo mật tra cứu (/): Che CCCD/SĐT=${publicSecurity.maskPii ? 'Bật' : 'Tắt'}, Yêu cầu 4 số cuối CCCD=${publicSecurity.requireLast4 ? 'Bật' : 'Tắt'}`,
    });

    return Response.json({ success: true, publicSecurity });
  } catch (err) {
    return Response.json({ error: err.message || 'Lưu cấu hình thất bại' }, { status: 500 });
  }
}
