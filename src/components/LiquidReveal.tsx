import { useCallback, useEffect, useRef, useState } from 'react';
import WaterReveal from './WaterReveal';
import { FIELD_GLSL, MAXS, createDrop } from '../lib/liquidDrop';

/**
 * Ink in glass, following the cursor over the home page.
 *
 * A smooth ribbon of liquid glass trails the pointer. Through it you see warm ink smoke drifting behind the black
 * page, and the headline turns to dark ink where the liquid passes over it. The glass has a bright rim and a soft
 * highlight. At rest nothing is drawn. If WebGL 2 is missing, the earlier watercolour reveal is used instead.
 */
const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCss;
uniform float uDpr;
uniform float uTime;
uniform int uN;
uniform vec4 uP[${MAXS}];
uniform sampler2D uText;
out vec4 o;

${FIELD_GLSL}
float ink(vec2 p) { return texture(uText, p / uCss).a; }

// slow ink in water: warm smoke that drifts, a little hotter in some places than others
vec3 smoke(vec2 p) {
  vec2 q = p * 0.0105;
  float t = uTime;
  float a = sin(q.x * 3.1 + t * 0.55 + sin(q.y * 2.3 - t * 0.4) * 1.7);
  float b = sin(q.y * 2.7 - t * 0.45 + sin(q.x * 2.1 + t * 0.35) * 1.5);
  float c = sin((q.x + q.y) * 2.2 + t * 0.3 + a * 1.3);
  float m = 0.5 + 0.5 * (a * 0.4 + b * 0.35 + c * 0.25);
  vec3 deep = vec3(0.86, 0.1, 0.04), mid = vec3(1.0, 0.4, 0.04), hot = vec3(1.0, 0.8, 0.36);
  vec3 col = mix(deep, mid, smoothstep(0.1, 0.5, m));
  col = mix(col, hot, smoothstep(0.55, 0.95, m) * 0.9);
  col = mix(col, vec3(0.96, 0.14, 0.36), smoothstep(0.5, 0.95, 0.5 + 0.5 * b) * 0.5 * (1.0 - smoothstep(0.5, 0.9, m)));
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  // the edge is never quite still: a slow, small swell
  vec2 pw = p + 5.0 * vec2(sin(p.y * 0.031 + uTime * 1.3), sin(p.x * 0.027 - uTime * 1.1));
  vec3 F = field(pw);
  float f = F.x;
  float aa = max(fwidth(f), 1e-4);
  float cov = smoothstep(T - aa, T + aa, f);

  // outside: a faint warm glow that leans in toward the liquid
  float halo = smoothstep(T * 0.2, T, f) * 0.22;
  if (cov <= 0.0) { o = vec4(vec3(1.0, 0.34, 0.0) * halo, halo); return; }

  // the glass: a soft dome, steepest at the rim
  vec3 N = normalize(vec3(-F.yz * 26.0, 1.0));
  float t = f - T;

  // the smoke and the headline are seen through it, bent a little at the rim
  vec2 bend = -N.xy * 16.0;
  vec3 body = smoke(p + bend);
  vec3 L = normalize(vec3(-0.45, -0.65, 0.62));
  float diff = dot(N, L);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 60.0);
  float fres = pow(1.0 - N.z, 2.0);
  vec3 lit = body * (0.9 + 0.2 * diff) + vec3(1.0, 0.95, 0.88) * (spec * 0.9 + fres * 0.5);
  lit *= 1.0 - 0.18 * (1.0 - N.z) * (0.5 + 0.5 * N.y);

  vec3 t3 = vec3(ink(p + bend * 0.5 * 0.94), ink(p + bend * 0.5), ink(p + bend * 0.5 * 1.06));
  lit = mix(lit, vec3(0.07, 0.045, 0.03), t3 * 0.96);

  // a thin bright line along the rim
  lit += (1.0 - smoothstep(0.0, 0.07, t)) * 0.2;

  o = vec4(lit * cov + vec3(1.0, 0.34, 0.0) * halo * (1.0 - cov), cov + halo * (1.0 - cov));
}`;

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
    // on a phone nobody can steer it with a finger (and a finger is scrolling), so it drifts across the name by itself
    const coarse = matchMedia('(pointer: coarse)').matches || !matchMedia('(hover: hover)').matches;

    const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('liquid shader:', gl.getShaderInfoLog(s)); return s; };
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
    let ttl = { cx: 0, cy: 0, rw: 0, rh: 0 };
    const drawText = () => {
      const hr = el.getBoundingClientRect();
      const h1 = hero?.querySelector<HTMLElement>('.hero__title h1');
      if (h1) { const r = h1.getBoundingClientRect(); ttl = { cx: r.left - hr.left + r.width / 2, cy: r.top - hr.top + r.height / 2, rw: r.width, rh: r.height }; }
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tctx.clearRect(0, 0, w, h);
      tctx.fillStyle = '#fff';
      tctx.textBaseline = 'alphabetic';
      // during the intro the layer stays blank, so the name does not show through the blob before it has arrived
      if (!document.documentElement.classList.contains('intro')) hero?.querySelectorAll<HTMLElement>('.hero__title h1').forEach((node) => {
        const cs = getComputedStyle(node);
        const upper = cs.textTransform === 'uppercase';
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
            tctx.fillText(upper ? mm[0].toUpperCase() : mm[0], b.left - hr.left, b.top - hr.top + asc);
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
      dpr = Math.min(devicePixelRatio || 1, 1.25, Math.sqrt(2.0e6 / (w * h)));
      cv.width = Math.max(1, Math.floor(w * dpr)); cv.height = Math.max(1, Math.floor(h * dpr));
      txt.width = cv.width; txt.height = cv.height;
      scale = coarse ? 1.12 : 0.72 + 0.28 * Math.max(0, Math.min(1, (w - 380) / 520));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uRes, cv.width, cv.height); gl.uniform2f(uCss, w, h); gl.uniform1f(uDpr, dpr);
      drawText();
      wake();
    };

    // --- the drop ---
    let raf = 0;
    const drop = createDrop({ host: el, size: () => ({ w, h, scale }), radius: 100, life: 800, reduce, mouseOnly: coarse, wake: () => wake() });
    const wake = () => { if (!raf && onScreen) raf = requestAnimationFrame(tick); };

    function tick(now: number) {
      raf = 0;
      const n = drop.step(now);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (n > 0) {
        // only the pixels near the liquid are drawn
        const b = drop.box;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(b.x0 * dpr), Math.floor(cv.height - b.y1 * dpr), Math.ceil((b.x1 - b.x0) * dpr), Math.ceil((b.y1 - b.y0) * dpr));
        gl.uniform1i(uN, n);
        gl.uniform4fv(uP, drop.P.subarray(0, n * 4));
        gl.uniform1f(uTime, now / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (onScreen && !raf) raf = requestAnimationFrame(tick);
      }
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
    // the headline rises into place as the page opens; draw it again once it has landed
    const settleText = window.setTimeout(drawText, 1000);
    // during the intro the blob orbits the name on its own, on any device
    const playing = document.documentElement.classList.contains('intro');
    if (playing) drop.setAuto((ms, W, H) => {
      const t = ms / 1000;
      return [W * 0.5 + Math.min(W * 0.4, 620) * Math.sin(t * 1.5), H * 0.5 + H * 0.29 * Math.cos(t * 1.5)];
    });
    // phones: the drop wanders over the name by itself
    const wander = () => drop.setAuto((ms, W, H) => {
      // a lively figure that sweeps the whole width and rises and falls past the name, quickening and slowing as it goes
      const t = ms / 1000;
      const k = t + 0.35 * Math.sin(t * 0.7);
      return [W * (0.5 + 0.46 * Math.sin(k * 1.35)), ttl.cy + Math.min(H * 0.3, ttl.rh * 0.9) * Math.sin(k * 2.05 + 0.6) + 0.05 * H * Math.sin(k * 0.6)];
    });
    const onIntroDone = () => { drawText(); if (coarse) wander(); else drop.setAuto(null); };
    addEventListener('introdone', onIntroDone);
    // an opening sweep across the name, so there is something to see before the first touch
    const intro = reduce || coarse || playing ? 0 : window.setTimeout(() => drop.startSweep(2600, (u, W, H) => [W * (0.14 + 0.72 * u), H * (0.5 - 0.05 * Math.sin(u * Math.PI * 2))]), 1000);
    const auto = reduce || !coarse || playing ? 0 : window.setTimeout(wander, 900);

    return () => {
      removeEventListener('introdone', onIntroDone); clearTimeout(intro); clearTimeout(auto); drop.setAuto(null); clearTimeout(settleText); cancelAnimationFrame(raf);
      drop.destroy();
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
