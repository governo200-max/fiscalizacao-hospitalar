import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, STATUS, fmtDateTime, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Card, PageHead, Loading, ErrorBox, Tabs, Pill, StatusBadge, Icon, Empty } from '../components/ui.jsx';

// Reduz a foto antes de enviar (economiza dados e memória no celular).
function shrink(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = url;
  });
}

export default function Inspections() {
  const { can } = useAuth();
  const canRun = can('fiscalizacao:executar');
  const [tab, setTab] = useState(canRun ? 'nova' : 'hist');
  const [active, setActive] = useState(null);
  return (
    <>
      <PageHead title="Fiscalização hospitalar" sub="Conferência de leitos em campo" />
      <div style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={setTab} tabs={[...(canRun ? [['nova', 'Nova fiscalização']] : []), ['hist', 'Histórico'], ['agenda', 'Agenda / pendências']]} />
      </div>
      {tab === 'nova' && <Run active={active} setActive={setActive} />}
      {tab === 'hist' && <History />}
      {tab === 'agenda' && <Agenda />}
    </>
  );
}

/* ---------------- Execução (mobile) ---------------- */
function Run({ active, setActive }) {
  const [units, setUnits] = useState(null); const [types, setTypes] = useState([]); const [err, setErr] = useState('');
  const [unitId, setUnitId] = useState(''); const [type, setType] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([api.get('/units'), api.get('/inspections/types'), api.get('/inspections')]).then(async ([u, t, list]) => {
      setUnits(u.filter((x) => x.hasBeds)); setTypes(t); setType(t[0]);
      const open = list.find((i) => i.status === 'em_andamento');
      if (open && !active) setActive(await api.get(`/inspections/${open.id}`)); // retoma a fiscalização aberta
    }).catch((e) => setErr(e.message));
  }, []); // eslint-disable-line
  if (err) return <ErrorBox error={err} />;
  if (!units) return <Loading />;
  if (active) return <Wizard insp={active} setInsp={setActive} onDone={() => setActive(null)} />;
  const start = async () => {
    setBusy(true); setErr('');
    try { setActive(await api.post('/inspections', { unitId, type })); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="wiz"><Card title="1. Unidade hospitalar" className="stack">
      <ErrorBox error={err} />
      <label className="f">Selecione a unidade<select value={unitId} onChange={(e) => setUnitId(e.target.value)}><option value="">— escolher —</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label className="f">Tipo de fiscalização<select value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
      <p className="muted small" style={{ margin: 0 }}>Data, horário e responsável são registrados automaticamente.</p>
      <button className="btn lg" disabled={!unitId || busy} onClick={start}>Iniciar fiscalização</button>
    </Card></div>
  );
}

