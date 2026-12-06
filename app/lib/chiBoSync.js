import prisma from './prisma';
import { recordAuditLog } from './auditLog';

/**
 * Resolve an incoming Chi bộ / Đảng bộ name against the database.
 * Matches existing records case-insensitively; if none exists, creates a new ChiBo record.
 */
export async function ensureChiBoExists(rawName, actor = {}) {
  const cleanName = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleanName) return '';

  const existing = await prisma.chiBo.findFirst({
    where: { ten: { equals: cleanName, mode: 'insensitive' } },
    select: { id: true, ten: true },
  });
  if (existing) {
    return existing.ten;
  }

  try {
    const created = await prisma.chiBo.create({
      data: { ten: cleanName },
    });
    await recordAuditLog({
      module: 'chibo',
      action: 'create',
      entityId: created.id,
      entityName: created.ten,
      chiBoDangBo: created.ten,
      actor,
      summary: `Tự động thêm Chi bộ / Đảng bộ "${created.ten}" khi nhập/cập nhật hồ sơ`,
    });
    return created.ten;
  } catch (err) {
    if (err?.code === 'P2002') {
      const concurrent = await prisma.chiBo.findFirst({
        where: { ten: { equals: cleanName, mode: 'insensitive' } },
        select: { ten: true },
      });
      if (concurrent) return concurrent.ten;
    }
    throw err;
  }
}
