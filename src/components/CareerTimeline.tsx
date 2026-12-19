import { useEffect, useRef, useState } from 'react';
import { useMedia } from './hooks';
import milestones from '../config/timeline.json';

/** Horizontal thread with hover cards on wide screens, accordion on phones. */
const ACCENT = 'var(--accent)', ACCENT_TEXT = 'var(--accent-text, var(--accent))', TEXT = 'var(--text)', MUTED = 'var(--muted)', FAINT = 'var(--line-strong)', HAIRLINE = 'var(--line)';
interface Entry { heading: string; meta?: string }

function Entries({ entries, gap }: { entries: Entry[]; gap: number }) {
  return (
    <>
      {entries.map((e, i) => (
        <div key={i} style={{ marginTop: i ? gap : 0, paddingTop: i ? gap : 0, borderTop: i ? `1px solid ${HAIRLINE}` : 'none' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, lineHeight: 1.3 }}>{e.heading}</div>
          {e.meta && <div style={{ fontSize: 12, color: ACCENT_TEXT, fontWeight: 600, marginTop: 3, lineHeight: 1.4 }}>{e.meta}</div>}
        </div>
      ))}
    </>
  );
}

export default function CareerTimeline() {
  const [active, setActive] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const mobile = useMedia('(max-width: 809.98px)');
  const hover = useMedia('(hover: hover) and (pointer: fine)');
  const list = milestones;
  const N = list.length;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setRevealed(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [mobile]);

  const enter = (i: number) => { if (hover) setActive(i); };
  const leave = () => { if (hover) setActive(null); };
  const tap = (i: number) => { if (!hover) setActive((cur) => (cur === i ? null : i)); };
  const spring = 'cubic-bezier(0.22,1,0.36,1)';

  if (!mobile) {
    return (
      <div ref={root} style={{ position: 'relative', width: '100%', padding: '340px 24px 60px', userSelect: 'none' }}>
        <div style={{ display: 'flex', width: '100%' }}>
          {list.map((m, i) => {
            const on = active === i;
            return (
              <div key={m.year} onMouseEnter={() => enter(i)} onMouseLeave={leave} onClick={() => tap(i)}
                style={{ position: 'relative', flex: '1 1 0', display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: revealed ? 1 : 0, transform: revealed ? 'translateY(0)' : 'translateY(16px)', transition: `opacity 0.5s ease, transform 0.6s ${spring}`, transitionDelay: `${i * 0.05}s` }}>
                <div style={{ position: 'absolute', bottom: 190, left: i < N / 2 ? 0 : 'auto', right: i < N / 2 ? 'auto' : 0, width: 300, maxWidth: 'min(300px, 80vw)', transform: on ? 'translateY(0) scale(1)' : 'translateY(10px) scale(0.96)', opacity: on ? 1 : 0, pointerEvents: on ? 'auto' : 'none', transition: `opacity 0.32s ${spring}, transform 0.32s ${spring}`, zIndex: on ? 20 : 1 }}>
                  <div style={{ background: 'var(--bg)', border: `1px solid ${HAIRLINE}`, borderRadius: 16, padding: '18px 20px', boxShadow: '0 24px 60px -20px var(--shadow)' }}>
                    <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: ACCENT_TEXT, marginBottom: 10 }}>{m.year} · {m.tag}</div>
                    <Entries entries={m.entries} gap={11} />
                  </div>
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.02em', color: on ? ACCENT : TEXT, marginBottom: 14, transition: `color 0.3s ease, transform 0.3s ${spring}`, transform: on ? 'translateY(-2px) scale(1.08)' : 'none' }}>{m.year}</div>
                <div style={{ position: 'relative', width: '100%', height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {i > 0 && <div style={{ position: 'absolute', top: '50%', left: 'calc(-50% + 14px)', width: 'calc(100% - 28px)', height: 2, transform: 'translateY(-50%)', background: active !== null && i <= active ? ACCENT : HAIRLINE, transition: 'background 0.4s ease' }} />}
                  <div style={{ position: 'relative', width: on ? 20 : 12, height: on ? 20 : 12, borderRadius: '50%', background: on ? ACCENT : 'var(--bg)', border: `2px solid ${on ? ACCENT : FAINT}`, boxShadow: on ? `0 0 0 6px ${ACCENT}22` : 'none', transition: 'all 0.32s cubic-bezier(0.34,1.56,0.64,1)', zIndex: 5, flexShrink: 0 }} />
                </div>
                <div style={{ marginTop: 12, fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: on ? ACCENT_TEXT : MUTED, opacity: on ? 1 : 0.7, transition: 'color 0.3s ease, opacity 0.3s ease', whiteSpace: 'nowrap' }}>{m.tag}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div ref={root} style={{ position: 'relative', width: '100%', padding: '8px 20px' }}>
      {list.map((m, i) => {
        const on = active === i;
        return (
          <div key={m.year} style={{ position: 'relative', display: 'flex', gap: 20, paddingBottom: i === N - 1 ? 0 : 34, opacity: revealed ? 1 : 0, transform: revealed ? 'translateX(0)' : 'translateX(-12px)', transition: `opacity 0.5s ease, transform 0.55s ${spring}`, transitionDelay: `${i * 0.05}s` }}>
            <div style={{ position: 'relative', flex: '0 0 auto', width: 12, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: 2 }}>
              {i < N - 1 && <div style={{ position: 'absolute', left: '50%', top: 20, height: 'calc(100% - 6px)', width: 2, transform: 'translateX(-50%)', background: active !== null && i < active ? ACCENT : HAIRLINE, transition: 'background 0.4s ease', zIndex: 1 }} />}
              <div style={{ position: 'relative', flexShrink: 0, width: on ? 18 : 12, height: on ? 18 : 12, borderRadius: '50%', background: on ? ACCENT : 'var(--bg)', border: `2px solid ${on ? ACCENT : FAINT}`, boxShadow: on ? `0 0 0 5px ${ACCENT}22` : 'none', transition: 'all 0.3s cubic-bezier(0.34,1.56,0.64,1)', zIndex: 2 }} />
            </div>
            <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} role="button" tabIndex={0} aria-expanded={on} onClick={() => setActive(on ? null : i)} onKeyDown={(e) => { if (e.key === 'Enter') setActive(on ? null : i); }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: on ? ACCENT : TEXT, transition: 'color 0.3s ease' }}>{m.year}</div>
                <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: MUTED }}>{m.tag}</div>
              </div>
              <div style={{ maxHeight: on ? 4000 : 0, opacity: on ? 1 : 0, overflow: 'hidden', transition: `max-height 0.45s ${spring}, opacity 0.3s ease` }}>
                <div style={{ paddingTop: 2 }}><Entries entries={m.entries} gap={10} /></div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
