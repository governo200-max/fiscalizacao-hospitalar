import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { seed } from './data/seed.js';
import { requireAuth } from './security.js';
import { auth } from './routes/auth.js';
import { units } from './routes/units.js';
import { dashboard } from './routes/dashboard.js';
import { inspections } from './routes/inspections.js';
import { reports } from './routes/reports.js';
import { integration } from './routes/integration.js';
import { ai } from './routes/ai.js';
import { admin } from './routes/admin.js';

export function buildApp() {
  seed();
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"] } },
    hsts: config.isProd,
  }));
  if (config.allowedOrigin) app.use(cors({ origin: config.allowedOrigin }));
  app.use(express.json({ limit: '12mb' }));

  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  api.use('/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde alguns minutos.' } }));
  api.get('/health', (req, res) => res.json({ ok: true, demo: config.demoMode }));
  api.use('/auth', auth);
  api.use(requireAuth); // tudo abaixo exige sessão válida
  api.use('/dashboard', dashboard);
  api.use('/units', units);
  api.use('/inspections', inspections);
  api.use('/reports', reports);
  api.use('/integration', integration);
  api.use('/ai', ai);
  api.use('/admin', admin);
  api.use((req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
  app.use('/api', api);

  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(err.type === 'entity.too.large' ? 413 : 500).json({ error: err.type === 'entity.too.large' ? 'Arquivo grande demais.' : 'Erro interno.' });
  });
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildApp().listen(config.port, () => console.log(`SIGRUS API em http://localhost:${config.port} (demo: ${config.demoMode})`));
}
