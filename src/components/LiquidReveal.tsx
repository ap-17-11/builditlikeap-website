import { useCallback, useEffect, useRef, useState } from 'react';
import WaterReveal from './WaterReveal';

/**
 * A drop of liquid glass that follows the cursor over the home page.
 *
 * Wherever it goes it leaves a short trail that thins out and gives way, all drawn as one gooey surface
 * (metaballs). Inside it the page's headline is refracted like it is seen through glass: bent hardest at the
 * edge, with a bright rim, a specular highlight and a little colour fringing. Everything outside the liquid is
 * the plain page. If WebGL 2 is missing, the earlier watercolour reveal is used instead.
 */
const MAXP = 56;
const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCss;
uniform float uDpr;
uniform float uTime;
uniform int uN;
uniform vec3 uP[${MAXP}];
uniform sampler2D uText;
out vec4 o;

const float T = 0.38;
// the surface: every drop adds a soft bump; where the sum passes T there is liquid
vec3 field(vec2 p) {
  float f = 0.0; vec2 g = vec2(0.0);
  for (int i = 0; i < ${MAXP}; i++) {
    if (i >= uN) break;
    vec2 d = p - uP[i].xy;
    float R = uP[i].z * 1.9;
    float q = dot(d, d) / (R * R);
    if (q < 1.0) { float t = 1.0 - q; f += t * t * t; g += -6.0 * t * t * d / (R * R); }
  }
  return vec3(f, g);
}
float ink(vec2 p) { return texture(uText, p / uCss).a; }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec3 F = field(p);
  // a slow ripple on the edge keeps the liquid alive
  float f = F.x + 0.028 * sin(p.x * 0.05 + uTime * 1.6 + p.y * 0.02) * sin(p.y * 0.045 - uTime * 1.25);
  float aa = max(fwidth(f), 1e-4);
  float inside = smoothstep(T - aa, T + aa, f);

  // a soft shadow cast below the drop, so it sits on the page
  float fs = field(p - vec2(0.0, 12.0)).x;
  float sh = smoothstep(T * 0.2, T, fs) * 0.2 * (1.0 - inside);
  vec3 shadow = vec3(0.27, 0.08, 0.0);

  if (inside <= 0.0) { o = vec4(shadow * sh, sh); return; }

  // the glass: flat in the middle, curving over at the edge
  vec3 N = normalize(vec3(-F.yz * 40.0, 1.0));
  float edge = 1.0 - smoothstep(0.0, 0.55, f - T);
  vec2 bend = N.xy * 64.0;
  vec3 col;
  col.r = ink(p + bend * 0.92); col.g = ink(p + bend); col.b = ink(p + bend * 1.08);
  vec3 inkCol = vec3(0.086, 0.067, 0.051);

  vec3 cA = vec3(1.0, 0.90, 0.76), cB = vec3(1.0, 0.72, 0.42);
  float k = clamp(0.5 + N.x * 0.7 - N.y * 0.5 + 0.12 * sin(uTime * 0.8 + p.x * 0.01), 0.0, 1.0);
  vec3 body = mix(cB, cA, k);
  vec3 Lh = normalize(vec3(-0.45, -0.65, 0.62));
  float diff = dot(N, Lh);
  vec3 H = normalize(Lh + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 64.0);
  vec3 H2 = normalize(normalize(vec3(0.5, 0.7, 0.5)) + vec3(0.0, 0.0, 1.0));
  float spec2 = pow(max(dot(N, H2), 0.0), 36.0) * 0.4;
  float fres = pow(1.0 - N.z, 2.0);
  vec3 lit = body * (0.9 + 0.22 * diff) + vec3(1.0, 0.97, 0.92) * (spec * 0.95 + spec2 + fres * 0.6);
  lit *= 1.0 - 0.1 * edge * (0.5 + 0.5 * N.y);
  lit = mix(lit, inkCol, col * 0.96);

  // a thin bright line along the edge
  float line = smoothstep(T - aa * 2.0, T + aa * 0.5, f) * (1.0 - smoothstep(T + aa * 0.5, T + aa * 5.0, f));
  lit += line * 0.22;

  float a = inside + sh * (1.0 - inside);
  o = vec4(lit * inside + shadow * sh * (1.0 - inside), a);
}`;

interface Pt { x: number; y: number; r: number; born: number; life: number }

function Liquid({ onFail }: { onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = host.current, cv = canvas.current;
    if (!el || !cv) return;
    const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { onFail(); return; }
    const sheet = el.closest('.fsec');
    const hero = el.closest('.hero');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { onFail(); return; }
    gl.useProgram(prog);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = U('uRes'), uCss = U('uCss'), uDpr = U('uDpr'), uTime = U('uTime'), uN = U('uN'), uP = U('uP');
    gl.uniform1i(U('uText'), 0);
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const txt = document.createElement('canvas');
    const tctx = txt.getContext('2d')!;
    let w = 1, h = 1, dpr = 1, scale = 1;

    // the headline and the line under it, drawn word by word where the page puts them, to be seen through the liquid
    const drawText = () => {
      const hr = el.getBoundingClientRect();
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tctx.clearRect(0, 0, w, h);
      tctx.fillStyle = '#fff';
      tctx.textBaseline = 'alphabetic';
      hero?.querySelectorAll<HTMLElement>('.hero__title h1, .hero__title p').forEach((node) => {
        const cs = getComputedStyle(node);
        tctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        if ('letterSpacing' in tctx) (tctx as unknown as { letterSpacing: string }).letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
        const m = tctx.measureText('Hg');
        const asc = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.8;
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
          const re = /\S+/g; let mm: RegExpExecArray | null;
          while ((mm = re.exec(t.data))) {
            const r = document.createRange();
            r.setStart(t, mm.index); r.setEnd(t, mm.index + mm[0].length);
            const b = r.getBoundingClientRect();
            tctx.fillText(mm[0], b.left - hr.left, b.top - hr.top + asc);
          }
        }
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, txt);
    };

    const resize = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.floor(r.width)); h = Math.max(1, Math.floor(r.height));
      dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (w * h)));
      cv.width = Math.max(1, Math.floor(w * dpr)); cv.height = Math.max(1, Math.floor(h * dpr));
      txt.width = cv.width; txt.height = cv.height;
      scale = 0.55 + 0.45 * Math.max(0, Math.min(1, (w - 380) / 520));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uRes, cv.width, cv.height); gl.uniform2f(uCss, w, h); gl.uniform1f(uDpr, dpr);
      drawText();
      wake();
    };

    // --- the drop ---
    const trail: Pt[] = [];
    const tgt = { x: 0, y: 0 }, head = { x: 0, y: 0 }, last = { x: -999, y: -999 };
    let live = 0, speed = 0, lastMove = -1e9, auto = -1, raf = 0, prev = 0;
    const buf = new Float32Array(MAXP * 3);
    const baseR = () => 78 * scale;
    const ease = (x: number) => x * x * (3 - 2 * x);

    const wake = () => { if (!raf && onScreen) raf = requestAnimationFrame(tick); };
    const aim = (x: number, y: number, now: number) => {
      if (now - lastMove > 1500) { head.x = x; head.y = y; last.x = x; last.y = y; }
      tgt.x = x; tgt.y = y; lastMove = now; wake();
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (x < -40 || y < -40 || x > r.width + 40 || y > r.height + 40) return;
      auto = -1;
      aim(x, y, performance.now());
    };
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onMove, { passive: true });

    function tick(now: number) {
      raf = 0;
      const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0.016); prev = now;

      // an opening sweep across the headline, so there is something to see before the first touch
      if (auto >= 0) {
        const u = (now - auto) / 2600;
        if (u >= 1) auto = -1;
        else { const e = ease(u); aim(w * (0.16 + 0.68 * e), h * 0.47 + Math.sin(u * Math.PI * 2.4) * h * 0.06, now); }
      }

      const k = 1 - Math.exp(-dt * 13);
      const px = head.x, py = head.y;
      head.x += (tgt.x - head.x) * k; head.y += (tgt.y - head.y) * k;
      speed += (Math.hypot(head.x - px, head.y - py) / Math.max(dt, 0.001) - speed) * 0.2;
      const moving = now - lastMove < 1100;
      live = moving ? Math.min(1, live + dt * 7) : Math.max(0, live - dt * 1.7);

      if (live > 0.3 && Math.hypot(head.x - last.x, head.y - last.y) >= 11 * scale) {
        trail.push({ x: head.x, y: head.y, r: baseR() * 0.8, born: now, life: reduce ? 700 : 1500 });
        last.x = head.x; last.y = head.y;
        if (trail.length > MAXP - 1) trail.shift();
      }
      let n = 0;
      for (let i = trail.length - 1; i >= 0; i--) {
        const t = trail[i], age = (now - t.born) / t.life;
        if (age >= 1) { trail.splice(i, 1); continue; }
      }
      for (const t of trail) {
        const r = t.r * Math.pow(1 - (now - t.born) / t.life, 0.75);
        if (r < 3) continue;
        buf[n * 3] = t.x; buf[n * 3 + 1] = t.y; buf[n * 3 + 2] = r; n++;
      }
      const hr = baseR() * (1 + Math.min(speed * 0.00028, 0.3)) * (0.97 + 0.03 * Math.sin(now * 0.006)) * ease(live);
      if (hr > 3 && n < MAXP) { buf[n * 3] = head.x; buf[n * 3 + 1] = head.y; buf[n * 3 + 2] = hr; n++; }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (n > 0) {
        gl.uniform1i(uN, n);
        gl.uniform3fv(uP, buf);
        gl.uniform1f(uTime, now / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (onScreen) raf = requestAnimationFrame(tick);
      } else { prev = 0; }
    }

    // rests while it is scrolled out of sight or covered by the next sheet
    let seen = true, covered = false, onScreen = true;
    const sync = () => { onScreen = seen && !covered; if (onScreen) wake(); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); });
    io.observe(el);
    const onCover = (e: Event) => { covered = (e as CustomEvent<boolean>).detail; sync(); };
    sheet?.addEventListener('flowcover', onCover);

    hero?.classList.add('has-liquid');
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    document.fonts?.ready.then(drawText);
    const intro = reduce ? 0 : window.setTimeout(() => { if (lastMove < 0 || performance.now() - lastMove > 1e8) auto = performance.now(); wake(); }, 700);

    return () => {
      clearTimeout(intro); cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove); removeEventListener('pointerdown', onMove);
      io.disconnect(); ro.disconnect(); sheet?.removeEventListener('flowcover', onCover);
      hero?.classList.remove('has-liquid');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [onFail]);

  return (
    <div ref={host} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <canvas ref={canvas} style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}

export default function LiquidReveal() {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  return failed ? <WaterReveal /> : <Liquid onFail={fail} />;
}
