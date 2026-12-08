import { Router } from 'express';
import { store, audit } from '../store.js';
import { config } from '../config.js';
import { validateBaseUrl } from '../integration/gmus/netguard.js';
import { requirePerm } from '../security.js';
import { encryptSecret } from '../security.js';
import { getConnector, runSync, importFile, reschedule } from '../integration/gmus/syncService.js';

export const integration = Router();

const view = () => {
  const c = store.integration;
  return {
    mode: c.mode, baseUrl: c.baseUrl, authType: c.authType, hasSecret: !!c.secretEnc, secretHint: c.secretHint,
    autoSync: c.autoSync, intervalMin: c.intervalMin, entities: c.entities, endpoints: c.endpoints,
    lastSyncAt: c.lastSyncAt, lastSyncStatus: c.lastSyncStatus, verified: c.verified,
    status: c.mode === 'demo' ? 'demonstracao' : (!c.baseUrl || !c.secretEnc ? 'nao_configurado' : c.lastSyncStatus === 'erro' ? 'erro' : 'configurado'),
    sourceCount: store.beds.reduce((m, b) => ((m[b.source] = (m[b.source] || 0) + 1), m), {}),
  };
};

integration.get('/', requirePerm('integracao:ver'), (req, res) => res.json(view()));
integration.get('/log', requirePerm('integracao:ver'), (req, res) => res.json(store.syncLog.slice(0, 60).map(({ fileHash, ...l }) => l)));

integration.put('/', requirePerm('integracao:configurar'), (req, res) => {
  const c = store.integration; const b = req.body || {};
  if (b.mode === 'demo' && !config.demoMode) return res.status(400).json({ error: 'Modo demonstração indisponível com dados reais.' });
  if (b.mode && ['demo', 'rest'].includes(b.mode)) c.mode = b.mode;
  if (typeof b.baseUrl === 'string') {
    const u = b.baseUrl.trim();
    const bad = u && validateBaseUrl(u);
    if (bad) return res.status(400).json({ error: bad });
    c.baseUrl = u;
  }
  if (['bearer', 'apikey'].includes(b.authType)) c.authType = b.authType;
  if (typeof b.secret === 'string' && b.secret.trim()) { c.secretEnc = encryptSecret(b.secret.trim()); c.secretHint = '••••' + b.secret.trim().slice(-3); }
  if (b.clearSecret) { c.secretEnc = null; c.secretHint = null; }
  if (typeof b.autoSync === 'boolean') c.autoSync = b.autoSync;
  if (Number.isFinite(b.intervalMin)) c.intervalMin = Math.min(1440, Math.max(5, Math.round(b.intervalMin)));
  if (b.entities && typeof b.entities === 'object') {
    for (const k of Object.keys(c.entities)) if (typeof b.entities[k] === 'boolean') c.entities[k] = b.entities[k];
    c.entities.pacientes = false; // dados de pacientes nunca são sincronizados sem autorização específica
  }
  if (b.endpoints && typeof b.endpoints === 'object')
    for (const k of Object.keys(c.endpoints)) if (typeof b.endpoints[k] === 'string' && /^\/[A-Za-z0-9_\-./?=&]{0,118}$/.test(b.endpoints[k]) && !b.endpoints[k].includes('..') && !b.endpoints[k].startsWith('//')) c.endpoints[k] = b.endpoints[k];
  c.verified = false;
  reschedule();
  audit(req, 'integracao.config', `Configuração alterada (modo ${c.mode})`, { level: 'alerta' });
  res.json(view());
});

integration.post('/test', requirePerm('integracao:configurar'), async (req, res) => {
  const r = await getConnector().testConnection();
  store.syncLog.unshift({ id: 'ts_' + Date.now(), at: new Date().toISOString(), trigger: 'teste', mode: store.integration.mode, ok: r.ok, level: r.ok ? 'info' : 'erro', message: r.message });
  audit(req, 'integracao.teste', r.message);
  res.json(r);
});

integration.post('/sync', requirePerm('integracao:configurar'), async (req, res) => {
  res.json(await runSync(req, 'manual'));
});

integration.post('/import', requirePerm('integracao:configurar'), async (req, res) => {
  const { filename, contentBase64, dryRun } = req.body || {};
  if (!filename || !contentBase64) return res.status(400).json({ error: 'Envie o arquivo.' });
  try { res.json(await importFile(req, { filename, contentBase64, dryRun: !!dryRun, createUnits: !!req.body.createUnits })); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

integration.get('/template.csv', requirePerm('integracao:ver'), (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="modelo-importacao-leitos.csv"');
  res.send('﻿unidade;setor;quarto;leito;situacao;atualizado_em\nHMA;Clínica Médica;101;01;disponivel;2026-12-08T08:00:00\nHMA;Clínica Médica;101;02;ocupado;2026-12-08T08:00:00\n');
});
