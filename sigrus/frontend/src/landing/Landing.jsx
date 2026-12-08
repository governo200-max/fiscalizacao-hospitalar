import React, { useEffect, useRef, useState } from 'react';
import { useReveal, useInView, useCountUp, useTypewriter, reducedMotion, isDesktop } from './motion.js';
import './landing.css';

const ENTRAR_URL = '/'; // o sistema abre o login quando não há sessão
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/* ---------- ícones (traço regular, 24px) ---------- */
const P = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  import: 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  file: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  bed: 'M3 18V7M3 14h18v4M21 14v-3a3 3 0 00-3-3h-7v6M7 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0',
};
const Ic = ({ n, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

const Btn = ({ href, kind = 'light', children, delay, reveal }) => (
  <a href={href} className={`lp-btn ${kind} ${reveal ? 'reveal' : ''}`} style={delay != null ? { '--reveal-delay': `${delay}ms` } : undefined}>
    <span>{children}</span>
    {kind === 'light' && <i className="dot"><Ic n="arrow" size={16} /></i>}
  </a>
);

const Mark = ({ className = '' }) => <span className={`lp-mark ${className}`} aria-hidden="true" />;

/* ---------- Hero ---------- */
const TILE_STATES = ['disp', 'ocup', 'ocup', 'disp', 'bloq', 'ocup', 'disp', 'manu', 'ocup', 'disp', 'ocup', 'ocup'];
function Mosaic() {
  const tiles = Array.from({ length: 49 }, (_, i) => TILE_STATES[(i * 7 + (i % 5) * 3) % TILE_STATES.length]);
  return (
    <div className="lp-mosaic" aria-hidden="true">
      <div className="lp-mosaic-plane">
        {tiles.map((s, i) => <i key={i} className={`t ${s}`} />)}
      </div>
    </div>
  );
}

function Hero({ spinRef }) {
  return (
    <header className="lp-hero">
      <div className="lp-glow" />
      <nav className="lp-nav">
        <a className="lp-logo" href="#topo" aria-label="SIGRUS"><img src="/logo.png" alt="" /><b>SIGRUS</b></a>
        <div className="lp-pill glass">
          <a href="#painel">Painel</a><a href="#como">Como funciona</a><a href="#porque">Princípios</a>
        </div>
        <Btn href={ENTRAR_URL}>Entrar</Btn>
      </nav>
      <div className="lp-hero-body">
        <h1 className="lp-title">
          <span className="reveal soft" style={{ '--reveal-delay': '0ms' }}>Os dados da rede.</span>
          <span className="reveal strong" style={{ '--reveal-delay': '150ms' }}>Fiscalizados. Consolidados. Reportados.</span>
        </h1>
        <div className="lp-ctas">
          <Btn href={ENTRAR_URL} reveal delay={300}>Entrar no sistema</Btn>
          <a href="#painel" className="lp-btn glass reveal" style={{ '--reveal-delay': '400ms' }}><span>Ver o painel</span></a>
        </div>
      </div>
      <div className="lp-stage" ref={spinRef}><Mosaic /></div>
      <div className="lp-corner left reveal" style={{ '--reveal-delay': '450ms' }}>Rolar a página<i /></div>
      <p className="lp-corner right reveal" style={{ '--reveal-delay': '450ms' }}>
        Ferramenta <u>complementar</u> ao <strong>GMUS</strong>. Não grava nele e não o substitui.
      </p>
    </header>
  );
}

/* ---------- Faixas de cards (só desktop) ---------- */
const MiniBeds = () => (
  <div className="mini-beds">{Array.from({ length: 24 }, (_, i) => <i key={i} className={TILE_STATES[(i * 5) % TILE_STATES.length]} />)}</div>
);
const CARDS = [
  { k: 'Relatório', t: 'Ocupação por unidade', b: '30 dias · PDF e Excel\nTaxa média da rede: 71,0%', tag: 'dado fictício' },
  { k: 'Fiscalização', t: 'Limpeza das enfermarias', b: 'Conforme: 18\nPendente: 2 · Fotos: 4', tag: 'checklist' },
  { k: 'Mapa de leitos', t: 'Hospital Municipal A', body: <MiniBeds />, tag: 'ao vivo' },
  { k: 'Assistente', t: 'Pergunte sobre a rede', b: '“Qual unidade tem mais\nleitos bloqueados?”', tag: 'sem dados de pacientes' },
  { k: 'Auditoria', t: 'Quem acessou o quê', b: 'login · exportação · importação\nregistrados com data e IP', tag: 'LGPD' },
  { k: 'Integração', t: 'Importação CSV / Excel', b: 'Duplicados descartados\nColunas pessoais removidas', tag: 'somente leitura' },
];
function Strip({ cards, dir, stripRef }) {
  return (
    <div className="lp-strip" ref={stripRef} data-dir={dir}>
      {[0, 1, 2].map((s) => (
        <div className="lp-set" key={s} aria-hidden={s > 0 ? 'true' : undefined}>
          {cards.map((c, i) => (
            <article className="lp-card" key={i}>
              <small>{c.k}</small><h3>{c.t}</h3>
              {c.body || <pre>{c.b}</pre>}
              <em>{c.tag}</em>
            </article>
          ))}
        </div>
      ))}
    </div>
  );
}
function Marquee({ topRef, botRef, secRef }) {
  return (
    <section className="lp-marquee" ref={secRef} aria-label="Recursos do sistema">
      <Strip cards={CARDS} dir="r" stripRef={topRef} />
      <Strip cards={[...CARDS].reverse()} dir="l" stripRef={botRef} />
    </section>
  );
}

/* ---------- Painel (mockup em HTML/CSS que se monta) ---------- */
const DESC = 'Inspeção semanal da UTI adulta. Checklist de higienização, estoque de EPI e conferência dos leitos, com fotos e parecer do fiscal.';
const LIST = [
  ['Hospital Municipal A', 'UTI adulta', 'ok'], ['Hospital Municipal A', 'Enfermaria 2', 'warn'], ['Hospital Municipal B', 'Pronto-socorro', 'ok'],
  ['UPA Centro', 'Sala de observação', 'ok'], ['UPA Norte', 'Sala vermelha', 'bad'], ['UBS Jardim', 'Farmácia', 'ok'],
  ['UBS Vila Nova', 'Recepção', 'warn'], ['Hospital Municipal C', 'Maternidade', 'ok'],
];
const VERSOES = ['v3 · parecer final emitido', 'v2 · fotos anexadas', 'v1 · checklist iniciado'];

function Workspace() {
  const [ref, seen] = useInView('0px 0px -20% 0px');
  const n = useTypewriter(DESC, seen);
  const mock = useRef(null);
  const onMove = (e) => {
    if (!isDesktop() || reducedMotion() || !mock.current) return;
    const r = mock.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    const s = mock.current.style;
    s.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`); s.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
    s.setProperty('--mx', `${(x * 100).toFixed(1)}%`); s.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };
  const onLeave = () => { const s = mock.current?.style; if (s) { s.setProperty('--ry', '0deg'); s.setProperty('--rx', '0deg'); } };
  return (
    <section className="lp-section lp-work" id="painel">
      <div className="lp-work-grid">
        <div className="lp-work-text">
          <span className="lp-eyebrow reveal">Painel de fiscalização</span>
          <h2 className="lp-h2 reveal"><span className="soft">Tudo da rede num só lugar.</span> <span className="strong">Sem trocar de sistema.</span></h2>
          <p className="lp-p reveal">Unidades, leitos e fiscalizações organizados por perfil de acesso. Cada pessoa vê só o que o seu cargo permite.</p>
          <p className="lp-p more reveal">O fiscal registra a vistoria pelo celular, com fotos, e o parecer sai em PDF no mesmo dia.</p>
          <p className="lp-p more reveal">Os números vêm da importação do GMUS por canais oficiais e autorizados. O SIGRUS apenas lê.</p>
        </div>
        <div className={`lp-mock-wrap ${seen ? 'built' : ''}`} ref={ref} onPointerMove={onMove} onPointerLeave={onLeave}>
          <div className="lp-mock" ref={mock}>
            <div className="lp-mock-light" />
            <div className="m-top"><img src="/logo.png" alt="" /><span className="m-search"><Ic n="search" size={14} /><em>Buscar unidade ou checklist</em></span><Ic n="bell" size={16} /></div>
            <div className="m-body">
              <aside className="m-side">
                {[['Hospitais', 5], ['UPAs', 2], ['UBS', 10], ['Fiscalizações', 34], ['Relatórios', 12]].map(([a, b]) => <div key={a}><span>{a}</span><b>{b}</b></div>)}
              </aside>
              <div className="m-list">
                {LIST.map(([u, s, st], i) => (
                  <div className={`m-item ${i === 0 ? 'sel' : ''} ${i >= 2 ? 'hide-m' : ''} ${i === 2 ? 'fade-m' : ''}`} key={i} style={{ '--i': i }}>
                    <i className={st} /><div><b>{u}</b><small>{s}</small></div>
                  </div>
                ))}
              </div>
              <div className="m-detail">
                <h4>UTI adulta · Hospital Municipal A</h4>
                <div className="m-meta"><span>Fiscal<b>Perfil fiscal</b></span><span>Status<b>Conforme</b></span><span>Fotos<b>4</b></span></div>
                <p>
                  <span>{DESC.slice(0, n)}</span>
                  {n < DESC.length || !seen ? <i className="caret" /> : <i className="caret blink" />}
                  <span className="ghost">{DESC.slice(n)}</span>
                </p>
                <div className="m-vers">{VERSOES.map((v, i) => <div key={i} style={{ '--v': i }}><i />{v}</div>)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="lp-feats">
        {[['bed', 'Mapa de leitos', 'Disponível, ocupado, bloqueado e em manutenção, por unidade.'],
          ['file', 'Relatórios em PDF e Excel', 'Exportação com cabeçalho institucional e auditoria.'],
          ['spark', 'Assistente local', 'Responde sobre a rede. Não opina em decisão clínica.']].map(([i, t, d], k) => (
          <div className="lp-feat reveal" key={t} style={{ '--reveal-delay': `${k * 120}ms` }}>
            <span className="glass ico"><Ic n={i} /></span><div><h3>{t}</h3><p>{d}</p></div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Números ---------- */
function Num({ to, label, suffix = '' }) {
  const [ref, seen] = useInView('0px 0px -15% 0px');
  const val = useCountUp(to, seen);
  const box = useRef(null);
  const move = (e) => {
    if (!isDesktop() || !box.current) return;
    const r = box.current.getBoundingClientRect();
    box.current.style.setProperty('--gx', `${e.clientX - r.left}px`); box.current.style.setProperty('--gy', `${e.clientY - r.top}px`);
  };
  const leave = () => { box.current?.style.setProperty('--gx', '90%'); box.current?.style.setProperty('--gy', '0%'); };
  return (
    <div ref={(el) => { box.current = el; ref.current = el; }} className="lp-stat reveal" onPointerMove={move} onPointerLeave={leave}>
      <div className="num"><span ref={val}>0</span>{suffix}</div><p>{label}</p>
    </div>
  );
}
const Txt = ({ big, label }) => {
  const box = useRef(null);
  const move = (e) => { if (!isDesktop() || !box.current) return; const r = box.current.getBoundingClientRect(); box.current.style.setProperty('--gx', `${e.clientX - r.left}px`); box.current.style.setProperty('--gy', `${e.clientY - r.top}px`); };
  const leave = () => { box.current?.style.setProperty('--gx', '90%'); box.current?.style.setProperty('--gy', '0%'); };
  return <div ref={box} className="lp-stat reveal" onPointerMove={move} onPointerLeave={leave}><div className="big">{big}</div><p>{label}</p></div>;
};
function Stats() {
  return (
    <section className="lp-section lp-stats">
      <h2 className="lp-h2 center reveal"><span className="soft">Menos planilha solta.</span> <span className="strong">Mais controle da rede.</span></h2>
      <div className="lp-stat-grid">
        <Num to={335} label="leitos no mapa da base de demonstração" />
        <Txt big="Somente leitura em relação ao GMUS." label="Nenhuma gravação no sistema oficial." />
        <Txt big="Sem dados de pacientes." label="Só indicadores agregados por unidade." />
        <Num to={17} label="unidades na rede: hospitais, UPAs e UBS" />
      </div>
      <small className="lp-note reveal">Números da base fictícia de demonstração.</small>
    </section>
  );
}

/* ---------- Como funciona ---------- */
const STEPS = [
  ['import', 'Importar', 'Arquivo CSV ou Excel, ou API oficial quando o fornecedor liberar.'],
  ['check', 'Fiscalizar', 'Checklist no celular, com fotos, e parecer assinado pelo fiscal.'],
  ['grid', 'Consolidar', 'Mapa de leitos e indicadores por unidade, atualizados.'],
  ['file', 'Reportar', 'PDF e Excel prontos para gestão e controle.'],
];
function How() {
  return (
    <section className="lp-section lp-how" id="como">
      <h2 className="lp-h2 center reveal"><span className="soft">Do dado ao relatório</span><br /><span className="grad">em quatro passos.</span></h2>
      <div className="lp-steps">
        {STEPS.map(([i, t, d], k) => (
          <div className="lp-step reveal" key={t} style={{ '--reveal-delay': `${200 + k * 150}ms` }}>
            <div className="in"><span className="n">0{k + 1}</span><Ic n={i} size={26} /><h3>{t}</h3><p>{d}</p></div>
          </div>
        ))}
      </div>
      <div className="lp-how-foot reveal"><Mark className="sm" /><span>Cada passo fica registrado na trilha de auditoria.</span></div>
    </section>
  );
}

/* ---------- Princípios ---------- */
const PRINC = [['eye', 'Só leitura', 'O SIGRUS consulta o GMUS por meios autorizados. Não escreve nele.'], ['lock', 'Sem dados de pacientes', 'Colunas pessoais são removidas na importação.'], ['shield', 'Tudo auditado', 'Acessos, exportações e importações ficam registrados.']];
function Why({ secRef, markRef }) {
  return (
    <section className="lp-section lp-why" id="porque" ref={secRef}>
      <div className="lp-why-mark" ref={markRef}><Mark /></div>
      <h2 className="lp-giant"><span className="reveal soft">Dado de saúde é</span><span className="reveal shine" style={{ '--reveal-delay': '150ms' }}>responsabilidade pública.</span></h2>
      <p className="lp-p center reveal">Perfis de acesso, sessão com tempo limite, limite de tentativas de login e exportação restrita. A segurança vem antes do recurso.</p>
      <div className="lp-princ">
        {PRINC.map(([i, t, d], k) => (
          <div className="reveal" key={t} style={{ '--reveal-delay': `${k * 140}ms` }}><Ic n={i} /><h3>{t}</h3><p>{d}</p></div>
        ))}
      </div>
    </section>
  );
}

/* ---------- CTA e rodapé ---------- */
function Cta() {
  return (
    <section className="lp-cta-wrap">
      <div className="lp-cta">
        <img className="reveal" src="/logo.png" alt="" />
        <h2 className="reveal" style={{ '--reveal-delay': '100ms' }}>Pronto para fiscalizar?</h2>
        <p className="reveal" style={{ '--reveal-delay': '200ms' }}>Entre com o seu perfil e acesse o painel da Secretaria de Saúde.</p>
        <div className="row reveal" style={{ '--reveal-delay': '300ms' }}>
          <a className="lp-btn dark" href={ENTRAR_URL}><span>Entrar no sistema</span><i className="dot"><Ic n="arrow" size={16} /></i></a>
          <a className="lp-btn pale" href="#porque"><span>Segurança e LGPD</span></a>
        </div>
        <hr /><small className="reveal" style={{ '--reveal-delay': '400ms' }}>Acesso restrito a servidores autorizados.</small>
      </div>
    </section>
  );
}
function Footer() {
  return (
    <footer className="lp-foot">
      <div className="lp-foot-in">
        <div className="lp-foot-brand">
          <a className="lp-logo" href="#topo"><img src="/logo.png" alt="" /><b>SIGRUS</b></a>
          <p>Sistema Integrado de Gestão de Relatórios e Unidades de Saúde. Prefeitura Municipal de Rondonópolis, MT.</p>
        </div>
        <div className="lp-cols">
          <div><h5>Sistema</h5><a href={ENTRAR_URL}>Entrar</a><a href="#painel">Painel</a><a href="#como">Como funciona</a></div>
          <div><h5>Princípios</h5><a href="#porque">Só leitura</a><a href="#porque">Sem dados de pacientes</a><a href="#porque">Auditoria</a></div>
        </div>
      </div>
      <div className="lp-copy">© 2026 Prefeitura Municipal de Rondonópolis · Secretaria de Saúde</div>
      <div className="lp-foot-word" aria-hidden="true">SIGRUS</div>
    </footer>
  );
}

/* ---------- Página ---------- */
export default function Landing() {
  const root = useRef(null); const spinRef = useRef(null);
  const topRef = useRef(null); const botRef = useRef(null); const marqRef = useRef(null);
  const whySec = useRef(null); const whyMark = useRef(null);
  const [desk, setDesk] = useState(isDesktop());
  useReveal(root);

  useEffect(() => {
    const prev = [document.documentElement.style.background, document.title];
    document.documentElement.style.background = '#0f2924'; document.title = 'SIGRUS · Gestão de Relatórios e Unidades de Saúde';
    const mql = matchMedia('(min-width: 901px)'); const f = () => setDesk(mql.matches);
    mql.addEventListener('change', f);
    return () => { mql.removeEventListener('change', f); document.documentElement.style.background = prev[0]; document.title = prev[1]; };
  }, []);

  // um único listener de scroll, passivo, que junta os eventos num requestAnimationFrame
  useEffect(() => {
    if (reducedMotion()) return undefined;
    const m = { top: 0, h: 0, set: 0, wTop: 0, wH: 0 };
    const measure = () => {
      const sy = window.scrollY;
      if (marqRef.current) { const r = marqRef.current.getBoundingClientRect(); m.top = r.top + sy; const set = topRef.current?.firstElementChild; m.set = set ? set.offsetWidth : 0; }
      if (whySec.current) { const r = whySec.current.getBoundingClientRect(); m.wTop = r.top + sy; m.wH = r.height; }
    };
    let raf = 0;
    const frame = () => {
      raf = 0; const sy = window.scrollY; const vh = window.innerHeight; const d = isDesktop();
      if (spinRef.current) spinRef.current.style.setProperty('--spin', d ? clamp(sy / vh, 0, 1).toFixed(4) : '0');
      if (d && m.set && topRef.current && botRef.current) {
        const off = (((sy - m.top + vh) * 0.3) % m.set + m.set) % m.set;
        topRef.current.style.transform = `translate3d(${(off - m.set).toFixed(1)}px,0,0)`;
        botRef.current.style.transform = `translate3d(${(-off).toFixed(1)}px,0,0)`;
      }
      if (d && whyMark.current && m.wH) {
        const p = clamp((sy + vh - m.wTop) / (vh + m.wH), 0, 1);
        whyMark.current.style.transform = `translate3d(0,${((p - 0.5) * 140).toFixed(1)}px,0) rotate(${(p * 14 - 7).toFixed(1)}deg) scale(${(0.92 + p * 0.16).toFixed(3)})`;
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const onResize = () => { measure(); onScroll(); };
    measure(); frame();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const t = setTimeout(onResize, 600); // fontes/imagens podem mudar as alturas
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); clearTimeout(t); if (raf) cancelAnimationFrame(raf); };
  }, [desk]);

  return (
    <div className={`lp-root ${reducedMotion() ? 'rm' : ''}`} ref={root} id="topo">
      <div className="lp-grain" aria-hidden="true" />
      <Hero spinRef={spinRef} />
      {desk && <Marquee topRef={topRef} botRef={botRef} secRef={marqRef} />}
      <Workspace />
      <Stats />
      <How />
      <Why secRef={whySec} markRef={whyMark} />
      <Cta />
      <Footer />
    </div>
  );
}
