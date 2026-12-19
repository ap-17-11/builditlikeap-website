import { useCallback, useEffect, useRef, useState } from 'react';
import WaterReveal from './WaterReveal';
import { FIELD_GLSL, MAXS, createDrop } from '../lib/liquidDrop';

/**
 * A drop of liquid glass that follows the cursor over the home page.
 *
 * Wherever it goes it leaves a short trail that thins out and gives way, all drawn as one gooey surface
 * (metaballs). Inside it the page's headline is refracted like it is seen through glass: bent hardest at the
 * edge, with a bright rim, a specular highlight and a little colour fringing. Everything outside the liquid is
 * the plain page. If WebGL 2 is missing, the earlier watercolour reveal is used instead.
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
uniform vec3 uS[${MAXS}];
uniform vec3 uE[${MAXS}];
uniform sampler2D uText;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uInk;
uniform vec3 uGlow;
uniform float uGlowA;
out vec4 o;

${FIELD_GLSL}
float ink(vec2 p) { return texture(uText, p / uCss).a; }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec3 F = field(p);
  // a slow ripple on the edge keeps the liquid alive
  float f = F.x + 0.012 * sin(p.x * 0.05 + uTime * 1.6 + p.y * 0.02) * sin(p.y * 0.045 - uTime * 1.25);
  float aa = max(fwidth(f), 1e-4);
  float inside = smoothstep(T - aa, T + aa, f);

  // outside the drop: a soft shadow on a light page, a faint glow on a dark one
  if (inside <= 0.0) {
    float fs = field(p - vec2(0.0, uGlowA < 0.0 ? 12.0 : 0.0)).x;
    // ink-like haze: the soft edge of the liquid frays into slow wisps instead of a clean halo
    float wisp = 0.62 + 0.38 * sin(p.x * 0.021 + uTime * 0.7 + 2.2 * sin(p.y * 0.017 - uTime * 0.5)) * sin(p.y * 0.026 - uTime * 0.6 + 1.7 * sin(p.x * 0.013 + uTime * 0.4));
    float sh = smoothstep(T * 0.06, T, fs * (0.8 + 0.2 * wisp)) * abs(uGlowA) * (uGlowA < 0.0 ? 1.0 : 0.6 + 0.8 * wisp);
    o = vec4(uGlow * sh, sh);
    return;
  }
  float sh = 0.0;
  vec3 shadow = uGlow;

  // the glass: flat in the middle, curving over at the edge
  vec3 N = normalize(vec3(-F.yz * 40.0, 1.0));
  float edge = 1.0 - smoothstep(0.0, 0.55, f - T);
  // the letters puff up inside the liquid, as if the glass were a swollen lens: magnified toward the middle of
  // the drop, then pinched back by a thin refraction at the very rim
  vec2 bend = -N.xy * 30.0 + N.xy * 64.0 * smoothstep(0.55, 1.0, edge) * 1.4;
  vec3 col;
  col.r = ink(p + bend * 0.92); col.g = ink(p + bend); col.b = ink(p + bend * 1.08);
  vec3 inkCol = uInk;

  vec3 cA = uA, cB = uB;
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
    const uRes = U('uRes'), uCss = U('uCss'), uDpr = U('uDpr'), uTime = U('uTime'), uN = U('uN'), uS = U('uS'), uE = U('uE');
    gl.uniform1i(U('uText'), 0);
    // on an orange page the drop is pale glass with dark ink; on a black page it is orange glass with dark ink
    const dark = sheet?.getAttribute('data-theme') === 'dark';
    if (dark) {
      gl.uniform3f(U('uA'), 1.0, 0.56, 0.2); gl.uniform3f(U('uB'), 1.0, 0.33, 0.0); gl.uniform3f(U('uInk'), 0.06, 0.04, 0.03);
      gl.uniform3f(U('uGlow'), 1.0, 0.34, 0.0); gl.uniform1f(U('uGlowA'), 0.3);
    } else {
      gl.uniform3f(U('uA'), 1.0, 0.9, 0.76); gl.uniform3f(U('uB'), 1.0, 0.72, 0.42); gl.uniform3f(U('uInk'), 0.086, 0.067, 0.051);
      gl.uniform3f(U('uGlow'), 0.27, 0.08, 0.0); gl.uniform1f(U('uGlowA'), -0.2);
    }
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
      hero?.querySelectorAll<HTMLElement>('.hero__title h1').forEach((node) => {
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
    let raf = 0;
    const drop = createDrop({ host: el, size: () => ({ w, h, scale }), radius: 84, life: 1500, reduce, wake: () => wake() });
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
        gl.uniform3fv(uS, drop.S);
        gl.uniform3fv(uE, drop.E);
        gl.uniform1f(uTime, now / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (onScreen) raf = requestAnimationFrame(tick);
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
    // an opening sweep across the name, so there is something to see before the first touch
    const intro = reduce ? 0 : window.setTimeout(() => drop.startSweep(2600, (u, W, H) => [W * (0.14 + 0.72 * u), H * (0.5 - 0.05 * Math.sin(u * Math.PI * 2))]), 1000);

    return () => {
      clearTimeout(intro); clearTimeout(settleText); cancelAnimationFrame(raf);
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
