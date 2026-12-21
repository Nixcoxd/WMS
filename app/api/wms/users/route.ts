import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const allowedPermissions = new Set([
  'inventory.view','products.view','products.create','products.edit','products.adjust','products.trace','products.export',
  'receipts.view','receipts.create','receipts.confirm','receipts.edit','receipts.history',
  'orders.view','orders.create','orders.edit','orders.approve','orders.cancel','orders.status',
  'picking.view','picking.prepare','picking.confirm','dispatches.create','dispatches.confirm','dispatches.guide','dispatches.history',
  'movements.view','movements.transfer','movements.confirm','movements.history',
  'counts.view','counts.create','counts.record','counts.post',
  'reports.view','reports.export','audit.view',
  'locations.view','locations.create','locations.manage','settings.manage','users.manage',
  'logistic_units.view','logistic_units.create'
]);

async function requirePrincipal(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = req.cookies.get('wms_access_token')?.value;
  if (!url || !anon || !service || !token) throw new Error('La administración de usuarios requiere configurar el secreto privado del servidor.');
  const auth = await fetch(new URL('/auth/v1/user', url), { headers: { apikey: anon, Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!auth.ok) throw new Error('Sesión no válida');
  const user = await auth.json() as { id?: string };
  if (!user.id) throw new Error('Sesión no válida');
  const profileRes = await fetch(new URL(`/rest/v1/wms_profiles?select=id,username,role,active&id=eq.${encodeURIComponent(user.id)}`, url), {
    headers: { apikey: service, Authorization: `Bearer ${service}` }, cache: 'no-store'
  });
  const rows = await profileRes.json() as Array<{id:string;username:string;role:string;active:boolean}>;
  const profile = rows[0];
  if (!profile?.active || profile.role !== 'admin_principal' || profile.username !== 'NBETANCUR') throw new Error('Solo NBETANCUR puede administrar usuarios.');
  return { url, service, actorId: user.id };
}

function cleanPermissions(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Selecciona los permisos del trabajador.');
  const result: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!allowedPermissions.has(key) || typeof value !== 'boolean') throw new Error('Permiso no reconocido.');
    if (value) result[key] = true;
  }
  delete result['users.manage'];
  return result;
}

async function audit(url: string, service: string, actorId: string, action: string, targetId: string, after: unknown) {
  await fetch(new URL('/rest/v1/wms_audit_logs', url), {
    method: 'POST',
    headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ actor_id: actorId, action, entity: 'user', entity_id: targetId, after_data: after }),
    cache: 'no-store'
  });
}

export async function GET(req: NextRequest) {
  try {
    const { url, service } = await requirePrincipal(req);
    const response = await fetch(new URL('/rest/v1/wms_profiles?select=id,username,display_name,role,active,permissions,created_at&order=username.asc', url), {
      headers: { apikey: service, Authorization: `Bearer ${service}` }, cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) return NextResponse.json({ error: 'No se pudo consultar usuarios.' }, { status: response.status });
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Error interno' }, { status: 403 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { url, service, actorId } = await requirePrincipal(req);
    const body = await req.json() as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim().toUpperCase() : '';
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim().slice(0,80) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = typeof body.role === 'string' ? body.role : 'auditor';
    if (!/^[A-Z0-9._-]{3,32}$/.test(username) || username === 'NBETANCUR' || !displayName || password.length < 12 || password.length > 128) {
      return NextResponse.json({ error: 'Revisa usuario, nombre y contraseña (mínimo 12 caracteres).' }, { status: 400 });
    }
    if (!['admin','supervisor','recepcion','inventario','picking','auditor'].includes(role)) return NextResponse.json({ error: 'Rol no permitido.' }, { status: 400 });
    const permissions = cleanPermissions(body.permissions);
    const email = `${username.toLowerCase()}@wms.ranchillo.invalid`;
    const headers = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };
    const created = await fetch(new URL('/auth/v1/admin/users', url), {
      method: 'POST', headers, body: JSON.stringify({ email, password, email_confirm: true, app_metadata: { wms_account: 'ranchillo' }, user_metadata: { display_name: displayName } }), cache: 'no-store'
    });
    const authUser = await created.json().catch(() => null) as {id?:string} | null;
    if (!created.ok || !authUser?.id) return NextResponse.json({ error: 'No se pudo crear la cuenta. Verifica que el usuario no exista.' }, { status: 409 });
    const inserted = await fetch(new URL('/rest/v1/wms_profiles', url), {
      method: 'POST', headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ id: authUser.id, username, display_name: displayName, role, active: true, permissions }), cache: 'no-store'
    });
    if (!inserted.ok) {
      await fetch(new URL('/auth/v1/admin/users/' + encodeURIComponent(authUser.id), url), { method: 'DELETE', headers, cache: 'no-store' }).catch(() => undefined);
      return NextResponse.json({ error: 'No se pudo guardar el perfil. La cuenta Auth fue revertida.' }, { status: 500 });
    }
    await audit(url, service, actorId, 'user.create', authUser.id, { username, role, permissions });
    return NextResponse.json({ ok: true, username }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Error interno' }, { status: 403 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { url, service, actorId } = await requirePrincipal(req);
    const body = await req.json() as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Falta el usuario.' }, { status: 400 });
    const headers = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };
    const currentRes = await fetch(new URL(`/rest/v1/wms_profiles?select=id,username,role&id=eq.${encodeURIComponent(id)}`, url), { headers, cache: 'no-store' });
    const current = (await currentRes.json()) as Array<{id:string;username:string;role:string}>;
    if (!current[0] || current[0].username === 'NBETANCUR' || current[0].role === 'admin_principal') return NextResponse.json({ error: 'No se puede modificar el administrador principal.' }, { status: 403 });
    const update: Record<string, unknown> = {};
    if (body.permissions !== undefined) update.permissions = cleanPermissions(body.permissions);
    if (typeof body.active === 'boolean') update.active = body.active;
    if (typeof body.display_name === 'string') update.display_name = body.display_name.trim().slice(0,80);
    if (typeof body.role === 'string') {
      if (!['admin','supervisor','recepcion','inventario','picking','auditor'].includes(body.role)) return NextResponse.json({ error: 'Rol no permitido.' }, { status: 400 });
      update.role = body.role;
    }
    const saved = await fetch(new URL(`/rest/v1/wms_profiles?id=eq.${encodeURIComponent(id)}`, url), {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(update), cache: 'no-store'
    });
    if (!saved.ok) return NextResponse.json({ error: 'No se pudieron guardar los cambios.' }, { status: saved.status });
    await audit(url, service, actorId, 'user.update', id, update);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Error interno' }, { status: 403 });
  }
}
