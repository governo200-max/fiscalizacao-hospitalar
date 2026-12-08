import React, { useEffect, useRef, useState } from 'react';
import { api, fmtPct } from '../api.js';
import { Card, PageHead, Loading, ErrorBox, Pill } from '../components/ui.jsx';

const SUGGEST = ['Faça um resumo gerencial', 'Quais unidades têm tendência de alta?', 'Compare as últimas duas semanas', 'Quais pendências estão atrasadas?', 'Há inconsistências nos registros?', 'Quantos leitos estão bloqueados?'];

export default function Assistant() {
  const [ov, setOv] = useState(null); const [err, setErr] = useState('');
  const [msgs, setMsgs] = useState([{ role: 'a', title: 'Olá!', text: 'Sou o assistente analítico do SIGRUS. Respondo sobre indicadores, leitos, pendências e inconsistências. Não acesso dados de pacientes, não tomo decisões clínicas e não altero nada no GMUS.' }]);
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false); const end = useRef();
  useEffect(() => { api.get('/ai/overview').then(setOv).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs]);
  const send = async (text) => {
    const t = (text ?? q).trim(); if (!t || busy) return; setQ(''); setBusy(true);
    setMsgs((m) => [...m, { role: 'u', text: t }]);
    try { const r = await api.post('/ai/ask', { question: t }); setMsgs((m) => [...m, { role: 'a', title: r.title, text: r.answer, refused: r.refused }]); }
    catch (e) { setMsgs((m) => [...m, { role: 'a', text: e.message, refused: true }]); } finally { setBusy(false); }
  };
  if (err) return <ErrorBox error={err} />; if (!ov) return <Loading />;
  return (
    <>
      <PageHead title="Assistente de IA" sub={ov.engine} />
      <div className="grid g-2">
        <Card title="Pergunte sobre os indicadores" className="stack">
          <div className="chat" aria-live="polite">
            {msgs.map((m, i) => <div key={i} className={`msg ${m.role} ${m.refused ? 'refused' : ''}`}>{m.title && <h5>{m.title}</h5>}{m.text}</div>)}
            {busy && <div className="msg a"><span className="spin" /> Analisando…</div>}
            <div ref={end} />
          </div>
          <div className="chips">{SUGGEST.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input className="grow" type="text" value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder="Digite sua pergunta…" aria-label="Pergunta" />
            <button className="btn" disabled={busy}>Enviar</button>
          </form>
          <div className="muted small">{ov.guardrails.join(' · ')}</div>
        </Card>
        <div className="stack">
          <Card title="Tendência de ocupação (14 dias)">
            <table className="t"><tbody>{ov.trends.map((t) => (
              <tr key={t.unitId}><td>{t.unit.replace(' (DEMO)', '')}</td><td><Pill tone={t.direction === 'alta' ? 'warn' : t.direction === 'queda' ? 'ok' : 'neutral'}>{t.direction}</Pill></td><td className="right nowrap">{fmtPct(t.now)} → <b>{fmtPct(t.projected7d)}</b></td></tr>))}</tbody></table>
            <p className="muted small" style={{ marginBottom: 0 }}>Atual → projeção linear para 7 dias (indicativa).</p>
          </Card>
          <Card title={`Possíveis inconsistências (${ov.inconsistencies.length})`}>
            <ul className="activity">{ov.inconsistencies.slice(0, 8).map((i, k) => <li key={k}><div><span className={`sev sev-${i.sev}`}>{i.sev.toUpperCase()}</span>{i.unit && <b>{i.unit.replace(' (DEMO)', '')} — </b>}{i.text}</div></li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
