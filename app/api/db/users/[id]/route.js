// API: /api/db/users/[id] — GET, PUT, DELETE
import prisma from '../../../../lib/prisma';
import { resolveActor, diffFields, recordAuditLog } from '../../../../lib/auditLog';

const SUPERADMIN_USERNAME = 'qtv';

const USER_FIELD_LABELS = {
  hoTen: 'Họ tên',
  email: 'Email',
  soDienThoai: 'Số điện thoại',
  role: 'Vai trò',
  chiBoDangBo: 'Chi bộ / Đảng bộ',
  active: 'Trạng thái',
  avatar: 'Ảnh đại diện',
};

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        hoTen: true,
        email: true,
        soDienThoai: true,
        avatar: true,
        role: true,
        chiBoDangBo: true,
        ngayTao: true,
        active: true,
      },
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

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) return Response.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });

    // Protect superadmin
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

    // Prevent username change for all users
    const updatePayload = { ...body };
    if (updatePayload.username) delete updatePayload.username;

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updatePayload,
    });

    const changes = diffFields(user, updatedUser, USER_FIELD_LABELS);
    if (updatePayload.password) {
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
