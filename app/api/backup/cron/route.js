import {
  getConfigMap,
  extractBackupSettings,
  isBackupDue,
  performBackup,
} from '../../../lib/backupService';

export async function POST(request) {
  try {
    const providedSecret = request.headers.get('x-backup-cron-secret') || '';
    const configMap = await getConfigMap();
    const expectedSecret = configMap.BACKUP_CRON_SECRET || '';

    if (!expectedSecret || providedSecret !== expectedSecret) {
      return Response.json({ error: 'Unauthorized cron trigger' }, { status: 401 });
    }

    const settings = extractBackupSettings(configMap);
    const due = isBackupDue(settings, new Date());

    if (!due) {
      return Response.json({
        success: true,
        skipped: true,
        reason: settings.BACKUP_ENABLED === 'true' ? 'Chưa đến thời điểm sao lưu tiếp theo' : 'Sao lưu định kỳ đang tắt',
      });
    }

    const result = await performBackup({
      scheduleType: settings.BACKUP_FREQUENCY || 'daily',
      actor: { actorId: '', actorName: 'Sao lưu tự động', actorRole: 'admin' },
    });

    return Response.json({
      success: true,
      skipped: false,
      ...result,
    });
  } catch (err) {
    console.error('[Backup Cron Error]', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
