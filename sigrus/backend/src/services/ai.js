// Assistente analítico do SIGRUS.
// Motor LOCAL baseado em regras e estatística simples sobre indicadores agregados.
// Nenhum dado sai do servidor. Para plugar um modelo de linguagem externo autorizado,
// implemente `ExternalLLMProvider` abaixo (hoje desativado) e envie apenas os indicadores agregados.
import { store, bedCounts, unitById } from '../store.js';

const DAY = 86_400_000;
const pct = (n) => `${n.toFixed(1).replace('.', ',')}%`;
const hospitals = () => store.units.filter((u) => u.hasBeds);
const days = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / DAY);

export const GUARDRAILS = [
  'Não toma decisões clínicas nem orienta conduta assistencial.',
  'Não altera nem grava informações no GMUS.',
  'Não acessa dados de pacientes (só indicadores agregados e registros de leitos).',
];

const BLOCKED = /(paciente|prontu[aá]rio|diagn[oó]stic|\bcpf\b|\bcns\b|\bcid\b|prescri|medica[cç][aã]o|tratamento|conduta|alta m[eé]dica|internar|transferir paciente)/i;
const WRITE = /(alter(ar|e)|modific(ar|a)|apag(ar|ue)|exclu(ir|a)|delet|edit(ar|e)|atualiz(ar|e) (no )?gmus|grav(ar|e) no gmus|liber(ar|e) o leito|bloquei(e|ar) o leito)/i;

/* ---------- Análises ---------- */
export function inconsistencies() {
  const out = [];
  const gm = store.beds;
  for (const b of gm) {
    const u = unitById(b.unitId)?.name;
    if (b.status === 'ocupado' && days(b.updatedAt) >= 7)
      out.push({ sev: 'media', unit: u, text: `${b.code}: marcado como ocupado sem atualização há ${days(b.updatedAt)} dias — possível dado defasado.` });
    if (b.status === 'manutencao' && days(b.statusSince) >= 30)
      out.push({ sev: 'media', unit: u, text: `${b.code}: em manutenção há ${days(b.statusSince)} dias — verificar prazo ou liberação.` });
    if (b.status === 'bloqueado' && days(b.statusSince) >= 14)
      out.push({ sev: 'media', unit: u, text: `${b.code}: bloqueado há ${days(b.statusSince)} dias — confirmar justificativa do bloqueio.` });
  }
  // divergências em fiscalizações recentes
  const since = Date.now() - 30 * DAY;
  for (const h of hospitals()) {
    const recs = store.inspections.filter((i) => i.unitId === h.id && i.status === 'finalizada' && new Date(i.finishedAt) >= since).flatMap((i) => i.records);
    const div = recs.filter((r) => r.divergent);
    if (recs.length >= 5 && div.length / recs.length >= 0.25)
      out.push({ sev: 'alta', unit: h.name, text: `${div.length} de ${recs.length} leitos conferidos (${pct((div.length / recs.length) * 100)}) divergem do sistema nos últimos 30 dias.` });
  }
  const cfg = store.integration;
  if (cfg.mode === 'demo') out.push({ sev: 'info', unit: null, text: 'Os dados exibidos vêm do modo demonstração; não refletem o GMUS real.' });
  else if (!cfg.lastSyncAt || Date.now() - new Date(cfg.lastSyncAt) > DAY)
    out.push({ sev: 'alta', unit: null, text: 'A última sincronização com o GMUS tem mais de 24 horas (ou nunca ocorreu).' });
  return out.sort((a, b) => ({ alta: 0, media: 1, info: 2 }[a.sev] - { alta: 0, media: 1, info: 2 }[b.sev]));
}

function seriesFor(unitId, n) {
  return store.occupancyHistory.filter((h) => h.unitId === unitId).slice(-n)
    .map((h) => ({ date: h.date, rate: (h.occupied / Math.max(1, h.occupied + h.available)) * 100 }));
}
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

export function trends() {
  return hospitals().map((h) => {
    const s = seriesFor(h.id, 14);
    const n = s.length; const xs = s.map((_, i) => i); const ys = s.map((p) => p.rate);
    const mx = avg(xs); const my = avg(ys);
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / (xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1);
    const now = ys[n - 1];
    const proj = Math.min(100, Math.max(0, now + slope * 7));
    const dir = slope > 0.3 ? 'alta' : slope < -0.3 ? 'queda' : 'estável';
    return { unit: h.name, unitId: h.id, now, slope, projected7d: proj, direction: dir };
  });
}

