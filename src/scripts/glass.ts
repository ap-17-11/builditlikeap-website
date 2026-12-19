/**
 * Liquid glass, live. Idea from dashersw/liquid-glass-js (edge refraction, bright rim, tint), but instead of
 * snapshotting the page into WebGL we refract the real backdrop with an SVG displacement filter, so it works
 * over the globe, the photos and while scrolling. Chromium draws the refraction; other browsers keep the
 * blur + rim from glass.css.
 */
const CONTROLS = ['.hint-pill a', '.pill', '.back', '.pager a', '.lb-arrow', '.arrow', '.filters button', '.globe__chip'];
const PANELS = ['.nav__links', '.seg', '.gctl__bar', '.gcard', '.currency__search'];
const SELECTORS = [...CONTROLS, ...PANELS];

const brands = (navigator as any).userAgentData?.brands as { brand: string }[] | undefined;
const refracts = brands ? brands.some((b) => /Chromium/i.test(b.brand)) : /Chrome\/|Edg\//.test(navigator.userAgent) && !/OPR\//.test(navigator.userAgent);

const seen = new WeakMap<Element, { id: string; w: number; h: number }>();
let svg: SVGSVGElement | null = null;
let counter = 0;

function host() {
  if (svg) return svg;
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'defs'));
  document.body.appendChild(svg);
  return svg;
}

/** displacement map: neutral in the middle, pulling from further inside toward the rim */
function displacementMap(w: number, h: number, r: number, bezel: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
      const depth = -(out + Math.min(Math.max(qx, qy), 0) - r);
      let nx = 0, ny = 0;
      if (depth >= 0 && depth < bezel) {
        if (out > 0) { nx = Math.sign(px) * ox / out; ny = Math.sign(py) * oy / out; }
        else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
        const t = 1 - depth / bezel, s = t * t * (3 - 2 * t);
        nx *= -s; ny *= -s;
      }
      const i = (y * w + x) * 4;
      d[i] = 128 + 127 * nx; d[i + 1] = 128 + 127 * ny; d[i + 2] = 128; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function radiusOf(el: HTMLElement, w: number, h: number) {
  const raw = getComputedStyle(el).borderTopLeftRadius;
  const v = raw.endsWith('%') ? (parseFloat(raw) / 100) * Math.min(w, h) : parseFloat(raw) || 0;
  return Math.min(v, w / 2, h / 2);
}

function update(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const w = Math.round(rect.width), h = Math.round(rect.height);
  const prev = seen.get(el)!;
  if (w < 8 || h < 8) return;
  if (prev.w === w && prev.h === h) return;
  prev.w = w; prev.h = h;
  const r = radiusOf(el, w, h), bezel = Math.max(6, Math.min(Math.min(w, h) * 0.34, 20));
  const NS = 'http://www.w3.org/2000/svg';
  const defs = host().querySelector('defs')!;
  defs.querySelector('#' + prev.id)?.remove();
  const f = document.createElementNS(NS, 'filter');
  f.setAttribute('id', prev.id); f.setAttribute('x', '0'); f.setAttribute('y', '0');
  f.setAttribute('width', String(w)); f.setAttribute('height', String(h));
  f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('color-interpolation-filters', 'sRGB');
  const fi = document.createElementNS(NS, 'feImage');
  fi.setAttribute('href', displacementMap(w, h, r, bezel)); fi.setAttribute('x', '0'); fi.setAttribute('y', '0');
  fi.setAttribute('width', String(w)); fi.setAttribute('height', String(h)); fi.setAttribute('result', 'map');
  const dm = document.createElementNS(NS, 'feDisplacementMap');
  dm.setAttribute('in', 'SourceGraphic'); dm.setAttribute('in2', 'map'); dm.setAttribute('scale', String(Math.round(bezel * 2.9)));
  dm.setAttribute('xChannelSelector', 'R'); dm.setAttribute('yChannelSelector', 'G');
  f.append(fi, dm); defs.appendChild(f);
  el.style.setProperty('--glass-bf', `url(#${prev.id}) blur(${h > 120 ? 8 : 2}px) saturate(1.7) brightness(1.05)`);
}

const ro = new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target as HTMLElement;
    if (!el.isConnected) { const s = seen.get(el); if (s) host().querySelector('#' + s.id)?.remove(); ro.unobserve(el); seen.delete(el); continue; }
    update(el);
  }
});

function register(el: HTMLElement) {
  if (seen.has(el)) return;
  el.classList.add('glass');
  if (el.matches(PANELS.join(','))) el.classList.add('glass--panel');
  seen.set(el, { id: `lg${++counter}`, w: 0, h: 0 });
  if (refracts && !el.classList.contains('glass-flat')) ro.observe(el);
}

let queued = false;
function scan() {
  queued = false;
  document.querySelectorAll<HTMLElement>(SELECTORS.join(',')).forEach(register);
}
function schedule() { if (!queued) { queued = true; requestAnimationFrame(scan); } }

scan();
new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });


// the light on the glass follows the pointer: a soft highlight that moves across the surface under it
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let target: HTMLElement | null = null;
  addEventListener('pointermove', (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('.glass') ?? null;
    if (target && target !== el) { target.style.removeProperty('--hx'); target.style.removeProperty('--hy'); }
    target = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--hx', `${e.clientX - r.left}px`);
    el.style.setProperty('--hy', `${e.clientY - r.top}px`);
  }, { passive: true });
}
