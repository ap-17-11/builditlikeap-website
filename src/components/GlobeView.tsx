import { useCallback, useEffect, useRef, useState } from 'react';
import Globe from 'globe.gl';
import { MeshPhongMaterial } from 'three';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-110m.json';

export interface Proj { title: string; year: string; category: string; type: string; subtitle: string; role: string; location: string; image: string; href: string }
export interface Pin { name: string; lat: number; lng: number; projects: Proj[] }
interface Props { pins: Pin[]; unplaced: Proj[]; base: string }
interface Open { name: string; items: Proj[]; x: number; y: number; pinned: boolean; dock?: boolean }

/** A 3D globe of the projects: a count on every place, a quick view when you hover it. */
export default function GlobeView({ pins, unplaced }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const globe = useRef<any>(null);
  const timer = useRef(0);
  const [open, setOpen] = useState<Open | null>(null);
  const openRef = useRef<Open | null>(null);
  openRef.current = open;
  const total = pins.reduce((n, p) => n + p.projects.length, 0);

  const cancel = () => window.clearTimeout(timer.current);
  const later = () => { cancel(); timer.current = window.setTimeout(() => setOpen((o) => (o && !o.pinned ? null : o)), 220); };
  const show = useCallback((pin: Pin, el: HTMLElement, pinned: boolean) => {
    const w = wrap.current!.getBoundingClientRect(), r = el.getBoundingClientRect();
    cancel();
    setOpen((o) => (o && o.pinned && !pinned && o.name !== pin.name ? o : { name: pin.name, items: pin.projects, x: r.left - w.left + r.width / 2, y: r.top - w.top + r.height / 2, pinned }));
  }, []);
  const handlers = useRef({ show, later });
  handlers.current = { show, later };

  useEffect(() => {
    const host = holder.current!;
    const countries = (feature(world as any, (world as any).objects.countries) as any).features;
    const mat = new MeshPhongMaterial({ color: '#17120f', emissive: '#0d0a08', shininess: 6 });
    const els = pins.map((pin) => {
      const n = pin.projects.length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gpin';
      const size = 26 + Math.min(n, 4) * 3;
      b.style.width = b.style.height = size + 'px';
      b.setAttribute('aria-label', `${pin.name}: ${n} project${n > 1 ? 's' : ''}`);
      b.innerHTML = `<i></i><span>${n}</span>`;
      b.addEventListener('mouseenter', () => handlers.current.show(pin, b, false));
      b.addEventListener('focus', () => handlers.current.show(pin, b, false));
      b.addEventListener('mouseleave', () => handlers.current.later());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        globe.current?.pointOfView({ lat: pin.lat, lng: pin.lng, altitude: 1.35 }, 900);
        window.setTimeout(() => handlers.current.show(pin, b, true), 950);
        handlers.current.show(pin, b, true);
      });
      return { ...pin, el: b };
    });
    const g = (Globe as any)({ animateIn: true })(host)
      .backgroundColor('rgba(0,0,0,0)')
      .globeMaterial(mat)
      .showAtmosphere(true).atmosphereColor('#ff5c00').atmosphereAltitude(0.22)
      .polygonsData(countries)
      .polygonCapColor(() => '#2b211a')
      .polygonSideColor(() => 'rgba(0,0,0,0)')
      .polygonStrokeColor(() => '#7a4a2c')
      .polygonAltitude(0.006)
      .htmlElementsData(els)
      .htmlLat('lat').htmlLng('lng').htmlAltitude(0.015)
      .htmlElement((d: any) => d.el);
    globe.current = g;
    const c = g.controls();
    c.enablePan = false; c.zoomSpeed = 0.7; c.rotateSpeed = 0.6; c.minDistance = 135; c.maxDistance = 520;
    c.autoRotate = true; c.autoRotateSpeed = 0.45;
    g.pointOfView({ lat: 24, lng: 95, altitude: 1.9 });
    const fit = () => { const r = wrap.current!.getBoundingClientRect(); g.width(r.width).height(r.height); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(wrap.current!);
    // a drag or zoom closes a quick view that only follows the mouse
    const away = () => setOpen((o) => (o && !o.pinned ? null : o));
    c.addEventListener('start', away);
    return () => { ro.disconnect(); cancel(); c.removeEventListener('start', away); g._destructor?.(); host.innerHTML = ''; };
  }, [pins]);

  // the globe rests while a quick view is open
  useEffect(() => { const c = globe.current?.controls(); if (c) c.autoRotate = !open; }, [open]);

  const dock = () => { cancel(); setOpen({ name: 'No fixed location', items: unplaced, x: 0, y: 0, pinned: true, dock: true }); };
  const ww = wrap.current?.clientWidth ?? 1200, wh = wrap.current?.clientHeight ?? 700;
  const narrow = ww < 640;
  let style: React.CSSProperties = {};
  if (open && !open.dock && !narrow) {
    const w = 308, h = Math.min(380, wh - 16);
    const left = open.x + 26 + w < ww ? open.x + 26 : open.x - 26 - w;
    style = { left: Math.max(8, left), top: Math.min(Math.max(8, open.y - 40), wh - h - 8), width: w, maxHeight: h };
  }

  return (
    <div className="globe" ref={wrap} onClick={() => setOpen((o) => (o?.pinned ? null : o))}>
      <div className="globe__canvas" ref={holder} />
      <div className="globe__legend">{total} projects · {pins.length} places</div>
      {unplaced.length > 0 && (
        <button type="button" className="globe__unplaced" onClick={(e) => { e.stopPropagation(); dock(); }}>
          No fixed location · {unplaced.length}
        </button>
      )}
      {open && (
        <div
          className={`gcard${open.dock || narrow ? ' gcard--dock' : ''}${open.dock && !narrow ? ' gcard--left' : ''}`}
          style={style}
          onMouseEnter={cancel}
          onMouseLeave={() => { if (!open.pinned) later(); }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={open.name}
        >
          <div className="gcard__head">
            <div>
              <strong>{open.name}</strong>
              <span>{open.items.length} project{open.items.length > 1 ? 's' : ''}</span>
            </div>
            {open.pinned && <button type="button" aria-label="Close" onClick={() => setOpen(null)}>×</button>}
          </div>
          <ul>
            {open.items.map((p, i) => (
              <li key={p.href} style={{ animationDelay: `${i * 45}ms` }}>
                <a href={p.href}>
                  <span className="gcard__img">{p.image && <img src={p.image} alt="" loading="lazy" />}</span>
                  <span className="gcard__txt">
                    <b>{p.title}</b>
                    <em>{[p.year, p.category].filter(Boolean).join(' · ')}</em>
                    {(p.role || p.subtitle) && <small>{p.role || p.subtitle}</small>}
                  </span>
                  <span className="gcard__go">→</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