export function comparePeriods() {
  return hospitals().map((h) => {
    const all = seriesFor(h.id, 14);
    const prev = avg(all.slice(0, 7).map((p) => p.rate)); const cur = avg(all.slice(7).map((p) => p.rate));
    return { unit: h.name, previous: prev, current: cur, delta: cur - prev };
  });
}

export function pendencias() {
  const today = new Date().toISOString().slice(0, 10);
  const items = [];
  for (const s of store.schedule.filter((x) => !x.done)) {
    const u = unitById(s.unitId)?.name; const late = s.dueDate < today;
    items.push({ kind: late ? 'atrasada' : 'agendada', unit: u, due: s.dueDate, text: `${s.type} em ${u} — prazo ${s.dueDate.split('-').reverse().join('/')}${late ? ' (ATRASADA)' : ''}` });
  }
  for (const i of store.inspections.filter((x) => x.status === 'em_andamento'))
    items.push({ kind: 'andamento', unit: unitById(i.unitId)?.name, text: `${i.code} em andamento (${i.fiscalName}) — ainda não finalizada` });
  return items.sort((a, b) => (a.kind === 'atrasada' ? -1 : 1) - (b.kind === 'atrasada' ? -1 : 1));
}

export function managerialSummary() {
  const rows = hospitals().map((h) => ({ h, c: bedCounts(store.beds.filter((b) => b.unitId === h.id)) }));
  const tot = bedCounts(store.beds);
  const top = [...rows].sort((a, b) => b.c.occupancyRate - a.c.occupancyRate)[0];
  const low = [...rows].sort((a, b) => a.c.occupancyRate - b.c.occupancyRate)[0];
  const crit = rows.filter((r) => r.c.occupancyRate >= 90);
  const tr = trends().filter((t) => t.direction === 'alta');
  const inc = inconsistencies().filter((i) => i.sev !== 'info');
  const pend = pendencias().filter((p) => p.kind === 'atrasada');
  const month = store.inspections.filter((i) => Date.now() - new Date(i.startedAt) < 30 * DAY);
  const lines = [
    `Rede monitorada: ${rows.length} unidades com leitos, ${tot.total} leitos — ${tot.ocupado} ocupados, ${tot.disponivel} disponíveis, ${tot.bloqueado} bloqueados e ${tot.manutencao} em manutenção.`,
    `Taxa de ocupação operacional da rede: ${pct(tot.occupancyRate)}. Maior: ${top.h.name} (${pct(top.c.occupancyRate)}). Menor: ${low.h.name} (${pct(low.c.occupancyRate)}).`,
    crit.length ? `Atenção: ${crit.map((r) => `${r.h.name} (${pct(r.c.occupancyRate)})`).join('; ')} com ocupação igual ou acima de 90%.` : 'Nenhuma unidade com ocupação igual ou acima de 90%.',
    tr.length ? `Tendência de alta nos últimos 14 dias: ${tr.map((t) => `${t.unit} (+${t.slope.toFixed(2).replace('.', ',')} p.p./dia; projeção em 7 dias ${pct(t.projected7d)})`).join('; ')}.` : 'Sem tendência de alta relevante nos últimos 14 dias.',
    `Fiscalizações nos últimos 30 dias: ${month.length}. Pendências atrasadas: ${pend.length}.`,
    `Pontos de atenção nos registros: ${inc.length} (${inc.filter((i) => i.sev === 'alta').length} de severidade alta).`,
  ];
  return lines;
}

/* ---------- Conversa ---------- */
const fmtList = (items) => items.map((x) => `• ${x}`).join('\n');

