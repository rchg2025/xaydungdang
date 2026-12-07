// =============================================
// Server-side Audit Logging & Actor Resolution
// =============================================

import prisma from './prisma';
import { resolveUserFromSessionCookie } from './sessionAuth';

function decodeHeader(val) {
  if (!val) return '';
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

export function getActorFromRequest(request, fallback = {}) {
  const headers = request?.headers;
  return {
    actorId: headers?.get('x-actor-id') || fallback.actorId || '',
    actorName: decodeHeader(headers?.get('x-actor-name')) || fallback.actorName || '',
    actorRole: headers?.get('x-actor-role') || fallback.actorRole || '',
    actorChiBo: decodeHeader(headers?.get('x-actor-chibo')) || fallback.actorChiBo || '',
  };
}

/**
 * Resolve authoritative actor record from DB when actorId is provided,
 * falling back to request headers/body metadata.
 */
export async function resolveActor(request, fallback = {}) {
  try {
    const cookieUser = await resolveUserFromSessionCookie(request);
    if (cookieUser) {
      return {
        actorId: cookieUser.id,
        actorName: cookieUser.hoTen || cookieUser.username,
        actorRole: cookieUser.role,
        actorChiBo: cookieUser.chiBoDangBo || '',
        active: cookieUser.active,
        authSource: 'cookie',
      };
    }
  } catch (err) {
    console.warn('[AuditLog] session cookie check:', err.message);
  }

  const base = getActorFromRequest(request, fallback);
  if (base.actorId) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: base.actorId },
        select: { id: true, username: true, hoTen: true, role: true, chiBoDangBo: true, active: true },
      });
      if (dbUser && dbUser.active !== false) {
        return {
          actorId: dbUser.id,
          actorName: dbUser.hoTen || dbUser.username,
          actorRole: dbUser.role,
          actorChiBo: dbUser.chiBoDangBo || '',
          active: dbUser.active,
          authSource: 'db_header',
        };
      }
    } catch (err) {
      console.warn('[AuditLog] resolveActor fallback:', err.message);
    }
  }
  return {
    actorId: '',
    actorName: base.actorName || '',
    actorRole: '',
    actorChiBo: '',
    active: false,
    authSource: 'anonymous',
  };
}

export function diffFields(before = {}, after = {}, fieldLabels = {}) {
  const diffs = [];
  for (const [key, label] of Object.entries(fieldLabels)) {
    if (!(key in after)) continue;
    const prevVal = before?.[key] === null || before?.[key] === undefined ? '' : String(before[key]).trim();
    const nextVal = after?.[key] === null || after?.[key] === undefined ? '' : String(after[key]).trim();
    if (prevVal !== nextVal) {
      diffs.push({
        field: key,
        label,
        from: prevVal || '(trống)',
        to: nextVal || '(trống)',
      });
    }
  }
  return diffs;
}

export async function recordAuditLog({
  module,
  action,
  entityId = '',
  entityName = '',
  chiBoDangBo = '',
  actor = {},
  summary,
  changes = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        module,
        action,
        entityId: String(entityId || ''),
        entityName: String(entityName || ''),
        chiBoDangBo: String(chiBoDangBo || ''),
        actorId: String(actor?.actorId || ''),
        actorName: String(actor?.actorName || 'Hệ thống'),
        actorRole: String(actor?.actorRole || ''),
        summary: String(summary || ''),
        changes: changes && changes.length > 0 ? JSON.stringify(changes) : '',
      },
    });
  } catch (err) {
    console.warn('[AuditLog] Failed to record audit log:', err.message);
  }
}
