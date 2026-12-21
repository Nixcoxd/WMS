import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
export async function POST() {
  const jar = await cookies();
  const access = jar.get('wms_access_token')?.value;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (access && url && key) {
    await fetch(new URL('/auth/v1/logout', url), { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${access}` }, cache: 'no-store' }).catch(() => undefined);
  }
  const response = NextResponse.json({ ok: true });
  const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: 0 };
  response.cookies.set('wms_access_token', '', options);
  response.cookies.set('wms_refresh_token', '', options);
  return response;
}
