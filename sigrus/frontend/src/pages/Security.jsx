import React, { useEffect, useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, PageHead, Loading, ErrorBox, Pill, Tabs, Empty } from '../components/ui.jsx';

export default function Security() {
  const [tab, setTab] = useState('ctrl'); const [sec, setSec] = useState(null); const [audit, setAudit] = useState([]); const [acc, setAcc] = useState([]);
  const [err, setErr] = useState(''); const [q, setQ] = useState(''); const [level, setLevel] = useState(''); const [ret, setRet] = useState(null);
  useEffect(() => { api.get('/admin/security').then(setSec).catch((e) => setErr(e.message)); api.get('/admin/access-log').then(setAcc).catch(() => {}); }, []);
  useEffect(() => { api.get(`/admin/audit?q=${encodeURIComponent(q)}&level=${level}`).then(setAudit).catch(() => {}); }, [q, level, tab]);
  if (err) return <ErrorBox error={err} />; if (!sec) return <Loading />;
  return (
    <>
      <PageHead title="Segurança, LGPD e auditoria" sub="Controles ativos, trilha de auditoria e histórico de acessos" />
      <div style={{ marginBottom: 16 }}><Tabs value={tab} onChange={setTab} tabs={[['ctrl', 'Controles'], ['audit', 'Auditoria'], ['acc', 'Histórico de acessos'], ['ret', 'Retenção de dados']]} /></div>
      {tab === 'ctrl' && <Card pad={false}><div className="table-wrap"><table className="t"><thead><tr><th>Controle</th><th>Situação</th><th>Observação</th></tr></thead>
        <tbody>{sec.controls.map((c) => <tr key={c.name}><td><b>{c.name}</b></td><td>{c.status}</td><td className="muted">{c.note}</td></tr>)}</tbody></table></div></Card>}
      {tab === 'audit' && (<Card className="stack">
        <div className="row"><input type="text" className="grow" placeholder="Buscar (ação, usuário, detalhe)…" value={q} onChange={(e) => setQ(e.target.value)} /><select value={level} onChange={(e) => setLevel(e.target.value)} style={{ width: 160 }}><option value="">Todos os níveis</option><option value="info">Informação</option><option value="alerta">Alerta</option></select></div>
        <div className="table-wrap"><table className="t"><thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Detalhe</th><th>IP</th></tr></thead>
          <tbody>{audit.map((a) => <tr key={a.id}><td className="nowrap">{fmtDateTime(a.at)}</td><td>{a.userName}</td><td><Pill tone={a.level === 'alerta' ? 'warn' : 'neutral'}>{a.action}</Pill></td><td>{a.detail}</td><td className="muted">{a.ip}</td></tr>)}</tbody></table>{audit.length === 0 && <Empty>Sem registros.</Empty>}</div></Card>)}
      {tab === 'acc' && <Card pad={false}><div className="table-wrap"><table className="t"><thead><tr><th>Quando</th><th>Evento</th><th>E-mail</th><th>Resultado</th><th>IP</th></tr></thead>
        <tbody>{acc.map((a) => <tr key={a.id}><td className="nowrap">{fmtDateTime(a.at)}</td><td>{a.kind}</td><td>{a.email}</td><td><Pill tone={a.ok ? 'ok' : 'bad'}>{a.ok ? 'ok' : 'falha'}</Pill></td><td className="muted">{a.ip}</td></tr>)}</tbody></table></div></Card>}
      {tab === 'ret' && <Card className="stack">
        <p style={{ margin: 0 }}>Política atual: trilha de auditoria por <b>{Math.round(sec.retention.auditDays / 365)} anos</b>, histórico de acessos por <b>{Math.round(sec.retention.accessLogDays / 365)} ano(s)</b>, fiscalizações por <b>{sec.retention.inspectionYears} anos</b>. Dados pessoais de pacientes não são armazenados.</p>
        <div><button className="btn" onClick={async () => setRet(await api.post('/admin/retention/run'))}>Executar rotina de retenção agora</button></div>
        {ret && <div className="alert alert-ok">Removidos: {ret.auditRemoved} registros de auditoria e {ret.accessRemoved} de acessos.</div>}
        <div className="muted small">Sessões ativas agora: {sec.activeSessions}. Em produção a rotina roda agendada no banco (veja database/schema.sql).</div></Card>}
    </>
  );
}
