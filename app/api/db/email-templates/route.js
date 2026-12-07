// API: /api/db/email-templates — GET, POST/PUT
import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { DEFAULT_EMAIL_TEMPLATES } from '../../../lib/emailTemplateStore';

const DEFAULTS = DEFAULT_EMAIL_TEMPLATES;

export async function GET() {
  try {
    // Return all templates, merged with defaults
    const stored = await prisma.emailTemplate.findMany();
    const result = {};
    Object.entries(DEFAULTS).forEach(([type, def]) => {
      const found = stored.find(t => t.type === type);
      result[type] = found ? { subject: found.subject, body: found.body } : def;
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    const { type, subject, body, action } = await request.json();

    if (action === 'reset') {
      // Reset to default
      try {
        await prisma.emailTemplate.delete({ where: { type } });
      } catch (e) {
        // Ignored if not found
      }
      await recordAuditLog({
        module: 'email_template',
        action: 'reset',
        entityName: type,
        actor,
        summary: `Khôi phục mặc định mẫu email "${type}"`,
      });
      return Response.json(DEFAULTS[type] || DEFAULTS.cap_nhat_buoc);
    }

    if (!subject?.trim() || !body?.trim()) {
      return Response.json({ error: 'Tiêu đề và nội dung không được để trống!' }, { status: 400 });
    }

    const trimmedSubject = subject.trim();
    const trimmedBody = body.trim();

    await prisma.emailTemplate.upsert({
      where: { type },
      update: { subject: trimmedSubject, body: trimmedBody },
      create: { type, subject: trimmedSubject, body: trimmedBody },
    });

    await recordAuditLog({
      module: 'email_template',
      action: 'update',
      entityName: type,
      actor,
      summary: `Cập nhật mẫu email "${type}" (Tiêu đề: ${trimmedSubject})`,
    });

    return Response.json({ subject: trimmedSubject, body: trimmedBody });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
