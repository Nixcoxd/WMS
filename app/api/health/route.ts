import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function healthResponse(status: string, databaseReady: boolean, httpStatus = 200) {
  return NextResponse.json(
    {
      configured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      databaseReady,
      status,
      checkedAt: new Date().toISOString(),
    },
    { status: httpStatus, headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return healthResponse('not_configured', false, 503);

  try {
    const endpoint = new URL('/rest/v1/wms_warehouses?select=id&limit=0', url);
    const result = await fetch(endpoint, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    if (result.ok) return healthResponse('reachable', true);
    if (result.status === 401 || result.status === 403) {
      return healthResponse('authentication_error', false, 503);
    }
    if (result.status === 404 || result.status === 400) {
      return healthResponse('schema_missing', false, 503);
    }
    if (result.status === 429) return healthResponse('rate_limited', false, 503);
    if (result.status >= 500) return healthResponse('database_unavailable', false, 503);
    return healthResponse('connection_error', false, 503);
  } catch {
    return healthResponse('connection_error', false, 503);
  }
}
