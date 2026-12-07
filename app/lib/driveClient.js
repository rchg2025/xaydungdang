// =============================================
// Shared Google Drive Client & Structured Folder Helpers
// =============================================

import { google } from 'googleapis';
import { Readable } from 'stream';
import prisma from './prisma';

const DRIVE_CONFIG_KEYS = [
  'GDRIVE_CLIENT_EMAIL',
  'GDRIVE_PRIVATE_KEY',
  'GDRIVE_FOLDER_ID',
];

export const DOSSIER_ROOT_FOLDER_NAME = 'Ho-So-Quan-Chung';

export function sanitizeDriveSegment(name, fallback = 'Khac') {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|#%{}~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return cleaned || fallback;
}

export async function getDriveConfig() {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: DRIVE_CONFIG_KEYS } },
  });
  const map = {};
  for (const r of rows) map[r.key] = r.value;

  const { GDRIVE_CLIENT_EMAIL, GDRIVE_PRIVATE_KEY, GDRIVE_FOLDER_ID } = map;
  if (!GDRIVE_CLIENT_EMAIL || !GDRIVE_PRIVATE_KEY || !GDRIVE_FOLDER_ID) {
    return { configured: false, error: 'Chưa cấu hình Google Drive trong phần Quản trị -> Cấu hình Lưu trữ.' };
  }

  let privateKey = GDRIVE_PRIVATE_KEY;
  let clientEmail = GDRIVE_CLIENT_EMAIL;
  try {
    const parsed = JSON.parse(GDRIVE_PRIVATE_KEY);
    if (parsed.private_key) privateKey = parsed.private_key;
    if (parsed.client_email) clientEmail = parsed.client_email;
  } catch {
    // raw PEM string
  }
  privateKey = String(privateKey).replace(/\\n/g, '\n');

  return {
    configured: true,
    clientEmail,
    privateKey,
    rootFolderId: String(GDRIVE_FOLDER_ID).trim(),
  };
}

export async function createDriveClient({ readonly = false } = {}) {
  const cfg = await getDriveConfig();
  if (!cfg.configured) {
    const err = new Error(cfg.error);
    err.status = 400;
    throw err;
  }

  const scopes = readonly
    ? ['https://www.googleapis.com/auth/drive.readonly']
    : ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.readonly'];

  const auth = new google.auth.GoogleAuth({
    credentials: { client_email: cfg.clientEmail, private_key: cfg.privateKey },
    scopes,
  });

  const drive = google.drive({ version: 'v3', auth });
  return { drive, rootFolderId: cfg.rootFolderId };
}

function escapeDriveQueryValue(val) {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function ensureSubfolder(drive, parentId, rawFolderName) {
  const name = sanitizeDriveSegment(rawFolderName);
  const q = [
    `name = '${escapeDriveQueryValue(name)}'`,
    `'${escapeDriveQueryValue(parentId)}' in parents`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ].join(' and ');

  const found = await drive.files.list({
    q,
    fields: 'files(id, name)',
    pageSize: 1,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  if (found.data?.files?.length > 0) {
    return found.data.files[0].id;
  }

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    },
    fields: 'id',
    supportsAllDrives: true,
  });
  return created.data.id;
}

/**
 * Resolve & auto-create folder structure:
 * <RootFolder> / Ho-So-Quan-Chung / <Chi bo> / <Ho ten (CCCD or shortId)>
 */
export async function ensureApplicantDossierFolder(drive, rootFolderId, applicant) {
  const dossierRootId = await ensureSubfolder(drive, rootFolderId, DOSSIER_ROOT_FOLDER_NAME);
  const chiBoFolderId = await ensureSubfolder(
    drive,
    dossierRootId,
    sanitizeDriveSegment(applicant.chiBoDangBo, 'Chua-phan-loai')
  );
  const suffix = applicant.cccd ? applicant.cccd.slice(-6) : String(applicant.id || '').slice(-6);
  const applicantFolderName = suffix
    ? `${sanitizeDriveSegment(applicant.hoTen, 'Ho-so')} - ${suffix}`
    : sanitizeDriveSegment(applicant.hoTen, 'Ho-so');
  const applicantFolderId = await ensureSubfolder(drive, chiBoFolderId, applicantFolderName);
  return applicantFolderId;
}

export async function uploadBufferToDrive(drive, { buffer, fileName, mimeType, parentId }) {
  const stream = Readable.from(buffer);
  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [parentId],
    },
    media: {
      mimeType: mimeType || 'application/octet-stream',
      body: stream,
    },
    fields: 'id, webViewLink, size',
    supportsAllDrives: true,
  });
  return {
    id: response.data.id,
    webViewLink: response.data.webViewLink || `https://drive.google.com/file/d/${response.data.id}/view`,
    size: Number(response.data.size || buffer.length),
  };
}

export async function downloadDriveFileBuffer(drive, fileId) {
  const meta = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true,
  });
  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'arraybuffer' }
  );
  const buffer = Buffer.from(res.data);
  return {
    buffer,
    mimeType: String(meta.data.mimeType || 'application/octet-stream').toLowerCase(),
    name: meta.data.name || 'drive-file',
    size: Number(meta.data.size || buffer.length),
  };
}

export async function streamDriveFile(drive, fileId) {
  const meta = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true,
  });
  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'stream' }
  );
  return {
    nodeStream: res.data,
    mimeType: meta.data.mimeType || 'application/octet-stream',
    name: meta.data.name || 'document',
    size: meta.data.size || '',
  };
}

export async function deleteDriveFileSafe(drive, fileId) {
  if (!fileId) return;
  try {
    await drive.files.delete({ fileId, supportsAllDrives: true });
  } catch (err) {
    // Ignore 404 if file already removed manually from Drive
    if (Number(err?.code) !== 404 && Number(err?.status) !== 404) {
      throw err;
    }
  }
}
