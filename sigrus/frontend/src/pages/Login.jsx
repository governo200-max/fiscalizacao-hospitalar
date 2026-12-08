import React, { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { Logo, ErrorBox } from '../components/ui.jsx';
import { api, ROLE_LABEL } from '../api.js';

export default function Login() {
  const { login, notice } = useAuth();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [hint, setHint] = useState(null);
  useEffect(() => { fetch('/api/auth/demo-hint').then((r) => r.json()).then(setHint).catch(() => {}); }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <div className="login-art">
        <Logo height={110} />
        <h1>SIGRUS</h1>
        <p>Sistema Integrado de Gestão de Relatórios e Unidades de Saúde — ferramenta complementar de fiscalização, auditoria e indicadores da rede municipal de saúde de Rondonópolis–MT.</p>
        <ul><li>Fiscalização hospitalar em campo, pelo celular</li><li>Relatórios em PDF e Excel</li><li>Preparado para integração oficial com o GMUS</li></ul>
      </div>
      <div className="login-form">
        <form className="login-card stack" onSubmit={submit}>
          <div><h2>Acesso ao sistema</h2><p className="muted" style={{ margin: 0 }}>Use seu e-mail institucional.</p></div>
          {notice && <div className="alert alert-info" role="status">{notice}</div>}
          <ErrorBox error={error} />
          <label className="f">E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
          <label className="f">Senha<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <button className="btn lg" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          {hint?.demo && (
            <div className="demo-box">
              <b>Ambiente de demonstração</b> — dados fictícios. Senha de todos: <code>{hint.password}</code>
              {hint.accounts.map((a) => <button type="button" key={a.email} onClick={() => { setEmail(a.email); setPassword(hint.password); }}>{ROLE_LABEL[a.role]} — {a.email}</button>)}
            </div>
          )}
          <p className="muted small">Acesso monitorado e registrado em auditoria (LGPD). A sessão expira após período de inatividade.</p>
        </form>
      </div>
    </div>
  );
}
