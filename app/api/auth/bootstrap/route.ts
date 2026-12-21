import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const expectedSecret = process.env.WMS_BOOTSTRAP_SECRET;

  if (!url || !publishableKey || !serviceKey || !expectedSecret) {
    return NextResponse.json({ error: 'La configuración de alta inicial no está completa.' }, { status: 503 });
  }

  const body = await request.json().catch(() => ({})) as {
    username?: unknown; display_name?: unknown; password?: unknown; secret?: unknown;
  };
  const username = typeof body.username === 'string' ? body.username.trim().toUpperCase() : '';
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim().slice(0, 80) : 'Administrador principal';
  const password = typeof body.password === 'string' ? body.password : '';
  const suppliedSecret = typeof body.secret === 'string' ? body.secret : '';

  const expected = Buffer.from(expectedSecret);
  const supplied = Buffer.from(suppliedSecret);
  const secretMatches = expected.length >= 32 && supplied.length === expected.length && timingSafeEqual(expected, supplied);

  if (!secretMatches) return NextResponse.json({ error: 'Código de configuración incorrecto.' }, { status: 403 });
  if (username !== 'NBETANCUR') return NextResponse.json({ error: 'El usuario inicial debe ser NBETANCUR.' }, { status: 400 });
  if (password.length < 12 || password.length > 128) return NextResponse.json({ error: 'La contraseña debe tener entre 12 y 128 caracteres.' }, { status: 400 });

  const adminHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  try {
    const existing = await fetch(new URL('/rest/v1/wms_profiles?select=id&limit=1', url), {
      headers: adminHeaders, cache: 'no-store'
    });
    if (!existing.ok) return NextResponse.json({ error: 'No se pudo verificar el estado de la cuenta inicial.' }, { status: 503 });
    const profiles = await existing.json() as Array<{ id: string }>;
    if (profiles.length > 0) return NextResponse.json({ error: 'La configuración inicial ya fue utilizada.' }, { status: 409 });

    const email = 'nbetancur@wms.ranchillo.invalid';
    const created = await fetch(new URL('/auth/v1/admin/users', url), {
      method: 'POST', headers: adminHeaders,
      body: JSON.stringify({
        email, password, email_confirm: true,
        app_metadata: { wms_account: 'ranchillo' },
        user_metadata: { display_name: displayName || 'Administrador principal' }
      }),
      cache: 'no-store'
    });
    const authUser = await created.json().catch(() => null) as { id?: string } | null;
    if (!created.ok || !authUser?.id) {
      return NextResponse.json({ error: 'Supabase no pudo crear el usuario inicial. Verifica que no exista previamente.' }, { status: 409 });
    }

    const profileResponse = await fetch(new URL('/rest/v1/wms_profiles', url), {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: authUser.id, username, display_name: displayName || 'Administrador principal',
        role: 'admin_principal', active: true
      }),
      cache: 'no-store'
    });

    if (!profileResponse.ok) {
      await fetch(new URL('/auth/v1/admin/users/' + encodeURIComponent(authUser.id), url), {
        method: 'DELETE', headers: adminHeaders, cache: 'no-store'
      }).catch(() => undefined);
      return NextResponse.json({ error: 'No se pudo crear el perfil WMS. La cuenta Auth temporal fue revertida.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, username, message: 'Administrador principal creado. Ya puedes ingresar al WMS.' });
  } catch {
    return NextResponse.json({ error: 'Servicio de configuración inicial no disponible.' }, { status: 503 });
  }
}
