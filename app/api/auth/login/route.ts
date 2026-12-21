import { NextRequest, NextResponse } from 'next/server';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  const { email, password } = await request.json().catch(() => ({}));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: 'El backend WMS todavía no está configurado.' }, { status: 503 });
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return NextResponse.json({ error: 'Ingresa correo y contraseña.' }, { status: 400 });
  const auth = await fetch(new URL('/auth/v1/token?grant_type=password', url), { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), password }), cache: 'no-store' });
  const data = await auth.json().catch(() => ({}));
  if (!auth.ok) return NextResponse.json({ error: data.msg || data.message || 'No fue posible iniciar sesión.' }, { status: auth.status });
  const response = NextResponse.json({ ok: true, user: { id: data.user?.id, email: data.user?.email } });
  const secure = process.env.NODE_ENV === 'production';
  response.cookies.set('wms_access_token', data.access_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: data.expires_in || 3600 });
  if (data.refresh_token) response.cookies.set('wms_refresh_token', data.refresh_token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return response;
}
