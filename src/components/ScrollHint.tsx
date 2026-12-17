/** A button to the next (or previous) page, at every screen size. */
interface Props { target: string; href: string; direction?: 'down' | 'up' }

export default function ScrollHint({ target, href, direction = 'down' }: Props) {
  const arrow = direction === 'down' ? '↓' : '↑';
  return (
    <div className={`hint-pill hint-pill--${direction}`}>
      <a href={href}><span style={{ fontSize: 15, lineHeight: 1 }}>{arrow}</span><span>{target}</span></a>
    </div>
  );
}
