// API: /api/db/users/login — POST
import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { seedDatabase } from '../../../../lib/seed';
import { recordAuditLog } from '../../../../lib/auditLog';
import { hashPassword, verifyPassword } from '../../../../lib/passwordHash';
import { attachSessionCookie } from '../../../../lib/sessionAuth';

export async function POST(request) {
  try {
    await seedDatabase();
    const { username, password } = await request.json();

    if (!username || !password) {
      return NextResponse.json({ error: 'Thiếu tên đăng nhập hoặc mật khẩu' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      return NextResponse.json({ error: 'Sai tên đăng nhập hoặc mật khẩu!' }, { status: 401 });
    }

    if (!user.active) {
      return NextResponse.json({ error: 'Tài khoản đã bị vô hiệu hóa!' }, { status: 403 });
    }

    const { valid, needsRehash } = verifyPassword(password, user.password);
    if (!valid) {
      return NextResponse.json({ error: 'Sai tên đăng nhập hoặc mật khẩu!' }, { status: 401 });
    }

    // Transparently upgrade legacy plaintext password to scrypt hash
    if (needsRehash) {
      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashPassword(password) },
      });
    }

    // Record login event in audit log
    await recordAuditLog({
      module: 'user',
      action: 'login',
      entityId: user.id,
      entityName: `${user.hoTen} (${user.username})`,
      chiBoDangBo: user.chiBoDangBo || '',
      actor: {
        actorId: user.id,
        actorName: user.hoTen || user.username,
        actorRole: user.role,
      },
      summary: `Đăng nhập hệ thống (${user.username})`,
    });

    // Return safe user without password & attach signed HttpOnly session cookie
    const { password: _, ...safeUser } = user;
    const res = NextResponse.json(safeUser);
    await attachSessionCookie(res, request, user);
    return res;
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
