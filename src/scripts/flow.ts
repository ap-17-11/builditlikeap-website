/**
 * Continuous scroll as stacked sheets: Home, About, Works and Contact are sheets of one page.
 *
 * Every sheet but the last is pinned (position: sticky), so the next sheet is pulled up over it. While it is being
 * covered a sheet drifts up a little and darkens, which gives the sense of depth. Each sheet has its own background,
 * and its moving gradient (SheetBackground) only exists while the sheet can be seen.
 *
 * This file also keeps the nav, the address bar, the page title and the Grid/Globe switch in step.
 */
export interface FlowState { active: boolean[] }
type Listener = (s: FlowState) => void;
interface Store { state: FlowState; listeners: Set<Listener> }
const W = window as unknown as { __flowStore?: Store };
const store: Store = (W.__flowStore ??= { state: { active: [true] }, listeners: new Set() });
const publish = (next: FlowState) => { store.state = next; store.listeners.forEach((l) => l(next)); };

const root = document.querySelector<HTMLElement>('.flow');
if (root) init(root);

function init(flow: HTMLElement) {
  const secs = [...flow.querySelectorAll<HTMLElement>('.fsec')];
  const dims = secs.map((s) => s.querySelector<HTMLElement>(':scope > .fdim'));
  const last = secs.length - 1;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const norm = (p: string) => p.replace(/\/+$/, '') || '/';
  const works = secs.findIndex((s) => s.dataset.flow === 'works');
  const frameEl = () => secs[works]?.querySelector<HTMLElement>('.globe-page');
  const view = () => frameEl()?.dataset.view === 'grid' ? 'grid' : 'globe';
  const pathOf = (i: number) => norm((i === works && view() === 'globe' ? secs[i].dataset.pathGlobe : secs[i].dataset.path) ?? '/');
  const matches = (i: number, p: string) => norm(p) === norm(secs[i].dataset.path ?? '/') || (i === works && norm(p) === norm(secs[i].dataset.pathGlobe ?? '') || (i === works && norm(p).endsWith('/works/grid')));

  let tops: number[] = [];
  let vh = innerHeight;
  const covered = secs.map(() => false);
  const measure = () => {
    vh = innerHeight;
    let y = flow.getBoundingClientRect().top + scrollY;
    tops = secs.map((s, i) => {
      const t = y, h = s.offsetHeight;
      y += h + (i < last ? parseFloat(getComputedStyle(s).marginBottom) || 0 : 0);
      // a sheet taller than the screen is pinned by its bottom edge, so its end is seen before the next sheet covers it
      if (i < last) s.style.top = `${Math.min(0, vh - h)}px`;
      return t;
    });
  };

  let current = -1;
  let ticking = false;
  let settle: number | undefined;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));

  const frame = () => {
    ticking = false;
    const y0 = scrollY;

    // the sheet that is being covered drifts up and darkens
    const active: boolean[] = [];
    for (let i = 0; i <= last; i++) {
      let p = 0, edge = Infinity;
      if (i < last) { edge = tops[i + 1] - y0; p = clamp((vh - edge) / vh); }
      if (!reduce) secs[i].style.transform = p > 0 ? `translate3d(0, ${(-p * vh * 0.1).toFixed(1)}px, 0)` : '';
      const d = dims[i]; if (d) d.style.opacity = (p * 0.45).toFixed(3);
      const hidden = edge < -vh * 0.15;
      if (hidden !== covered[i]) { covered[i] = hidden; secs[i].toggleAttribute('data-covered', hidden); secs[i].dispatchEvent(new CustomEvent('flowcover', { detail: hidden })); }
      // a sheet's gradient only draws while the sheet is on screen (or a few pixels from it)
      active[i] = tops[i] - y0 < vh * 0.96 && edge > -vh * 0.15;
    }
    const prev = store.state.active;
    if (active.length !== prev.length || active.some((a, i) => a !== prev[i])) publish({ active });

    // the nav takes the theme of the sheet under it
    let k = 0;
    for (let i = 0; i <= last; i++) if (tops[i] <= y0 + 48) k = i;
    const navTheme = secs[k].dataset.theme === 'dark' ? 'dark' : 'orange';
    if (document.documentElement.dataset.theme !== navTheme) document.documentElement.dataset.theme = navTheme;

    // the sheet at the middle of the screen is the current one
    const mid = y0 + vh * 0.5;
    let idx = 0;
    for (let i = 0; i <= last; i++) if (tops[i] <= mid) idx = i;
    if (innerHeight + y0 >= document.documentElement.scrollHeight - 2) idx = last;
    if (idx !== current) {
      current = idx;
      syncNav();
      document.title = secs[idx].dataset.title ?? document.title;
    }
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      const p = pathOf(current);
      if (norm(location.pathname) !== p) history.replaceState(null, '', p + location.search);
    }, 180);
  };
  const syncNav = () => {
    document.querySelectorAll<HTMLAnchorElement>('.nav__links a').forEach((a) => {
      if (current >= 0 && matches(current, new URL(a.href, location.href).pathname)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  };
  const schedule = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };

  // a page opened on a sheet stays aligned to it while images and fonts settle, until you scroll yourself
  const startIdx = Math.max(0, secs.findIndex((s) => s.dataset.flow === flow.dataset.start));
  let touched = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, () => { touched = true; }, { passive: true, once: true }));
  const align = () => { if (!touched && startIdx > 0 && Math.abs(scrollY - tops[startIdx]) > 1) scrollTo(0, tops[startIdx]); };

  measure();
  frame();
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', () => { measure(); schedule(); });
  new ResizeObserver(() => { measure(); schedule(); }).observe(flow);
  secs.forEach((s) => new ResizeObserver(() => { measure(); schedule(); }).observe(s));
  addEventListener('load', () => { measure(); align(); schedule(); });
  [300, 900, 2000].forEach((t) => setTimeout(() => { measure(); align(); schedule(); }, t));

  // Pages settle into place: when scrolling stops with the next sheet half way over this one, it finishes the move
  // (or goes back), so a sheet is never left lying across another. Not while a finger or the mouse is down.
  let holding = false, snapTimer: number | undefined, snapping = false;
  addEventListener('pointerdown', () => { holding = true; }, { passive: true });
  addEventListener('pointerup', () => { holding = false; queueSnap(); }, { passive: true });
  addEventListener('pointercancel', () => { holding = false; queueSnap(); }, { passive: true });
  addEventListener('touchend', () => { holding = false; queueSnap(); }, { passive: true });
  function queueSnap() { clearTimeout(snapTimer); snapTimer = window.setTimeout(snapNow, 170); }
  function snapNow() {
    if (holding || snapping) { queueSnap(); return; }
    const y0 = scrollY;
    for (let i = 0; i < last; i++) {
      const a = tops[i + 1] - vh, b = tops[i + 1];
      if (y0 > a + 6 && y0 < b - 6) {
        const to = (y0 - a) / (b - a) > 0.38 ? b : a;
        snapping = true;
        scrollTo({ top: to, behavior: reduce ? 'auto' : 'smooth' });
        window.setTimeout(() => { snapping = false; }, reduce ? 50 : 700);
        return;
      }
    }
  }
  addEventListener('scroll', () => { if (!snapping) queueSnap(); }, { passive: true });

  // Grid / Globe: the same sheet, a different view, so the page keeps flowing on to Contact
  const setView = (v: 'grid' | 'globe') => {
    const f = frameEl(); if (!f || f.dataset.view === v) return;
    f.dataset.view = v;
    f.querySelectorAll<HTMLAnchorElement>('.seg a').forEach((a) => {
      const isGlobe = norm(new URL(a.href, location.href).pathname).endsWith('/globe');
      if ((v === 'globe') === isGlobe) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    measure();
    scrollTo({ top: tops[works], behavior: 'auto' });
    history.replaceState(null, '', pathOf(works) + location.search);
    schedule();
  };
  if (works >= 0) setView(new URL(location.href).pathname.replace(/\/$/, '').endsWith('/globe') ? 'globe' : view());

  // links to a sheet of this page scroll instead of loading
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target === '_blank' || a.origin !== location.origin) return;
    const i = secs.findIndex((_, n) => matches(n, a.pathname));
    if (i < 0) return;
    e.preventDefault();
    if (a.closest('.seg')) { setView(norm(a.pathname).endsWith('/globe') ? 'globe' : 'grid'); return; }
    if (i === works && norm(a.pathname).endsWith('/globe')) setView('globe');
    measure();
    scrollTo({ top: i === 0 ? 0 : tops[i], behavior: reduce ? 'auto' : 'smooth' });
  });
}

export const subscribeFlow = (l: Listener) => { store.listeners.add(l); return () => { store.listeners.delete(l); }; };
export const getFlow = () => store.state;
