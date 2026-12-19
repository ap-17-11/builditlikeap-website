import { useEffect, useState } from 'react';
import { Layer, palettes } from './GradientBackground';
import { getFlow, subscribeFlow } from '../scripts/flow';

/**
 * The moving gradient of one sheet of the one-page flow. It is built once (the first sheet at once, the others one
 * after the other when the browser is idle, or sooner if the sheet comes near) and then only paused and resumed:
 * making and destroying a WebGL canvas while scrolling is what makes a page stutter.
 */
export default function SheetBackground({ index, theme }: { index: number; theme: 'orange' | 'dark' | 'black' }) {
  const [run, setRun] = useState(() => getFlow().active[index] ?? index === 0);
  const [built, setBuilt] = useState(index === 0);
  useEffect(() => subscribeFlow((s) => setRun(!!s.active[index])), [index]);
  useEffect(() => {
    if (built) return;
    const id = window.setTimeout(() => setBuilt(true), 1500 + index * 1200);
    return () => clearTimeout(id);
  }, [built, index]);
  if (!built && !run) return null;
  return <Layer p={palettes[theme]} fixed={false} run={run} />;
}
