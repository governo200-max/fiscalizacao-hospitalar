import { Router } from 'express';
import { store, bedCounts } from '../store.js';
import { requirePerm } from '../security.js';

export const units = Router();
units.use(requirePerm('leitos:ver'));

units.get('/', (req, res) => {
  res.json(store.units.map((u) => ({
    id: u.id, code: u.code, name: u.name, kind: u.kind, bairro: u.bairro, hasBeds: u.hasBeds,
    sectors: u.sectors.map((s) => ({ id: s.id, name: s.name })),
    counts: u.hasBeds ? bedCounts(store.beds.filter((b) => b.unitId === u.id)) : null,
    lastUpdate: u.hasBeds ? store.beds.filter((b) => b.unitId === u.id).reduce((m, b) => (b.updatedAt > m ? b.updatedAt : m), '') : null,
  })));
});

units.get('/beds', (req, res) => {
  const { unitId, sectorId, status } = req.query;
  let beds = store.beds;
  if (unitId) beds = beds.filter((b) => b.unitId === unitId);
  if (sectorId) beds = beds.filter((b) => b.sectorId === sectorId);
  if (status) beds = beds.filter((b) => b.status === status);
  res.json(beds.map((b) => ({ id: b.id, unitId: b.unitId, sectorId: b.sectorId, sectorName: b.sectorName, room: b.room, label: b.label, code: b.code, status: b.status, source: b.source, updatedAt: b.updatedAt })));
});
