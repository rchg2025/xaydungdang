import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';

export async function GET() {
  try {
    const configs = await prisma.systemConfig.findMany();
    return Response.json(configs);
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
      await prisma.systemConfig.upsert({
        where: { key },
        update: { value: value || '' },
        create: { key, value: value || '' }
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
