'use client';

import { FormEvent, useState } from 'react';
import { Factory, ShieldCheck } from 'lucide-react';

export default function BootstrapPage() {
  const [secret, setSecret] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (password !== confirm) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/bootstrap', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'NBETANCUR', display_name: 'Administrador principal', password, secret })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No fue posible crear la cuenta.');
      setSuccess(true);
      setPassword('');
      setConfirm('');
      setSecret('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Error de configuración.');
    } finally { setBusy(false); }
  }

  return <main className="login-screen">
    <section className="login-card">
      <div className="login-brand"><span><Factory size={25}/></span><div><strong>RANCHILLO</strong><small>CONFIGURACIÓN INICIAL</small></div></div>
      <div className="auth-symbol"><ShieldCheck size={23}/></div>
      <span className="eyebrow">ALTA ÚNICA DE ADMINISTRADOR</span>
      <h1>Activar cuenta principal</h1>
      <p>Este proceso solo funciona una vez y crea NBETANCUR con rol de administrador principal.</p>
      {success ? <><div className="notice"><div><b>Cuenta creada correctamente.</b><p>Ya puedes iniciar sesión con NBETANCUR y la contraseña que acabas de establecer.</p></div></div><button className="auth-submit" onClick={() => window.location.assign('/login')}>Ir al inicio de sesión</button></> : <form onSubmit={submit}>
        <label>Código privado de configuración<input type="password" autoComplete="off" required minLength={32} value={secret} onChange={e => setSecret(e.target.value)} placeholder="Código guardado en Vercel"/></label>
        <label>Nueva contraseña<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo 12 caracteres"/></label>
        <label>Confirmar contraseña<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Repite la contraseña"/></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear administrador principal'}</button>
      </form>}
      <small className="login-foot">La clave administrativa de Supabase permanece exclusivamente en el servidor. Este alta se bloquea después de crear el primer perfil.</small>
    </section>
  </main>;
}
