// Camada de dados do demonstrativo.
// Mantém tudo em memória, alimentado por dados FICTÍCIOS (data/seed.js).
// O esquema relacional equivalente para produção está em /database/schema.sql (PostgreSQL).
import crypto from 'node:crypto';

export const store = {
  users: [],
  units: [],        // hospitais, UPAs e UBS
  beds: [],         // leitos (apenas unidades com internação/observação)
  occupancyHistory: [], // {date, unitId, occupied, available, blocked, maintenance}
  inspections: [],
  schedule: [],     // agenda de fiscalizações (gera pendências)
  reports: [],      // relatórios emitidos
  auditLog: [],
  accessLog: [],
  sessions: new Map(),
  loginAttempts: new Map(), // email -> {count, until}
  integration: null,
  syncLog: [],
  importedKeys: new Set(), // chaves de deduplicação (origem + id externo)
  seq: { inspection: 0, report: 0 },
};

export const defaultIntegration = (mode = 'demo') => ({
  mode, // 'demo' | 'rest'
  baseUrl: '', authType: 'bearer', secretEnc: null, secretHint: null,
  autoSync: false, intervalMin: 60, lastSyncAt: null, lastSyncStatus: null,
  entities: { unidades: true, setores: true, leitos: true, ocupacao: true, pacientes: false },
  endpoints: { unidades: '/unidades', leitos: '/leitos', ocupacao: '/ocupacao' },
  verified: false,
});

export const uid = (p = '') => p + crypto.randomBytes(6).toString('hex');

/** Registro de auditoria (trilha imutável em memória; em produção: tabela append-only). */
export function audit(req, action, detail = '', opts = {}) {
  const e = {
    id: uid('a_'),
    at: new Date().toISOString(),
    userId: req?.user?.id || opts.userId || null,
    userName: req?.user?.name || opts.userName || 'anônimo',
    role: req?.user?.role || null,
    ip: req?.ip || null,
    action,
    detail,
    level: opts.level || 'info',
    activity: !!opts.activity, // aparece no “histórico de atividades” do painel
  };
  store.auditLog.unshift(e);
  if (store.auditLog.length > 5000) store.auditLog.length = 5000;
  return e;
}

export function accessEvent(req, kind, userId, email, ok = true) {
  store.accessLog.unshift({
    id: uid('l_'), at: new Date().toISOString(), kind, userId, email, ok,
    ip: req.ip, ua: String(req.headers['user-agent'] || '').slice(0, 120),
  });
  if (store.accessLog.length > 3000) store.accessLog.length = 3000;
}

/* ---------- Consultas utilitárias ---------- */
export const unitById = (id) => store.units.find((u) => u.id === id);
export const userById = (id) => store.users.find((u) => u.id === id);

export function bedCounts(beds) {
  const c = { total: beds.length, disponivel: 0, ocupado: 0, bloqueado: 0, manutencao: 0 };
  for (const b of beds) c[b.status]++;
  const oper = c.ocupado + c.disponivel; // leitos operacionais
  c.occupancyRate = oper ? +((c.ocupado / oper) * 100).toFixed(1) : 0;
  return c;
}

export function currentCountsByUnit() {
  return store.units
    .filter((u) => u.hasBeds)
    .map((u) => ({ unit: u, ...bedCounts(store.beds.filter((b) => b.unitId === u.id)) }));
}
