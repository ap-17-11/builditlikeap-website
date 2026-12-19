import { useEffect, useRef } from 'react';

/** An orange surface the cursor wipes away to reveal a moving accent glow. */
type RGB = [number, number, number];
const ACCENT = '#FFB35C';
const BRUSH = 210, FADE = 0.012, SOFTNESS = 0.72, DRIFT = 1, SMOOTHING = 0.13, MOBILE_SCALE = 0.44;
const mix = (a: RGB, b: RGB, t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(', ')})`;
const accentRGB: RGB = [255, 179, 92];

export default function WaterReveal() {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = host.current, cv = canvas.current;
    if (!el || !cv) return;
    const mask = document.createElement('canvas'), grey = document.createElement('canvas');
    const ctx = cv.getContext('2d'), mctx = mask.getContext('2d'), gctx = grey.getContext('2d');
    if (!ctx || !mctx || !gctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const deep = mix(accentRGB, [0, 0, 0], 0.3), soft = mix(accentRGB, [255, 255, 255], 0.15);
    const p = { x: 0, y: 0, sx: 0, sy: 0, psx: 0, psy: 0, active: false };
    let w = 0, h = 0, scale = 1, time = 0, raf = 0;

    const resize = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.floor(r.width));
      h = Math.max(1, Math.floor(r.height));
      const bx = Math.min(dpr, 2400 / w), by = Math.min(dpr, 1600 / h);
      // ramp from MOBILE_SCALE (<=380px) up to 1 (>=900px)
      scale = MOBILE_SCALE + (1 - MOBILE_SCALE) * Math.max(0, Math.min(1, (w - 380) / 520));
      for (const c of [cv, mask, grey]) { c.width = Math.max(1, Math.floor(w * bx)); c.height = Math.max(1, Math.floor(h * by)); }
      for (const c of [ctx, mctx, gctx]) c.setTransform(bx, 0, 0, by, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (!p.active) Object.assign(p, { sx: x, sy: y, psx: x, psy: y });
      p.x = x; p.y = y; p.active = true;
    };
    const onLeave = () => { p.active = false; };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);

    const stamp = () => {
      if (!p.active) return;
      p.sx += (p.x - p.sx) * SMOOTHING;
      p.sy += (p.y - p.sy) * SMOOTHING;
      const dx = p.sx - p.psx, dy = p.sy - p.psy;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
      mctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = p.psx + dx * t + Math.sin(time * 0.004 + i * 0.6) * 4 * DRIFT * scale;
        const y = p.psy + dy * t + Math.cos(time * 0.004 + i * 0.6) * 4 * DRIFT * scale;
        const rad = BRUSH * scale * (0.72 + 0.28 * Math.sin(time * 0.008 + i * 0.5));
        const g = mctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, 'rgba(255,255,255,0.85)');
        g.addColorStop(SOFTNESS, 'rgba(255,255,255,0.3)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        mctx.fillStyle = g;
        mctx.beginPath();
        mctx.arc(x, y, rad, 0, Math.PI * 2);
        mctx.fill();
      }
      p.psx = p.sx; p.psy = p.sy;
    };

    const gradient = (ctx: CanvasRenderingContext2D) => {
      const t = time * 0.0004 * DRIFT;
      const cx = w * (0.5 + 0.26 * Math.sin(t)), cy = h * (0.5 + 0.26 * Math.cos(t * 1.3));
      const g = ctx.createRadialGradient(cx, cy, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.72);
      g.addColorStop(0, soft);
      g.addColorStop(0.5, ACCENT);
      g.addColorStop(1, deep);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.hypot(w, h) * 0.7);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.20)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, w, h);
    };

    const render = () => {
      time += 16;
      mctx.globalCompositeOperation = 'destination-out';
      mctx.fillStyle = `rgba(0,0,0,${FADE})`;
      mctx.fillRect(0, 0, w, h);
      stamp();
      // the glow is drawn on its own layer, cut to the brush mask, then laid over the page
      gctx.globalCompositeOperation = 'source-over';
      gctx.clearRect(0, 0, w, h);
      gradient(gctx);
      gctx.globalCompositeOperation = 'destination-in';
      gctx.drawImage(mask, 0, 0, w, h);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(grey, 0, 0, w, h);
      if (onScreen) raf = requestAnimationFrame(render); else raf = 0;
    };
    // on the one-page flow this sits at the top, so it rests while it is scrolled out of sight
    let seen = true, covered = false, onScreen = true;
    const sync = () => { onScreen = seen && !covered; if (onScreen && !raf) raf = requestAnimationFrame(render); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); });
    io.observe(el);
    const sheet = el.closest('.fsec');
    const onCover = (e: Event) => { covered = (e as CustomEvent<boolean>).detail; sync(); };
    sheet?.addEventListener('flowcover', onCover);
    raf = requestAnimationFrame(render);

    return () => {
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      el.removeEventListener('pointerleave', onLeave);
      io.disconnect(); sheet?.removeEventListener('flowcover', onCover);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={host} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
