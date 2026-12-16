// An endless wall of projects. Drag, scroll or use the arrow keys in any direction.
// Tiles near the pointer swell, the rest step back, and the project name rides on the cursor.
// Only transforms are written per frame; sizes are set when the window changes.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mod = (a, n) => ((a % n) + n) % n;
const ease = (k, dt) => 1 - Math.pow(1 - k, dt * 60);
// width as a share of the cell, height / width, and an offset inside the cell
const SPEC = [[0.86, 1.28, 0.0, 0.04], [0.7, 0.8, 0.08, -0.1], [0.92, 1.0, -0.06, 0.06], [0.66, 1.4, 0.05, 0.0], [0.8, 0.9, -0.1, -0.06], [0.9, 1.25, 0.04, 0.08], [0.7, 1.0, 0.1, -0.04], [0.84, 1.3, -0.04, 0.02], [0.76, 0.82, 0.06, 0.1], [0.9, 1.1, -0.08, -0.08], [0.68, 1.35, 0.02, 0.05], [0.82, 0.95, -0.02, -0.02]];

export function initHome(root) {
  const $ = (s) => root.querySelector(s);
  const stage = $('[data-stage]'), glow = $('[data-glow]'), cursor = $('[data-cursor]'), curTxt = $('[data-cur-txt]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine) root.classList.add('has-cursor');
  const tiles = [...root.querySelectorAll('[data-tile]')].map((el, i) => ({ el, i, a: el.querySelector('a'), img: el.querySelector('img'), s: 1, ix: 0, iy: 0, bx: 0, by: 0, w: 0, h: 0 }));
  const N = tiles.length;
  if (!N) return;

  let W = innerWidth, H = innerHeight, Px = 1, Py = 1;
  let cam = { x: 0, y: 0 }, camT = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
  let mx = W / 2, my = H / 2, cx = mx, cy = my, gx = mx, gy = my, over = null, drag = null, suppress = false, last = 0, raf = 0, idle = 0;

  function layout() {
    W = innerWidth; H = innerHeight;
    const mob = W < 760, cols = mob ? 3 : 4, rows = Math.ceil(N / cols);
    const cw = (mob ? 0.62 : 0.34) * W, ch = (mob ? 0.34 : 0.46) * H;
    Px = cols * cw; Py = rows * ch;
    tiles.forEach((t) => {
      const [wf, ar, jx, jy] = SPEC[t.i % SPEC.length];
      const col = t.i % cols, row = (t.i / cols) | 0;
      t.w = Math.min(cw * wf, (ch * 0.9) / ar); t.h = t.w * ar;
      t.bx = col * cw + cw / 2 + jx * cw;
      t.by = row * ch + ch / 2 + jy * ch + (col % 2) * ch * 0.5;
      t.el.style.width = t.w.toFixed(1) + 'px'; t.el.style.height = t.h.toFixed(1) + 'px';
    });
  }
  layout();
  // start with the first project near the centre
  cam.x = camT.x = tiles[0].bx - W / 2 + 0; cam.y = camT.y = tiles[0].by - H / 2;
  addEventListener('resize', () => { layout(); kick(); });

  function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    // inertia after a drag, a slow drift when nothing is happening
    if (!drag) {
      camT.x += vel.x; camT.y += vel.y;
      vel.x *= Math.pow(0.94, dt * 60); vel.y *= Math.pow(0.94, dt * 60);
      if (Math.abs(vel.x) < 0.02) vel.x = 0; if (Math.abs(vel.y) < 0.02) vel.y = 0;
      if (!reduce && !over && !panelOpen && !vel.x && !vel.y) camT.x += 14 * dt;
    }
    const k = ease(0.1, dt);
    const pdx = camT.x - cam.x, pdy = camT.y - cam.y;
    cam.x += pdx * k; cam.y += pdy * k;
    cx += (mx - cx) * ease(0.2, dt); cy += (my - cy) * ease(0.2, dt);
    gx += (mx - gx) * ease(0.05, dt); gy += (my - gy) * ease(0.05, dt);
    const R = Math.min(W, H) * 0.3;
    const sx = clamp(pdx * 0.05, -9, 9), sy = clamp(pdy * 0.05, -9, 9);
    for (const t of tiles) {
      const x = mod(t.bx - cam.x + Px / 2, Px) - Px / 2 + W / 2;
      const y = mod(t.by - cam.y + Py / 2, Py) - Py / 2 + H / 2;
      const d = Math.hypot(x - cx, y - cy) / R;
      const want = fine ? 0.94 + 0.3 * Math.exp(-d * d * 1.6) : 1;
      t.s += (want - t.s) * ease(0.14, dt);
      t.el.style.transform = `translate3d(${(x - t.w / 2).toFixed(1)}px,${(y - t.h / 2).toFixed(1)}px,0) scale(${t.s.toFixed(4)})`;
      t.ix += (sx - t.ix) * ease(0.12, dt); t.iy += (sy - t.iy) * ease(0.12, dt);
      const hv = t === over ? 1.04 : 1;
      t.img.style.transform = `translate3d(${t.ix.toFixed(2)}%,${t.iy.toFixed(2)}%,0) scale(${hv})`;
    }
    glow.style.transform = `translate3d(${gx.toFixed(1)}px,${gy.toFixed(1)}px,0)`;
    if (fine) cursor.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
    // sleep once everything has settled, unless the slow drift is running
    const calm = Math.abs(pdx) < 0.05 && Math.abs(pdy) < 0.05 && !vel.x && !vel.y && Math.abs(mx - cx) < 0.3 && Math.abs(my - cy) < 0.3;
    raf = !reduce || !calm ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  // ---- input ----
  let panelOpen = false;
  addEventListener('wheel', (e) => { if (panelOpen) return; e.preventDefault(); camT.x += e.deltaX; camT.y += e.deltaY; kick(); }, { passive: false });
  let lx = 0, ly = 0, lt = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, moved: false }; lx = e.clientX; ly = e.clientY; lt = performance.now(); vel.x = vel.y = 0;
    cursor.classList.add('is-down'); stage.classList.add('is-drag'); stage.setPointerCapture(e.pointerId); preload(e.target);
  });
  stage.addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (drag) {
      const dx = e.clientX - lx, dy = e.clientY - ly, now = performance.now(), dtm = Math.max(8, now - lt);
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
      camT.x -= dx; camT.y -= dy;
      vel.x = -dx / dtm * 16 * 0.9; vel.y = -dy / dtm * 16 * 0.9;
      lx = e.clientX; ly = e.clientY; lt = now;
    } else hover(e.target);
    kick();
  });
  const end = () => { if (drag && drag.moved) suppress = true; if (performance.now() - lt > 90) vel.x = vel.y = 0; drag = null; cursor.classList.remove('is-down'); stage.classList.remove('is-drag'); kick(); };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  stage.addEventListener('pointerleave', () => { if (!drag) hover(null); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return closePanel();
    if (panelOpen) return;
    const s = 260;
    if (e.key === 'ArrowRight') camT.x += s; else if (e.key === 'ArrowLeft') camT.x -= s; else if (e.key === 'ArrowDown') camT.y += s; else if (e.key === 'ArrowUp') camT.y -= s; else return;
    kick();
  });

  function hover(target) {
    const el = target && target.closest ? target.closest('[data-tile]') : null;
    const t = el ? tiles.find((k) => k.el === el) : null;
    if (t === over) return;
    over = t;
    tiles.forEach((k) => { k.el.classList.toggle('is-hover', k === t); k.el.style.zIndex = k === t ? 2 : 1; });
    stage.classList.toggle('has-hover', !!t);
    if (t) { curTxt.textContent = t.el.dataset.name; preload(t.el); }
    cursor.classList.toggle('is-view', !!t);
  }
  const loaded = new Set();
  function preload(target) {
    const el = target && target.closest ? target.closest('[data-tile]') : null;
    if (!el || loaded.has(el)) return; loaded.add(el); new Image().src = el.dataset.hi;
  }

  // ---- project view: the picture opens from the tile outwards ----
  const panel = $('[data-panel]'), pImg = $('[data-p-img]'), pTitle = $('[data-p-title]'), pGo = $('[data-p-go]'), pX = $('[data-p-x]');
  let active = null, anim = null, lastFocus = null;
  const clipOf = (r) => `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round 4px)`;
  function openPanel(t) {
    active = t; panelOpen = true; lastFocus = document.activeElement;
    pImg.src = t.el.dataset.hi; pImg.alt = t.el.dataset.name; pTitle.firstElementChild.textContent = t.el.dataset.name; pGo.href = t.el.dataset.href;
    panel.removeAttribute('inert'); panel.classList.add('is-open');
    const from = clipOf(t.a.getBoundingClientRect());
    if (anim) anim.cancel();
    anim = pImg.animate([{ clipPath: from }, { clipPath: 'inset(0 0 0 0 round 0px)' }], { duration: reduce ? 1 : 850, easing: 'cubic-bezier(0.77,0,0.175,1)', fill: 'forwards' });
    cursor.classList.remove('is-view');
    setTimeout(() => pX.focus({ preventScroll: true }), 200);
  }
  function closePanel() {
    if (!panelOpen) return; panelOpen = false;
    panel.classList.remove('is-open');
    const to = clipOf(active.a.getBoundingClientRect());
    if (anim) anim.cancel();
    anim = pImg.animate([{ clipPath: 'inset(0 0 0 0 round 0px)' }, { clipPath: to }], { duration: reduce ? 1 : 650, easing: 'cubic-bezier(0.77,0,0.175,1)', fill: 'forwards' });
    anim.onfinish = () => { if (!panelOpen) { panel.setAttribute('inert', ''); pImg.style.clipPath = ''; anim && anim.cancel(); } };
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    kick();
  }
  pX.addEventListener('click', closePanel);
  stage.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-tile]');
    if (!el || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (suppress) { suppress = false; return; }
    openPanel(tiles.find((k) => k.el === el));
  });

  // ---- entrance: tiles open from the centre outwards, once ----
  if (!reduce) {
    tiles.forEach((t) => {
      const x = mod(t.bx - cam.x + Px / 2, Px) - Px / 2, y = mod(t.by - cam.y + Py / 2, Py) - Py / 2;
      const delay = 80 + Math.hypot(x / W, y / H) * 700;
      t.a.animate([{ clipPath: 'inset(50% 50% 50% 50% round 4px)' }, { clipPath: 'inset(0% 0% 0% 0% round 4px)' }], { duration: 1000, delay, easing: 'cubic-bezier(0.16,1,0.3,1)', fill: 'backwards' });
      t.img.animate([{ scale: 1.3 }, { scale: 1 }], { duration: 1300, delay, easing: 'cubic-bezier(0.16,1,0.3,1)', fill: 'backwards' });
    });
  }
  frame(performance.now());
}
