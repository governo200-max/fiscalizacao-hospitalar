import React, { useEffect, useMemo, useState } from 'react';
import { api, STATUS, fmtDateTime, fmtPct, ago } from '../api.js';
import { Card, PageHead, Loading, ErrorBox, Pill, Empty, Icon } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

export default function Beds() {
  const { can } = useAuth();
  const [units, setUnits] = useState(null); const [beds, setBeds] = useState(null); const [err, setErr] = useState('');
  const [unitId, setUnitId] = useState(''); const [sector, setSector] = useState(''); const [status, setStatus] = useState('');
  useEffect(() => { Promise.all([api.get('/units'), api.get('/units/beds')]).then(([u, b]) => { const w = u.filter((x) => x.hasBeds); setUnits(w); setBeds(b); setUnitId(w[0]?.id || ''); }).catch((e) => setErr(e.message)); }, []);
  const unit = units?.find((u) => u.id === unitId);
  const unitBeds = useMemo(() => (beds || []).filter((b) => b.unitId === unitId), [beds, unitId]);
  const shown = unitBeds.filter((b) => (!sector || b.sectorId === sector) && (!status || b.status === status));
  const sectors = useMemo(() => {
    const m = new Map(); shown.forEach((b) => { if (!m.has(b.sectorId)) m.set(b.sectorId, { name: b.sectorName, rooms: new Map() }); const s = m.get(b.sectorId); if (!s.rooms.has(b.room)) s.rooms.set(b.room, []); s.rooms.get(b.room).push(b); });
    return [...m.values()];
  }, [shown]);
  if (err) return <ErrorBox error={err} />;
  if (!units) return <Loading />;
  const c = (s) => unitBeds.filter((b) => b.status === s).length;
  const lastUp = unitBeds.reduce((m, b) => (b.updatedAt > m ? b.updatedAt : m), '');
  const sources = [...new Set(unitBeds.map((b) => b.source))];
  return (
    <>
      <PageHead title="Leitos hospitalares" sub="Mapa visual por hospital, setor e quarto"
        actions={can('relatorios:exportar') && <button className="btn line" onClick={() => api.download(`/reports/export?kind=leitos&format=xlsx${unitId ? `&hospitalId=${unitId}` : ''}`, 'sigrus-leitos.xlsx')}><Icon name="dl" /> Censo em Excel</button>} />
      <Card className="stack" pad>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
          <label className="f">Unidade<select value={unitId} onChange={(e) => { setUnitId(e.target.value); setSector(''); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label className="f">Setor<select value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Todos</option>{unit?.sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        </div>
        <div className="chips" style={{ marginTop: 12 }}>
          <button className={`chip ${status === '' ? 'on' : ''}`} onClick={() => setStatus('')}>Todos ({unitBeds.length})</button>
          {Object.entries(STATUS).map(([k, s]) => <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => setStatus(status === k ? '' : k)}><span style={{ color: s.color }}>●</span> {s.label} ({c(k)})</button>)}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <Pill tone="neutral">Ocupação {fmtPct(unit.counts.occupancyRate)}</Pill>
          <span className="muted small">Origem: <b>{sources.join(', ')}</b> · última atualização: {fmtDateTime(lastUp)} ({ago(lastUp)})</span>
        </div>
      </Card>
      <div className="legend-bar" style={{ margin: '16px 0' }} aria-label="Legenda">
        {Object.entries(STATUS).map(([k, s]) => <span key={k} className="row" style={{ gap: 6 }}><span className="bed" style={{ '--c': s.color, width: 24, height: 24, fontSize: 11, borderRadius: 7 }} data-s={k}>{s.short}</span>{s.label}</span>)}
      </div>
      {sectors.length === 0 && <Empty>Nenhum leito com os filtros atuais.</Empty>}
      {sectors.map((s) => (
        <div className="sector" key={s.name}>
          <h4>{s.name} <Pill>{[...s.rooms.values()].flat().length} leitos</Pill></h4>
          <div className="rooms">
            {[...s.rooms.entries()].map(([room, list]) => (
              <div className="room" key={room}>
                <div className="room-n">QUARTO {room}</div>
                <div className="beds">
                  {list.map((b) => <div key={b.id} className="bed" data-s={b.status} style={{ '--c': STATUS[b.status].color }} title={`${b.code} — ${STATUS[b.status].label}\nOrigem: ${b.source}\nAtualizado: ${fmtDateTime(b.updatedAt)}`} aria-label={`${b.label}: ${STATUS[b.status].label}`}><span>{b.label.replace('Leito ', '')}<small>{STATUS[b.status].short}</small></span></div>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