export function ask(question) {
  const q = String(question || '').trim();
  if (!q) return { answer: 'Digite uma pergunta sobre indicadores, leitos ou relatórios.', topic: 'vazio' };
  if (BLOCKED.test(q))
    return { topic: 'bloqueado', refused: true, answer: 'Não posso responder sobre pacientes, diagnósticos ou condutas clínicas. O SIGRUS trabalha apenas com indicadores administrativos e registros de leitos. Posso ajudar com ocupação, pendências, inconsistências ou resumos gerenciais.' };
  if (WRITE.test(q))
    return { topic: 'bloqueado', refused: true, answer: 'Não posso alterar informações — nem no SIGRUS nem no GMUS. O assistente é somente leitura. Ajustes devem ser feitos pelos responsáveis no sistema de origem.' };

  const t = q.toLowerCase();
  const unit = hospitals().find((h) => t.includes(h.code.toLowerCase()) || t.split(/\W+/).some((w) => w.length > 3 && h.name.toLowerCase().split(/\W+/).includes(w) && !['hospital', 'municipal', 'demo', 'regional', 'pronto', 'socorro'].includes(w)));

  if (/resum|panorama|vis[aã]o geral|situa[cç][aã]o/.test(t)) return { topic: 'resumo', title: 'Resumo gerencial', answer: fmtList(managerialSummary()) };
  if (/inconsist|erro|diverg|anomal|defasad/.test(t)) {
    const l = inconsistencies().filter((i) => !unit || i.unit === unit.name);
    return { topic: 'inconsistencias', title: 'Possíveis inconsistências', answer: l.length ? fmtList(l.slice(0, 12).map((i) => `[${i.sev.toUpperCase()}] ${i.unit ? i.unit + ' — ' : ''}${i.text}`)) + (l.length > 12 ? `\n… e mais ${l.length - 12}.` : '') : 'Nenhuma inconsistência identificada.' };
  }
  if (/compar|per[ií]odo|semana|anterior/.test(t)) {
    const c = comparePeriods().filter((r) => !unit || r.unit === unit.name);
    return { topic: 'comparacao', title: 'Últimos 7 dias × 7 dias anteriores (ocupação média)', answer: fmtList(c.map((r) => `${r.unit}: ${pct(r.previous)} → ${pct(r.current)} (${r.delta >= 0 ? '+' : ''}${r.delta.toFixed(1).replace('.', ',')} p.p.)`)) };
  }
  if (/tend[eê]ncia|proje[cç]|previs|crescen|subind/.test(t)) {
    const r = trends().filter((x) => !unit || x.unit === unit.name);
    return { topic: 'tendencias', title: 'Tendência de ocupação (14 dias)', answer: fmtList(r.map((x) => `${x.unit}: ${x.direction} (${x.slope >= 0 ? '+' : ''}${x.slope.toFixed(2).replace('.', ',')} p.p./dia). Atual ${pct(x.now)}; projeção em 7 dias ${pct(x.projected7d)}.`)) + '\n\nProjeção linear simples, apenas indicativa.' };
  }
  if (/pend[eê]ncia|atrasad|agenda|fiscaliza[cç][aã]o.*(falta|pendente)/.test(t)) {
    const p = pendencias();
    return { topic: 'pendencias', title: 'Pendências administrativas', answer: p.length ? fmtList(p.map((x) => x.text)) : 'Sem pendências.' };
  }
  if (/bloquead|manuten[cç]/.test(t)) {
    const rows = hospitals().filter((h) => !unit || h.id === unit.id).map((h) => ({ h, c: bedCounts(store.beds.filter((b) => b.unitId === h.id)) }));
    return { topic: 'bloqueios', title: 'Leitos bloqueados e em manutenção', answer: fmtList(rows.map((r) => `${r.h.name}: ${r.c.bloqueado} bloqueados, ${r.c.manutencao} em manutenção`)) };
  }
  if (/ocupa[cç]|leitos|dispon[ií]ve|vag/.test(t)) {
    const rows = hospitals().filter((h) => !unit || h.id === unit.id).map((h) => ({ h, c: bedCounts(store.beds.filter((b) => b.unitId === h.id)) }));
    return { topic: 'ocupacao', title: 'Ocupação atual', answer: fmtList(rows.map((r) => `${r.h.name}: ${pct(r.c.occupancyRate)} — ${r.c.ocupado} ocupados, ${r.c.disponivel} disponíveis (de ${r.c.total} leitos)`)) + '\n\nTaxa = ocupados ÷ (ocupados + disponíveis); bloqueados e em manutenção ficam fora do cálculo.' };
  }
  if (/fiscaliza/.test(t)) {
    const fin = store.inspections.filter((i) => i.status === 'finalizada' && (!unit || i.unitId === unit.id));
    const recs = fin.flatMap((i) => i.records);
    return { topic: 'fiscalizacoes', title: 'Fiscalizações', answer: `${fin.length} fiscalizações finalizadas, ${recs.length} leitos conferidos, ${recs.filter((r) => r.divergent).length} divergências (${pct((recs.filter((r) => r.divergent).length / Math.max(1, recs.length)) * 100)}).` };
  }
  return { topic: 'ajuda', title: 'Como posso ajudar', answer: 'Posso responder sobre: ocupação e leitos, leitos bloqueados/manutenção, tendências, comparação entre períodos, pendências, inconsistências e resumo gerencial. Exemplo: “Quais unidades têm tendência de alta?”' };
}

/** Ponto de extensão para um provedor externo autorizado (desativado). */
export class ExternalLLMProvider {
  enabled = false;
  async complete(/* aggregatedContext, question */) { throw new Error('Provedor externo não configurado.'); }
}
