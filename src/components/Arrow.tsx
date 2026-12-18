/** One chunky arrow for the whole site (thick shaft, rounded ends), drawn in the current text colour. */
interface Props { dir?: 'left' | 'right' | 'up' | 'down'; gap?: 'start' | 'end' }

export default function Arrow({ dir = 'right', gap }: Props) {
  const turn = { right: 0, left: 180, up: -90, down: 90 }[dir];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"
      style={{ display: 'inline-block', width: '1em', height: '1em', flex: 'none', verticalAlign: '-0.14em', transform: `rotate(${turn}deg)`, marginRight: gap === 'start' ? '0.5em' : undefined, marginLeft: gap === 'end' ? '0.5em' : undefined }}>
      <path d="M4.5 12H19.5M13 5.5 19.5 12 13 18.5" />
    </svg>
  );
}
