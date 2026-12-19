/**
 * Continuous scroll: Home, About, Works and Contact are sections of one page.
 *
 * The background is fixed. Where two neighbouring sections have different themes, the dark gradient is revealed
 * through a soft-edged mask whose edge is pinned to the section boundary, so the colour change travels with the
 * content instead of cutting between pages. Text never sits in the soft part (the sections keep it clear).
 *
 * This file also keeps the nav, the address bar and the page title in step with the section you are in.
 */
export interface FlowState { mask: string; mountDark: boolean; mountOrange: boolean }
type Listener = (s: FlowState) => void;
interface Store { state: FlowState; listeners: Set<Listener> }
const W = window as unknown as { __flowStore?: Store };
const store: Store = (W.__flowStore ??= { state: { mask: '', mountDark: false, mountOrange: true }, listeners: new Set() });
const publish = (next: FlowState) => {
  store.state = next;
  store.listeners.forEach((l) => l(next));
};

const root = document.querySelector<HTMLElement>('.flow');
if (root) init(root);

function init(flow: HTMLElement) {
  const secs = [...flow.querySelectorAll<HTMLElement>('.fsec')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const norm = (p: string) => p.replace(/\/+$/, '') || '/';
  const pathOf = (s: HTMLElement) => norm(s.dataset.path ?? '/');
  const dark = (s: HTMLElement) => (s.dataset.theme === 'dark' ? 1 : 0);

  const fallback = document.querySelector<HTMLElement>('.flow-fallback');
  let tops: number[] = [];
  let vh = innerHeight;
  const measure = () => { tops = secs.map((s) => s.getBoundingClientRect().top + scrollY); vh = innerHeight; };

  // each change of theme gets a soft zone in the bottom padding of the section that is leaving, so it is kept clear of text
  const zones = () => secs.slice(1).flatMap((s, i) => {
    const a = dark(secs[i]), b = dark(s);
    if (a === b) return [];
    const y = tops[i + 1];
    return [{ z0: y - vh * 0.2, z1: y, a, b }];
  });
  const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (t * 6 - 15) + 10); };
  const darkAt = (zs: ReturnType<typeof zones>, y: number) => {
    let v = dark(secs[0]);
    for (const z of zs) {
      if (y >= z.z1) v = z.b;
      else if (y > z.z0) { v = z.a + (z.b - z.a) * ease((y - z.z0) / (z.z1 - z.z0)); break; }
      else break;
    }
    return v;
  };

  let current = -1;
  let ticking = false;
  let settle: number | undefined;

  const frame = () => {
    ticking = false;
    const zs = zones();
    const y0 = scrollY;

    // the mask: dark where the dark gradient shows, with the eased soft edges sampled into stops
    const pts = new Set<number>([0, vh]);
    for (const z of zs) for (let i = 0; i <= 8; i++) { const p = z.z0 + ((z.z1 - z.z0) * i) / 8 - y0; if (p > 0 && p < vh) pts.add(Math.round(p)); }
    const stops = [...pts].sort((a, b) => a - b).map((p) => `rgba(0,0,0,${darkAt(zs, y0 + p).toFixed(3)}) ${p}px`);
    const mask = `linear-gradient(to bottom, ${stops.join(',')})`;

    // which layers need to exist: the ones on screen, plus the next one a screen away so it is ready before it shows
    let lo = 1, hi = 0;
    for (let i = 0; i <= 12; i++) { const v = darkAt(zs, y0 - vh * 0.8 + ((vh * 2.6) * i) / 12); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (fallback) { fallback.style.setProperty('mask-image', mask); fallback.style.setProperty('-webkit-mask-image', mask); }
    const s = store.state;
    const mountDark = hi > 0, mountOrange = lo < 1;
    if (mask !== s.mask || mountDark !== s.mountDark || mountOrange !== s.mountOrange) publish({ mask, mountDark, mountOrange });

    // the nav takes the theme of what is behind it
    const navTheme = darkAt(zs, y0 + 48) > 0.5 ? 'dark' : 'orange';
    if (document.documentElement.dataset.theme !== navTheme) document.documentElement.dataset.theme = navTheme;

    // the section at the middle of the screen is the current one
    const mid = y0 + vh * 0.5;
    let idx = 0;
    for (let i = 0; i < secs.length; i++) if (tops[i] <= mid) idx = i;
    if (innerHeight + y0 >= document.documentElement.scrollHeight - 2) idx = secs.length - 1;
    if (idx !== current) {
      current = idx;
      document.querySelectorAll<HTMLAnchorElement>('.nav__links a').forEach((a) => {
        const on = norm(new URL(a.href, location.href).pathname) === pathOf(secs[idx]);
        if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      document.title = secs[idx].dataset.title ?? document.title;
    }
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      const p = pathOf(secs[current]);
      if (norm(location.pathname) !== p) history.replaceState(null, '', secs[current].dataset.path + location.search);
    }, 180);
  };
  const schedule = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };

  measure();
  frame();
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', () => { measure(); schedule(); });
  new ResizeObserver(() => { measure(); schedule(); }).observe(flow);
  addEventListener('load', () => { measure(); schedule(); });

  // links to a section of this page scroll instead of loading
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target === '_blank' || a.origin !== location.origin) return;
    const i = secs.findIndex((s) => pathOf(s) === norm(a.pathname));
    if (i < 0) return;
    e.preventDefault();
    measure();
    scrollTo({ top: i === 0 ? 0 : tops[i], behavior: reduce ? 'auto' : 'smooth' });
  });
}

export const subscribeFlow = (l: Listener) => { store.listeners.add(l); return () => { store.listeners.delete(l); }; };
export const getFlow = () => store.state;
