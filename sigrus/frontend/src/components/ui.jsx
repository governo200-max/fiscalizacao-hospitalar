import React, { useEffect } from 'react';
import { STATUS } from '../api.js';

export const Logo = ({ height = 44 }) => <img src="/logo.png" alt="SIGRUS" style={{ height, width: 'auto', display: 'block', alignSelf: 'flex-start', flex: 'none' }} />;

export function Card({ title, action, children, className = '', pad = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && <header className="card-h"><h3>{title}</h3>{action}</header>}
      <div className={pad ? 'card-b' : ''}>{children}</div>
    </section>
  );
}

export function Kpi({ icon, label, value, sub, tone }) {
  return (
    <div className={`kpi ${tone || ''}`}>
      <div className="kpi-ico" aria-hidden="true">{icon}</div>
      <div className="kpi-body"><div className="kpi-l">{label}</div><div className="kpi-v">{value}</div>{sub && <div className="kpi-s">{sub}</div>}</div>
    </div>
  );
}

export const StatusBadge = ({ status }) => {
  const s = STATUS[status]; if (!s) return null;
  return <span className="badge" style={{ '--c': s.color }}><i />{s.label}</span>;
};

export const Pill = ({ tone = 'neutral', children }) => <span className={`pill pill-${tone}`}>{children}</span>;

export function PageHead({ title, sub, actions }) {
  return <div className="pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="pagehead-a">{actions}</div></div>;
}

export function Empty({ children }) { return <div className="empty">{children}</div>; }
export function ErrorBox({ error }) { return error ? <div className="alert alert-err" role="alert">{error}</div> : null; }
export function Loading() { return <div className="loading"><span className="spin" /> Carregando…</div>; }

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button className="btn-ghost" onClick={onClose} aria-label="Fechar">✕</button></header>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

export const Icon = ({ name }) => {
  const p = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', bed: 'M3 18V7M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7 11h.01',
    clipboard: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12l2 2 4-4', file: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    sync: 'M4 11a8 8 0 0114-4l2 2M20 4v5h-5M20 13a8 8 0 01-14 4l-2-2M4 20v-5h5', spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
    users: 'M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7M21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', hospital: 'M4 21V6l8-3 8 3v15M9 21v-5h6v5M12 8v4M10 10h4',
    building: 'M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01', check: 'M5 12l4 4 10-10',
    chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2', logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10', menu: 'M4 6h16M4 12h16M4 18h16', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-1V5h-4v2l-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1v2h4v-2l2-1 2 1 2-4-2-1z',
    doc: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', dl: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  }[name] || '';
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={p} /></svg>;
};
