import React, { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Logo, ErrorBox } from '../components/ui.jsx';

// Exibida no primeiro acesso (senha provisória) ou depois de uma redefinição feita por um administrador.
export default function ForcePassword() {
  const { user, logout } = useAuth();
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (next !== again) return setErr('As senhas novas não conferem.');
    setBusy(true);
    try { await api.post('/auth/password', { current: cur, next }); window.location.reload(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="login-form" style={{ minHeight: '100%' }}>
      <form className="login-card stack" onSubmit={submit}>
        <div style={{ background: 'var(--green)', padding: 14, borderRadius: 14, width: 'fit-content' }}><Logo height={48} /></div>
        <div><h2>Defina sua senha</h2><p className="muted" style={{ margin: 0 }}>Olá, {user.name}. Por segurança, troque a senha provisória antes de continuar.</p></div>
        <ErrorBox error={err} />
        <label className="f">Senha provisória (atual)<input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></label>
        <label className="f">Nova senha<input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></label>
        <label className="f">Repita a nova senha<input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required /></label>
        <span className="muted small">10 a 128 caracteres, com maiúscula, minúscula, número e símbolo. Não use seu e-mail nem senhas comuns.</span>
        <button className="btn lg" disabled={busy}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
        <button type="button" className="btn line" onClick={() => logout()}>Sair</button>
      </form>
    </div>
  );
}
