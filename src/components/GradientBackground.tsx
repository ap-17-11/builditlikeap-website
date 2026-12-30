import { useEffect, useRef, useState } from 'react';

/**
 * The page background: soft pools of the site's colours that drift right across the page.
 * Six pools, two of each colour, start spread over the whole screen and wander on their own paths, so no side
 * stays the bright one. Gaussian falloff and a slow warp keep every transition soft. Plain WebGL, one triangle.
 */
export const palettes = {
  orange: { color1: '#ffb52e', color2: '#ee3a00', color3: '#ff7a10', speed: 1.8 },
  dark: { color1: '#4a2008', color2: '#0d0a09', color3: '#7a3712', speed: 1.6 },
  // the home page: nearly black, with only a trace of ember so the orange drop is the one bright thing
  black: { color1: '#2a1206', color2: '#080605', color3: '#451c08', speed: 1.6 },
} as const;

type Palette = (typeof palettes)[keyof typeof palettes];

const VERT = 'attribute vec2 p; varying vec2 v; void main() { v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `precision highp float;
varying vec2 v; uniform float t; uniform vec3 c1, c2, c3;
void main() {
  vec2 q = v + 0.09 * vec2(sin(v.y * 4.0 + t * 0.9) + sin(v.y * 2.3 - t * 0.6), cos(v.x * 3.6 - t * 0.8) + cos(v.x * 2.1 + t * 0.5));
  vec3 sum = vec3(0.0); float total = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    vec2 home = vec2(mod(f, 2.0) * 0.56 + 0.22, floor(f / 2.0) * 0.32 + 0.18);
    vec2 at = home + 0.38 * vec2(sin(t * (0.53 + 0.07 * f) + f * 2.4), cos(t * (0.41 + 0.09 * f) + f * 1.7));
    vec2 d = q - at;
    float w = exp(-dot(d, d) * 8.0) + 0.0005;
    vec3 c = (i == 0 || i == 3) ? c1 : (i == 1 || i == 4) ? c2 : c3;
    sum += c * w; total += w;
  }
  // a grain of dither, so the dark shades don't step
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(sum / total + n / 255.0, 1.0);
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Drawn about 30 times a second while `run`, not at all otherwise: a sheet that is out of sight costs nothing. */
export function Layer({ p, fixed, run = true, onShown }: { p: Palette; fixed: boolean; run?: boolean; onShown?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const cv = canvas.current!;
    const gl = cv.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return; // the plain colour behind the page stays
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(gl.getUniformLocation(prog, 'c1'), rgb(p.color1));
    gl.uniform3fv(gl.getUniformLocation(prog, 'c2'), rgb(p.color2));
    gl.uniform3fv(gl.getUniformLocation(prog, 'c3'), rgb(p.color3));
    const time = gl.getUniformLocation(prog, 't');
    draw.current = () => {
      // half resolution: the colours are far softer than a pixel
      const w = Math.ceil(cv.clientWidth / 2), h = Math.ceil(cv.clientHeight / 2);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform1f(time, (performance.now() / 1000) * p.speed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    draw.current();
    setReady(true);
    onShown?.();
    const ro = new ResizeObserver(() => draw.current?.());
    ro.observe(cv);
    return () => { ro.disconnect(); draw.current = null; };
  }, [p]);

  useEffect(() => {
    if (!run || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => draw.current?.(), 1000 / 30);
    return () => window.clearInterval(id);
  }, [run]);

  return <canvas ref={canvas} aria-hidden="true" style={{ position: fixed ? 'fixed' : 'absolute', inset: 0, width: '100%', height: '100%', zIndex: fixed ? -1 : 0, pointerEvents: 'none', opacity: ready ? 1 : 0, transition: 'opacity 0.9s ease' }} />;
}

export default function GradientBackground({ theme }: { theme: 'orange' | 'dark' | 'light' }) {
  // the plain fallback behind the page is only hidden once the gradient has faded in, so nothing flashes in between
  useEffect(() => () => { document.documentElement.classList.remove('has-shader'); }, [theme]);
  if (theme === 'light') return null;
  return <Layer p={palettes[theme]} fixed onShown={() => window.setTimeout(() => document.documentElement.classList.add('has-shader'), 950)} />;
}
