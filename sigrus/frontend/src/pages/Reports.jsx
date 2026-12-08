import React, { useEffect, useState } from 'react';
import { api, fmtDateTime, fmtPct } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Card, Kpi, PageHead, Loading, ErrorBox, Icon, Empty, Pill } from '../components/ui.jsx';

const EMPTY = { hospitalId: '', unitId: '', sector: '', from: '', to: '', fiscalId: '', bedStatus: '', type: '' };

export default function Reports() {
  const { can, user } = useAuth();
  const [opts, setOpts] = useState(null); const [f, setF] = useState(EMPTY); const [res, setRes] = useState(null);
  const [hist, setHist] = useState([]); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const qs = () => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const search = async () => { setErr(''); try { setRes(await api.get(`/reports/inspections?${qs()}`)); } catch (e) { setErr(e.message); } };
  const loadHist = () => api.get('/reports/history').then(setHist).catch(() => {});
  useEffect(() => { api.get('/reports/options').then(setOpts).catch((e) => setErr(e.message)); search(); loadHist(); }, []); // eslint-disable-line
  const exp = async (format, kind = 'inspecoes') => {
    setBusy(format + kind); setErr('');
    try { await api.download(`/reports/export?${qs()}&format=${format}&kind=${kind}`, kind === 'leitos' ? 'sigrus-leitos.xlsx' : `sigrus-fiscalizacoes.${format}`); loadHist(); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  if (!opts) return err ? <ErrorBox error={err} /> : <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const canExp = can('relatorios:exportar');
  return (
    <>
      <PageHead title="Central de relatórios" sub="Filtre, confira e exporte em PDF ou Excel" />
      <Card title="Filtros" className="stack">
        <div className="form-grid">
          <label className="f">Hospital<select value={f.hospitalId} onChange={set('hospitalId')}><option value="">Todos</option>{opts.hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
          <label className="f">Unidade de saúde<select value={f.unitId} onChange={set('unitId')}><option value="">Todas</option>{opts.units.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
          <label className="f">Setor<select value={f.sector} onChange={set('sector')}><option value="">Todos</option>{opts.sectors.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="f">De<input type="date" value={f.from} onChange={set('from')} /></label>
          <label className="f">Até<input type="date" value={f.to} onChange={set('to')} /></label>
          {user.role !== 'fiscal' && <label className="f">Fiscal responsável<select value={f.fiscalId} onChange={set('fiscalId')}><option value="">Todos</option>{opts.fiscais.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>}
          <label className="f">Situação dos leitos<select value={f.bedStatus} onChange={set('bedStatus')}><option value="">Todas</option>{opts.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="f">Tipo de fiscalização<select value={f.type} onChange={set('type')}><option value="">Todos</option>{opts.types.map((s) => <option key={s}>{s}</option>)}</select></label>
        </div>
        <div className="row">
          <button className="btn" onClick={search}>Aplicar filtros</button>
          <button className="btn line" onClick={() => { setF(EMPTY); setTimeout(() => api.get('/reports/inspections').then(setRes), 0); }}>Limpar</button>
          <span className="grow" />
          {canExp ? (<>
            <button className="btn gold" disabled={!!busy} onClick={() => exp('pdf')}><Icon name="dl" /> PDF</button>
            <button className="btn gold" disabled={!!busy} onClick={() => exp('xlsx')}><Icon name="dl" /> Excel</button>
            <button className="btn line" disabled={!!busy} onClick={() => exp('xlsx', 'leitos')}><Icon name="bed" /> Censo de leitos (Excel)</button>
          </>) : <Pill tone="warn">Exportação não autorizada para seu perfil</Pill>}
        </div>
        <ErrorBox error={err} />
      </Card>

      {res && (<>
        <div className="grid g-kpi" style={{ margin: '18px 0' }}>
          <Kpi icon={<Icon name="clipboard" />} label="Fiscalizações" value={res.summary.inspections} />
          <Kpi icon={<Icon name="bed" />} label="Leitos conferidos" value={res.summary.beds} />
          <Kpi icon={<Icon name="alert" />} label="Divergências" value={res.summary.divergences} tone="gold" />
          <Kpi icon={<Icon name="chart" />} label="Taxa de divergência" value={fmtPct(res.summary.divergenceRate)} tone="dark" />
        </div>
        <Card title="Fiscalizações encontradas" pad={false}>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Código</th><th>Unidade</th><th>Tipo</th><th>Fiscal</th><th>Data</th><th>Leitos</th><th>Diverg.</th><th /></tr></thead>
            <tbody>{res.items.map((i) => (
              <tr key={i.id}><td><b>{i.code}</b></td><td>{i.unitName.replace(' (DEMO)', '')}</td><td>{i.type}</td><td>{i.fiscalName}</td><td className="nowrap">{fmtDateTime(i.startedAt)}</td><td>{i.records}</td><td>{i.divergences || '—'}</td>
                <td>{canExp && <button className="btn sm line" onClick={() => api.download(`/inspections/${i.id}/pdf`, `${i.code}.pdf`).then(loadHist).catch((e) => setErr(e.message))}>PDF</button>}</td></tr>))}</tbody>
          </table>{res.items.length === 0 && <Empty>Nenhum registro para os filtros.</Empty>}</div>
        </Card>
      </>)}

      <Card title="Relatórios emitidos recentemente" className="" pad={false}>
        <div className="table-wrap" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Relatório</th><th>Formato</th><th>Emitido por</th><th>Quando</th></tr></thead>
          <tbody>{hist.map((h) => <tr key={h.id}><td>{h.title}</td><td><Pill>{h.format.toUpperCase()}</Pill></td><td>{h.byName}</td><td>{fmtDateTime(h.at)}</td></tr>)}</tbody></table>
          {hist.length === 0 && <Empty>Nada emitido ainda.</Empty>}</div>
      </Card>
    </>
  );
}
