/**
 * The path of the liquid that follows the cursor: a short, even ribbon that is thickest at the pointer and thins
 * out behind it. Kept as a chain of capsules (two end points, a radius at each end) that the shader turns into
 * one smooth shape with a signed distance.
 */
export const MAXS = 64;

/** signed distance to the union of the capsules (negative inside), the outward direction, and the radius of the nearest one */
export const FIELD_GLSL = `
vec4 field(vec2 p) {
  float d = 1e5; vec2 dir = vec2(0.0); float rr = 1.0;
  for (int i = 0; i < ${MAXS}; i++) {
    if (i >= uN) break;
    vec2 a = uS[i].xy, ab = uE[i].xy - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    vec2 v = p - (a + ab * t);
    float l = length(v), r = mix(uS[i].z, uE[i].z, t), di = l - r;
    if (di < d) { d = di; dir = l > 1e-4 ? v / l : vec2(0.0); rr = r; }
  }
  return vec4(d, dir, rr);
}`;

interface Sample { x: number; y: number; t: number }
export interface DropOptions {
  host: HTMLElement;
  /** size of the surface in CSS px, and a 0..1 factor for small screens */
  size: () => { w: number; h: number; scale: number };
  /** radius of the head at scale 1, and how long the trail lasts (ms) */
  radius: number;
  life: number;
  reduce: boolean;
  /** how far outside the host the pointer still steers the drop */
  margin?: number;
  wake: () => void;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }

const ease = (x: number) => x * x * (3 - 2 * x);

export function createDrop(o: DropOptions) {
  const trail: Sample[] = [];
  const tgt = { x: 0, y: 0 }, head = { x: 0, y: 0 };
  const S = new Float32Array(MAXS * 3), E = new Float32Array(MAXS * 3);
  const box: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let live = 0, speed = 0, lastMove = -1e9, prev = 0;
  let sweep: { start: number; ms: number; path: (u: number, w: number, h: number) => [number, number] } | null = null;
  const margin = o.margin ?? 40;
  const life = o.reduce ? Math.min(o.life, 600) : o.life;

  const aim = (x: number, y: number, now: number) => {
    if (now - lastMove > 1500) { head.x = x; head.y = y; trail.length = 0; }
    tgt.x = x; tgt.y = y; lastMove = now; o.wake();
  };
  const onMove = (e: PointerEvent) => {
    const r = o.host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < -margin || y < -margin || x > r.width + margin || y > r.height + margin) return;
    sweep = null;
    aim(x, y, performance.now());
  };
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onMove, { passive: true });

  return {
    S, E, box,
    /** a path across the surface, run once, unless the pointer has already been used */
    startSweep(ms: number, path: (u: number, w: number, h: number) => [number, number]) {
      if (lastMove > -1e8) return;
      sweep = { start: performance.now(), ms, path }; o.wake();
    },
    /** advance to `now`; fills S, E and box; returns how many capsules are alive */
    step(now: number): number {
      const { w, h, scale } = o.size();
      const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0.016); prev = now;
      if (sweep) {
        const u = (now - sweep.start) / sweep.ms;
        if (u >= 1) sweep = null;
        else { const [x, y] = sweep.path(ease(u), w, h); aim(x, y, now); }
      }
      // the head is the pointer, lightly smoothed: precise, without the jitter of a hand
      const k = 1 - Math.exp(-dt * 30);
      const px = head.x, py = head.y;
      head.x += (tgt.x - head.x) * k; head.y += (tgt.y - head.y) * k;
      speed += (Math.hypot(head.x - px, head.y - py) / Math.max(dt, 0.001) - speed) * 0.2;
      const moving = now - lastMove < 700;
      live = moving ? Math.min(1, live + dt * 8) : Math.max(0, live - dt * 3);

      // the path: a point every few pixels (further apart when the pointer is fast, so the whole trail always fits)
      const gap = Math.min(30, Math.max(6, (speed * life) / 1000 / (MAXS * 0.8)));
      const last = trail[trail.length - 1];
      if (live > 0.05) {
        const d = last ? Math.hypot(head.x - last.x, head.y - last.y) : 1e9;
        if (d >= gap) {
          if (last && d > gap * 1.6) {
            // between two frames the pointer can travel far: bridge it with a curve (Catmull-Rom), not a straight stroke
            const p0 = trail[trail.length - 2] ?? last, p1 = last, p2 = { x: head.x, y: head.y };
            const p3 = { x: head.x + (head.x - last.x) * 0.5, y: head.y + (head.y - last.y) * 0.5 };
            const steps = Math.min(24, Math.ceil(d / gap));
            const cr = (a: number, b: number, c: number, e: number, u: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (-a + 3 * b - 3 * c + e) * u * u * u);
            for (let s = 1; s < steps; s++) {
              const u = s / steps;
              trail.push({ x: cr(p0.x, p1.x, p2.x, p3.x, u), y: cr(p0.y, p1.y, p2.y, p3.y, u), t: last.t + (now - last.t) * u });
            }
          }
          trail.push({ x: head.x, y: head.y, t: now });
          while (trail.length > MAXS - 1) trail.shift();
        }
      }
      while (trail.length && now - trail[0].t >= life) trail.shift();

      const base = o.radius * scale;
      // nearly even along its length: it thins a little toward the tail, and closes only at the very end
      const grow = ease(live);
      const hr = base * grow;
      const radius = (t: number) => { const f = Math.max(0, 1 - (now - t) / life); return base * grow * (0.5 + 0.5 * f) * ease(Math.min(1, f / 0.16)); };

      let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, rMax = 0;
      const seg = (ax: number, ay: number, ar: number, bx: number, by: number, br: number) => {
        S[n * 3] = ax; S[n * 3 + 1] = ay; S[n * 3 + 2] = ar;
        E[n * 3] = bx; E[n * 3 + 1] = by; E[n * 3 + 2] = br; n++;
        x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by);
        rMax = Math.max(rMax, ar, br);
      };
      for (let i = 0; i + 1 < trail.length && n < MAXS - 1; i++) {
        const a = trail[i], b = trail[i + 1], ra = radius(a.t), rb = radius(b.t);
        if (ra < 0.5 && rb < 0.5) continue;
        seg(a.x, a.y, ra, b.x, b.y, rb);
      }
      // the head joins the end of the path
      const tail = trail[trail.length - 1];
      if (hr > 0.5) { if (tail) seg(tail.x, tail.y, Math.min(radius(tail.t), hr), head.x, head.y, hr); else seg(head.x, head.y, hr, head.x, head.y, hr); }
      if (n === 0) { prev = 0; return 0; }
      const pad = rMax + 44;
      box.x0 = Math.max(0, x0 - pad); box.y0 = Math.max(0, y0 - pad); box.x1 = Math.min(w, x1 + pad); box.y1 = Math.min(h, y1 + pad);
      return n;
    },
    destroy() { removeEventListener('pointermove', onMove); removeEventListener('pointerdown', onMove); },
  };
}
