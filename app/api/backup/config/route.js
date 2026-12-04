import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  DEFAULT_BACKUP_CONFIG,
  getConfigMap,
  extractBackupSettings,
  ensureCronSecret,
  createDriveClient,
  listDriveBackups,
} from '../../../lib/backupService';

const ALLOWED_KEYS = [
  'BACKUP_ENABLED',
  'BACKUP_FREQUENCY',
  'BACKUP_HOUR',
  'BACKUP_MINUTE',
  'BACKUP_DAY_OF_WEEK',
  'BACKUP_DAY_OF_MONTH',
  'BACKUP_INCLUDE_CODE',
  'BACKUP_INCLUDE_DB',
  'BACKUP_MAX_VERSIONS',
  'BACKUP_FOLDER_ID',
];

function isAdmin(actor) {
  return actor?.actorRole === 'admin';
}

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole && !isAdmin(actor)) {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền cấu hình sao lưu.' }, { status: 403 });
    }

    await ensureCronSecret();
    const configMap = await getConfigMap();
    const settings = extractBackupSettings(configMap);
    // Do not expose internal cron secret to client
    delete settings.BACKUP_CRON_SECRET;

    const logs = await prisma.backupLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    let driveFiles = [];
    let driveError = '';
    if (settings.GDRIVE_CONFIGURED) {
      try {
        const drive = createDriveClient(configMap);
        driveFiles = await listDriveBackups(drive, settings.EFFECTIVE_FOLDER_ID);
      } catch (err) {
        driveError = err.message;
      }
    }

    return Response.json({ settings, logs, driveFiles, driveError });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (!isAdmin(actor)) {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền lưu cấu hình sao lưu.' }, { status: 403 });
    }

    const body = await request.json();
    const updatedKeys = [];

    for (const key of ALLOWED_KEYS) {
      if (!(key in (body || {}))) continue;
      let val = body[key];
      if (key === 'BACKUP_MAX_VERSIONS') {
        const num = Math.min(50, Math.max(1, Number(val || 10)));
        val = String(num);
      } else if (key === 'BACKUP_HOUR') {
        val = String(Math.min(23, Math.max(0, Number(val || 0)))).padStart(2, '0');
      } else if (key === 'BACKUP_MINUTE') {
        val = String(Math.min(59, Math.max(0, Number(val || 0)))).padStart(2, '0');
      } else if (key === 'BACKUP_DAY_OF_WEEK') {
        val = String(Math.min(6, Math.max(0, Number(val || 0))));
      } else if (key === 'BACKUP_DAY_OF_MONTH') {
        val = String(Math.min(28, Math.max(1, Number(val || 1))));
      } else if (typeof val === 'boolean') {
        val = val ? 'true' : 'false';
      } else {
        val = String(val ?? DEFAULT_BACKUP_CONFIG[key] ?? '').trim();
      }

      await prisma.systemConfig.upsert({
        where: { key },
        update: { value: val },
        create: { key, value: val },
      });
      updatedKeys.push(key);
    }

    await ensureCronSecret();

    if (updatedKeys.length > 0) {
      await recordAuditLog({
        module: 'backup',
        action: 'update',
        entityName: 'Lịch sao lưu Google Drive',
        actor,
        summary: `Cập nhật cấu hình sao lưu định kỳ (${body.BACKUP_ENABLED ? 'Bật' : 'Tắt'} · ${body.BACKUP_FREQUENCY || 'daily'} · giữ ${body.BACKUP_MAX_VERSIONS || 10} bản)`,
      });
    }

    const configMap = await getConfigMap();
    const settings = extractBackupSettings(configMap);
    delete settings.BACKUP_CRON_SECRET;

    return Response.json({ success: true, settings });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
