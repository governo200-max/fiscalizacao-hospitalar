import { Router } from 'express';
import { store, uid, audit, unitById, userById } from '../store.js';
import { requirePerm, can } from '../security.js';
import { inspectionsWorkbook, bedsWorkbook, STATUS_LABEL } from '../services/excel.js';
import { consolidatedPdf, inspectionPdf } from '../services/pdf.js';

export const reports = Router();
reports.use(requirePerm('relatorios:ver'));

/** Aplica filtros e devolve cópias das fiscalizações já com os registros filtrados. */
function applyFilters(req, f) {
  const own = !can(req.user, 'fiscalizacao:ver-todas');
  const canSee = can(req.user, 'fiscalizacao:ver-todas') || can(req.user, 'fiscalizacao:ver-proprias');
  if (!canSee && req.user.role !== 'consulta') return [];
  let list = store.inspections.filter((i) => i.status === 'finalizada');
  if (own && req.user.role === 'fiscal') list = list.filter((i) => i.fiscalId === req.user.id); // fiscal só vê as próprias
  if (f.hospitalId) list = list.filter((i) => i.unitId === f.hospitalId);
  if (f.unitId) list = list.filter((i) => i.unitId === f.unitId);
  if (f.fiscalId) list = list.filter((i) => i.fiscalId === f.fiscalId);
  if (f.type) list = list.filter((i) => i.type === f.type);
  if (f.from) list = list.filter((i) => i.startedAt.slice(0, 10) >= f.from);
  if (f.to) list = list.filter((i) => i.startedAt.slice(0, 10) <= f.to);
  return list.map((i) => {
    let records = i.records;
    if (f.sector) records = records.filter((r) => r.sectorName === f.sector);
    if (f.bedStatus) records = records.filter((r) => r.foundStatus === f.bedStatus);
    return { ...i, records };
  }).filter((i) => (f.sector || f.bedStatus ? i.records.length : true));
}

const filtersText = (f) => [
  f.hospitalId && `Hospital: ${unitById(f.hospitalId)?.name}`, f.unitId && `Unidade: ${unitById(f.unitId)?.name}`, f.sector && `Setor: ${f.sector}`,
  (f.from || f.to) && `Período: ${f.from || '…'} a ${f.to || '…'}`, f.fiscalId && `Fiscal: ${userById(f.fiscalId)?.name}`,
  f.bedStatus && `Situação do leito: ${STATUS_LABEL[f.bedStatus]}`, f.type && `Tipo: ${f.type}`,
].filter(Boolean).join(' | ');

const cleanFilters = (q) => Object.fromEntries(['hospitalId', 'unitId', 'sector', 'from', 'to', 'fiscalId', 'bedStatus', 'type'].map((k) => [k, q[k] ? String(q[k]).slice(0, 80) : '']).filter(([, v]) => v));

reports.get('/options', (req, res) => {
  const sectors = [...new Set(store.beds.map((b) => b.sectorName))].sort();
  res.json({
    hospitals: store.units.filter((u) => u.kind === 'hospital').map((u) => ({ id: u.id, name: u.name })),
    units: store.units.map((u) => ({ id: u.id, name: u.name, kind: u.kind })),
    sectors,
    fiscais: store.users.filter((u) => u.role === 'fiscal').map((u) => ({ id: u.id, name: u.name })),
    types: ['Rotina de leitos', 'Conferência de censo', 'Extraordinária', 'Pós-manutenção'],
    statuses: Object.entries(STATUS_LABEL).map(([id, name]) => ({ id, name })),
  });
});

reports.get('/inspections', (req, res) => {
  const f = cleanFilters(req.query);
  const list = applyFilters(req, f).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const recs = list.flatMap((i) => i.records); const div = recs.filter((r) => r.divergent);
  const light = req.user.role === 'consulta'; // “consulta”: sem nomes de fiscais nem observações
  res.json({
    filtersText: filtersText(f),
    summary: { inspections: list.length, beds: recs.length, divergences: div.length, divergenceRate: recs.length ? +((div.length / recs.length) * 100).toFixed(1) : 0 },
    items: list.map((i) => ({
      id: i.id, code: i.code, unitName: unitById(i.unitId)?.name, type: i.type, fiscalName: light ? '—' : i.fiscalName, startedAt: i.startedAt,
      records: i.records.length, divergences: i.records.filter((r) => r.divergent).length,
    })),
  });
});

reports.get('/history', (req, res) => {
  const mine = req.user.role === 'administrador' || req.user.role === 'gestor';
  res.json(store.reports.filter((r) => mine || r.byId === req.user.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40)
    .map((r) => ({ id: r.id, title: r.title, kind: r.kind, format: r.format, byName: r.byName, at: r.at })));
});

const EXPORT_LIMIT = 40; // por hora e por usuário (controle de exportação)
reports.get('/export', requirePerm('relatorios:exportar'), async (req, res, next) => {
  try {
    const recent = store.reports.filter((r) => r.byId === req.user.id && Date.now() - new Date(r.at) < 3_600_000).length;
    if (recent >= EXPORT_LIMIT) {
      audit(req, 'relatorio.limite', `Limite de ${EXPORT_LIMIT} exportações/hora atingido`, { level: 'alerta' });
      return res.status(429).json({ error: 'Limite de exportações por hora atingido.' });
    }
    const f = cleanFilters(req.query); const format = req.query.format === 'xlsx' ? 'xlsx' : 'pdf'; const kind = req.query.kind || 'inspecoes';
    const log = (title) => {
      store.reports.push({ id: uid('rp_'), seq: store.reports.length + 1, kind, format, title, byId: req.user.id, byName: req.user.name, at: new Date().toISOString(), filters: f });
      audit(req, 'relatorio.exportar', `${format.toUpperCase()} — ${title}`, { activity: true });
    };
    res.setHeader('Cache-Control', 'no-store');
    if (kind === 'leitos') {
      let beds = store.beds; if (f.hospitalId || f.unitId) beds = beds.filter((b) => b.unitId === (f.hospitalId || f.unitId));
      if (f.bedStatus) beds = beds.filter((b) => b.status === f.bedStatus); if (f.sector) beds = beds.filter((b) => b.sectorName === f.sector);
      log('Censo de leitos');
      const wb = await bedsWorkbook(beds, req.user.name);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="sigrus-leitos.xlsx"');
      return wb.xlsx.write(res).then(() => res.end());
    }
    const list = applyFilters(req, f).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    if (!list.length) return res.status(404).json({ error: 'Nenhum registro para os filtros informados.' });
    if (req.user.role === 'fiscal') list.forEach((i) => { if (i.fiscalId !== req.user.id) throw new Error('escopo'); });
    log(`Fiscalizações (${list.length})`);
    if (format === 'xlsx') {
      const wb = await inspectionsWorkbook(list, { by: req.user.name, filtersText: filtersText(f) });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="sigrus-fiscalizacoes.xlsx"');
      return wb.xlsx.write(res).then(() => res.end());
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="sigrus-relatorio.pdf"');
    (list.length === 1 && !f.sector && !f.bedStatus ? inspectionPdf(list[0], req.user.name) : consolidatedPdf(list, filtersText(f), req.user.name)).pipe(res);
  } catch (e) { next(e); }
});
