import PDFDocument from 'pdfkit';
import { unitById, bedCounts, store } from '../store.js';
import { STATUS_LABEL } from './excel.js';
import { config } from '../config.js';

const GREEN = '#183630', GOLD = '#E5C690', BEIGE = '#E3DAC9', INK = '#1F2A27', MUTE = '#6B746F';
const STATUS_COLOR = { disponivel: '#2F7D5B', ocupado: '#B5483F', bloqueado: '#C9A227', manutencao: '#7B817E' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }) : '—');

function header(doc, title, subtitle) {
  doc.rect(0, 0, doc.page.width, 78).fill(GREEN);
  doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(20).text('SIGRUS', 40, 22);
  doc.fillColor(BEIGE).font('Helvetica').fontSize(8.5).text('Sistema Integrado de Gestão de Relatórios e Unidades de Saúde', 40, 46);
  doc.text('Prefeitura Municipal de Rondonópolis — MT', 40, 58);
  doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(11).text(title, 300, 26, { width: doc.page.width - 340, align: 'right' });
  if (subtitle) doc.fillColor(BEIGE).font('Helvetica').fontSize(9).text(subtitle, 300, 44, { width: doc.page.width - 340, align: 'right' });
  doc.fillColor(INK); doc.y = 96;
}
function footer(doc, by) {
  const r = doc.bufferedPageRange();
  for (let i = 0; i < r.count; i++) {
    doc.switchToPage(i);
    doc.fontSize(7.5).fillColor(MUTE).font('Helvetica')
      .text(`Documento gerado pelo SIGRUS em ${fmt(new Date().toISOString())} por ${by}. ${config.demoMode ? 'Contém dados de DEMONSTRAÇÃO (fictícios). ' : ''}Uso interno — LGPD.`, 40, doc.page.height - 34, { width: doc.page.width - 80, align: 'left', lineBreak: false });
    doc.text(`Página ${i + 1}/${r.count}`, 40, doc.page.height - 34, { width: doc.page.width - 80, align: 'right', lineBreak: false });
  }
}
function section(doc, t) {
  if (doc.y > doc.page.height - 120) doc.addPage();
  doc.moveDown(0.6);
  doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(11).text(t.toUpperCase(), 40, doc.y);
  doc.moveTo(40, doc.y + 2).lineTo(doc.page.width - 40, doc.y + 2).strokeColor(GOLD).lineWidth(1.4).stroke();
  doc.moveDown(0.5).fillColor(INK).font('Helvetica').fontSize(9.5);
}
function kv(doc, k, v) {
  const y = doc.y;
  doc.font('Helvetica-Bold').fillColor(MUTE).fontSize(8.5).text(k, 40, y, { width: 130 });
  doc.font('Helvetica').fillColor(INK).fontSize(9.5).text(String(v ?? '—'), 175, y, { width: doc.page.width - 215 });
  doc.y = Math.max(doc.y, y + 14);
}
function table(doc, cols, rows) {
  const x0 = 40; const widths = cols.map((c) => c.w); const total = widths.reduce((a, b) => a + b, 0);
  const draw = (cells, head) => {
    const h = Math.max(...cells.map((c, i) => doc.heightOfString(String(c.t ?? c), { width: widths[i] - 8 }))) + 8;
    if (doc.y + h > doc.page.height - 60) { doc.addPage(); doc.y = 50; drawHead(); }
    const y = doc.y;
    if (head) doc.rect(x0, y, total, h).fill(GREEN); else if (cells._zebra) doc.rect(x0, y, total, h).fill('#F4F0E6');
    let x = x0;
    cells.forEach((c, i) => {
      const txt = String(c.t ?? c);
      doc.fillColor(head ? GOLD : c.color || INK).font(head || c.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).text(txt, x + 4, y + 4, { width: widths[i] - 8 });
      x += widths[i];
    });
    doc.y = y + h;
  };
  const drawHead = () => draw(cols.map((c) => c.h), true);
  drawHead();
  rows.forEach((r, i) => { r._zebra = i % 2 === 1; draw(r, false); });
}

function signatureBox(doc, inspection) {
  if (doc.y > doc.page.height - 150) doc.addPage();
  section(doc, 'Assinaturas');
  const y = doc.y + 34; const w = (doc.page.width - 100) / 2;
  doc.moveTo(40, y).lineTo(40 + w, y).strokeColor(INK).lineWidth(0.7).stroke();
  doc.moveTo(60 + w, y).lineTo(60 + 2 * w, y).stroke();
  doc.fontSize(8.5).fillColor(MUTE).text(`${inspection.fiscalName} — Fiscal responsável`, 40, y + 4, { width: w, align: 'center' });
  doc.text('Responsável pela unidade (nome, cargo e matrícula)', 60 + w, y + 4, { width: w, align: 'center' });
  doc.y = y + 30;
}

