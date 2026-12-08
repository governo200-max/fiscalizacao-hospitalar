import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isDesktop = () => typeof matchMedia === 'function' && matchMedia('(min-width: 901px)').matches;

/** Um único IntersectionObserver para todos os .reveal da página (threshold 0, margem negativa embaixo). */
export function useReveal(rootRef) {
  useEffect(() => {
    const els = rootRef.current ? [...rootRef.current.querySelectorAll('.reveal')] : [];
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0, rootMargin: '0px 0px -10% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [rootRef]);
}

/** true quando o elemento entra na tela (uma vez). */
export function useInView(margin = '0px 0px -20% 0px') {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0, rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, seen];
}

/** Conta de 0 até `to` (easeOutCubic) escrevendo direto no elemento, sem re-render. */
export function useCountUp(to, active, ms = 1200) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!active) { el.textContent = reducedMotion() ? String(to) : '0'; return undefined; }
    if (reducedMotion()) { el.textContent = String(to); return undefined; }
    let raf; const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / ms);
      el.textContent = String(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, active, ms]);
  return ref;
}

/** Texto digitado: devolve quantas letras já estão visíveis. */
export function useTypewriter(text, active, delay = 550, speed = 30) {
  const [n, setN] = useState(reducedMotion() ? text.length : 0);
  useEffect(() => {
    if (!active || reducedMotion()) { if (reducedMotion()) setN(text.length); return undefined; }
    let i = 0; let iv;
    const to = setTimeout(() => { iv = setInterval(() => { i += 1; setN(i); if (i >= text.length) clearInterval(iv); }, speed); }, delay);
    return () => { clearTimeout(to); clearInterval(iv); };
  }, [text, active, delay, speed]);
  return n;
}
