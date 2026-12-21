import { NextRequest, NextResponse } from 'next/server';

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith('/api/auth/') || path === '/api/health' || path.startsWith('/_next/') || path === '/favicon.ico') return NextResponse.next();

  const token = request.cookies.get('wms_access_token')?.value;
  if (path === '/login' && !token) return NextResponse.next();
  if (!token) return NextResponse.redirect(new URL('/login', request.url));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.redirect(new URL('/login?reason=configuration', request.url));

  try {
    const auth = await fetch(new URL('/auth/v1/user', url), {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      cache: 'no-store'
    });
    if (auth.ok) {
      if (path === '/login') return NextResponse.redirect(new URL('/', request.url));
      return NextResponse.next();
    }
  } catch { /* fail closed */ }

  const response = NextResponse.redirect(new URL('/login', request.url));
  response.cookies.set('wms_access_token', '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
  response.cookies.set('wms_refresh_token', '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
