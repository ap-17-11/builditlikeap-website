/** One chunky arrow for the whole site (thick shaft, mitred head), drawn in the current text colour. */
interface Props { dir?: 'left' | 'right' | 'up' | 'down'; gap?: 'start' | 'end' }

export default function Arrow({ dir = 'right', gap }: Props) {
  const turn = { left: 0, right: 180, up: 90, down: -90 }[dir];
  return (
    <svg viewBox="0 0 560 560" fill="currentColor" aria-hidden="true" focusable="false"
      style={{ display: 'inline-block', width: '1em', height: '1em', flex: 'none', verticalAlign: '-0.14em', transform: `rotate(${turn}deg)`, marginRight: gap === 'start' ? '0.5em' : undefined, marginLeft: gap === 'end' ? '0.5em' : undefined }}>
      <path d="M28 279 283 24 353 96 225 224H531V334H225L353 462 283 534Z" />
    </svg>
  );
}
