import { useCallback, useEffect, useRef, useState } from 'react';
import Globe from 'globe.gl';
import { MeshPhongMaterial } from 'three';
import { feature } from 'topojson-client';
import { geoArea, geoCentroid, geoContains } from 'd3-geo';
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
  const touched = useRef(false);
  const [open, setOpen] = useState<Open | null>(null);
  const total = pins.reduce((n, p) => n + p.projects.length, 0);

  const cancel = () => window.clearTimeout(timer.current);
  const later = () => { cancel(); timer.current = window.setTimeout(() => setOpen((o) => (o && !o.pinned ? null : o)), 220); };
  const showAt = useCallback((pin: Pin, x: number, y: number, pinned: boolean) => {
    cancel();
    setOpen((o) => (o && o.pinned && !pinned && o.name !== pin.name ? o : { name: pin.name, items: pin.projects, x, y, pinned }));
  }, []);
  const handlers = useRef({ showAt, later });
  handlers.current = { showAt, later };

  useEffect(() => {
    const host = holder.current!;
    const features: any[] = (feature(world as any, (world as any).objects.countries) as any).features;
    // countries that hold a project get their name all the time; the rest appear when you zoom in
    const home = new Set<any>();
    pins.forEach((p) => { const f = features.find((c) => geoContains(c, [p.lng, p.lat])); if (f) home.add(f); });
    const short: Record<string, string> = { 'United States of America': 'USA' };
    const names = features.map((f) => {
      const [lng, lat] = geoCentroid(f);
      const name = f.properties?.name ?? '';
      return { kind: 'country', text: short[name] ?? name, lat, lng, mine: home.has(f), area: geoArea(f), f };
    }).filter((d) => d.text && !Number.isNaN(d.lat));
    const counts = pins.map((p) => ({ kind: 'count', text: String(p.projects.length), lat: p.lat, lng: p.lng, pin: p }));
    const labelsFor = (zoomed: boolean) => [...names.filter((d) => d.mine || (zoomed && d.area > 0.004)), ...counts];

    const mat = new MeshPhongMaterial({ color: '#17120f', emissive: '#0d0a08', shininess: 6 });
    let hovered: Pin | null = null;
    const g = (Globe as any)({ animateIn: true })(host)
      .backgroundColor('rgba(0,0,0,0)')
      .globeMaterial(mat)
      .showAtmosphere(true).atmosphereColor('#ff5c00').atmosphereAltitude(0.22)
      .polygonsData(features)
      .polygonCapColor((f: any) => (home.has(f) ? '#3a2a1e' : '#2b211a'))
      .polygonSideColor(() => 'rgba(0,0,0,0)')
      .polygonStrokeColor(() => '#7a4a2c')
      .polygonAltitude(0.003)
      // a pulse on the surface under every place
      .ringsData(pins)
      .ringLat('lat').ringLng('lng')
      .ringColor(() => (t: number) => `rgba(255,92,0,${(1 - t) * 0.7})`)
      .ringAltitude(0.0045).ringMaxRadius((p: Pin) => 2 + Math.min(p.projects.length, 4) * 0.5)
      .ringPropagationSpeed(1.1).ringRepeatPeriod(2400)
      // the dots and their numbers are objects on the globe, so they turn with it
      .pointsData(pins)
      .pointLat('lat').pointLng('lng')
      .pointAltitude(0.009)
      .pointRadius((p: Pin) => 1.15 + Math.min(p.projects.length, 4) * 0.3)
      .pointResolution(28)
      .pointsMerge(false)
      .pointsTransitionDuration(0)
      .pointColor((p: Pin) => (p === hovered ? '#ffffff' : '#ff5c00'))
      .labelsData(labelsFor(false))
      .labelLat('lat').labelLng('lng').labelText('text')
      .labelIncludeDot(false).labelDotRadius(0).labelResolution(3)
      .labelSize((d: any) => (d.kind === 'count' ? 2.1 : d.mine ? 1.45 : 1.05))
      .labelAltitude((d: any) => (d.kind === 'count' ? 0.0125 : 0.0045))
      .labelColor((d: any) => (d.kind === 'count' ? '#16110d' : d.mine ? 'rgba(255,214,184,0.9)' : 'rgba(215,185,165,0.5)'))
      .labelsTransitionDuration(0);
    globe.current = g;

    const refresh = () => g.pointsData(g.pointsData());
    const over = (pin: Pin | null) => {
      if (pin === hovered) return;
      hovered = pin; refresh();
      if (pin) { const c = g.getScreenCoords(pin.lat, pin.lng, 0.01); handlers.current.showAt(pin, c.x, c.y, false); }
      else handlers.current.later();
    };
    const pinOf = (d: any): Pin | null => (d?.pin ?? (d?.projects ? d : null));
    const pick = (d: any) => {
      const pin = pinOf(d); if (!pin) return;
      g.pointOfView({ lat: pin.lat, lng: pin.lng, altitude: 1.35 }, 900);
      handlers.current.showAt(pin, wrap.current!.clientWidth / 2, wrap.current!.clientHeight / 2, true);
      window.setTimeout(() => { const c = g.getScreenCoords(pin.lat, pin.lng, 0.01); handlers.current.showAt(pin, c.x, c.y, true); }, 950);
    };
    g.onPointHover((d: any) => over(pinOf(d))).onLabelHover((d: any) => over(pinOf(d)))
      .onPointClick(pick).onLabelClick(pick);

    // country names for the rest of the world come in once you are close enough
    let zoomed = false;
    g.onZoom(({ altitude }: { altitude: number }) => { const z = altitude < 1.3; if (z !== zoomed) { zoomed = z; g.labelsData(labelsFor(z)); } });

    const c = g.controls();
    c.enablePan = false; c.zoomSpeed = 0.7; c.rotateSpeed = 0.6; c.minDistance = 135; c.maxDistance = 520;
    c.autoRotate = true; c.autoRotateSpeed = 0.45; host.dataset.rot = '1';
    g.pointOfView({ lat: 24, lng: 95, altitude: 1.9 });
    const fit = () => { const r = wrap.current!.getBoundingClientRect(); g.width(r.width).height(r.height); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(wrap.current!);
    // once you take hold of the globe it never moves by itself again
    const start = () => { touched.current = true; c.autoRotate = false; host.dataset.rot = '0'; setOpen((o) => (o && !o.pinned ? null : o)); };
    c.addEventListener('start', start);
    return () => { ro.disconnect(); cancel(); c.removeEventListener('start', start); g._destructor?.(); host.innerHTML = ''; };
  }, [pins]);

  // before you touch it the globe turns slowly, and rests while a quick view is open
  useEffect(() => { const c = globe.current?.controls(); if (c) c.autoRotate = !touched.current && !open; }, [open]);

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
