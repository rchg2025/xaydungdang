// API: /api/db/users — GET, POST (Admin only, never exposes password hashes)
import prisma from '../../../lib/prisma';
import { seedDatabase } from '../../../lib/seed';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import { getVNTodayISO } from '../../../lib/dateUtils';
import { hashPassword } from '../../../lib/passwordHash';

const SAFE_USER_SELECT = {
  id: true,
  username: true,
  hoTen: true,
  email: true,
  soDienThoai: true,
  zaloChatId: true,
  avatar: true,
  role: true,
  chiBoDangBo: true,
  ngayTao: true,
  active: true,
  createdAt: true,
  updatedAt: true,
};

export async function GET(request) {
  try {
    await seedDatabase();
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền xem danh sách tài khoản!' },
        { status: 403 }
      );
    }
    const users = await prisma.user.findMany({
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return Response.json(users);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền tạo tài khoản!' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { username, hoTen, password, role, email, soDienThoai, zaloChatId, chiBoDangBo } = body;

    if (!username || !hoTen || !password) {
      return Response.json({ error: 'Thiếu thông tin bắt buộc' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      return Response.json({ error: `Tên đăng nhập "${username}" đã tồn tại!` }, { status: 400 });
    }

    const user = await prisma.user.create({
      data: {
        username: String(username).trim(),
        hoTen: String(hoTen).trim(),
        password: hashPassword(password),
        email: email ? String(email).trim() : '',
        soDienThoai: soDienThoai ? String(soDienThoai).trim() : '',
        zaloChatId: zaloChatId ? String(zaloChatId).trim() : '',
        role: role || 'bien_tap_vien',
        chiBoDangBo: chiBoDangBo || '',
        ngayTao: getVNTodayISO(),
        active: true,
      },
      select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
      module: 'user',
      action: 'create',
      entityId: user.id,
      entityName: `${user.hoTen} (${user.username})`,
      chiBoDangBo: user.chiBoDangBo || '',
      actor,
      summary: `Tạo tài khoản "${user.username}" (${user.hoTen} - ${user.role})`,
    });

    return Response.json(user, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
