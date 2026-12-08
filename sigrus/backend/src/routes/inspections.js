import { Router } from 'express';
import { store, uid, audit, unitById, userById } from '../store.js';
import { requirePerm, can } from '../security.js';
import { inspectionPdf } from '../services/pdf.js';

export const inspections = Router();
const TYPES = ['Rotina de leitos', 'Conferência de censo', 'Extraordinária', 'Pós-manutenção'];
const STATUSES = ['disponivel', 'ocupado', 'bloqueado', 'manutencao'];
const MAX_PHOTO = 1_800_000; // ~1,3 MB binário

// Confere o CONTEÚDO (bytes mágicos), não só o texto do cabeçalho data: — impede HTML/script/executável disfarçado de imagem.
function validImage(d) {
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof d === 'string' ? d : '');
  if (!m || d.length > MAX_PHOTO) return false;
  const b = Buffer.from(m[2], 'base64');
  if (b.length < 16) return false;
  return m[1] === 'png' ? b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) : (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff);
}
const scope = (req, i) => can(req.user, 'fiscalizacao:ver-todas') || i.fiscalId === req.user.id;
const brief = (i) => ({
  id: i.id, code: i.code, unitId: i.unitId, unitName: unitById(i.unitId)?.name, type: i.type, status: i.status, fiscalName: i.fiscalName,
  startedAt: i.startedAt, finishedAt: i.finishedAt, records: i.records.length, divergences: i.records.filter((r) => r.divergent).length,
});
const find = (req, res) => {
  const i = store.inspections.find((x) => x.id === req.params.id);
  if (!i || !scope(req, i)) { res.status(404).json({ error: 'Fiscalização não encontrada.' }); return null; }
  return i;
};

inspections.get('/types', (req, res) => res.json(TYPES));

