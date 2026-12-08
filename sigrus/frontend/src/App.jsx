import React, { useState } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import ProgressMetricCardDemo from './components/progress-metric-card-demo.jsx';
import Landing from './landing/Landing.jsx';
import { useAuth } from './auth.jsx';
import { Logo, Icon, Loading } from './components/ui.jsx';
import { ROLE_LABEL } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Beds from './pages/Beds.jsx';
import Inspections from './pages/Inspections.jsx';
import Reports from './pages/Reports.jsx';
import Integration from './pages/Integration.jsx';
import Assistant from './pages/Assistant.jsx';
import Users from './pages/Users.jsx';
import Security from './pages/Security.jsx';
import ForcePassword from './pages/ForcePassword.jsx';

const NAV = [
  { to: '/', label: 'Painel', icon: 'home', perm: 'dashboard:ver', end: true },
  { to: '/leitos', label: 'Leitos', icon: 'bed', perm: 'leitos:ver' },
  { to: '/fiscalizacao', label: 'Fiscalização', icon: 'clipboard', any: ['fiscalizacao:executar', 'fiscalizacao:ver-todas'] },
  { to: '/relatorios', label: 'Relatórios', icon: 'file', perm: 'relatorios:ver' },
  { to: '/assistente', label: 'Assistente IA', icon: 'spark', perm: 'ia:usar' },
  { to: '/integracao', label: 'Integração GMUS', icon: 'sync', perm: 'integracao:ver' },
  { to: '/usuarios', label: 'Usuários', icon: 'users', perm: 'usuarios:gerenciar' },
  { to: '/seguranca', label: 'Segurança e auditoria', icon: 'shield', perm: 'auditoria:ver' },
];

function Guard({ perm, any, children }) {
  const { can } = useAuth();
  const ok = perm ? can(perm) : any.some(can);
  return ok ? children : <div className="card"><div className="empty">Seu perfil não tem acesso a esta área.</div></div>;
}

function Shell() {
  const { user, logout, can, idleLeft, demo } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const items = NAV.filter((n) => (n.perm ? can(n.perm) : n.any.some(can)));
  React.useEffect(() => setOpen(false), [loc.pathname]);
  const home = user.role === 'fiscal' ? '/fiscalizacao' : '/';
  return (
    <div className="app">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`side ${open ? 'open' : ''}`} aria-label="Menu principal">
        <div className="brand"><Logo height={50} /><div><b>SIGRUS</b><small>Gestão de Relatórios e<br />Unidades de Saúde</small></div></div>
        <nav className="nav">
          {items.map((n) => <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} />{n.label}</NavLink>)}
        </nav>
        <div className="side-foot">
          <div className="who">{user.name}</div><div className="muted" style={{ color: '#b9c3bb' }}>{ROLE_LABEL[user.role]}</div>
          <button onClick={() => logout()}><Icon name="logout" /> Sair</button>
        </div>
      </aside>
      <div className="main">
        <header className="top">
          <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Abrir menu"><Icon name="menu" /></button>
          <div className="grow"><strong style={{ fontFamily: 'var(--serif)', fontSize: 17 }}>Prefeitura Municipal de Rondonópolis</strong><div className="muted small">Secretaria de Saúde · Fiscalização e Gestão</div></div>
          {demo && <span className="demo-tag" title="Todos os dados são fictícios">DEMONSTRAÇÃO</span>}
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={user.role === 'fiscal' ? <Navigate to={home} replace /> : <Guard perm="dashboard:ver"><Dashboard /></Guard>} />
            <Route path="/leitos" element={<Guard perm="leitos:ver"><Beds /></Guard>} />
            <Route path="/fiscalizacao" element={<Guard any={['fiscalizacao:executar', 'fiscalizacao:ver-todas']}><Inspections /></Guard>} />
            <Route path="/relatorios" element={<Guard perm="relatorios:ver"><Reports /></Guard>} />
            <Route path="/assistente" element={<Guard perm="ia:usar"><Assistant /></Guard>} />
            <Route path="/integracao" element={<Guard perm="integracao:ver"><Integration /></Guard>} />
            <Route path="/usuarios" element={<Guard perm="usuarios:gerenciar"><Users /></Guard>} />
            <Route path="/seguranca" element={<Guard perm="auditoria:ver"><Security /></Guard>} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </main>
      </div>
      {idleLeft != null && <div className="idle-warn" role="alert">Sessão expira por inatividade em {idleLeft}s — toque na tela para continuar.</div>}
    </div>
  );
}

export default function App() {
  const { user, ready } = useAuth();
  const loc = useLocation();
  // página de demonstração do cartão de indicador: tela cheia, sem login, só dados de exemplo
  if (loc.pathname === '/progress-metric-card') return <ProgressMetricCardDemo />;
  // apresentação pública do sistema (sem login, sem dados)
  if (loc.pathname === '/apresentacao') return <Landing />;
  if (!ready) return <Loading />;
  // sem sessão: a raiz mostra a apresentação; /entrar e qualquer outro endereço abrem o login
  if (!user) return loc.pathname === '/' ? <Landing /> : <Login />;
  return user.mustChangePassword ? <ForcePassword /> : <Shell />;
}
