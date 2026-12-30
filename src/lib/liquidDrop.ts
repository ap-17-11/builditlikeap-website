/**
 * The path of the liquid that follows the cursor, like a hand drawn through water.
 *
 * It is kept as a row of soft points. The shader adds up their soft bumps into one smooth surface, so there is no
 * circle, no capsule and no hard end anywhere: the front is a swollen blob, the body trails behind it and thins,
 * and when the pointer stops the tail is drawn back into the blob, which then settles and sinks away.
 */
export const MAXS = 64;

/** x = how high the liquid stands at p, yz = how steeply it falls (pointing inward) */
export const FIELD_GLSL = `
const float T = 0.38;
vec3 field(vec2 p) {
  float f = 0.0; vec2 g = vec2(0.0);
  for (int i = 0; i < ${MAXS}; i++) {
    if (i >= uN) break;
    vec4 c = uP[i];
    vec2 d = p - c.xy;
    float q = dot(d, d) / (c.z * c.z);
    if (q < 1.0) { float u = 1.0 - q; f += c.w * u * u * u; g -= 6.0 * c.w * u * u * d / (c.z * c.z); }
  }
  return vec3(f, g);
}`;

interface Sample { x: number; y: number; t: number; len: number }
export interface DropOptions {
  host: HTMLElement;
  /** size of the surface in CSS px, and a 0..1 factor for small screens */
  size: () => { w: number; h: number; scale: number };
  /** reach of every soft point at scale 1, and how long the trail lasts (ms) */
  radius: number;
  life: number;
  reduce: boolean;
  /** how far outside the host the pointer still steers the drop */
  margin?: number;
  /** ignore touch (the drop then moves by itself, see `auto`) */
  mouseOnly?: boolean;
  wake: () => void;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }

const ease = (x: number) => x * x * (3 - 2 * x);

