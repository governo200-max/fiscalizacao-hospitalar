import React, { useEffect, useState } from 'react';
import { api, fmtDateTime, ROLE_LABEL } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Card, PageHead, Loading, ErrorBox, Pill, Modal } from '../components/ui.jsx';

export default function Users() {
  const { user: me } = useAuth();
  const [list, setList] = useState(null); const [err, setErr] = useState(''); const [modal, setModal] = useState(null); const [pw, setPw] = useState(null);
  const load = () => api.get('/admin/users').then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const patch = async (u, body) => { setErr(''); try { await api.patch(`/admin/users/${u.id}`, body); await load(); } catch (e) { setErr(e.message); } };
  if (!list) return err ? <ErrorBox error={err} /> : <Loading />;
  return (
    <>
      <PageHead title="Usuários e permissões" sub="Controle de acesso por perfil" actions={<button className="btn" onClick={() => setModal({ name: '', email: '', role: 'fiscal', matricula: '', password: '' })}>+ Novo usuário</button>} />
      <ErrorBox error={err} />
      <Card pad={false}><div className="table-wrap"><table className="t">
        <thead><tr><th>Nome</th><th>E-mail</th><th>Matrícula</th><th>Perfil</th><th>Relatórios</th><th>Último acesso</th><th>Situação</th><th /></tr></thead>
        <tbody>{list.map((u) => (
          <tr key={u.id}><td><b>{u.name}</b></td><td>{u.email}</td><td>{u.matricula}</td>
            <td><select value={u.role} disabled={u.id === me.id} onChange={(e) => patch(u, { role: e.target.value })} style={{ minHeight: 34, padding: '4px 8px' }}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td>{u.role === 'consulta' ? <label className="check"><input type="checkbox" checked={u.canExport} onChange={(e) => patch(u, { canExport: e.target.checked })} /> ver e exportar</label> : <span className="muted small">pelo perfil</span>}</td>
            <td className="nowrap">{fmtDateTime(u.lastLogin)}</td><td><Pill tone={u.active ? 'ok' : 'bad'}>{u.active ? 'Ativo' : 'Inativo'}</Pill></td>
            <td className="nowrap"><button className="btn sm line" disabled={u.id === me.id} onClick={() => patch(u, { active: !u.active })}>{u.active ? 'Desativar' : 'Ativar'}</button> <button className="btn sm line" onClick={() => setPw({ u, password: '' })}>Senha</button></td></tr>))}
        </tbody></table></div></Card>

      <Card title="O que cada perfil pode fazer" className="" >
        <div className="grid g-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>
          {[['Administrador', 'Controle total: usuários, integração, relatórios gerais e auditoria.'], ['Gestor', 'Indicadores, acompanhamento de unidades, relatórios e assistente de IA. Não altera configurações.'], ['Fiscal', 'Realiza fiscalizações e gera relatórios das próprias atividades.'], ['Consulta', 'Painel e leitos; relatórios só se um administrador autorizar expressamente.']].map(([t, d]) => <div key={t}><b>{t}</b><div className="muted small">{d}</div></div>)}
        </div>
      </Card>

      {modal && <Modal title="Novo usuário" onClose={() => setModal(null)}>
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); try { await api.post('/admin/users', modal); setModal(null); load(); } catch (x) { setModal({ ...modal, err: x.message }); } }}>
          <ErrorBox error={modal.err} />
          <label className="f">Nome<input type="text" required value={modal.name} onChange={(e) => setModal({ ...modal, name: e.target.value })} /></label>
          <label className="f">E-mail<input type="email" required value={modal.email} onChange={(e) => setModal({ ...modal, email: e.target.value })} /></label>
          <label className="f">Matrícula<input type="text" value={modal.matricula} onChange={(e) => setModal({ ...modal, matricula: e.target.value })} /></label>
          <label className="f">Perfil<select value={modal.role} onChange={(e) => setModal({ ...modal, role: e.target.value })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="f">Senha inicial<input type="password" required autoComplete="new-password" value={modal.password} onChange={(e) => setModal({ ...modal, password: e.target.value })} /></label>
          <span className="muted small">Mín. 10 caracteres, com maiúscula, minúscula, número e símbolo.</span>
          <button className="btn">Criar usuário</button>
        </form></Modal>}
      {pw && <Modal title={`Redefinir senha — ${pw.u.name}`} onClose={() => setPw(null)}>
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); try { await api.post(`/admin/users/${pw.u.id}/reset-password`, { password: pw.password }); setPw(null); } catch (x) { setPw({ ...pw, err: x.message }); } }}>
          <ErrorBox error={pw.err} />
          <label className="f">Nova senha<input type="password" required autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></label>
          <span className="muted small">As sessões abertas serão encerradas e o usuário terá de criar uma senha própria no próximo acesso.</span>
          <button className="btn">Redefinir</button>
        </form></Modal>}
    </>
  );
}
