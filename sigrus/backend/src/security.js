import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { store, audit } from './store.js';

/* ---------- Criptografia em repouso (AES-256-GCM) para segredos ---------- */
export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', config.dataKey, iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
export function decryptSecret(blob) {
  const [v, iv, tag, enc] = String(blob).split(':');
  if (v !== 'v1') throw new Error('Formato de segredo desconhecido');
  const d = crypto.createDecipheriv('aes-256-gcm', config.dataKey, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}

/* ---------- Perfis e permissões (RBAC) ---------- */
export const ROLES = ['administrador', 'gestor', 'fiscal', 'consulta'];

export const PERMISSIONS = {
  'dashboard:ver': ['administrador', 'gestor', 'fiscal', 'consulta'],
  'leitos:ver': ['administrador', 'gestor', 'fiscal', 'consulta'],
  'fiscalizacao:executar': ['administrador', 'fiscal'],
  'fiscalizacao:ver-todas': ['administrador', 'gestor'],
  'fiscalizacao:ver-proprias': ['fiscal'],
  'relatorios:ver': ['administrador', 'gestor', 'fiscal'], // consulta só com autorização expressa (canExport)
  'relatorios:exportar': ['administrador', 'gestor', 'fiscal'], // consulta só com autorização expressa
  'ia:usar': ['administrador', 'gestor'],
  'integracao:ver': ['administrador', 'gestor'],
  'integracao:configurar': ['administrador'],
  'usuarios:gerenciar': ['administrador'],
  'auditoria:ver': ['administrador'],
};

export function can(user, perm) {
  if (!user) return false;
  if ((PERMISSIONS[perm] || []).includes(user.role)) return true;
  // “Consulta” só exporta se o administrador marcou a autorização expressa.
  if ((perm === 'relatorios:exportar' || perm === 'relatorios:ver') && user.role === 'consulta' && user.canExport) return true;
  return false;
}

/* ---------- Sessão (JWT curto + expiração por inatividade) ---------- */
// O JWT tem validade ABSOLUTA longa; a expiração por inatividade é decidida no servidor (sessão deslizante).
export const SESSION_MAX_HOURS = 12;
export function signSession(user, sessionId) {
  return jwt.sign({ sub: user.id, sid: sessionId }, config.jwtSecret, {
    algorithm: 'HS256', expiresIn: `${SESSION_MAX_HOURS}h`, issuer: 'sigrus',
  });
}

const MAX_SESSIONS_PER_USER = 5;
export function openSession(userId) {
  const mine = [...store.sessions.entries()].filter(([, s]) => s.userId === userId).sort((a, b) => a[1].createdAt - b[1].createdAt);
  while (mine.length >= MAX_SESSIONS_PER_USER) store.sessions.delete(mine.shift()[0]); // descarta a mais antiga
  const sid = crypto.randomUUID();
  store.sessions.set(sid, { userId, lastSeen: Date.now(), createdAt: Date.now() });
  return sid;
}
export function closeSessions(userId, exceptSid = null) {
  for (const [k, s] of store.sessions) if (s.userId === userId && k !== exceptSid) store.sessions.delete(k);
}
export function sweepSessions() {
  const lim = config.sessionMinutes * 60_000;
  for (const [k, s] of store.sessions) if (Date.now() - s.lastSeen > lim) store.sessions.delete(k);
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Autenticação necessária.' });
  try {
    const p = jwt.verify(token, config.jwtSecret, { issuer: 'sigrus', algorithms: ['HS256'] });
    const sess = store.sessions.get(p.sid);
    const user = store.users.find((u) => u.id === p.sub);
    if (!sess || !user || !user.active || sess.userId !== user.id) throw new Error('sessão inválida'); // sub e sid precisam combinar
    const idle = Date.now() - sess.lastSeen;
    if (idle > config.sessionMinutes * 60_000) {
      store.sessions.delete(p.sid);
      throw new Error('sessão expirada por inatividade');
    }
    sess.lastSeen = Date.now(); // renovação deslizante
    req.user = user;
    req.sessionId = p.sid;
    // 1º acesso / senha redefinida por terceiros: só permite trocar a senha
    if (user.mustChange && !/^\/api\/auth\/(me|password|logout)\b/.test(req.originalUrl))
      return res.status(403).json({ error: 'Troque a senha provisória para continuar.', mustChangePassword: true });
    next();
  } catch {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente.' });
  }
}

export const requirePerm = (perm) => (req, res, next) => {
  if (can(req.user, perm)) return next();
  audit(req, 'acesso.negado', `Tentativa sem permissão: ${perm} ${req.method} ${req.originalUrl}`, { level: 'alerta' });
  res.status(403).json({ error: 'Seu perfil não tem permissão para esta ação.' });
};

export const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, active: u.active,
  matricula: u.matricula, canExport: !!u.canExport, mustChangePassword: !!u.mustChange, lastLogin: u.lastLogin || null,
  permissions: Object.keys(PERMISSIONS).filter((p) => can(u, p)),
});
