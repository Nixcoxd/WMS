import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith('/api/auth/') || path === '/api/health' || path.startsWith('/_next/') || path === '/favicon.ico') return NextResponse.next();
  const hasSession = Boolean(request.cookies.get('wms_access_token')?.value);
  if (path === '/login') return hasSession ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
  if (!hasSession) return NextResponse.redirect(new URL('/login', request.url));
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
