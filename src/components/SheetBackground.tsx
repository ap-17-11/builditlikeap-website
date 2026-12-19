import { useEffect, useState } from 'react';
import { Layer, palettes } from './GradientBackground';
import { getFlow, subscribeFlow } from '../scripts/flow';

/**
 * The moving gradient of one sheet of the one-page flow. It only exists while its sheet is on screen or about to be
 * (flow.ts says which), so at most two canvases are alive at once. The sheet's own flat colour sits underneath.
 */
export default function SheetBackground({ index, theme }: { index: number; theme: 'orange' | 'dark' | 'black' }) {
  const [on, setOn] = useState(() => getFlow().active[index] ?? index === 0);
  useEffect(() => subscribeFlow((s) => setOn(!!s.active[index])), [index]);
  if (!on) return null;
  return <Layer p={palettes[theme]} fixed={false} />;
}