function Wizard({ insp, setInsp, onDone }) {
  const [beds, setBeds] = useState(null); const [sectorId, setSectorId] = useState(''); const [room, setRoom] = useState(''); const [err, setErr] = useState('');
  const [finishing, setFinishing] = useState(false); const [notes, setNotes] = useState(''); const [done, setDone] = useState(insp.status === 'finalizada' ? insp : null);
  useEffect(() => { api.get(`/units/beds?unitId=${insp.unitId}`).then(setBeds).catch((e) => setErr(e.message)); }, [insp.unitId]);
  const reload = useCallback(async () => setInsp(await api.get(`/inspections/${insp.id}`)), [insp.id, setInsp]);
  const sectors = useMemo(() => { const m = new Map(); (beds || []).forEach((b) => m.set(b.sectorId, b.sectorName)); return [...m.entries()]; }, [beds]);
  const rooms = useMemo(() => [...new Set((beds || []).filter((b) => b.sectorId === sectorId).map((b) => b.room))], [beds, sectorId]);
  const roomBeds = (beds || []).filter((b) => b.sectorId === sectorId && b.room === room.trim());
  const recOf = (bedId) => insp.records.find((r) => r.bedId === bedId);
  const finish = async () => {
    setErr('');
    try { const r = await api.post(`/inspections/${insp.id}/finalize`, { notes }); setDone(r); } catch (e) { setErr(e.message); }
  };
  if (!beds) return <Loading />;

  if (done) return (
    <div className="wiz"><Card title="Fiscalização finalizada" className="stack">
      <div className="alert alert-ok">{done.code} concluída em {fmtDateTime(done.finishedAt)}.</div>
      <div className="row"><Pill tone="neutral">{done.records.length} leitos conferidos</Pill><Pill tone={done.records.some((r) => r.divergent) ? 'warn' : 'ok'}>{done.records.filter((r) => r.divergent).length} divergências</Pill></div>
      <ErrorBox error={err} />
      <button className="btn lg" onClick={() => api.download(`/inspections/${done.id}/pdf`, `${done.code}.pdf`).catch((e) => setErr(e.message))}><Icon name="dl" /> Baixar relatório em PDF</button>
      <button className="btn line" onClick={onDone}>Nova fiscalização</button>
    </Card></div>
  );

  const total = beds.length; const n = insp.records.length;
  return (
    <div className="wiz stack">
      <Card>
        <div className="row"><div className="grow"><b>{insp.unitName}</b><div className="muted small">{insp.code} · {insp.type} · iniciada {fmtDateTime(insp.startedAt)}</div></div><Pill tone="gold">{n} conferidos</Pill></div>
        <div className="progress" style={{ marginTop: 10 }}><div style={{ width: `${Math.min(100, (n / Math.max(1, total)) * 100)}%` }} /></div>
        <div className="muted small" style={{ marginTop: 6 }}>{n} de {total} leitos da unidade (não é obrigatório conferir todos)</div>
      </Card>
      <ErrorBox error={err} />
      <Card title="2. Setor e quarto" className="stack">
        <div className="chips">{sectors.map(([id, name]) => <button key={id} className={`chip ${sectorId === id ? 'on' : ''}`} onClick={() => { setSectorId(id); setRoom(''); }}>{name}</button>)}</div>
        {sectorId && (<label className="f">Número do quarto
          <input type="text" inputMode="numeric" list="rooms" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="ex.: 101" />
          <datalist id="rooms">{rooms.map((r) => <option key={r} value={r} />)}</datalist></label>)}
        {sectorId && room && roomBeds.length === 0 && <div className="alert alert-info">Quarto não encontrado neste setor. Quartos: {rooms.slice(0, 12).join(', ')}{rooms.length > 12 ? '…' : ''}</div>}
      </Card>
      {roomBeds.map((b) => <BedForm key={b.id + (recOf(b.id)?.at || '')} bed={b} rec={recOf(b.id)} inspId={insp.id} onSaved={reload} />)}

      {n > 0 && (
        <Card title="3. Finalizar" className="stack">
          {!finishing ? <button className="btn gold lg" onClick={() => setFinishing(true)}>Finalizar e gerar relatório</button> : (<>
            <label className="f">Observações gerais (opcional)<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
            <div className="row"><button className="btn lg" onClick={finish}>Confirmar finalização</button><button className="btn line" onClick={() => setFinishing(false)}>Voltar</button></div>
            <p className="muted small" style={{ margin: 0 }}>Depois de finalizada, a fiscalização não pode ser alterada.</p>
          </>)}
        </Card>
      )}
    </div>
  );
}

