'use client';

import { FormEvent, useState } from 'react';
import { Factory, LockKeyhole } from 'lucide-react';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No fue posible iniciar sesión.');
      window.location.assign('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Error de autenticación.');
    } finally { setBusy(false); }
  }

  return <main className="login-screen">
    <section className="login-card">
      <div className="login-brand"><span><Factory size={25}/></span><div><strong>RANCHILLO</strong><small>CENTRO DE OPERACIONES</small></div></div>
      <div className="auth-symbol"><LockKeyhole size={23}/></div>
      <span className="eyebrow">ACCESO SEGURO</span>
      <h1>Ingreso al sistema</h1>
      <p>Utiliza tu usuario y contraseña asignados.</p>
      <form onSubmit={submit}>
        <label>Usuario<input autoComplete="username" required maxLength={32} value={username} onChange={e => setUsername(e.target.value.toUpperCase())} placeholder="NBETANCUR"/></label>
        <label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Tu contraseña"/></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? 'Verificando…' : 'Ingresar'}</button>
      </form>
      <small className="login-foot">Sistema privado · Acceso exclusivo para personal autorizado</small>
    </section>
  </main>;
}
