import { Router } from 'express';
import { store, bedCounts, currentCountsByUnit, unitById } from '../store.js';
import { requirePerm } from '../security.js';
import { pendencias } from '../services/ai.js';

export const dashboard = Router();
dashboard.use(requirePerm('dashboard:ver'));

dashboard.get('/', (req, res) => {
  const tot = bedCounts(store.beds);
  const fin = store.inspections.filter((i) => i.status === 'finalizada');
  const pend = pendencias();

  // série diária da rede (30 dias)
  const byDate = new Map();
  for (const h of store.occupancyHistory) {
    const d = byDate.get(h.date) || { occupied: 0, available: 0 };
    d.occupied += h.occupied; d.available += h.available; byDate.set(h.date, d);
  }
  const trend = [...byDate.entries()].sort().map(([date, v]) => ({ date, rate: +((v.occupied / Math.max(1, v.occupied + v.available)) * 100).toFixed(1) }));

  // fiscalizações por semana (8 semanas)
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const end = Date.now() - w * 7 * 86_400_000; const start = end - 7 * 86_400_000;
    weeks.push({ label: new Date(start + 86_400_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      value: fin.filter((i) => { const t = new Date(i.startedAt).getTime(); return t > start && t <= end; }).length });
  }

  const activity = [
    ...store.auditLog.filter((a) => a.activity).slice(0, 12).map((a) => ({ at: a.at, who: a.userName, text: a.detail || a.action })),
    ...(store.seedActivity || []).map((a) => ({ at: a.at, who: a.who, text: `${a.text} — ${unitById(a.unitId)?.name}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);

  const c = store.integration;
  res.json({
    kpis: {
      hospitals: store.units.filter((u) => u.kind === 'hospital').length,
      units: store.units.length,
      bedsAvailable: tot.disponivel, bedsOccupied: tot.ocupado, bedsBlocked: tot.bloqueado, bedsMaintenance: tot.manutencao, bedsTotal: tot.total,
      occupancyRate: tot.occupancyRate,
      inspections: fin.length, reports: store.reports.length,
      pending: pend.length, pendingLate: pend.filter((p) => p.kind === 'atrasada').length,
    },
    statusBreakdown: [
      { key: 'disponivel', label: 'Disponível', value: tot.disponivel }, { key: 'ocupado', label: 'Ocupado', value: tot.ocupado },
      { key: 'bloqueado', label: 'Bloqueado', value: tot.bloqueado }, { key: 'manutencao', label: 'Manutenção', value: tot.manutencao },
    ],
    byUnit: currentCountsByUnit().map((r) => ({ id: r.unit.id, name: r.unit.name.replace(' (DEMO)', ''), kind: r.unit.kind, rate: r.occupancyRate, ...r, unit: undefined })),
    trend, weeks, pendencias: pend.slice(0, 6), activity,
    sync: { mode: c.mode, lastSyncAt: c.lastSyncAt, status: c.lastSyncStatus },
  });
});
