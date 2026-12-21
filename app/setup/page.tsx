'use client';

import { FormEvent, useState } from 'react';

export default function InitialSetupPage() {
  const [secret, setSecret] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [displayName, setDisplayName] = useState('Administrador principal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (password.length < 12) return setError('La contraseña debe tener al menos 12 caracteres.');
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    if (secret.length < 32) return setError('El código de configuración debe tener al menos 32 caracteres.');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          username: 'NBETANCUR',
          display_name: displayName,
          password,
          secret
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'No se pudo inicializar la cuenta.');
      setSecret('');
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conectar con el servidor.');
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    width: '100%', padding: '13px 14px', border: '1px solid #d6e1e3',
    borderRadius: 9, background: '#fff', color: '#18333a', fontSize: 15,
    outlineColor: '#159b91', boxSizing: 'border-box' as const
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: 'linear-gradient(145deg,#edf5f4,#f7faf9)', fontFamily: 'Arial,sans-serif', color: '#18333a' }}>
      <section style={{ width: '100%', maxWidth: 460, background: '#fff', border: '1px solid #dce7e7', borderRadius: 18, padding: 28, boxShadow: '0 18px 55px rgba(20,55,60,.10)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: '#168c87', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>WR</div>
          <div><div style={{ fontWeight: 800, letterSpacing: 1.5 }}>RANCHILLO</div><div style={{ fontSize: 10, color: '#71838a', letterSpacing: 1.2 }}>WAREHOUSE MANAGEMENT</div></div>
        </div>
        {done ? (
          <div>
            <div style={{ color: '#087f62', fontWeight: 800, marginBottom: 10 }}>Administrador creado correctamente</div>
            <p style={{ lineHeight: 1.6, color: '#53676d' }}>La cuenta NBETANCUR ya está inicializada. Ingresa al sistema con la contraseña nueva que acabas de establecer.</p>
            <a href="/login" style={{ display: 'block', textAlign: 'center', marginTop: 22, padding: 14, borderRadius: 9, background: '#168c87', color: '#fff', textDecoration: 'none', fontWeight: 700 }}>Ir al ingreso</a>
          </div>
        ) : (
          <>
            <div style={{ color: '#168c87', fontSize: 11, fontWeight: 800, letterSpacing: 1.4, marginBottom: 9 }}>CONFIGURACIÓN DE PRIMER ACCESO</div>
            <h1 style={{ fontSize: 25, margin: '0 0 9px' }}>Crear administrador principal</h1>
            <p style={{ color: '#71838a', lineHeight: 1.55, fontSize: 14, margin: '0 0 22px' }}>Este proceso solo puede utilizarse una vez. Configura la cuenta propietaria del WMS Ranchillo.</p>
            <form onSubmit={submit} style={{ display: 'grid', gap: 15 }}>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>Usuario
                <input value="NBETANCUR" readOnly style={{ ...inputStyle, background: '#f3f7f7', fontWeight: 700 }} />
              </label>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>Nombre visible
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={80} style={inputStyle} />
              </label>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>Código de configuración WMS
                <input type="password" value={secret} onChange={e => setSecret(e.target.value)} autoComplete="off" required minLength={32} style={inputStyle} placeholder="Pega aquí tu WMS_BOOTSTRAP_SECRET" />
              </label>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>Nueva contraseña
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={128} style={inputStyle} placeholder="Mínimo 12 caracteres" />
              </label>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>Confirmar contraseña
                <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={128} style={inputStyle} placeholder="Repite la nueva contraseña" />
              </label>
              {error && <div role="alert" style={{ padding: 12, borderRadius: 8, color: '#a52d2d', background: '#fff0f0', fontSize: 13 }}>{error}</div>}
              <button type="submit" disabled={busy} style={{ border: 0, borderRadius: 9, padding: 15, background: busy ? '#8bbdb9' : '#168c87', color: '#fff', fontWeight: 800, fontSize: 14, cursor: busy ? 'wait' : 'pointer' }}>{busy ? 'Creando cuenta…' : 'Crear administrador NBETANCUR'}</button>
            </form>
            <p style={{ color: '#87969a', fontSize: 11, lineHeight: 1.5, margin: '18px 0 0' }}>El código y la contraseña se envían directamente al servidor por HTTPS. No los compartas con nadie ni los pegues en mensajes.</p>
          </>
        )}
      </section>
    </main>
  );
}
