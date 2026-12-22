import { NextRequest, NextResponse } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = req.cookies.get('wms_access_token')?.value;
  const product = req.nextUrl.searchParams.get('product_id');
  const warehouse = req.nextUrl.searchParams.get('warehouse_id');
  if (!url || !key || !token) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  if (!product || !warehouse) return NextResponse.json({ error: 'Selecciona artículo y almacén.' }, { status: 400 });
  const response = await fetch(new URL('/rest/v1/rpc/wms_order_lot_availability', url), {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ product, warehouse }),
    cache: 'no-store'
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) return NextResponse.json({ error: result?.message || 'No se pudo consultar disponibilidad por lote.' }, { status: response.status });
  return NextResponse.json({ lots: Array.isArray(result) ? result : [] });
}
