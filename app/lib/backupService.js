// =============================================
// Google Drive Scheduled & On-Demand Backup Engine
// =============================================

import { google } from 'googleapis';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import prisma from './prisma';
import { recordAuditLog } from './auditLog';

const execFileAsync = promisify(execFile);

export const BACKUP_PREFIX = 'xaydungdang-backup-';

export const DEFAULT_BACKUP_CONFIG = {
  BACKUP_ENABLED: 'false',
  BACKUP_FREQUENCY: 'daily', // daily | weekly | monthly | quarterly
  BACKUP_HOUR: '02',
  BACKUP_MINUTE: '00',
  BACKUP_DAY_OF_WEEK: '1', // 0=CN, 1=T2 ... 6=T7
  BACKUP_DAY_OF_MONTH: '1', // 1..28
  BACKUP_INCLUDE_CODE: 'true',
  BACKUP_INCLUDE_DB: 'true',
  BACKUP_MAX_VERSIONS: '10',
  BACKUP_FOLDER_ID: '',
  BACKUP_LAST_RUN_AT: '',
  BACKUP_CRON_SECRET: '',
};

const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function getVNDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const weekday = WEEKDAY_MAP[map.weekday] ?? 0;
  const pad = (n) => String(n).padStart(2, '0');
  const quarter = Math.floor((month - 1) / 3) + 1;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    quarter,
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    monthStr: `${year}-${pad(month)}`,
    quarterStr: `${year}-Q${quarter}`,
    stamp: `${year}${pad(month)}${pad(day)}-${pad(hour)}${pad(minute)}${pad(second)}`,
  };
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export async function getConfigMap() {
  const rows = await prisma.systemConfig.findMany();
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function extractBackupSettings(configMap = {}) {
  const merged = {};
  for (const [k, defVal] of Object.entries(DEFAULT_BACKUP_CONFIG)) {
    merged[k] = configMap[k] !== undefined && configMap[k] !== '' ? configMap[k] : defVal;
  }
  merged.GDRIVE_CONFIGURED = Boolean(
    configMap.GDRIVE_CLIENT_EMAIL && configMap.GDRIVE_PRIVATE_KEY && (merged.BACKUP_FOLDER_ID || configMap.GDRIVE_FOLDER_ID)
  );
  merged.EFFECTIVE_FOLDER_ID = merged.BACKUP_FOLDER_ID || configMap.GDRIVE_FOLDER_ID || '';
  return merged;
}

export async function ensureCronSecret() {
  const existing = await prisma.systemConfig.findUnique({ where: { key: 'BACKUP_CRON_SECRET' } });
  if (existing?.value) return existing.value;
  const secret = crypto.randomBytes(24).toString('hex');
  await prisma.systemConfig.upsert({
    where: { key: 'BACKUP_CRON_SECRET' },
    update: { value: secret },
    create: { key: 'BACKUP_CRON_SECRET', value: secret },
  });
  return secret;
}

export function isBackupDue(settings, now = new Date()) {
  if (String(settings.BACKUP_ENABLED) !== 'true') return false;

  const vnNow = getVNDateParts(now);
  const targetHour = Math.min(23, Math.max(0, Number(settings.BACKUP_HOUR || 2)));
  const targetMinute = Math.min(59, Math.max(0, Number(settings.BACKUP_MINUTE || 0)));
  const nowMinutes = vnNow.hour * 60 + vnNow.minute;
  const targetMinutes = targetHour * 60 + targetMinute;

  if (nowMinutes < targetMinutes) return false;

  const lastRunDate = settings.BACKUP_LAST_RUN_AT ? new Date(settings.BACKUP_LAST_RUN_AT) : null;
  const lastVN = lastRunDate && !Number.isNaN(lastRunDate.getTime()) ? getVNDateParts(lastRunDate) : null;

  const freq = settings.BACKUP_FREQUENCY || 'daily';
  if (freq === 'daily') {
    return !lastVN || lastVN.dateStr !== vnNow.dateStr;
  }
  if (freq === 'weekly') {
    const targetDow = Math.min(6, Math.max(0, Number(settings.BACKUP_DAY_OF_WEEK ?? 1)));
    if (vnNow.weekday !== targetDow) return false;
    return !lastVN || lastVN.dateStr !== vnNow.dateStr;
  }
  if (freq === 'monthly') {
    const rawDom = Math.min(31, Math.max(1, Number(settings.BACKUP_DAY_OF_MONTH || 1)));
    const targetDom = Math.min(rawDom, daysInMonth(vnNow.year, vnNow.month));
    if (vnNow.day !== targetDom) return false;
    return !lastVN || lastVN.monthStr !== vnNow.monthStr;
  }
  if (freq === 'quarterly') {
    if (![1, 4, 7, 10].includes(vnNow.month)) return false;
    const rawDom = Math.min(31, Math.max(1, Number(settings.BACKUP_DAY_OF_MONTH || 1)));
    const targetDom = Math.min(rawDom, daysInMonth(vnNow.year, vnNow.month));
    if (vnNow.day !== targetDom) return false;
    return !lastVN || lastVN.quarterStr !== vnNow.quarterStr;
  }
  return false;
}

export function createDriveClient(configMap = {}) {
  const clientEmailRaw = configMap.GDRIVE_CLIENT_EMAIL;
  const privateKeyRaw = configMap.GDRIVE_PRIVATE_KEY;
  if (!clientEmailRaw || !privateKeyRaw) {
    throw new Error('Chưa cấu hình Google Drive (Client Email / Private Key) trong mục Cấu hình → Lưu trữ (Drive).');
  }

  let privateKey = privateKeyRaw;
  let clientEmail = clientEmailRaw;
  try {
    const parsed = JSON.parse(privateKeyRaw);
    if (parsed.private_key) privateKey = parsed.private_key;
    if (parsed.client_email) clientEmail = parsed.client_email;
  } catch {
    // Raw PEM string
  }
  privateKey = privateKey.replace(/\\n/g, '\n');

  const auth = new google.auth.GoogleAuth({
    credentials: { client_email: clientEmail, private_key: privateKey },
    scopes: ['https://www.googleapis.com/auth/drive'],
  });
  return google.drive({ version: 'v3', auth });
}

export async function listDriveBackups(drive, folderId) {
  if (!folderId) return [];
  const res = await drive.files.list({
    q: `'${folderId}' in parents and name contains '${BACKUP_PREFIX}' and trashed = false`,
    orderBy: 'createdTime desc',
    pageSize: 100,
    fields: 'files(id, name, size, createdTime, webViewLink)',
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  return res.data.files || [];
}

export async function pruneDriveBackups(drive, folderId, keepCount = 10) {
  const files = await listDriveBackups(drive, folderId);
  const toDelete = files.slice(Math.max(1, keepCount));
  const deleted = [];
  const warnings = [];

  for (const f of toDelete) {
    try {
      await drive.files.delete({ fileId: f.id, supportsAllDrives: true });
      deleted.push(f.name);
    } catch (err) {
      warnings.push(`Không thể xóa bản cũ ${f.name}: ${err.message}`);
    }
  }
  return { totalBefore: files.length, remaining: files.length - deleted.length, deleted, warnings };
}

async function dumpDatabaseToFile(destDir) {
  const dbUrl =
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    '';

  const sqlPath = path.join(destDir, 'database.sql');
  if (dbUrl) {
    try {
      const u = new URL(dbUrl);
      const env = {
        ...process.env,
        PGHOST: u.hostname,
        PGPORT: u.port || '5432',
        PGUSER: decodeURIComponent(u.username || ''),
        PGPASSWORD: decodeURIComponent(u.password || ''),
        PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '')),
      };
      await execFileAsync('pg_dump', ['--no-owner', '--no-acl', '-F', 'p', '-f', sqlPath], {
        env,
        timeout: 120000,
      });
      return { fileName: 'database.sql', method: 'pg_dump' };
    } catch (err) {
      console.warn('[Backup] pg_dump failed, falling back to Prisma JSON export:', err.message);
    }
  }

  // Fallback JSON snapshot via Prisma
  const [chiBo, processTemplates, applicants, processSteps, users, emailTemplates, systemConfigs, auditLogs] =
    await Promise.all([
      prisma.chiBo.findMany(),
      prisma.processTemplate.findMany(),
      prisma.applicant.findMany(),
      prisma.processStep.findMany(),
      prisma.user.findMany({ select: { id: true, username: true, hoTen: true, role: true, chiBoDangBo: true, email: true, soDienThoai: true, active: true, ngayTao: true } }),
      prisma.emailTemplate.findMany(),
      prisma.systemConfig.findMany({ where: { NOT: { key: { in: ['GDRIVE_PRIVATE_KEY', 'GMAIL_APP_PASSWORD', 'BACKUP_CRON_SECRET'] } } } }),
      prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 5000 }),
    ]);

  const jsonPath = path.join(destDir, 'database-snapshot.json');
  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      { exportedAt: new Date().toISOString(), chiBo, processTemplates, applicants, processSteps, users, emailTemplates, systemConfigs, auditLogs },
      null,
      2
    ),
    'utf8'
  );
  return { fileName: 'database-snapshot.json', method: 'prisma_json' };
}

