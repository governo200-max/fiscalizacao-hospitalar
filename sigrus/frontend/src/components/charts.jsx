import React, { useState } from 'react';
import { fmtPct } from '../api.js';

/** Rosca interativa: passe o mouse / toque numa fatia para ver detalhes. */
export function Donut({ data, size = 190, thickness = 26, centerTop, centerBottom }) {
  const [hover, setHover] = useState(null);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2; const C = 2 * Math.PI * r; let off = 0;
  const active = hover != null ? data[hover] : null;
  return (
    <div className="donut" style={{ width: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Distribuição">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={thickness} />
        {data.map((d, i) => {
          const len = (d.value / total) * C; const el = (
            <circle key={d.key || i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={hover === i ? thickness + 5 : thickness}
              strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ transition: 'stroke-width .15s', cursor: 'pointer' }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)} />
          ); off += len; return el;
        })}
        <text x="50%" y="47%" textAnchor="middle" className="donut-n">{active ? active.value : centerTop}</text>
        <text x="50%" y="60%" textAnchor="middle" className="donut-l">{active ? `${active.label} · ${fmtPct((active.value / total) * 100)}` : centerBottom}</text>
      </svg>
    </div>
  );
}

/** Barras horizontais com meta/limite visual. */
export function HBars({ rows, max = 100, unit = '%', warn = 85, crit = 95 }) {
  const [hover, setHover] = useState(null);
  return (
    <div className="hbars">
      {rows.map((r, i) => {
        const tone = r.value >= crit ? 'var(--st-ocup)' : r.value >= warn ? 'var(--gold-d)' : 'var(--green)';
        return (
          <div key={r.label} className="hbar" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className="hbar-top"><span>{r.label}</span><b>{r.value.toFixed(1).replace('.', ',')}{unit}</b></div>
            <div className="hbar-track"><div className="hbar-fill" style={{ width: `${Math.min(100, (r.value / max) * 100)}%`, background: tone, opacity: hover == null || hover === i ? 1 : 0.45 }} /></div>
            {hover === i && r.hint && <div className="hbar-hint">{r.hint}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** Colunas verticais (ex.: fiscalizações por semana). */
export function Columns({ data, height = 170 }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / data.length;
  return (
    <svg viewBox={`0 0 100 ${height / 2}`} preserveAspectRatio="none" style={{ width: '100%', height }} role="img" aria-label="Fiscalizações por semana">
      {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1="0" x2="100" y1={(height / 2) * (1 - g) } y2={(height / 2) * (1 - g)} stroke="var(--line)" strokeWidth="0.3" />)}
      {data.map((d, i) => {
        const h = (d.value / max) * (height / 2 - 14);
        return <rect key={i} x={i * w + w * 0.2} width={w * 0.6} y={height / 2 - 12 - h} height={h} rx="1.2" fill={hover === i ? 'var(--gold-d)' : 'var(--green)'}
          onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)} style={{ cursor: 'pointer' }} />;
      })}
      {data.map((d, i) => <text key={'t' + i} x={i * w + w / 2} y={height / 2 - 3} textAnchor="middle" fontSize="3.2" fill="var(--mute)">{d.label}</text>)}
      {hover != null && <text x={hover * w + w / 2} y={height / 2 - 14 - (data[hover].value / max) * (height / 2 - 14)} textAnchor="middle" fontSize="4" fontWeight="700" fill="var(--green)">{data[hover].value}</text>}
    </svg>
  );
}

/** Linha com área e tooltip. */
export function Line({ data, height = 190, min, max, suffix = '%' }) {
  const [i, setI] = useState(null);
  const W = 600; const H = height; const pad = { l: 34, r: 10, t: 12, b: 22 };
  const ys = data.map((d) => d.value); const lo = min ?? Math.floor(Math.min(...ys) - 3); const hi = max ?? Math.ceil(Math.max(...ys) + 3);
  const x = (k) => pad.l + (k / Math.max(1, data.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const path = data.map((d, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(data.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const ticks = [lo, (lo + hi) / 2, hi];
  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - rect.left) / rect.width) * W;
    setI(Math.min(data.length - 1, Math.max(0, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (data.length - 1)))));
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height }} onMouseMove={onMove} onMouseLeave={() => setI(null)} onTouchMove={(e) => onMove(e.touches[0])} role="img" aria-label="Tendência">
      <defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--gold)" stopOpacity=".55" /><stop offset="1" stopColor="var(--gold)" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((t) => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--mute)">{Math.round(t)}{suffix}</text></g>)}
      <path d={area} fill="url(#lg)" /><path d={path} fill="none" stroke="var(--green)" strokeWidth="2.4" strokeLinejoin="round" />
      {[0, Math.floor(data.length / 2), data.length - 1].map((k) => <text key={k} x={x(k)} y={H - 5} textAnchor={k === 0 ? 'start' : k === data.length - 1 ? 'end' : 'middle'} fontSize="11" fill="var(--mute)">{data[k].label}</text>)}
      {i != null && <g><line x1={x(i)} x2={x(i)} y1={pad.t} y2={H - pad.b} stroke="var(--green)" strokeDasharray="3 3" opacity=".5" /><circle cx={x(i)} cy={y(data[i].value)} r="5" fill="var(--gold)" stroke="var(--green)" strokeWidth="2" />
        <g transform={`translate(${Math.min(W - 130, Math.max(pad.l, x(i) - 55))},${pad.t})`}><rect width="120" height="38" rx="8" fill="var(--green)" /><text x="10" y="16" fontSize="11" fill="var(--beige)">{data[i].label}</text><text x="10" y="31" fontSize="13" fontWeight="700" fill="var(--gold)">{data[i].value.toFixed(1).replace('.', ',')}{suffix}</text></g></g>}
    </svg>
  );
}
