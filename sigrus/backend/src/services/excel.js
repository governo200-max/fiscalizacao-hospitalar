import ExcelJS from 'exceljs';
import { unitById } from '../store.js';
import { config } from '../config.js';

const GREEN = 'FF183630', GOLD = 'FFE5C690', BEIGE = 'FFE3DAC9';
export const STATUS_LABEL = { disponivel: 'Disponível', ocupado: 'Ocupado', bloqueado: 'Bloqueado', manutencao: 'Em manutenção' };
// Planilhas interpretam =,+,-,@ no início como FÓRMULA: texto vindo de usuários é neutralizado com apóstrofo.
export const safe = (v) => (typeof v === 'string' && /^[\s]*[=+\-@\t\r]/.test(v) ? "'" + v : v);
const safeRow = (o) => (Array.isArray(o) ? o.map(safe) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, safe(v)])));
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }) : '');

export async function inspectionsWorkbook(inspections, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIGRUS'; wb.created = new Date();

  const ws = wb.addWorksheet('Resumo');
  ws.columns = [{ width: 34 }, { width: 22 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
  ws.mergeCells('A1:F1'); ws.getCell('A1').value = 'SIGRUS — Relatório de Fiscalizações';
  ws.getCell('A1').font = { size: 16, bold: true, color: { argb: GOLD } };
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  ws.getRow(1).height = 28;
  ws.getCell('A2').value = `Emitido por ${meta.by} em ${fmt(new Date().toISOString())}`;
  ws.getCell('A3').value = safe('Filtros: ' + (meta.filtersText || 'nenhum'));
  ws.getCell('A4').value = config.demoMode ? 'Dados de DEMONSTRAÇÃO (fictícios).' : 'Uso interno — LGPD.';
  ws.getRow(6).values = ['Unidade', 'Fiscal', 'Fiscalizações', 'Leitos conferidos', 'Divergências', '% divergência'];
  ws.getRow(6).eachCell((c) => { c.font = { bold: true, color: { argb: GREEN } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GOLD } }; });
  const groups = new Map();
  for (const i of inspections) {
    const k = i.unitId + '|' + i.fiscalName;
    const g = groups.get(k) || { unit: unitById(i.unitId)?.name, fiscal: i.fiscalName, n: 0, recs: 0, div: 0 };
    g.n++; g.recs += i.records.length; g.div += i.records.filter((r) => r.divergent).length; groups.set(k, g);
  }
  let r = 7;
  for (const g of groups.values()) {
    ws.getRow(r++).values = safeRow([g.unit, g.fiscal, g.n, g.recs, g.div, g.recs ? g.div / g.recs : 0]);
    ws.getCell(`F${r - 1}`).numFmt = '0.0%';
  }

  const d = wb.addWorksheet('Leitos conferidos');
  d.columns = [
    { header: 'Código', key: 'code', width: 14 }, { header: 'Unidade', key: 'unit', width: 36 }, { header: 'Tipo', key: 'type', width: 22 },
    { header: 'Setor', key: 'sector', width: 24 }, { header: 'Quarto', key: 'room', width: 9 }, { header: 'Leito', key: 'bed', width: 11 },
    { header: 'Situação no sistema', key: 'sys', width: 18 }, { header: 'Situação encontrada', key: 'found', width: 18 }, { header: 'Divergente', key: 'div', width: 11 },
    { header: 'Observação', key: 'obs', width: 50 }, { header: 'Fiscal', key: 'fiscal', width: 22 }, { header: 'Data/hora', key: 'at', width: 20 },
  ];
  d.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: GOLD } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }; });
  for (const i of inspections) for (const rec of i.records) {
    const row = d.addRow(safeRow({
      code: i.code, unit: unitById(i.unitId)?.name, type: i.type, sector: rec.sectorName, room: rec.room, bed: rec.bedLabel,
      sys: STATUS_LABEL[rec.systemStatus], found: STATUS_LABEL[rec.foundStatus], div: rec.divergent ? 'Sim' : 'Não',
      obs: rec.observation, fiscal: i.fiscalName, at: fmt(rec.at),
    }));
    if (rec.divergent) row.getCell('div').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BEIGE } };
  }
  d.views = [{ state: 'frozen', ySplit: 1 }]; d.autoFilter = { from: 'A1', to: 'L1' };
  return wb;
}

export async function bedsWorkbook(beds, by) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'SIGRUS';
  const ws = wb.addWorksheet('Leitos');
  ws.columns = [
    { header: 'Código', key: 'code', width: 14 }, { header: 'Unidade', key: 'unit', width: 38 }, { header: 'Setor', key: 'sector', width: 26 },
    { header: 'Quarto', key: 'room', width: 9 }, { header: 'Leito', key: 'bed', width: 11 }, { header: 'Situação', key: 'st', width: 16 },
    { header: 'Origem', key: 'src', width: 24 }, { header: 'Última atualização', key: 'up', width: 20 },
  ];
  ws.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: GOLD } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }; });
  beds.forEach((b) => ws.addRow(safeRow({ code: b.code, unit: unitById(b.unitId)?.name, sector: b.sectorName, room: b.room, bed: b.label, st: STATUS_LABEL[b.status], src: b.source, up: fmt(b.updatedAt) })));
  ws.addRow([]); ws.addRow([`Emitido por ${by} em ${fmt(new Date().toISOString())}${config.demoMode ? ' — dados de demonstração' : ''}`]);
  return wb;
}
