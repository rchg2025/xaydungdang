// API: /api/alerts/cron — Scheduled weekly/cron trigger via x-alert-cron-secret
import {
  getAlertConfigMap,
  extractAlertSettings,
  isAlertCronDue,
  dispatchAutomatedAlerts,
} from '../../../lib/alertService';

export async function POST(request) {
  try {
    const providedSecret = request.headers.get('x-alert-cron-secret') || '';
    const configMap = await getAlertConfigMap();
    const expectedSecret = configMap.ALERT_CRON_SECRET || '';

    if (!expectedSecret || providedSecret !== expectedSecret) {
      return Response.json({ error: 'Unauthorized alert cron trigger' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === '1';

    const settings = extractAlertSettings(configMap);
    if (!force && !isAlertCronDue(settings, new Date())) {
      return Response.json({
        success: true,
        skipped: true,
        reason:
          settings.ALERT_CRON_ENABLED === 'true'
            ? 'Chưa đến lịch gửi nhắc hạn trong tuần'
            : 'Nhắc hạn tự động đang tắt',
      });
    }

    const result = await dispatchAutomatedAlerts({
      actor: { actorId: '', actorName: 'Nhắc hạn tự động (Cron)', actorRole: 'admin' },
    });

    return Response.json({
      success: true,
      skipped: false,
      ...result,
    });
  } catch (err) {
    console.error('[Alert Cron Error]', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
