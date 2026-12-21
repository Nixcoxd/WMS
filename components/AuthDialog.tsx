'use client';
import { FormEvent, useState } from 'react';
import { LockKeyhole, X } from 'lucide-react';
export function AuthDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No fue posible iniciar sesión.');
      window.location.reload();
    } catch (err) { setError(err instanceof Error ? err.message : 'Error de autenticación.'); }
    finally { setBusy(false); }
  }
  return <div className="dialog-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="dialog-close" onClick={onClose} aria-label="Cerrar"><X size={19}/></button><div className="auth-symbol"><LockKeyhole size={23}/></div><span className="eyebrow">ACCESO SEGURO</span><h2 id="auth-title">Ingresar a Ranchillo</h2><p>Accede con tu cuenta del entorno WMS.</p><form onSubmit={submit}><label>Correo electrónico<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="usuario@empresa.cl"/></label><label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Tu contraseña"/></label>{error && <div className="auth-error">{error}</div>}<button className="auth-submit" disabled={busy}>{busy ? 'Verificando…' : 'Iniciar sesión'}</button></form><small>Las cuentas se administran en el backend independiente de WMS.</small></section></div>;
}
