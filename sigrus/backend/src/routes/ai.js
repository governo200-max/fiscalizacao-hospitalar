import { Router } from 'express';
import { audit } from '../store.js';
import { requirePerm } from '../security.js';
import { ask, GUARDRAILS, inconsistencies, trends, comparePeriods } from '../services/ai.js';

export const ai = Router();
ai.use(requirePerm('ia:usar'));

ai.get('/overview', (req, res) => res.json({
  engine: 'Motor analítico local (regras e estatística) — nenhum dado enviado a terceiros',
  guardrails: GUARDRAILS, inconsistencies: inconsistencies(), trends: trends(), comparison: comparePeriods(),
}));

ai.post('/ask', (req, res) => {
  const q = String(req.body?.question || '').slice(0, 500);
  const r = ask(q);
  audit(req, r.refused ? 'ia.recusa' : 'ia.pergunta', q.slice(0, 160), { level: r.refused ? 'alerta' : 'info' });
  res.json(r);
});
