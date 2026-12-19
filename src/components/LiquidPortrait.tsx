import { useEffect, useRef } from 'react';
import { FIELD_GLSL, MAXS, createDrop } from '../lib/liquidDrop';

/**
 * The portrait. At rest it is a warm two-tone print; a drop of liquid glass that follows the cursor over it
 * shows the photograph in full colour, bent at the edge like it is seen through glass.
 * The plain <img> underneath is what shows until the canvas is ready, and stays if WebGL 2 is missing.
 */
const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCss;
uniform float uDpr;
uniform float uTime;
uniform float uAspect;
uniform int uN;
uniform vec3 uS[${MAXS}];
uniform vec3 uE[${MAXS}];
uniform sampler2D uImg;
out vec4 o;
${FIELD_GLSL}

// the photo, fitted to the frame like object-fit: cover
vec3 photo(vec2 p) {
  vec2 uv = p / uCss;
  float fa = uCss.x / uCss.y;
  uv = uAspect > fa ? vec2((uv.x - 0.5) * (fa / uAspect) + 0.5, uv.y) : vec2(uv.x, (uv.y - 0.5) * (uAspect / fa) + 0.5);
  return texture(uImg, clamp(uv, 0.0, 1.0)).rgb;
}
vec3 print(vec3 c) {
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(0.075, 0.05, 0.035), vec3(1.0, 0.8, 0.58), pow(g, 0.85));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec3 F = field(p);
  float f = F.x + 0.012 * sin(p.x * 0.18 + uTime * 1.6 + p.y * 0.07) * sin(p.y * 0.16 - uTime * 1.25);
  float aa = max(fwidth(f), 1e-4);
  float inside = smoothstep(T - aa, T + aa, f);

  vec3 base = print(photo(p));
  // the print dims a little around the drop, so the drop sits on it
  float halo = smoothstep(T * 0.15, T, field(p).x) * (1.0 - inside);
  base *= 1.0 - 0.22 * halo;

  vec3 N = normalize(vec3(-F.yz * 22.0, 1.0));
  vec2 bend = N.xy * 14.0;
  vec3 col = vec3(photo(p + bend * 0.94).r, photo(p + bend).g, photo(p + bend * 1.06).b);
  vec3 Lh = normalize(vec3(-0.45, -0.65, 0.62));
  float diff = dot(N, Lh);
  vec3 H = normalize(Lh + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 64.0);
  vec3 H2 = normalize(normalize(vec3(0.5, 0.7, 0.5)) + vec3(0.0, 0.0, 1.0));
  float spec2 = pow(max(dot(N, H2), 0.0), 36.0) * 0.4;
  float fres = pow(1.0 - N.z, 2.0);
  vec3 lit = col * (0.96 + 0.16 * diff) + vec3(1.0, 0.97, 0.92) * (spec * 0.9 + spec2 + fres * 0.5);
  float line = smoothstep(T - aa * 2.0, T + aa * 0.5, f) * (1.0 - smoothstep(T + aa * 0.5, T + aa * 5.0, f));
  lit += line * 0.2;
  o = vec4(mix(base, lit, inside), 1.0);
}`;

export default function LiquidPortrait({ src, alt }: { src: string; alt: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = host.current, cv = canvas.current;
    if (!el || !cv) return;
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) return;
    const sheet = el.closest('.fsec');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shader = (type: number, source: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = U('uRes'), uCss = U('uCss'), uDpr = U('uDpr'), uTime = U('uTime'), uN = U('uN'), uS = U('uS'), uE = U('uE'), uAspect = U('uAspect');
    gl.uniform1i(U('uImg'), 0);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let w = 1, h = 1, dpr = 1, scale = 1, raf = 0, ready = false, seen = false, covered = false, onScreen = false;
    const resize = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.floor(r.width)); h = Math.max(1, Math.floor(r.height));
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr);
      scale = Math.max(0.6, w / 200);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uRes, cv.width, cv.height); gl.uniform2f(uCss, w, h); gl.uniform1f(uDpr, dpr);
      if (ready) draw(performance.now());
    };

    const drop = createDrop({ host: el, size: () => ({ w, h, scale }), radius: 36, life: 1300, reduce, margin: 28, wake: () => wake() });
    const draw = (now: number) => {
      const n = drop.step(now);
      gl.uniform1i(uN, n);
      gl.uniform3fv(uS, drop.S);
      gl.uniform3fv(uE, drop.E);
      gl.uniform1f(uTime, now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return n;
    };
    const tick = (now: number) => { raf = 0; if (draw(now) > 0 && onScreen) raf = requestAnimationFrame(tick); };
    const wake = () => { if (ready && onScreen && !raf) raf = requestAnimationFrame(tick); };

    const im = new Image();
    im.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      gl.uniform1f(uAspect, im.naturalWidth / im.naturalHeight);
      ready = true;
      resize();
      cv.style.opacity = '1';
      // a first pass of the drop across the face, so the reveal is seen without having to find it
      if (!reduce) window.setTimeout(() => { if (onScreen) drop.startSweep(1800, (u, W, H) => [W * (0.18 + 0.64 * u), H * (0.7 - 0.4 * u)]); }, 500);
    };
    im.src = src;

    const sync = () => { onScreen = seen && !covered; if (onScreen) wake(); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { threshold: 0.4 });
    io.observe(el);
    const onCover = (e: Event) => { covered = (e as CustomEvent<boolean>).detail; sync(); };
    sheet?.addEventListener('flowcover', onCover);
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    return () => {
      cancelAnimationFrame(raf); drop.destroy(); io.disconnect(); ro.disconnect();
      sheet?.removeEventListener('flowcover', onCover);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [src]);

  return (
    <div ref={host} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <img src={src} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      <canvas ref={canvas} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, transition: 'opacity 0.4s cubic-bezier(0.23, 1, 0.32, 1)' }} />
    </div>
  );
}
