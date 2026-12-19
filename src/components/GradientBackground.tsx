import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react';
import { getFlow, subscribeFlow } from '../scripts/flow';

// ShaderGradient's shaders were written for an older three.js; newer builds dropped this chunk (its code now lives in the env-map chunks).
(THREE.ShaderChunk as Record<string, string>)['cube_uv_reflection_fragment'] = '';

/**
 * The page background, drawn by ruucm/shadergradient: a slow, moving 3D gradient in the site's own palette.
 * Orange pages get oranges, image pages get a warm black with a faint ember glow. The CV (white) keeps its plain page.
 */
const palettes = {
  orange: { color1: '#ff7a1f', color2: '#ff5c00', color3: '#ff6a10', brightness: 1.45 },
  dark: { color1: '#3a1a08', color2: '#120e0b', color3: '#7a3510', brightness: 0.9 },
} as const;

type Palette = (typeof palettes)[keyof typeof palettes];

function Layer({ p, fixed }: { p: Palette; fixed: boolean }) {
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = typeof innerWidth !== 'undefined' && innerWidth < 900;
  return (
    <ShaderGradientCanvas
      lazyLoad={false}
      pixelDensity={small ? 0.7 : 0.9}
      fov={45}
      pointerEvents="none"
      powerPreference="low-power"
      style={{ position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none' }}
    >
      <ShaderGradient
        type="plane"
        animate={still ? 'off' : 'on'}
        uTime={8}
        uSpeed={0.18}
        uStrength={1.8}
        uDensity={1.1}
        uFrequency={5.5}
        uAmplitude={1}
        color1={p.color1}
        color2={p.color2}
        color3={p.color3}
        brightness={p.brightness}
        grain="off"
        lightType="3d"
        reflection={0.08}
        cDistance={3.6}
        cPolarAngle={90}
        cAzimuthAngle={180}
        cameraZoom={1}
        positionX={0}
        positionY={0}
        positionZ={0}
        rotationX={0}
        rotationY={0}
        rotationZ={0}
        wireframe={false}
        envPreset="city"
      />
    </ShaderGradientCanvas>
  );
}

/**
 * On the one-page flow there are two layers: the orange gradient underneath and the dark one above it, revealed through
 * a soft mask that scripts/flow.ts keeps pinned to the section boundary. A layer exists only while it can be seen
 * (or is about to be), so at rest there is a single canvas.
 */
function Flow() {
  const [s, setS] = useState(getFlow);
  const darkRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef(s.mask);
  const apply = (el: HTMLDivElement | null, mask: string) => {
    if (!el) return;
    if (!mask) mask = 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0))';
    el.style.setProperty('mask-image', mask);
    el.style.setProperty('-webkit-mask-image', mask);
  };
  useEffect(() => subscribeFlow((n) => {
    maskRef.current = n.mask;
    apply(darkRef.current, n.mask);
    setS((o) => (o.mountDark === n.mountDark && o.mountOrange === n.mountOrange ? o : n));
  }), []);
  useEffect(() => {
    const t = setTimeout(() => { if (document.querySelector('canvas#gradientCanvas')) document.documentElement.classList.add('has-shader'); }, 400);
    return () => { clearTimeout(t); document.documentElement.classList.remove('has-shader'); };
  }, []);
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none' }}>
      {s.mountOrange && <div style={{ position: 'absolute', inset: 0 }}><Layer p={palettes.orange} fixed={false} /></div>}
      {s.mountDark && (
        <div ref={(el) => { darkRef.current = el; apply(el, maskRef.current); }} style={{ position: 'absolute', inset: 0 }}>
          <Layer p={palettes.dark} fixed={false} />
        </div>
      )}
    </div>
  );
}

export default function GradientBackground({ theme, flow = false }: { theme: 'orange' | 'dark' | 'light'; flow?: boolean }) {
  useEffect(() => {
    if (theme === 'light' || flow) return;
    const t = setTimeout(() => { if (document.querySelector('canvas#gradientCanvas')) document.documentElement.classList.add('has-shader'); }, 400);
    return () => { clearTimeout(t); document.documentElement.classList.remove('has-shader'); };
  }, [theme, flow]);
  if (flow) return <Flow />;
  if (theme === 'light') return null;
  return <Layer p={palettes[theme]} fixed />;
}
