import { useEffect, useRef, useState } from 'react';

/**
 * A note or coin in the scattered collection. Hover (desktop) or tap (touch)
 * lifts it, adds colour and opens the type and year below.
 */
export interface Item { id: string; country: string; denomination: string; type: string; year: string; image: string }

const TEXT = 'var(--text)', MUTED = 'var(--muted)', HAIRLINE = 'var(--line)', ACCENT = 'var(--accent)';

function seeded(n: number) {
  let t = (n + 1) * 1831565813;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

interface Props { item: Item; index: number; touch: boolean; wide: boolean; open: boolean; onToggle: (id: string) => void }

export default function CurrencyCard({ item, index, touch, wide, open, onToggle }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setRevealed(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setRevealed(true); io.disconnect(); } }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    io.observe(root.current!);
    return () => io.disconnect();
  }, []);

  const active = touch ? open : hover;
  const width = wide ? 280 : 155;
  const grow = touch ? 1.22 : 1.2;
  const r1 = seeded(index * 2 + 1), r2 = seeded(index * 2 + 5), r3 = seeded(index * 2 + 9);
  const tilt = (r1 * 2 - 1) * (touch ? 2.2 : 3.4);
  const driftY = Math.round(r2 * (touch ? 14 : 26));
  const driftX = Math.round((r3 * 2 - 1) * (touch ? 4 : 14));
  const imgH = Math.round(width * 0.5);
  const rows = [['Type', item.type], ['Year', item.year]].filter((r) => r[1]);
  const ellipsis = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;

  return (
    <div
      ref={root}
      onMouseEnter={() => { if (!touch) setHover(true); }}
      onMouseLeave={() => setHover(false)}
      onClick={() => { if (touch) onToggle(item.id); }}
      style={{
        position: 'relative', width, height: imgH + (touch ? 46 : 56), zIndex: active ? 30 : 1,
        opacity: revealed ? 1 : 0, transform: revealed ? 'translateY(0)' : 'translateY(28px)',
        transition: 'opacity 0.5s ease, transform 0.62s cubic-bezier(0.22,1,0.36,1)',
        transitionDelay: revealed ? `${(index % 4) * 0.06}s` : '0s',
      }}
    >
      <div style={{
        position: 'absolute', top: 0, left: 0, width: '100%', background: 'var(--surface)', borderRadius: 12,
        border: `2px solid ${active ? ACCENT : HAIRLINE}`,
        boxShadow: active ? '0 30px 70px -28px var(--shadow)' : '0 12px 30px -24px var(--shadow)',
        transform: `translate(${driftX}px, ${driftY}px) rotate(${active ? 0 : tilt}deg) scale(${active ? grow : 1})`,
        transition: 'transform 0.5s cubic-bezier(0.22,1,0.36,1), border-color 0.35s ease, box-shadow 0.45s ease',
        overflow: 'hidden',
      }}>
        <div style={{ position: 'relative', width: '100%', height: imgH, background: 'var(--surface-2)', overflow: 'hidden' }}>
          {item.image && (
            <img src={item.image} alt={item.denomination || item.country} loading="lazy" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', filter: active ? 'grayscale(0)' : 'grayscale(1)', transform: active ? 'scale(1.04)' : 'scale(1)', transition: 'filter 0.55s ease, transform 0.6s cubic-bezier(0.22,1,0.36,1)' }} />
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: touch ? 2 : 3, padding: touch ? '8px 11px 10px' : '11px 13px 12px' }}>
          <span style={{ fontSize: touch ? 13 : 15, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.22, ...ellipsis }}>{item.country}</span>
          {/* as before, the narrow layout shows the country only */}
          <span style={{ fontSize: touch ? 10 : 12, letterSpacing: '0.04em', textTransform: 'uppercase', color: MUTED, ...ellipsis }}>{wide ? item.denomination : ''}</span>
        </div>
        <div style={{ maxHeight: active ? (touch ? 60 : 68) : 0, opacity: active ? 1 : 0, overflow: 'hidden', transition: 'max-height 0.5s cubic-bezier(0.22,1,0.36,1), opacity 0.35s ease' }}>
          <div style={{ borderTop: `1px solid ${HAIRLINE}`, padding: touch ? '10px 11px 12px' : '12px 13px 14px', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {rows.map(([label, value]) => (
              <div key={label} style={{ display: 'grid', gridTemplateColumns: touch ? '70px 1fr' : '84px 1fr', columnGap: 10, fontSize: touch ? 11 : 10.5 }}>
                <span style={{ color: MUTED, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: touch ? 9.5 : 9 }}>{label}</span>
                <span style={{ color: TEXT }}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