export function createDrop(o: DropOptions) {
  const trail: Sample[] = [];
  const tgt = { x: 0, y: 0 }, head = { x: 0, y: 0 };
  const P = new Float32Array(MAXS * 4);
  const box: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let live = 0, speed = 0, lastMove = -1e9, prev = 0;
  type Path = (ms: number, w: number, h: number) => [number, number];
  let sweep: { start: number; ms: number; path: (u: number, w: number, h: number) => [number, number] } | null = null;
  let auto: Path | null = null;
  let pointer: [number, number] | null = null; // where the cursor was while the drop was moving by itself
  const margin = o.margin ?? 40;
  const life = o.reduce ? Math.min(o.life, 600) : o.life;

  const aim = (x: number, y: number, now: number) => {
    if (now - lastMove > 1500) { head.x = x; head.y = y; trail.length = 0; }
    tgt.x = x; tgt.y = y; lastMove = now; o.wake();
  };
  const onMove = (e: PointerEvent) => {
    if (o.mouseOnly && e.pointerType !== 'mouse') return;
    const r = o.host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < -margin || y < -margin || x > r.width + margin || y > r.height + margin) return;
    if (auto) { pointer = [x, y]; return; }
    sweep = null;
    aim(x, y, performance.now());
  };
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onMove, { passive: true });

  return {
    P, box,
    /** a path across the surface, run once, unless the pointer has already been used */
    startSweep(ms: number, path: (u: number, w: number, h: number) => [number, number]) {
      if (lastMove > -1e8) return;
      sweep = { start: performance.now(), ms, path }; o.wake();
    },
    /** the drop moves by itself along `path(ms, w, h)`, for as long as it is set (phones: nobody can steer it with a finger) */
    setAuto(path: Path | null) { auto = path; if (path) o.wake(); else if (pointer) aim(pointer[0], pointer[1], performance.now()); },
    /** advance to `now`; fills P and box; returns how many soft points are alive */
    step(now: number): number {
      const { w, h, scale } = o.size();
      const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0.016); prev = now;
      if (auto) { const [x, y] = auto(now, w, h); aim(x, y, now); }
      else if (sweep) {
        const u = (now - sweep.start) / sweep.ms;
        if (u >= 1) sweep = null;
        else { const [x, y] = sweep.path(ease(u), w, h); aim(x, y, now); }
      }
      // the head is the pointer, softly smoothed: it follows closely but never twitches
      const k = 1 - Math.exp(-dt * 20);
      const px = head.x, py = head.y;
      head.x += (tgt.x - head.x) * k; head.y += (tgt.y - head.y) * k;
      speed += (Math.hypot(head.x - px, head.y - py) / Math.max(dt, 0.001) - speed) * 0.2;
      const moving = now - lastMove < 650;
      live = moving ? Math.min(1, live + dt * 6) : Math.max(0, live - dt * 1.5);

      // at rest the tail is drawn back into the head, the way a stretched blob pulls itself together
      if (!moving && trail.length) {
        const pull = 1 - Math.exp(-dt * 2.6);
        for (const s of trail) { s.x += (head.x - s.x) * pull; s.y += (head.y - s.y) * pull; }
      }

      const R = o.radius * scale;
      // a point every few pixels (further apart when the pointer is fast, so the whole trail always fits)
      const gap = Math.min(26, Math.max(9, (speed * life) / 1000 / (MAXS * 0.8)));
      const last = trail[trail.length - 1];
      if (moving && live > 0.05) {
        const d = last ? Math.hypot(head.x - last.x, head.y - last.y) : 1e9;
        if (d >= gap) {
          if (last && d > gap * 1.6) {
            // between two frames the pointer can travel far: bridge it with a curve (Catmull-Rom), not a straight stroke
            const p0 = trail[trail.length - 2] ?? last, p1 = last, p2 = { x: head.x, y: head.y };
            const p3 = { x: head.x + (head.x - last.x) * 0.5, y: head.y + (head.y - last.y) * 0.5 };
            const steps = Math.min(24, Math.ceil(d / gap));
            const cr = (a: number, b: number, c: number, e: number, u: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (-a + 3 * b - 3 * c + e) * u * u * u);
            let px2 = last.x, py2 = last.y;
            for (let s = 1; s < steps; s++) {
              const u = s / steps, x = cr(p0.x, p1.x, p2.x, p3.x, u), y = cr(p0.y, p1.y, p2.y, p3.y, u);
              trail.push({ x, y, t: last.t + (now - last.t) * u, len: Math.hypot(x - px2, y - py2) }); px2 = x; py2 = y;
            }
            trail.push({ x: head.x, y: head.y, t: now, len: Math.hypot(head.x - px2, head.y - py2) });
          } else trail.push({ x: head.x, y: head.y, t: now, len: d > 1e8 ? gap : d });
          while (trail.length > MAXS - 1) trail.shift();
        }
      }
      while (trail.length && now - trail[0].t >= life) trail.shift();

      // each point is a soft bump; its weight is made to match the spacing, so the body is as thick when the pointer
      // is slow as when it is fast, and it fades toward the tail
      const grow = ease(live);
      let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const add = (x: number, y: number, r: number, wt: number) => {
        if (wt < 0.01) return;
        P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = r; P[n * 4 + 3] = wt; n++;
        x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
      };
      // the body is a short, plump blob, never a long thread: it reaches back only a little way from the head,
      // and its thickness rises and falls gently along that length, like liquid that is slightly lumpy
      const reach = 2.1 * R;
      let along = 0, cut = -1;
      const dist: number[] = new Array(trail.length);
      for (let i = trail.length - 1, px2 = head.x, py2 = head.y; i >= 0; i--) {
        along += Math.hypot(px2 - trail[i].x, py2 - trail[i].y); px2 = trail[i].x; py2 = trail[i].y;
        dist[i] = along;
        if (along > reach && cut < 0) cut = i;
      }
      if (cut >= 0) { trail.splice(0, cut + 1); dist.splice(0, cut + 1); }
      for (let i = 0; i < trail.length && n < MAXS - 1; i++) {
        const s = trail[i];
        const f = Math.max(0, 1 - (now - s.t) / life);
        const nearEnd = 1 - ease(Math.min(1, Math.max(0, (dist[i] - reach * 0.5) / (reach * 0.5))));
        const lump = 1 + 0.16 * Math.sin(dist[i] * 0.045 + now * 0.004);
        add(s.x, s.y, R, Math.min(2.2, s.len / (0.914 * R)) * 1.05 * (0.6 + 0.4 * f) * nearEnd * lump * grow);
      }
      add(head.x, head.y, R, 0.95 * grow);
      if (n === 0) { prev = 0; return 0; }
      const pad = 36;
      box.x0 = Math.max(0, x0 - pad); box.y0 = Math.max(0, y0 - pad); box.x1 = Math.min(w, x1 + pad); box.y1 = Math.min(h, y1 + pad);
      return n;
    },
    destroy() { removeEventListener('pointermove', onMove); removeEventListener('pointerdown', onMove); },
  };
}
