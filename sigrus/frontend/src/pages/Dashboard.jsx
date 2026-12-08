import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtPct, fmtDateTime, ago, STATUS } from '../api.js';
import { Card, Kpi, Icon, PageHead, Loading, ErrorBox, Pill } from '../components/ui.jsx';
import { Donut, HBars, Columns } from '../components/charts.jsx';
import ProgressMetricCard from '../components/ui/progress-metric-card.jsx';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const shortDate = (iso) => `${iso.slice(8, 10)} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`; // 08 dez 2026

export default function Dashboard() {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <ErrorBox error={err} />;
  if (!d) return <Loading />;
  const k = d.kpis;
  const donut = d.statusBreakdown.map((s) => ({ ...s, color: STATUS[s.key].color }));
  return (
    <>
      <PageHead title="Painel de gestão" sub="Visão consolidada da rede hospitalar municipal"
        actions={<Pill tone={d.sync.mode === 'demo' ? 'gold' : d.sync.status === 'ok' ? 'ok' : 'warn'}>{d.sync.mode === 'demo' ? 'Dados de demonstração' : `GMUS · última sincronização ${ago(d.sync.lastSyncAt)}`}</Pill>} />
      <div className="grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi icon={<Icon name="hospital" />} label="Hospitais" value={k.hospitals} sub="cadastrados" />
        <Kpi icon={<Icon name="building" />} label="Unidades de saúde" value={k.units} sub="hospitais, UPAs e UBS" />
        <Kpi icon={<Icon name="bed" />} label="Leitos disponíveis" value={k.bedsAvailable} sub={`de ${k.bedsTotal} leitos`} />
        <Kpi icon={<Icon name="bed" />} label="Leitos ocupados" value={k.bedsOccupied} tone="gold" />
        <Kpi icon={<Icon name="alert" />} label="Leitos bloqueados" value={k.bedsBlocked} sub={`+ ${k.bedsMaintenance} em manutenção`} />
        <Kpi icon={<Icon name="chart" />} label="Taxa de ocupação" value={fmtPct(k.occupancyRate)} sub="leitos operacionais" tone="dark" />
        <Kpi icon={<Icon name="clipboard" />} label="Fiscalizações" value={k.inspections} sub="finalizadas" />
        <Kpi icon={<Icon name="file" />} label="Relatórios emitidos" value={k.reports} />
        <Kpi icon={<Icon name="alert" />} label="Pendências" value={k.pending} sub={k.pendingLate ? `${k.pendingLate} atrasada(s)` : 'nenhuma atrasada'} tone={k.pendingLate ? 'warn' : ''} />
      </div>

      <div className="grid g-2" style={{ marginBottom: 18 }}>
        <Card title="Situação dos leitos">
          <div className="row" style={{ justifyContent: 'center', gap: 28 }}>
            <Donut data={donut} centerTop={k.bedsTotal} centerBottom="leitos" />
            <div className="stack" style={{ gap: 10 }}>
              {donut.map((s) => <div key={s.key} className="legend"><span><i style={{ background: s.color }} /> {s.label}: <b>{s.value}</b></span></div>)}
            </div>
          </div>
        </Card>
        <Card title="Ocupação por unidade" action={<Link to="/leitos" className="small">ver leitos →</Link>}>
          <HBars rows={d.byUnit.map((u) => ({ label: u.name, value: u.occupancyRate, hint: `${u.ocupado} ocupados · ${u.disponivel} disponíveis · ${u.bloqueado} bloqueados · ${u.manutencao} manutenção` }))} />
          <p className="muted small" style={{ marginBottom: 0 }}>Barra dourada ≥ 85% · vermelha ≥ 95%.</p>
        </Card>
      </div>

      <div className="grid g-21" style={{ marginBottom: 18 }}>
        {/* Ocupação da rede: sempre cinza (accent neutro) — ocupação alta não é “boa” nem “ruim” por si só */}
        <ProgressMetricCard
          title="Ocupação da rede"
          size="sm"
          accent="neutral"
          period="Últimos 30 dias"
          periodOptions={[{ label: 'Últimos 7 dias', points: 7 }, { label: 'Últimos 14 dias', points: 14 }, { label: 'Últimos 30 dias', points: 30 }]}
          data={d.trend.map((t) => ({ value: t.rate, date: shortDate(t.date) }))}
          total={fmtPct(k.occupancyRate)}
          deltaLabel="vs. dia anterior"
          valueFormatter={(n) => fmtPct(n)}
        />
        <Card title="Fiscalizações por semana"><Columns data={d.weeks} /></Card>
      </div>

      <div className="grid g-2">
        <Card title="Pendências de fiscalização">
          {d.pendencias.length === 0 ? <div className="empty">Nenhuma pendência 🎉</div> : (
            <ul className="activity">{d.pendencias.map((p, i) => <li key={i}><span className="dot" style={{ background: p.kind === 'atrasada' ? 'var(--st-ocup)' : 'var(--gold-d)' }} /><div>{p.text}</div></li>)}</ul>
          )}
        </Card>
        <Card title="Histórico de atividades">
          <ul className="activity">{d.activity.map((a, i) => <li key={i}><span className="dot" /><div><div>{a.text}</div><div className="muted small">{a.who} · {fmtDateTime(a.at)}</div></div></li>)}</ul>
        </Card>
      </div>
    </>
  );
}
