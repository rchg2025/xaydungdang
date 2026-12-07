// API: /api/db/users/[id] — GET, PUT, DELETE (scrypt hashed passwords, safe select)
import prisma from '../../../../lib/prisma';
import { resolveActor, diffFields, recordAuditLog } from '../../../../lib/auditLog';
import { hashPassword } from '../../../../lib/passwordHash';

const SUPERADMIN_USERNAME = 'qtv';

const USER_FIELD_LABELS = {
  hoTen: 'Họ tên',
  email: 'Email',
  soDienThoai: 'Số điện thoại',
  zaloChatId: 'Zalo Chat ID',
  role: 'Vai trò',
  chiBoDangBo: 'Chi bộ / Đảng bộ',
  active: 'Trạng thái',
  avatar: 'Ảnh đại diện',
};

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
};

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const actor = await resolveActor(request);
    if (!actor.actorId || (actor.actorRole !== 'admin' && actor.actorId !== id)) {
      return Response.json({ error: 'Không có quyền truy cập thông tin tài khoản này.' }, { status: 403 });
    }
    const user = await prisma.user.findUnique({
      where: { id },
      select: SAFE_USER_SELECT,
    });
    if (!user) return Response.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });
    return Response.json(user);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const actor = await resolveActor(request);

    if (!actor.actorId) {
      return Response.json({ error: 'Vui lòng đăng nhập để cập nhật thông tin!' }, { status: 401 });
    }
    const isAdmin = actor.actorRole === 'admin';
    const isSelf = actor.actorId === id;
    if (!isAdmin && !isSelf) {
      return Response.json({ error: 'Bạn không có quyền chỉnh sửa tài khoản người khác!' }, { status: 403 });
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) return Response.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });

    if (user.username === SUPERADMIN_USERNAME) {
      if (body.username && body.username !== SUPERADMIN_USERNAME) {
        return Response.json({ error: 'Không thể đổi username của tài khoản SuperAdmin!' }, { status: 403 });
      }
      if (body.role && body.role !== 'admin') {
        return Response.json({ error: 'Không thể đổi vai trò của tài khoản SuperAdmin!' }, { status: 403 });
      }
      if (body.active === false) {
        return Response.json({ error: 'Không thể vô hiệu hóa tài khoản SuperAdmin!' }, { status: 403 });
      }
    }

    const updatePayload = { ...body };
    if ('username' in updatePayload) delete updatePayload.username;

    // Non-admin self-profile edits cannot escalate role, active status, or unit
    if (!isAdmin) {
      delete updatePayload.role;
      delete updatePayload.active;
      delete updatePayload.chiBoDangBo;
    }

    let passwordChanged = false;
    if ('password' in updatePayload) {
      const nextPwd = String(updatePayload.password || '');
      if (nextPwd.trim()) {
        updatePayload.password = hashPassword(nextPwd);
        passwordChanged = true;
      } else {
        delete updatePayload.password;
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updatePayload,
      select: SAFE_USER_SELECT,
    });

    const changes = diffFields(user, updatedUser, USER_FIELD_LABELS);
    if (passwordChanged) {
      changes.push({ field: 'password', label: 'Mật khẩu', from: '******', to: '(đã đổi)' });
    }
    if (changes.length > 0) {
      await recordAuditLog({
        module: 'user',
        action: 'update',
        entityId: updatedUser.id,
        entityName: `${updatedUser.hoTen} (${updatedUser.username})`,
        chiBoDangBo: updatedUser.chiBoDangBo || '',
        actor,
        summary: `Cập nhật tài khoản "${updatedUser.username}" (${updatedUser.hoTen})`,
        changes,
      });
    }

    return Response.json(updatedUser);
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin') {
      return Response.json({ error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa tài khoản!' }, { status: 403 });
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) return Response.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });

    if (user.username === SUPERADMIN_USERNAME) {
      return Response.json({ error: 'Không thể xóa tài khoản SuperAdmin!' }, { status: 403 });
    }

    await prisma.user.delete({ where: { id } });

    await recordAuditLog({
      module: 'user',
      action: 'delete',
      entityId: user.id,
      entityName: `${user.hoTen} (${user.username})`,
      chiBoDangBo: user.chiBoDangBo || '',
      actor,
      summary: `Xóa tài khoản "${user.username}" (${user.hoTen})`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
