import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: 'El backend WMS todavía no está configurado.' }, { status: 503 });

  const body = await request.json().catch(() => ({})) as { username?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username.trim().toUpperCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[A-Z0-9._-]{3,32}$/.test(username) || !password || password.length > 256) {
    return NextResponse.json({ error: 'Usuario o contraseña incorrectos.' }, { status: 401 });
  }

  // The email alias is internal to Supabase Auth. Staff enter only their username.
  const email = `${username.toLowerCase()}@wms.ranchillo.invalid`;
  try {
    const auth = await fetch(new URL('/auth/v1/token?grant_type=password', url), {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }), cache: 'no-store'
    });
    if (!auth.ok) return NextResponse.json({ error: 'Usuario o contraseña incorrectos.' }, { status: 401 });
    const data = await auth.json() as { access_token?: string; refresh_token?: string; expires_in?: number; user?: { id?: string } };
    if (!data.access_token || !data.refresh_token || !data.user?.id) return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });

    const profileResponse = await fetch(new URL(`/rest/v1/wms_profiles?select=username,display_name,role,active,permissions&id=eq.${encodeURIComponent(data.user.id)}`, url), {
      headers: { apikey: key, Authorization: `Bearer ${data.access_token}` }, cache: 'no-store'
    });
    const profiles = profileResponse.ok ? await profileResponse.json() as Array<{ username: string; display_name: string; role: string; active: boolean; permissions: Record<string,boolean> }> : [];
    const profile = profiles[0];
    if (!profile?.active || profile.username !== username) {
      await fetch(new URL('/auth/v1/logout', url), { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${data.access_token}` } }).catch(() => undefined);
      return NextResponse.json({ error: 'Cuenta WMS no activada. Contacta al administrador.' }, { status: 403 });
    }

    const response = NextResponse.json({ ok: true, profile: { username: profile.username, displayName: profile.display_name, role: profile.role, permissions: profile.permissions } });
    const secure = process.env.NODE_ENV === 'production';
    response.cookies.set('wms_access_token', data.access_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: Math.min(data.expires_in ?? 3600, 3600) });
    response.cookies.set('wms_refresh_token', data.refresh_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
    return response;
  } catch {
    return NextResponse.json({ error: 'Servicio de autenticación no disponible.' }, { status: 503 });
  }
}
