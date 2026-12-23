import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Row = Record<string, unknown>;

async function readAll(url: string, headers: Record<string, string>, resource: string, pageSize = 1000) {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const response = await fetch(new URL('/rest/v1/' + resource, url), {
      headers: { ...headers, Range: `${offset}-${offset + pageSize - 1}`, 'Range-Unit': 'items' },
      cache: 'no-store',
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(detail?.message || 'No se pudieron cargar todos los datos de bodega.');
    }
    const batch = await response.json() as Row[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

export async function GET(req: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const token = req.cookies.get('wms_access_token')?.value;
    if (!url || !key || !token) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
    const headers = { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const auth = await fetch(new URL('/auth/v1/user', url), { headers, cache: 'no-store' });
    if (!auth.ok) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
    const user = await auth.json() as { id?: string };
    if (!user.id) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
    const profileResponse = await fetch(new URL('/rest/v1/wms_profiles?select=username,role,active,permissions&id=eq.' + encodeURIComponent(user.id), url), { headers, cache: 'no-store' });
    const profiles = profileResponse.ok ? await profileResponse.json() as Row[] : [];
    const profile = profiles[0];
    if (!profile?.active) return NextResponse.json({ error: 'Cuenta WMS inactiva' }, { status: 403 });
    const mainAdmin = profile.username === 'NBETANCUR' && profile.role === 'admin_principal';
    const permissions = profile.permissions && typeof profile.permissions === 'object' ? profile.permissions as Record<string, boolean> : {};
    if (!mainAdmin && permissions['inventory.view'] !== true && permissions['locations.view'] !== true) {
      return NextResponse.json({ error: 'No tienes permiso para consultar el layout de bodega.' }, { status: 403 });
    }

    const [warehouses, locations, inventory] = await Promise.all([
      readAll(url, headers, 'wms_warehouses?select=id,code,name,active&order=code.asc'),
      readAll(url, headers, 'wms_locations?select=id,warehouse_id,code,aisle,column_no,level_no,active&order=code.asc'),
      readAll(url, headers, 'wms_inventory?select=id,product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,reserved_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,info1,info2,package_count,package_code,wms_products(sku,description),wms_warehouses(code,name),wms_locations(code),wms_logistic_units(sscc)&order=id.asc'),
    ]);
    return NextResponse.json({ warehouses, locations, inventory }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Error interno' }, { status: 500 });
  }
}
