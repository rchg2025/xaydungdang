#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

// Load .env manually when invoked from system cron
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const prisma = new PrismaClient();

async function main() {
  try {
    const rows = await prisma.systemConfig.findMany({
      where: { key: { in: ['BACKUP_ENABLED', 'BACKUP_CRON_SECRET'] } },
    });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));

    if (map.BACKUP_ENABLED !== 'true' || !map.BACKUP_CRON_SECRET) {
      return;
    }

    const port = process.env.PORT || '3001';
    const res = await fetch(`http://127.0.0.1:${port}/api/backup/cron`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-backup-cron-secret': map.BACKUP_CRON_SECRET,
      },
      signal: AbortSignal.timeout(120000),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error('[backup-cron] Error:', data.error || res.status);
      process.exitCode = 1;
    } else if (!data.skipped) {
      console.log('[backup-cron] Backup completed:', data.backup?.fileName || 'ok');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[backup-cron] Fatal:', err.message);
  process.exit(1);
});
