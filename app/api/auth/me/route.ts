import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
export async function GET() {
  const token = (await cookies()).get('wms_access_token')?.value;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !key) return NextResponse.json({ authenticated: false }, { status: 401 });
  const response = await fetch(new URL('/auth/v1/user', url), { headers: { apikey: key, Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const user = await response.json().catch(() => ({}));
  if (!response.ok) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({ authenticated: true, user: { id: user.id, email: user.email } });
}
