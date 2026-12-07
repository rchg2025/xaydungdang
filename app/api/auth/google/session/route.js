import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import {
  GOOGLE_PENDING_COOKIE,
  getGoogleConfigMap,
  verifyPendingToken,
} from '../../../../lib/googleAuth';
import { attachSessionCookie } from '../../../../lib/sessionAuth';

export async function POST(request) {
  try {
    const token = request.cookies.get(GOOGLE_PENDING_COOKIE)?.value || '';
    if (!token) {
      return NextResponse.json({ error: 'Không tìm thấy phiên đăng nhập Google.' }, { status: 401 });
    }

    const map = await getGoogleConfigMap();
    const parsed = verifyPendingToken(token, map.AUTH_SESSION_SECRET || '');
    if (!parsed) {
      const res = NextResponse.json({ error: 'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn.' }, { status: 401 });
      res.cookies.delete(GOOGLE_PENDING_COOKIE);
      return res;
    }

    const user = await prisma.user.findUnique({ where: { id: parsed.userId } });
    if (!user || !user.active) {
      const res = NextResponse.json({ error: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.' }, { status: 403 });
      res.cookies.delete(GOOGLE_PENDING_COOKIE);
      return res;
    }

    const { password: _, ...safeUser } = user;
    const res = NextResponse.json(safeUser);
    res.cookies.delete(GOOGLE_PENDING_COOKIE);
    await attachSessionCookie(res, request, user);
    return res;
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