function BedForm({ bed, rec, inspId, onSaved }) {
  const [found, setFound] = useState(rec?.foundStatus || ''); const [obs, setObs] = useState(rec?.observation || '');
  const [ident, setIdent] = useState(rec?.identificationOk ?? true); const [photos, setPhotos] = useState(rec?.photos || []); const [authz, setAuthz] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [saved, setSaved] = useState(!!rec);
  const diverges = found && found !== bed.status;
  const addPhoto = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    if (photos.length >= 3) return setErr('Máximo de 3 fotos por leito.');
    try { setPhotos([...photos, { dataUrl: await shrink(f), authorized: true }]); setErr(''); } catch (x) { setErr(x.message); }
  };
  const save = async () => {
    setBusy(true); setErr('');
    try { await api.post(`/inspections/${inspId}/records`, { bedId: bed.id, foundStatus: found, observation: obs, identificationOk: ident, photos: photos.map((p) => ({ dataUrl: p.dataUrl, authorized: true })) }); setSaved(true); await onSaved(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`bedcard stack ${saved ? 'done' : ''}`}>
      <div className="row"><b className="grow">{bed.label} · Quarto {bed.room}</b>{saved && <Pill tone="ok">✓ registrado</Pill>}</div>
      <div className="row small muted">Identificação no sistema: <b>{bed.code}</b> · situação no sistema: <StatusBadge status={bed.status} /></div>
      <label className="check"><input type="checkbox" checked={ident} onChange={(e) => setIdent(e.target.checked)} /> Identificação do leito conferida (placa/pulseira do leito confere com o código)</label>
      <div className="bigopts" role="radiogroup" aria-label="Situação encontrada">
        {Object.entries(STATUS).map(([k, s]) => <button key={k} type="button" role="radio" aria-checked={found === k} className={`bigopt ${found === k ? 'on' : ''}`} style={{ '--c': s.color }} onClick={() => { setFound(k); setSaved(false); }}><i />{s.label}</button>)}
      </div>
      {diverges && <div className="diverge">⚠ Diferente do sistema ({STATUS[bed.status].label}). Descreva o que foi encontrado.</div>}
      <label className="f">Observações<textarea value={obs} maxLength={1000} onChange={(e) => { setObs(e.target.value); setSaved(false); }} placeholder="Opcional" /></label>
      <div className="stack" style={{ gap: 8 }}>
        <label className="check"><input type="checkbox" checked={authz} onChange={(e) => setAuthz(e.target.checked)} /> Fotografia autorizada pela unidade (sem pacientes, rostos ou documentos na imagem)</label>
        {authz && <label className="btn line sm" style={{ width: 'fit-content' }}><Icon name="camera" /> Adicionar foto<input type="file" accept="image/*" capture="environment" hidden onChange={addPhoto} /></label>}
        {photos.length > 0 && <div className="photos">{photos.map((p, i) => <div key={i} style={{ position: 'relative' }}><img src={p.dataUrl} alt={`Foto ${i + 1}`} /><button className="btn-ghost" style={{ position: 'absolute', top: -6, right: -6, background: '#fff', borderRadius: 99 }} aria-label="Remover foto" onClick={() => { setPhotos(photos.filter((_, j) => j !== i)); setSaved(false); }}>✕</button></div>)}</div>}
      </div>
      <ErrorBox error={err} />
      <button className="btn" disabled={!found || busy || (diverges && !obs.trim())} onClick={save}>{busy ? 'Salvando…' : saved ? 'Atualizar registro' : 'Registrar leito'}</button>
      {diverges && !obs.trim() && <span className="muted small">Observação obrigatória quando há divergência.</span>}
    </div>
  );
}

/* ---------------- Histórico e agenda ---------------- */
function History() {
  const [list, setList] = useState(null); const [err, setErr] = useState('');
  const { can } = useAuth();
  useEffect(() => { api.get('/inspections').then(setList).catch((e) => setErr(e.message)); }, []);
  if (err) return <ErrorBox error={err} />; if (!list) return <Loading />;
  return (
    <Card pad={false}><div className="table-wrap"><table className="t">
      <thead><tr><th>Código</th><th>Unidade</th><th>Tipo</th><th>Fiscal</th><th>Início</th><th>Leitos</th><th>Diverg.</th><th>Situação</th><th /></tr></thead>
      <tbody>{list.map((i) => (
        <tr key={i.id}><td><b>{i.code}</b></td><td>{i.unitName.replace(' (DEMO)', '')}</td><td>{i.type}</td><td>{i.fiscalName}</td><td className="nowrap">{fmtDateTime(i.startedAt)}</td><td>{i.records}</td>
          <td>{i.divergences ? <Pill tone="warn">{i.divergences}</Pill> : '—'}</td><td><Pill tone={i.status === 'finalizada' ? 'ok' : 'gold'}>{i.status === 'finalizada' ? 'Finalizada' : 'Em andamento'}</Pill></td>
          <td>{i.status === 'finalizada' && can('relatorios:exportar') && <button className="btn sm line" onClick={() => api.download(`/inspections/${i.id}/pdf`, `${i.code}.pdf`)}>PDF</button>}</td></tr>))}
      </tbody></table>{list.length === 0 && <Empty>Nenhuma fiscalização.</Empty>}</div></Card>
  );
}

function Agenda() {
  const [list, setList] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/inspections/agenda').then(setList).catch((e) => setErr(e.message)); }, []);
  if (err) return <ErrorBox error={err} />; if (!list) return <Loading />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Card pad={false}><div className="table-wrap"><table className="t">
      <thead><tr><th>Prazo</th><th>Unidade</th><th>Tipo</th><th>Fiscal</th><th>Situação</th></tr></thead>
      <tbody>{list.map((s) => <tr key={s.id}><td className="nowrap">{fmtDate(s.dueDate)}</td><td>{s.unitName.replace(' (DEMO)', '')}</td><td>{s.type}</td><td>{s.fiscalName}</td><td>{s.dueDate < today ? <Pill tone="bad">Atrasada</Pill> : s.dueDate === today ? <Pill tone="warn">Hoje</Pill> : <Pill>Agendada</Pill>}</td></tr>)}</tbody>
    </table>{list.length === 0 && <Empty>Sem pendências na agenda.</Empty>}</div></Card>
  );
}