export function inspectionPdf(inspection, by) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `Fiscalização ${inspection.code}`, Author: 'SIGRUS' } });
  const unit = unitById(inspection.unitId);
  header(doc, 'RELATÓRIO DE FISCALIZAÇÃO', inspection.code);

  section(doc, 'Identificação da unidade');
  kv(doc, 'Unidade', unit?.name); kv(doc, 'Tipo de unidade', unit?.kind?.toUpperCase()); kv(doc, 'Código CNES', unit?.cnes);
  kv(doc, 'Tipo de fiscalização', inspection.type); kv(doc, 'Início', fmt(inspection.startedAt)); kv(doc, 'Término', fmt(inspection.finishedAt));
  kv(doc, 'Fiscal responsável', inspection.fiscalName);

  const recs = inspection.records; const div = recs.filter((r) => r.divergent);
  const found = {}; recs.forEach((r) => { found[r.foundStatus] = (found[r.foundStatus] || 0) + 1; });
  section(doc, 'Indicadores');
  kv(doc, 'Leitos conferidos', recs.length);
  kv(doc, 'Divergências com o sistema', `${div.length} (${recs.length ? ((div.length / recs.length) * 100).toFixed(1).replace('.', ',') : '0'}%)`);
  kv(doc, 'Situação encontrada', Object.keys(STATUS_LABEL).map((k) => `${STATUS_LABEL[k]}: ${found[k] || 0}`).join('   '));
  const c = bedCounts(store.beds.filter((b) => b.unitId === inspection.unitId));
  kv(doc, 'Ocupação atual da unidade', `${c.occupancyRate.toFixed(1).replace('.', ',')}% (${c.ocupado} ocupados / ${c.disponivel} disponíveis)`);

  section(doc, 'Informações coletadas');
  table(doc, [
    { h: 'Setor', w: 105 }, { h: 'Quarto', w: 42 }, { h: 'Leito', w: 52 }, { h: 'Sistema', w: 68 }, { h: 'Encontrado', w: 72 }, { h: 'Observação', w: 176 },
  ], recs.map((r) => [r.sectorName, r.room, r.bedLabel, STATUS_LABEL[r.systemStatus], { t: STATUS_LABEL[r.foundStatus] + (r.divergent ? ' *' : ''), color: STATUS_COLOR[r.foundStatus], bold: true }, r.observation || '—']));
  doc.font('Helvetica').fontSize(8).fillColor(MUTE).text('* situação encontrada diferente da registrada no sistema.', 40, doc.y + 4);

  const withPhotos = recs.flatMap((r) => r.photos.filter((p) => p.authorized && p.dataUrl).map((p) => ({ r, p })));
  if (withPhotos.length) {
    section(doc, 'Registro fotográfico (autorizado)');
    let x = 40;
    for (const { r, p } of withPhotos.slice(0, 9)) {
      if (x + 150 > doc.page.width - 30) { x = 40; doc.y += 130; }
      if (doc.y > doc.page.height - 170) { doc.addPage(); x = 40; }
      try { doc.image(Buffer.from(p.dataUrl.split(',')[1], 'base64'), x, doc.y, { fit: [150, 105] }); } catch { /* imagem inválida */ }
      doc.fontSize(7.5).fillColor(MUTE).text(`${r.room}/${r.bedLabel}`, x, doc.y + 108, { width: 150 });
      x += 165;
    }
    doc.y += 130;
  }

  section(doc, 'Observações gerais'); doc.text(inspection.notes || 'Sem observações gerais.', 40, doc.y, { width: doc.page.width - 80 });
  section(doc, 'Histórico de alterações');
  table(doc, [{ h: 'Data/hora', w: 130 }, { h: 'Responsável', w: 150 }, { h: 'Ação', w: 235 }], inspection.history.map((h) => [fmt(h.at), h.by, h.action]));
  signatureBox(doc, inspection);
  footer(doc, by);
  doc.end();
  return doc;
}

export function consolidatedPdf(inspections, filtersText, by) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: 'Relatório consolidado', Author: 'SIGRUS' } });
  header(doc, 'RELATÓRIO CONSOLIDADO', `${inspections.length} fiscalização(ões)`);
  section(doc, 'Filtros aplicados'); doc.text(filtersText || 'Nenhum (todos os registros)', 40, doc.y, { width: doc.page.width - 80 });
  const recs = inspections.flatMap((i) => i.records); const div = recs.filter((r) => r.divergent);
  section(doc, 'Indicadores');
  kv(doc, 'Fiscalizações', inspections.length); kv(doc, 'Leitos conferidos', recs.length);
  kv(doc, 'Divergências', `${div.length} (${recs.length ? ((div.length / recs.length) * 100).toFixed(1).replace('.', ',') : '0'}%)`);
  section(doc, 'Fiscalizações');
  table(doc, [{ h: 'Código', w: 78 }, { h: 'Unidade', w: 150 }, { h: 'Tipo', w: 92 }, { h: 'Fiscal', w: 80 }, { h: 'Data', w: 55 }, { h: 'Div.', w: 30 }],
    inspections.map((i) => [i.code, unitById(i.unitId)?.name, i.type, i.fiscalName, new Date(i.startedAt).toLocaleDateString('pt-BR'), `${i.records.filter((r) => r.divergent).length}/${i.records.length}`]));
  section(doc, 'Responsável pela emissão');
  doc.text(by, 40, doc.y);
  const y = doc.y + 38; doc.moveTo(40, y).lineTo(300, y).strokeColor(INK).stroke(); doc.fontSize(8.5).fillColor(MUTE).text('Assinatura', 40, y + 4);
  footer(doc, by); doc.end(); return doc;
}
