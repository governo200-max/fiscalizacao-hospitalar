import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [sessionMinutes, setSessionMinutes] = useState(20);
  const [demo, setDemo] = useState(true);
  const [idleLeft, setIdleLeft] = useState(null); // segundos restantes quando < 60
  const [notice, setNotice] = useState('');
  const lastActivity = useRef(Date.now());

  const clear = useCallback((msg = '') => { setToken(null); setUser(null); setNotice(msg); }, []);
  useEffect(() => { setUnauthorizedHandler(() => clear('Sua sessão expirou. Entre novamente.')); }, [clear]);

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    api.get('/auth/me').then((r) => { setUser(r.user); setSessionMinutes(r.sessionMinutes); setDemo(r.demo !== false); }).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  const login = async (email, password) => {
    const r = await api.post('/auth/login', { email, password });
    setToken(r.token); setSessionMinutes(r.sessionMinutes); setDemo(r.demo !== false); lastActivity.current = Date.now(); setNotice(''); setUser(r.user);
  };
  const logout = useCallback(async (msg = '') => { try { await api.post('/auth/logout'); } catch { /* sessão já inválida */ } clear(msg); }, [clear]);

  // Expiração automática por inatividade (espelha a regra do servidor)
  useEffect(() => {
    if (!user) return undefined;
    const bump = () => { lastActivity.current = Date.now(); };
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      const left = sessionMinutes * 60 - (Date.now() - lastActivity.current) / 1000;
      if (left <= 0) logout('Sessão encerrada por inatividade.');
      else setIdleLeft(left < 60 ? Math.ceil(left) : null);
    }, 1000);
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t); };
  }, [user, sessionMinutes, logout]);

  const can = (perm) => !!user?.permissions.includes(perm);
  return <Ctx.Provider value={{ demo, user, ready, login, logout, can, idleLeft, notice, sessionMinutes }}>{children}</Ctx.Provider>;
}
