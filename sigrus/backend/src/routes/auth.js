import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { store, audit, accessEvent } from '../store.js';
import { config } from '../config.js';
import { signSession, requireAuth, publicUser } from '../security.js';
import { DEMO_PASSWORD } from '../data/seed.js';

export const auth = Router();
const DUMMY = bcrypt.hashSync('x'.repeat(12), 10); // iguala o tempo de resposta p/ e-mails inexistentes

export const passwordPolicy = (p) =>
  typeof p === 'string' && p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
export const POLICY_TEXT = 'A senha deve ter ao menos 10 caracteres, com maiúscula, minúscula, número e símbolo.';

auth.get('/demo-hint', (req, res) => {
  if (!config.demoMode) return res.json({ demo: false });
  res.json({
    demo: true, password: DEMO_PASSWORD,
    accounts: store.users.map((u) => ({ email: u.email, role: u.role })),
  });
});

auth.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const att = store.loginAttempts.get(email) || { count: 0, until: 0 };
  if (att.until > Date.now()) {
    const min = Math.ceil((att.until - Date.now()) / 60000);
    accessEvent(req, 'login-bloqueado', null, email, false);
    return res.status(429).json({ error: `Acesso temporariamente bloqueado. Tente novamente em ${min} min.` });
  }
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  const ok = bcrypt.compareSync(password, user?.passwordHash || DUMMY) && user && user.active;
  if (!ok) {
    att.count++;
    if (att.count >= config.maxLoginAttempts) { att.until = Date.now() + config.lockMinutes * 60000; att.count = 0; audit(req, 'login.bloqueio', `Conta ${email} bloqueada por tentativas`, { level: 'alerta', userName: email }); }
    store.loginAttempts.set(email, att);
    accessEvent(req, 'login-falha', user?.id || null, email, false);
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  store.loginAttempts.delete(email);
  const sid = crypto.randomUUID();
  store.sessions.set(sid, { userId: user.id, lastSeen: Date.now(), createdAt: Date.now() });
  user.lastLogin = new Date().toISOString();
  req.user = user;
  accessEvent(req, 'login', user.id, email, true);
  audit(req, 'login', 'Acesso ao sistema');
  res.json({ token: signSession(user, sid), user: publicUser(user), sessionMinutes: config.sessionMinutes, demo: config.demoMode });
});

auth.post('/logout', requireAuth, (req, res) => {
  store.sessions.delete(req.sessionId);
  accessEvent(req, 'logout', req.user.id, req.user.email, true);
  res.json({ ok: true });
});

auth.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user), sessionMinutes: config.sessionMinutes, demo: config.demoMode }));

auth.post('/password', requireAuth, (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(String(current || ''), req.user.passwordHash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  if (!passwordPolicy(next)) return res.status(400).json({ error: POLICY_TEXT });
  req.user.passwordHash = bcrypt.hashSync(next, 10);
  audit(req, 'senha.alterada', 'Usuário alterou a própria senha');
  res.json({ ok: true });
});
