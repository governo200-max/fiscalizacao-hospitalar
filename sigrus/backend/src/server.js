import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { seed } from './data/seed.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { store, uid, defaultIntegration } from './store.js';
import { Persistence } from './persistence.js';
import { passwordPolicy } from './routes/auth.js';
import { reschedule } from './integration/gmus/syncService.js';
import { requireAuth, sweepSessions } from './security.js';
import { auth } from './routes/auth.js';
import { units } from './routes/units.js';
import { dashboard } from './routes/dashboard.js';
import { inspections } from './routes/inspections.js';
import { reports } from './routes/reports.js';
import { integration } from './routes/integration.js';
import { ai } from './routes/ai.js';
import { admin } from './routes/admin.js';

let persistence = null;

/** Primeiro uso sem dados fictícios: cria só o administrador inicial. */
function bootstrapAdmin() {
  const email = (process.env.INITIAL_ADMIN_EMAIL || 'admin@sigrus.local').toLowerCase();
  let pass = process.env.INITIAL_ADMIN_PASSWORD;
  let generated = false;
  if (!passwordPolicy(pass)) { pass = crypto.randomBytes(9).toString('base64url') + 'aA1!'; generated = true; }
  store.users = [{ id: uid('u_'), name: 'Administrador', email, role: 'administrador', matricula: '', active: true, canExport: false, passwordHash: bcrypt.hashSync(pass, 12), mustChange: true, createdAt: new Date().toISOString() }];
  store.integration = defaultIntegration('rest');
  console.log('\n=== PRIMEIRO ACESSO ===\nAdministrador criado: ' + email + (generated ? '\nSenha provisória (anote e troque ao entrar): ' + pass : '\n(senha definida em INITIAL_ADMIN_PASSWORD)') + '\n=======================\n');
}

export async function startServer() {
  if (config.databaseUrl) {
    persistence = new Persistence(config.databaseUrl);
    await persistence.init();
    if (await persistence.load()) console.log('Dados carregados do PostgreSQL.');
    else { config.demoMode ? seed() : bootstrapAdmin(); await persistence.flush(); console.log('Banco inicializado.'); }
    persistence.start();
  } else if (config.demoMode) seed();
  else bootstrapAdmin();
  reschedule();
  const app = buildApp({ seedDemo: false });
  const server = app.listen(config.port, config.host, () => console.log(`SIGRUS em http://${config.host}:${config.port} (demo: ${config.demoMode}, banco: ${persistence ? 'PostgreSQL' : 'memória'})`));
  const shutdown = async () => { console.log('Encerrando…'); server.close(); if (persistence) await persistence.stop(); process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}

export function buildApp({ seedDemo = true } = {}) {
  if (seedDemo) seed();
  const app = express();
  app.disable('x-powered-by');
  setInterval(sweepSessions, 60_000).unref();
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"] } },
    hsts: config.isProd,
  }));
  if (config.allowedOrigin) app.use(cors({ origin: config.allowedOrigin }));
  const api = express.Router();
  api.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); }); // nada de API fica em cache do navegador/proxy
  api.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  api.use('/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: 20, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde alguns minutos.' } }));
  api.get('/health', (req, res) => res.json({ ok: true, db: persistence ? { enabled: true, ok: !persistence.lastError } : { enabled: false } }));
  api.use('/auth', express.json({ limit: '10kb' }), auth); // antes do login: corpo minúsculo
  api.use(requireAuth); // tudo abaixo exige sessão válida
  api.use(['/inspections', '/integration'], express.json({ limit: '12mb' })); // fotos e arquivos: só para quem já autenticou
  api.use(express.json({ limit: '200kb' }));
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
    if (!(err.type || err instanceof SyntaxError)) console.error(err);
    const code = err.type === 'entity.too.large' ? 413 : err.type === 'entity.parse.failed' || err instanceof SyntaxError ? 400 : 500;
    res.status(code).json({ error: { 413: 'Conteúdo grande demais.', 400: 'Requisição inválida.', 500: 'Erro interno.' }[code] });
  });
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((e) => { console.error(e); process.exit(1); });
}
