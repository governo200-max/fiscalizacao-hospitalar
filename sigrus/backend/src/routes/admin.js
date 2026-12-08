import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { store, uid, audit } from '../store.js';
import { config } from '../config.js';
import { requirePerm, publicUser, ROLES, PERMISSIONS, closeSessions } from '../security.js';
import { passwordPolicy, POLICY_TEXT } from './auth.js';

export const admin = Router();

admin.get('/users', requirePerm('usuarios:gerenciar'), (req, res) => res.json(store.users.map(publicUser)));

admin.post('/users', requirePerm('usuarios:gerenciar'), (req, res) => {
  const { name, email, role, matricula, password } = req.body || {};
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) return res.status(400).json({ error: 'Nome e e-mail válidos são obrigatórios.' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Perfil inválido.' });
  if (!passwordPolicy(password, email)) return res.status(400).json({ error: POLICY_TEXT });
  if (store.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ error: 'E-mail já cadastrado.' });
  const u = { id: uid('u_'), name: String(name).slice(0, 80), email: email.toLowerCase(), role, matricula: String(matricula || '').slice(0, 20), active: true, canExport: false, passwordHash: bcrypt.hashSync(password, 12), mustChange: true, createdAt: new Date().toISOString() };
  store.users.push(u);
  audit(req, 'usuario.criar', `${u.email} (${role})`, { level: 'alerta' });
  res.status(201).json(publicUser(u));
});

admin.patch('/users/:id', requirePerm('usuarios:gerenciar'), (req, res) => {
  const u = store.users.find((x) => x.id === req.params.id);
  if (!u) return res.status(404).json({ error: 'Usuário não encontrado.' });
  const b = req.body || {}; const admins = store.users.filter((x) => x.role === 'administrador' && x.active);
  const losesAdmin = u.role === 'administrador' && ((b.role && b.role !== 'administrador') || b.active === false);
  if (losesAdmin && admins.length <= 1) return res.status(400).json({ error: 'É necessário manter ao menos um administrador ativo.' });
  if (u.id === req.user.id && (b.active === false || (b.role && b.role !== u.role))) return res.status(400).json({ error: 'Você não pode alterar o próprio perfil ou desativar a si mesmo.' });
  if (b.role && ROLES.includes(b.role)) { if (b.role !== u.role) closeSessions(u.id); u.role = b.role; }
  if (typeof b.active === 'boolean') { u.active = b.active; if (!b.active) closeSessions(u.id); }
  if (typeof b.canExport === 'boolean') u.canExport = b.canExport;
  if (typeof b.name === 'string' && b.name.trim()) u.name = b.name.trim().slice(0, 80);
  audit(req, 'usuario.alterar', `${u.email}: ${JSON.stringify({ role: b.role, active: b.active, canExport: b.canExport })}`, { level: 'alerta' });
  res.json(publicUser(u));
});

admin.post('/users/:id/reset-password', requirePerm('usuarios:gerenciar'), (req, res) => {
  const u = store.users.find((x) => x.id === req.params.id);
  if (!u) return res.status(404).json({ error: 'Usuário não encontrado.' });
  if (!passwordPolicy(req.body?.password, u.email)) return res.status(400).json({ error: POLICY_TEXT });
  u.passwordHash = bcrypt.hashSync(req.body.password, 12); u.mustChange = u.id !== req.user.id; // o usuário define a própria senha no próximo acesso
  closeSessions(u.id);
  audit(req, 'usuario.senha', `Senha redefinida: ${u.email}`, { level: 'alerta' });
  res.json({ ok: true });
});

admin.get('/audit', requirePerm('auditoria:ver'), (req, res) => {
  const { level, q } = req.query;
  let l = store.auditLog;
  if (level) l = l.filter((a) => a.level === level);
  if (q) l = l.filter((a) => `${a.action} ${a.detail} ${a.userName}`.toLowerCase().includes(String(q).toLowerCase()));
  res.json(l.slice(0, 200));
});
admin.get('/access-log', requirePerm('auditoria:ver'), (req, res) => res.json(store.accessLog.slice(0, 200)));

admin.get('/security', requirePerm('auditoria:ver'), (req, res) => res.json({
  sessionMinutes: config.sessionMinutes, lockout: { attempts: config.maxLoginAttempts, minutes: config.lockMinutes }, retention: config.retention,
  activeSessions: store.sessions.size, roles: ROLES, permissions: PERMISSIONS,
  controls: [
    { name: 'Criptografia em trânsito (TLS)', status: config.isProd ? 'exigida no proxy reverso' : 'ambiente de desenvolvimento (HTTP)', note: 'Termine TLS 1.2+ no Nginx/IIS da Prefeitura. Veja docs/SEGURANCA_LGPD.md.' },
    { name: 'Criptografia em repouso — credenciais', status: 'ativa (AES-256-GCM)', note: 'Segredos da integração são cifrados antes de armazenar.' },
    { name: 'Criptografia em repouso — banco', status: 'configuração de infraestrutura', note: 'Disco/volume cifrado (LUKS/BitLocker) e backups cifrados no servidor PostgreSQL.' },
    { name: 'Senhas', status: 'bcrypt (custo 10)', note: 'Política: 10+ caracteres com maiúscula, minúscula, número e símbolo.' },
    { name: 'Bloqueio por tentativas', status: `${config.maxLoginAttempts} tentativas / ${config.lockMinutes} min`, note: '' },
    { name: 'Sessão', status: `expira após ${config.sessionMinutes} min de inatividade`, note: '' },
    { name: 'Exportações', status: 'registradas e limitadas (40/hora/usuário)', note: 'Perfil “consulta” só exporta com autorização expressa.' },
  ],
}));

admin.post('/retention/run', requirePerm('usuarios:gerenciar'), (req, res) => {
  const cut = (days) => Date.now() - days * 86_400_000;
  const a0 = store.auditLog.length; const l0 = store.accessLog.length;
  store.auditLog = store.auditLog.filter((a) => new Date(a.at).getTime() >= cut(config.retention.auditDays));
  store.accessLog = store.accessLog.filter((a) => new Date(a.at).getTime() >= cut(config.retention.accessLogDays));
  const r = { auditRemoved: a0 - store.auditLog.length, accessRemoved: l0 - store.accessLog.length };
  audit(req, 'retencao.executar', JSON.stringify(r), { level: 'alerta' });
  res.json(r);
});
