import { useEffect, useRef, useState } from 'react';
import { useMedia } from './hooks';

/** Accent dot that morphs into a cross over links, buttons and images. Mouse only. */
const DOT = 18, CROSS = 30, THICK = 4, SMOOTH = 0.45, COLOR = 'var(--accent)';
const ACCENT = { r: 250, g: 90, b: 0 };
const INTERACTIVE = 'a, button, img, video, summary, [role="button"], [role="link"], [data-highlight="true"], [tabindex]:not([tabindex="-1"])';
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

function isAccentSurface(el: Element): boolean {
  if (el.closest('canvas')) return true;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const m = getComputedStyle(node).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) continue;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if ((p.length > 3 ? p[3] : 1) > 0.5) return Math.hypot(p[0] - ACCENT.r, p[1] - ACCENT.g, p[2] - ACCENT.b) < 120;
  }
  return false;
}

export default function CustomCursor() {
  const enabled = useMedia('(hover: hover) and (pointer: fine)');
  const [visible, setVisible] = useState(false);
  const [cross, setCross] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [onAccent, setOnAccent] = useState(false);
  const mover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const target = { x: -100, y: -100 }, current = { x: -100, y: -100 };
    let seen = false, last: Element | null = null, raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      target.x = e.clientX; target.y = e.clientY;
      if (!seen) { seen = true; current.x = e.clientX; current.y = e.clientY; }
      setVisible(true);
      const el = e.target as Element | null;
      if (el?.closest && el !== last) {
        last = el;
        if (el.closest('input, textarea, select')) { setVisible(false); setCross(false); }
        else { setCross(!!el.closest(INTERACTIVE)); setOnAccent(isAccentSurface(el)); }
      }
    };
    const down = () => setPressed(true), up = () => setPressed(false);
    const out = (e: MouseEvent) => { if (!e.relatedTarget) setVisible(false); };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('pointerup', up, { passive: true });
    document.addEventListener('mouseout', out);
    const tick = () => {
      current.x += (target.x - current.x) * SMOOTH;
      current.y += (target.y - current.y) * SMOOTH;
      if (Math.abs(target.x - current.x) < 0.05) current.x = target.x;
      if (Math.abs(target.y - current.y) < 0.05) current.y = target.y;
      if (mover.current) mover.current.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      document.removeEventListener('mouseout', out);
      cancelAnimationFrame(raf);
    };
  }, [enabled]);

  if (!enabled) return null;
  const fill = onAccent ? '#FFFFFF' : COLOR;
  const ring = onAccent ? COLOR : '#FFFFFF';
  const bar = { position: 'absolute' as const, background: fill, borderRadius: THICK, transition: 'background 0.15s ease' };
  return (
    <>
      <style>{`html, html *:not(input):not(textarea):not(select) { cursor: none !important; }`}</style>
      <div ref={mover} style={{ position: 'fixed', left: 0, top: 0, width: 0, height: 0, pointerEvents: 'none', zIndex: 2147483647, opacity: visible ? 1 : 0, transition: 'opacity 0.2s ease', willChange: 'transform' }}>
        <div style={{ position: 'absolute', left: -DOT / 2, top: -DOT / 2, width: DOT, height: DOT, borderRadius: '50%', background: fill, boxShadow: `0 0 0 1.5px ${ring}`, opacity: cross ? 0 : 1, transform: `scale(${cross ? 0.2 : pressed ? 0.75 : 1})`, transition: `transform 0.25s ${EASE}, opacity 0.18s ease, background 0.15s ease, box-shadow 0.15s ease` }} />
        <div style={{ position: 'absolute', left: -CROSS / 2, top: -CROSS / 2, width: CROSS, height: CROSS, opacity: cross ? 1 : 0, filter: `drop-shadow(0 0 0.6px ${ring}) drop-shadow(0 0 0.6px ${ring}) drop-shadow(0 0 0.6px ${ring})`, transform: `rotate(${cross ? 0 : -90}deg) scale(${cross ? (pressed ? 0.8 : 1) : 0.3})`, transition: `transform 0.3s ${EASE}, opacity 0.18s ease` }}>
          <div style={{ ...bar, left: 0, top: '50%', width: '100%', height: THICK, marginTop: -THICK / 2 }} />
          <div style={{ ...bar, top: 0, left: '50%', height: '100%', width: THICK, marginLeft: -THICK / 2 }} />
        </div>
      </div>
    </>
  );
}
