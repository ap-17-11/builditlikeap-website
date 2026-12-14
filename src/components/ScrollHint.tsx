/** Desktop: label + bouncing arrow. Phone and tablet: tappable pill to the next page. */
interface Props { target: string; href: string; direction?: 'down' | 'up' }

export default function ScrollHint({ target, href, direction = 'down' }: Props) {
  const arrow = direction === 'down' ? '↓' : '↑';
  return (
    <>
      <div className="hint-pill">
        <a href={href}><span style={{ fontSize: 15, lineHeight: 1 }}>{arrow}</span><span>{target}</span></a>
      </div>
      <div className={`hint hint--${direction}`}>
        <span>Scroll {direction} for {target}</span>
        <span className="hint__arrow">{arrow}</span>
      </div>
    </>
  );
}
