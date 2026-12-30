import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react';
import { useThree, useFrame } from '@react-three/fiber';

// ShaderGradient's shaders were written for an older three.js; newer builds dropped this chunk (its code now lives in the env-map chunks).
(THREE.ShaderChunk as Record<string, string>)['cube_uv_reflection_fragment'] = '';

/**
 * The page background, drawn by ruucm/shadergradient: a slow, moving 3D gradient in the site's own palette.
 * Orange pages get oranges, image pages get a warm black with a faint ember glow. The CV (white) keeps its plain page.
 */
export const palettes = {
  orange: { color1: '#ffa51f', color2: '#f03c00', color3: '#ff7a10', brightness: 1.35, speed: 0.5 },
  dark: { color1: '#3a1a08', color2: '#120e0b', color3: '#7a3510', brightness: 0.9, speed: 0.32 },
  // the home page: nearly black, with only a trace of ember so the orange drop is the one bright thing
  black: { color1: '#1c0d05', color2: '#0a0807', color3: '#2e1306', brightness: 0.8, speed: 0.32 },
} as const;

type Palette = (typeof palettes)[keyof typeof palettes];

/**
 * Sets the pace of a gradient canvas: drawn about 30 times a second while `run`, not at all otherwise.
 * The gradient drifts slowly, so 30 fps looks the same as 60 and costs half; a sheet that is out of sight costs nothing.
 */
function Pace({ run, fps = 30 }: { run: boolean; fps?: number }) {
  const setFrameloop = useThree((s) => s.setFrameloop);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!run) { setFrameloop('never'); return; }
    setFrameloop('demand');
    invalidate();
    const id = window.setInterval(() => invalidate(), 1000 / fps);
    return () => window.clearInterval(id);
  }, [run, fps, setFrameloop, invalidate]);
  return null;
}

/** Tells the page once the canvas has drawn a few frames in a row, so the gradient is only shown when it is steady. */
function Ready({ onReady }: { onReady: () => void }) {
  let n = 0, done = false;
  useFrame(() => { if (!done && ++n >= 8) { done = true; onReady(); } });
  return null;
}

export function Layer({ p, fixed, run = true, onShown }: { p: Palette; fixed: boolean; run?: boolean; onShown?: () => void }) {
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = typeof innerWidth !== 'undefined' && innerWidth < 900;
  const [ready, setReady] = useState(false);
  return (
    <div style={{ position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: fixed ? -1 : 0, pointerEvents: 'none', opacity: ready ? 1 : 0, transition: 'opacity 0.9s ease' }}>
    <ShaderGradientCanvas
      lazyLoad={false}
      pixelDensity={small ? 0.5 : 0.6}
      fov={45}
      pointerEvents="none"
      powerPreference="low-power"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <Pace run={run} />
      <Ready onReady={() => { setReady(true); onShown?.(); }} />
      <ShaderGradient
        type="plane"
        animate={still ? 'off' : 'on'}
        uTime={8}
        uSpeed={p.speed}
        uStrength={3.0}
        uDensity={1.3}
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
        enableTransition={false}
      />
    </ShaderGradientCanvas>
    </div>
  );
}

export default function GradientBackground({ theme }: { theme: 'orange' | 'dark' | 'light' }) {
  // the plain fallback behind the page is only hidden once the gradient has faded in, so nothing flashes in between
  useEffect(() => () => { document.documentElement.classList.remove('has-shader'); }, [theme]);
  if (theme === 'light') return null;
  return <Layer p={palettes[theme]} fixed onShown={() => window.setTimeout(() => document.documentElement.classList.add('has-shader'), 950)} />;
}
