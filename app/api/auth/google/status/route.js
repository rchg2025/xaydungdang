import { getGoogleConfigMap } from '../../../../lib/googleAuth';

export async function GET() {
  try {
    const map = await getGoogleConfigMap();
    const enabled = map.GOOGLE_LOGIN_ENABLED === 'true';
    const configured = Boolean(map.GOOGLE_CLIENT_ID?.trim() && map.GOOGLE_CLIENT_SECRET?.trim());
    return Response.json({ enabled, configured });
  } catch {
    return Response.json({ enabled: false, configured: false });
  }
}