inspections.get('/', (req, res) => {
  if (!can(req.user, 'fiscalizacao:ver-todas') && !can(req.user, 'fiscalizacao:ver-proprias'))
    return res.status(403).json({ error: 'Seu perfil não acessa fiscalizações.' });
  const list = store.inspections.filter((i) => scope(req, i)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  res.json(list.map(brief));
});

inspections.get('/agenda', (req, res) => {
  if (!can(req.user, 'fiscalizacao:ver-todas') && !can(req.user, 'fiscalizacao:ver-proprias')) return res.status(403).json({ error: 'Sem permissão.' });
  const own = !can(req.user, 'fiscalizacao:ver-todas');
  res.json(store.schedule.filter((s) => !s.done && (!own || s.fiscalId === req.user.id)).map((s) => ({
    ...s, unitName: unitById(s.unitId)?.name, fiscalName: userById(s.fiscalId)?.name,
  })).sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
});

inspections.post('/', requirePerm('fiscalizacao:executar'), (req, res) => {
  const { unitId, type } = req.body || {};
  const unit = unitById(unitId);
  if (!unit?.hasBeds) return res.status(400).json({ error: 'Selecione uma unidade com leitos.' });
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Tipo de fiscalização inválido.' });
  const open = store.inspections.find((i) => i.status === 'em_andamento' && i.fiscalId === req.user.id && i.unitId === unitId);
  if (open) return res.json(open); // retoma a que já estava aberta
  const now = new Date().toISOString();
  const i = {
    id: uid('i_'), code: `FIS-${now.slice(0, 4)}-${String(++store.seq.inspection).padStart(4, '0')}`, unitId, type,
    fiscalId: req.user.id, fiscalName: req.user.name, status: 'em_andamento', startedAt: now, finishedAt: null, records: [], notes: '',
    signature: { required: true, signedBy: null, signedAt: null }, history: [{ at: now, by: req.user.name, action: 'Fiscalização iniciada' }],
  };
  store.inspections.push(i);
  audit(req, 'fiscalizacao.inicio', `${i.code} — ${unit.name}`, { activity: true });
  res.status(201).json(i);
});

inspections.get('/:id', (req, res) => {
  const i = find(req, res); if (!i) return;
  res.json({ ...i, unitName: unitById(i.unitId)?.name });
});

// Registra (ou corrige) a conferência de um leito
inspections.post('/:id/records', requirePerm('fiscalizacao:executar'), (req, res) => {
  const i = find(req, res); if (!i) return;
  if (i.status !== 'em_andamento') return res.status(409).json({ error: 'Fiscalização já finalizada: não pode ser alterada.' });
  const { bedId, foundStatus, observation = '', photos = [], identificationOk = true } = req.body || {};
  const bed = store.beds.find((b) => b.id === bedId && b.unitId === i.unitId);
  if (!bed) return res.status(400).json({ error: 'Leito não pertence à unidade da fiscalização.' });
  if (!STATUSES.includes(foundStatus)) return res.status(400).json({ error: 'Situação encontrada inválida.' });
  if (String(observation).length > 1000) return res.status(400).json({ error: 'Observação muito longa (máx. 1000).' });
  if (!Array.isArray(photos) || photos.length > 3) return res.status(400).json({ error: 'Máximo de 3 fotografias por leito.' });
  const ph = [];
  for (const p of photos) {
    if (!p.authorized) return res.status(400).json({ error: 'Fotografia exige confirmação de autorização.' });
    if (!validImage(p.dataUrl)) return res.status(400).json({ error: 'Foto inválida (somente JPEG/PNG reais, até 1,3 MB).' });
    ph.push({ dataUrl: p.dataUrl, authorized: true, at: new Date().toISOString() });
  }
  const rec = {
    id: uid('r_'), bedId: bed.id, bedCode: bed.code, sectorId: bed.sectorId, sectorName: bed.sectorName, room: bed.room, bedLabel: bed.label,
    systemStatus: bed.status, foundStatus, divergent: foundStatus !== bed.status, identificationOk: !!identificationOk,
    observation: String(observation).trim(), photos: ph, at: new Date().toISOString(),
  };
  const idx = i.records.findIndex((r) => r.bedId === bed.id);
  if (idx >= 0) { i.records[idx] = rec; i.history.push({ at: rec.at, by: req.user.name, action: `Registro corrigido: ${bed.code}` }); }
  else { i.records.push(rec); i.history.push({ at: rec.at, by: req.user.name, action: `Leito conferido: ${bed.code} (${foundStatus})` }); }
  res.json(rec);
});

inspections.post('/:id/finalize', requirePerm('fiscalizacao:executar'), (req, res) => {
  const i = find(req, res); if (!i) return;
  if (i.status !== 'em_andamento') return res.status(409).json({ error: 'Fiscalização já finalizada.' });
  if (!i.records.length) return res.status(400).json({ error: 'Registre ao menos um leito antes de finalizar.' });
  i.notes = String(req.body?.notes || '').slice(0, 2000);
  i.status = 'finalizada'; i.finishedAt = new Date().toISOString();
  i.history.push({ at: i.finishedAt, by: req.user.name, action: 'Fiscalização finalizada' });
  const s = store.schedule.filter((x) => !x.done && x.unitId === i.unitId).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  if (s) s.done = true;
  audit(req, 'fiscalizacao.fim', `${i.code} — ${i.records.length} leitos, ${i.records.filter((r) => r.divergent).length} divergências`, { activity: true });
  res.json({ ...i, unitName: unitById(i.unitId)?.name });
});

inspections.get('/:id/pdf', requirePerm('relatorios:exportar'), (req, res) => {
  const i = find(req, res); if (!i) return;
  if (i.status !== 'finalizada') return res.status(409).json({ error: 'Finalize a fiscalização para gerar o relatório.' });
  store.reports.push({ id: uid('rp_'), seq: store.reports.length + 1, kind: 'fiscalizacao', format: 'pdf', title: `Relatório ${i.code}`, byId: req.user.id, byName: req.user.name, at: new Date().toISOString(), filters: { inspectionId: i.id } });
  audit(req, 'relatorio.exportar', `PDF ${i.code}`, { activity: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${i.code}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  inspectionPdf(i, req.user.name).pipe(res);
});
