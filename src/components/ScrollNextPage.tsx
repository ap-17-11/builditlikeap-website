import { useEffect, useRef, useState } from 'react';
import { useMedia } from './hooks';

/**
 * Desktop only. Scrolling past the bottom (or top) of a page fades in a growing
 * label over a white backdrop, then opens the next (or previous) page.
 */
interface Props { label: string; nextPath?: string; prevLabel?: string; prevPath?: string; threshold?: number }
const BASE_FONT = 32;

export default function ScrollNextPage({ label, nextPath = '', prevLabel = '', prevPath = '', threshold = 1800 }: Props) {
  const small = useMedia('(max-width: 1199.98px)');
  const [display, setDisplay] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const [maxFont, setMaxFont] = useState(400);
  const text = useRef<HTMLDivElement>(null);
  const fontRef = useRef(BASE_FONT);
  const activeLabel = dir === 'next' ? label : prevLabel;

  useEffect(() => {
    if (small) return;
    const measure = () => {
      // the label may already be enlarged, so scale its width back to the base size
      const w = (text.current?.offsetWidth || 0) * (BASE_FONT / fontRef.current);
      if (w > 0) setMaxFont(Math.max(BASE_FONT, (window.innerWidth * 0.9 * BASE_FONT) / w));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeLabel, small]);

  useEffect(() => {
    if (small) return;
    let target = 0, shown = 0, navigating = false, raf = 0, timer = 0, touchY: number | null = null;
    const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    const go = (path: string) => { navigating = true; timer = window.setTimeout(() => { window.location.href = path; }, 550); };
    const setTarget = (delta: number) => {
      const next = Math.max(-threshold, Math.min(threshold, target + delta));
      if (next === target) return;
      target = next;
      setDir(next >= 0 ? 'next' : 'prev');
      if (next >= threshold && nextPath) go(nextPath);
      else if (next <= -threshold && prevPath) go(prevPath);
    };
    const apply = (delta: number) => {
      if (navigating) return;
      if (target !== 0) setTarget(delta);
      else if (delta > 0 && nextPath && atBottom()) setTarget(delta);
      else if (delta < 0 && prevPath && window.scrollY <= 4) setTarget(delta);
    };
    const wheel = (e: WheelEvent) => apply(e.deltaY);
    const start = (e: TouchEvent) => { touchY = e.touches[0].clientY; };
    const move = (e: TouchEvent) => {
      if (touchY == null) return;
      const y = e.touches[0].clientY;
      apply(touchY - y);
      touchY = y;
    };
    const end = () => { touchY = null; };
    // coming back with the browser's Back button restores the page: clear the overlay
    const reset = () => { target = 0; shown = 0; navigating = false; setDisplay(0); };
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end, { passive: true });
    window.addEventListener('pageshow', reset);
    const tick = () => {
      const goal = Math.abs(target) / threshold;
      shown += (goal - shown) * 0.12;
      if (Math.abs(goal - shown) < 0.0008) shown = goal;
      setDisplay(shown);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('pageshow', reset);
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [small, nextPath, prevPath, threshold]);

  if (small) return null;
  const eased = display * display * (3 - 2 * display);
  const font = Math.min(BASE_FONT + eased * (maxFont - BASE_FONT) * 0.86, maxFont);
  fontRef.current = font;
  return (
    <div style={{ width: '100%', height: 0 }}>
      <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 9999, overflow: 'hidden', visibility: display <= 0.001 ? 'hidden' : 'visible', background: `rgba(var(--bg-rgb),${Math.min(1, eased * 1.15)})` }}>
        <div ref={text} style={{ fontWeight: 700, fontSize: font, letterSpacing: '-0.02em', color: 'var(--accent)', textAlign: 'center', whiteSpace: 'nowrap', opacity: Math.min(1, eased * 2.5) }}>
          {activeLabel}
        </div>
      </div>
    </div>
  );
}
