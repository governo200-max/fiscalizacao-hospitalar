import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { store, audit, accessEvent } from '../store.js';
import { config } from '../config.js';
import { signSession, requireAuth, publicUser, openSession, closeSessions } from '../security.js';
import { DEMO_PASSWORD } from '../data/seed.js';

export const auth = Router();
const DUMMY = bcrypt.hashSync('x'.repeat(12), 10); // iguala o tempo de resposta p/ e-mails inexistentes

const COMMON = ['sigrus@demo2026', 'senha@12345', 'senha@123456', 'admin@12345', 'admin@123456', 'password1!', 'prefeitura@2026', 'rondonopolis@2026', 'mudar@12345'];
export const passwordPolicy = (p, email = '') =>
  typeof p === 'string' && p.length >= 10 && p.length <= 128 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)
  && !COMMON.includes(p.toLowerCase()) && !/(.)\1{3,}/.test(p)
  && !(email && email.split('@')[0].length >= 4 && p.toLowerCase().includes(email.split('@')[0].toLowerCase()))
  && (config.demoMode || p !== DEMO_PASSWORD);
export const POLICY_TEXT = 'A senha deve ter de 10 a 128 caracteres, com maiúscula, minúscula, número e símbolo, sem sequências repetidas, sem o seu e-mail e sem senhas comuns.';

auth.get('/demo-hint', (req, res) => {
  if (!config.demoMode) return res.json({ demo: false });
  res.json({
    demo: true, password: DEMO_PASSWORD,
    accounts: store.users.map((u) => ({ email: u.email, role: u.role })),
  });
});

auth.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length > 128) return res.status(401).json({ error: 'E-mail ou senha inválidos.' }); // evita custo de bcrypt com entrada absurda
  // Bloqueio por (e-mail + IP): um atacante não consegue trancar a conta de outra pessoa de outro IP.
  // Contador global por e-mail com limiar maior protege contra ataque distribuído.
  const lockKey = `${email}|${req.ip}`; const globalKey = `g|${email}`;
  const att = store.loginAttempts.get(lockKey) || { count: 0, until: 0 };
  const gatt = store.loginAttempts.get(globalKey) || { count: 0, until: 0 };
  if (gatt.until > Date.now()) att.until = gatt.until;
  if (att.until > Date.now()) {
    const min = Math.ceil((att.until - Date.now()) / 60000);
    accessEvent(req, 'login-bloqueado', null, email, false);
    return res.status(429).json({ error: `Acesso temporariamente bloqueado. Tente novamente em ${min} min.` });
  }
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  const ok = bcrypt.compareSync(password, user?.passwordHash || DUMMY) && user && user.active;
  if (!ok) {
    att.count++; gatt.count++;
    if (att.count >= config.maxLoginAttempts) { att.until = Date.now() + config.lockMinutes * 60000; att.count = 0; audit(req, 'login.bloqueio', `Acesso de ${email} bloqueado por tentativas (IP ${req.ip})`, { level: 'alerta', userName: email }); }
    if (gatt.count >= config.maxLoginAttempts * 5) { gatt.until = Date.now() + config.lockMinutes * 60000; gatt.count = 0; audit(req, 'login.bloqueio.distribuido', `Muitas falhas para ${email} vindas de vários IPs`, { level: 'alerta', userName: email }); }
    store.loginAttempts.set(lockKey, att); store.loginAttempts.set(globalKey, gatt);
    if (store.loginAttempts.size > 5000) store.loginAttempts.delete(store.loginAttempts.keys().next().value); // memória limitada
    accessEvent(req, 'login-falha', user?.id || null, email, false);
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  store.loginAttempts.delete(lockKey);
  const sid = openSession(user.id);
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
  if (typeof current !== 'string' || current.length > 128 || !bcrypt.compareSync(current, req.user.passwordHash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  if (!passwordPolicy(next, req.user.email)) return res.status(400).json({ error: POLICY_TEXT });
  if (next === current) return res.status(400).json({ error: 'A nova senha deve ser diferente da atual.' });
  req.user.passwordHash = bcrypt.hashSync(next, 12); req.user.mustChange = false;
  closeSessions(req.user.id, req.sessionId); // derruba as demais sessões
  audit(req, 'senha.alterada', 'Usuário alterou a própria senha');
  res.json({ ok: true });
});