export async function performBackup({
  scheduleType = 'manual',
  includeCode,
  includeDb,
  maxVersions,
  actor = { actorId: '', actorName: 'Hệ thống', actorRole: 'admin' },
} = {}) {
  const configMap = await getConfigMap();
  const settings = extractBackupSettings(configMap);

  const doCode = includeCode !== undefined ? Boolean(includeCode) : settings.BACKUP_INCLUDE_CODE === 'true';
  const doDb = includeDb !== undefined ? Boolean(includeDb) : settings.BACKUP_INCLUDE_DB === 'true';
  const keepCount = Math.min(50, Math.max(1, Number(maxVersions || settings.BACKUP_MAX_VERSIONS || 10)));
  const folderId = settings.EFFECTIVE_FOLDER_ID;

  if (!doCode && !doDb) {
    throw new Error('Phải chọn sao lưu ít nhất Mã nguồn hoặc Database dữ liệu.');
  }
  if (!folderId) {
    throw new Error('Chưa có Folder ID Google Drive đích. Vui lòng cấu hình trong Lưu trữ (Drive) hoặc nhập Folder ID riêng.');
  }

  const drive = createDriveClient(configMap);
  const vnNow = getVNDateParts(new Date());
  const archiveName = `${BACKUP_PREFIX}${vnNow.stamp}-${scheduleType}.tar.gz`;

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xdd-backup-'));
  const stageDir = path.join(tmpRoot, 'stage');
  fs.mkdirSync(stageDir, { recursive: true });
  const archivePath = path.join(tmpRoot, archiveName);

  try {
    const manifest = {
      app: 'xaydungdang',
      createdAt: new Date().toISOString(),
      createdAtVN: vnNow.dateStr,
      scheduleType,
      includeCode: doCode,
      includeDb: doDb,
      dbMethod: null,
      codeIncluded: false,
    };

    if (doDb) {
      const dbResult = await dumpDatabaseToFile(stageDir);
      manifest.dbMethod = dbResult.method;
      manifest.dbFile = dbResult.fileName;
    }

    if (doCode) {
      const sourceTarPath = path.join(stageDir, 'source.tar.gz');
      const projectRoot = process.cwd();
      await execFileAsync(
        'tar',
        [
          '-czf',
          sourceTarPath,
          '--exclude=node_modules',
          '--exclude=.next',
          '--exclude=.git',
          '--exclude=.env',
          '--exclude=tmp',
          '-C',
          projectRoot,
          '.',
        ],
        { timeout: 120000 }
      );
      manifest.codeIncluded = true;
      manifest.codeFile = 'source.tar.gz';
    }

    fs.writeFileSync(path.join(stageDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    // Bundle staging directory into single tar.gz archive
    await execFileAsync('tar', ['-czf', archivePath, '-C', stageDir, '.'], { timeout: 120000 });
    const stat = fs.statSync(archivePath);

    // Upload to Google Drive using stream (low RAM usage)
    const uploadRes = await drive.files.create({
      requestBody: {
        name: archiveName,
        parents: [folderId],
        description: `XayDungDang auto/manual backup (${scheduleType}) - Code: ${doCode}, DB: ${doDb}`,
      },
      media: {
        mimeType: 'application/gzip',
        body: fs.createReadStream(archivePath),
      },
      fields: 'id, name, size, webViewLink, createdTime',
      supportsAllDrives: true,
    });

    const uploaded = uploadRes.data;
    const sizeBytes = Number(uploaded.size || stat.size || 0);

    // Keep only newest `keepCount` versions on Google Drive
    const pruneInfo = await pruneDriveBackups(drive, folderId, keepCount);

    // Update BACKUP_LAST_RUN_AT when scheduled
    const nowIso = new Date().toISOString();
    await prisma.systemConfig.upsert({
      where: { key: 'BACKUP_LAST_RUN_AT' },
      update: { value: nowIso },
      create: { key: 'BACKUP_LAST_RUN_AT', value: nowIso },
    });

    const msgParts = [
      `Sao lưu thành công lên Google Drive (${(sizeBytes / 1024 / 1024).toFixed(2)} MB)`,
      `Đang giữ ${pruneInfo.remaining}/${keepCount} phiên bản trên Drive`,
    ];
    if (pruneInfo.deleted.length > 0) {
      msgParts.push(`Đã tự động xóa ${pruneInfo.deleted.length} bản cũ nhất`);
    }
    if (pruneInfo.warnings.length > 0) {
      msgParts.push(pruneInfo.warnings.join('; '));
    }

    const logEntry = await prisma.backupLog.create({
      data: {
        fileName: archiveName,
        driveFileId: uploaded.id || '',
        driveLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
        scheduleType,
        includeCode: doCode,
        includeDb: doDb,
        sizeBytes,
        status: 'success',
        message: msgParts.join(' · '),
        actorName: actor?.actorName || 'Hệ thống',
      },
    });

    await recordAuditLog({
      module: 'backup',
      action: 'create',
      entityId: logEntry.id,
      entityName: archiveName,
      actor,
      summary: `Sao lưu ${scheduleType === 'manual' ? 'thủ công' : `định kỳ (${scheduleType})`} lên Google Drive: ${archiveName}`,
    });

    return {
      success: true,
      backup: logEntry,
      pruneInfo,
    };
  } catch (err) {
    try {
      await prisma.backupLog.create({
        data: {
          fileName: archiveName,
          scheduleType,
          includeCode: doCode,
          includeDb: doDb,
          sizeBytes: 0,
          status: 'failed',
          message: err.message,
          actorName: actor?.actorName || 'Hệ thống',
        },
      });
    } catch {
      // Ignore secondary DB log error
    }
    throw err;
  } finally {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  }
}
