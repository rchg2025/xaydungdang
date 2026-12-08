import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { decryptSecret, encryptSecret, SENSITIVE_CONFIG_KEYS } from '../../../lib/secretCrypto';

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    const isAdmin = actor.actorRole === 'admin' && actor.active;
    const configs = await prisma.systemConfig.findMany();
    const safeConfigs = configs.map((c) => {
      if (!SENSITIVE_CONFIG_KEYS.has(c.key)) return c;
      if (!isAdmin) return { ...c, value: c.value ? '••••••••' : '' };
      return { ...c, value: decryptSecret(c.value) };
    });
    return Response.json(safeConfigs);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    const body = await request.json();

    const keys = Object.keys(body || {});
    for (const [key, value] of Object.entries(body || {})) {
      let nextValue = value || '';
      if (SENSITIVE_CONFIG_KEYS.has(key)) {
        const strVal = String(nextValue).trim();
        if (strVal.includes('••••')) continue;
        nextValue = strVal ? encryptSecret(strVal) : '';
      }
      await prisma.systemConfig.upsert({
        where: { key },
        update: { value: nextValue },
        create: { key, value: nextValue }
      });
    }

    if (keys.length > 0) {
      await recordAuditLog({
        module: 'config',
        action: 'update',
        entityName: keys.join(', '),
        actor,
        summary: `Cập nhật cấu hình hệ thống (${keys.join(', ')})`,
      });
    }

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
