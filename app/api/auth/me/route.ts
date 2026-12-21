import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
export async function GET() {
  const jar = await cookies();
  let access = jar.get('wms_access_token')?.value;
  const refresh = jar.get('wms_refresh_token')?.value;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || (!access && !refresh)) return NextResponse.json({ authenticated: false }, { status: 401 });
  const secure = process.env.NODE_ENV === 'production';
  const response = access ? await fetch(new URL('/auth/v1/user', url), { headers: { apikey: key, Authorization: `Bearer ${access}` }, cache: 'no-store' }) : null;
  let user = response?.ok ? await response.json() : null;
  let refreshData: Record<string, unknown> | null = null;
  if (!user && refresh) {
    const refreshed = await fetch(new URL('/auth/v1/token?grant_type=refresh_token', url), {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }), cache: 'no-store'
    });
    refreshData = await refreshed.json().catch(() => null);
    if (refreshed.ok && refreshData && typeof refreshData.access_token === 'string') {
      access = refreshData.access_token;
      user = refreshData.user;
    }
  }
  if (!user) return NextResponse.json({ authenticated: false }, { status: 401 });
  const result = NextResponse.json({ authenticated: true, user: { id: user.id, email: user.email } });
  if (refreshData && typeof refreshData.access_token === 'string') {
    result.cookies.set('wms_access_token', refreshData.access_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: Number(refreshData.expires_in) || 3600 });
    if (typeof refreshData.refresh_token === 'string') result.cookies.set('wms_refresh_token', refreshData.refresh_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  }
  return result;
}
