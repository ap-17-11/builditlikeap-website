import Arrow from './Arrow';
import { useEffect, useRef, useState } from 'react';

/**
 * A small tile in the scattered Works gallery. Hover (desktop) or first tap
 * (touch) lifts and grows it, adds colour and opens the details below.
 */
export interface Card { slug: string; title: string; category: string; year: string; type: string; location: string; image: string; href: string }

const TEXT = 'var(--text)', MUTED = 'var(--muted)', HAIRLINE = 'var(--line)', ACCENT = 'var(--accent)';

function seeded(n: number) {
  let t = (n + 1) * 1831565813;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

interface Props { card: Card; index: number; touch: boolean; tapped: boolean; onTapOpen: (slug: string | null) => void }

export default function ProjectCard({ card, index, touch, tapped, onTapOpen }: Props) {
  const root = useRef<HTMLAnchorElement>(null);
  const [hover, setHover] = useState(false);
  const [origin, setOrigin] = useState('50% 0%');
  const [lift, setLift] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = root.current!;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w > 0) setWidth(w); });
    ro.observe(el);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setRevealed(true);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setRevealed(true); io.disconnect(); } }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); };
  }, []);

  function place() {
    const r = root.current!.getBoundingClientRect();
    const mid = r.left + r.width / 2, w = window.innerWidth, h = window.innerHeight || 900;
    const ox = mid < w * (touch ? 0.44 : 0.3) ? '0%' : mid > w * (touch ? 0.56 : 0.7) ? '100%' : '50%';
    setOrigin(ox + ' 0%');
    // if the grown card would fall below the fold, lift it up
    const overhang = r.top + (r.height + 200) * 1.26 - (h - 24);
    setLift(!touch && overhang > 0 ? -Math.min(overhang, Math.max(0, r.top - 84)) : 0);
  }

  const active = touch ? tapped : hover;
  const cw = width || (touch ? 168 : 255);
  const grow = touch ? 1.32 : 1.2;
  const r1 = seeded(index * 2 + 1), r2 = seeded(index * 2 + 5), r3 = seeded(index * 2 + 9);
  const tilt = (r1 * 2 - 1) * (touch ? 2.2 : 3.4);
  const driftY = Math.round(r2 * (touch ? 16 : 34));
  const driftX = Math.round((r3 * 2 - 1) * (touch ? 5 : 18));
  const imgH = Math.round(cw * (touch ? 0.68 : 0.72));
  const rows = [['Type', card.type], ['Year', card.year], ['Location', card.location]].filter((r) => r[1]);
  const ellipsis = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
  const clamp = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const;

  return (
    <a
      ref={root}
      href={card.href}
      onMouseEnter={() => { if (!touch) { place(); setHover(true); } }}
      onMouseLeave={() => setHover(false)}
      onClick={(e) => {
        if (touch && !tapped) { e.preventDefault(); place(); onTapOpen(card.slug); return; }
        // this card's image grows into the project cover; only one element may hold the name
        document.querySelectorAll<HTMLElement>('[data-cover]').forEach((el) => { el.style.viewTransitionName = ''; });
        const im = root.current!.querySelector('img');
        if (im) { im.dataset.cover = ''; im.style.viewTransitionName = 'cover'; }
      }}
      style={{
        position: 'relative', display: 'block', width: '100%', minWidth: 0, height: imgH + (touch ? 52 : 66),
        textDecoration: 'none', color: TEXT, zIndex: active ? 30 : 1,
        opacity: revealed ? 1 : 0, transform: revealed ? 'translateY(0)' : 'translateY(28px)',
        transition: 'opacity 0.5s ease, transform 0.62s cubic-bezier(0.22,1,0.36,1)',
        transitionDelay: revealed ? `${(index % 4) * 0.06}s` : '0s',
      }}
    >
      <div className="glass-card" style={{
        position: 'absolute', top: 0, left: 0, width: '100%', borderRadius: 16,
        boxShadow: active ? '0 30px 70px -28px var(--shadow)' : '0 12px 30px -24px var(--shadow)',
        transform: `translate(${driftX}px, ${driftY + (active && !touch ? lift : 0)}px) rotate(${active ? 0 : tilt}deg) scale(${active ? grow : 1})`,
        transformOrigin: origin,
        transition: 'transform 0.5s cubic-bezier(0.22,1,0.36,1), box-shadow 0.45s ease',
        overflow: 'hidden',
      }}>
        <div style={{ position: 'relative', width: '100%', height: imgH, background: 'var(--surface-2)', overflow: 'hidden' }}>
          {card.image && (
            <img src={card.image} alt={card.title} loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: active ? 'grayscale(0)' : 'grayscale(1)', transform: active ? 'scale(1.04)' : 'scale(1)', transition: 'filter 0.55s ease, transform 0.6s cubic-bezier(0.22,1,0.36,1)' }} />
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: touch ? 2 : 3, padding: touch ? '8px 11px 10px' : '11px 13px 12px' }}>
          <span style={{ fontSize: touch ? 13 : 15, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.22, ...(touch && !active ? ellipsis : clamp) }}>{card.title}</span>
          <span style={{ fontSize: touch ? 11 : 12, letterSpacing: '0.04em', textTransform: 'uppercase', color: MUTED, lineHeight: 1.35 }}>{[card.category, card.year].filter(Boolean).join(' · ')}</span>
        </div>
        <div style={{ maxHeight: active ? (touch ? 138 : 172) : 0, opacity: active ? 1 : 0, overflow: 'hidden', transition: 'max-height 0.5s cubic-bezier(0.22,1,0.36,1), opacity 0.35s ease' }}>
          <div style={{ borderTop: `1px solid ${HAIRLINE}`, padding: touch ? '10px 11px 12px' : '12px 13px 14px', display: 'flex', flexDirection: 'column', gap: touch ? 8 : 9 }}>
            <div style={{ display: 'grid', gridTemplateColumns: touch ? '50px 1fr' : '62px 1fr', rowGap: touch ? 4 : 5, columnGap: 10, fontSize: touch ? 11 : 10.5, lineHeight: 1.35 }}>
              {rows.map(([label, value]) => (
                <div key={label} style={{ display: 'contents' }}>
                  <span style={{ color: MUTED, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: 11 }}>{label}</span>
                  <span style={touch ? { minWidth: 0, ...ellipsis } : undefined}>{value}</span>
                </div>
              ))}
            </div>
            <span className="vp-chip glass glass-flat" style={{ alignSelf: 'flex-start', marginTop: 2, padding: '7px 13px', borderRadius: 999, fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent-text)', whiteSpace: 'nowrap' }}>
              View project <Arrow dir="right" gap="end" />
            </span>
          </div>
        </div>
      </div>
    </a>
  );
}
