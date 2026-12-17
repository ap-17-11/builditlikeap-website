import { useCallback, useEffect, useRef, useState } from 'react';
import Globe from 'globe.gl';
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhongMaterial, Object3D, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { feature } from 'topojson-client';
import { contours as d3contours } from 'd3-contour';
import { geoArea, geoCentroid, geoContains, geoDistance, geoEquirectangular, geoPath } from 'd3-geo';
import world from 'world-atlas/countries-110m.json';

export interface Proj { title: string; year: string; category: string; type: string; subtitle: string; role: string; location: string; image: string; href: string }
export interface Pin { name: string; lat: number; lng: number; projects: Proj[] }
interface Props { pins: Pin[]; unplaced: Proj[]; base: string }
type Row = Proj & { place?: string };
interface Marker { key: string; name: string; label: string; lat: number; lng: number; n: number; projects: Row[]; kind: 'country' | 'place'; single: boolean }
type Mode = 'dots' | 'lines' | 'relief';
interface Open { name: string; items: Row[]; x: number; y: number; pinned: boolean; mode: 'pin' | 'side' }

const EASE_FOCUS = 1100;
const short: Record<string, string> = { 'United States of America': 'USA' };
const placeName = (s: string) => s.split(',')[0];

/** The works on a 3D globe. Countries show one sphere with a count; zoom in and it splits into places. */
export default function GlobeView({ pins, unplaced, base }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const globe = useRef<any>(null);
  const api = useRef<{ hover: (k: string | null) => void; focus: (k: string) => void; setMode: (m: Mode) => void; setNight: (on: boolean) => void; setOffset: (min: number) => void; clock: () => string }>({ hover() {}, focus() {}, setMode() {}, setNight() {}, setOffset() {}, clock: () => '' });
  const timer = useRef(0);
  const touched = useRef(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [hint, setHint] = useState(true);
  const [mode, setModeState] = useState<Mode>('dots');
  const [night, setNightState] = useState(false);
  const [offset, setOffsetState] = useState(0);
  const [clock, setClock] = useState('');
  const [loc, setLoc] = useState<'off' | 'asking' | 'on' | 'denied'>('off');
  const [youInfo, setYouInfo] = useState('');
  const [index, setIndex] = useState<{ key: string; name: string; n: number }[]>([]);
  const total = pins.reduce((n, p) => n + p.projects.length, 0);

  const cancel = () => window.clearTimeout(timer.current);
  const later = () => { cancel(); timer.current = window.setTimeout(() => setOpen((o) => (o && !o.pinned ? null : o)), 200); };
  const showAt = useCallback((m: Marker, x: number, y: number, pinned: boolean) => {
    cancel();
    setOpen((o) => (o && o.pinned && !pinned && o.name !== m.name ? o : { name: m.name, items: m.projects, x, y, pinned, mode: 'pin' }));
  }, []);
  const openRef = useRef<Open | null>(null);
  openRef.current = open;
  const handlers = useRef({ showAt, later });
  handlers.current = { showAt, later };

  useEffect(() => {
    const host = holder.current!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const features: any[] = (feature(world as any, (world as any).objects.countries) as any).features;

    // which country each place belongs to
    const countryOf = (p: Pin) => {
      const hit = features.find((c) => geoContains(c, [p.lng, p.lat]));
      if (hit) return hit;
      let best = features[0], d = Infinity;
      features.forEach((c) => { const k = geoDistance(geoCentroid(c), [p.lng, p.lat]); if (k < d) { d = k; best = c; } });
      return best;
    };
    const byCountry = new Map<any, Pin[]>();
    pins.forEach((p) => { const c = countryOf(p); byCountry.set(c, [...(byCountry.get(c) ?? []), p]); });
    const home = new Set<any>(byCountry.keys());

    const countryMarkers: Marker[] = [...byCountry.entries()].map(([f, ps]) => {
      const n = ps.reduce((a, p) => a + p.projects.length, 0);
      const name = short[f.properties?.name] ?? f.properties?.name ?? ps[0].name;
      return {
        key: 'c:' + name, name, label: name, kind: 'country', n, single: ps.length === 1,
        lat: ps.reduce((a, p) => a + p.lat * p.projects.length, 0) / n,
        lng: ps.reduce((a, p) => a + p.lng * p.projects.length, 0) / n,
        projects: ps.flatMap((p) => p.projects.map((x) => ({ ...x, place: placeName(p.name) }))),
      };
    }).sort((a, b) => b.n - a.n);
    const placeMarkers: Marker[] = pins.map((p) => ({
      key: 'p:' + p.name, name: p.name, label: placeName(p.name), kind: 'place', n: p.projects.length, single: true,
      lat: p.lat, lng: p.lng, projects: p.projects,
    }));
    setIndex(countryMarkers.map((m) => ({ key: m.key, name: m.name, n: m.n })));

    const names = features.map((f) => {
      const [lng, lat] = geoCentroid(f);
      const nm = f.properties?.name ?? '';
      return { kind: 'name', text: short[nm] ?? nm, lat, lng, mine: home.has(f), area: geoArea(f) };
    }).filter((d) => d.text && !Number.isNaN(d.lat));

    // a stem rises from the surface, taller with more projects; a badge sits on its tip
    const stemLen = (n: number) => 5 + Math.sqrt(n) * 3.5;
    const BASE_ALT = 0.004;
    let zoomed = false;
    let markers: Marker[] = countryMarkers;
    let hovered: string | null = null;
    const els = new Map<string, HTMLElement>();
    const stems = new Map<string, { pivot: Object3D; mat: MeshBasicMaterial; born: number }>();

    const htmlFor = () => {
      const out: any[] = [];
      markers.forEach((m, i) => out.push({ kind: 'badge', m, i, lat: m.lat, lng: m.lng, alt: BASE_ALT + stemLen(m.n) / 100 }));
      if (you && sun.on) out.push({ kind: 'you', lat: you.lat, lng: you.lng, alt: 0.012 });
      if (zoomed) names.filter((d) => d.mine || d.area > 0.004).forEach((d) => out.push({ ...d, alt: 0.003 }));
      return out;
    };

    // graticule: fine hairlines, strongest on the equator and the prime meridian
    const grid: { pts: number[][]; major: boolean }[] = [];
    for (let lng = -180; lng < 180; lng += 15) grid.push({ pts: Array.from({ length: 73 }, (_, i) => [-90 + i * 2.5, lng]), major: lng === 0 });
    for (let lat = -75; lat <= 75; lat += 15) grid.push({ pts: Array.from({ length: 145 }, (_, i) => [lat, -180 + i * 2.5]), major: lat === 0 });

    // ---- land as a field of dots that react to the cursor and to ripples ----
    const rad = Math.PI / 180;
    const unit = (lat: number, lng: number) => { const phi = (90 - lat) * rad, th = (90 - lng) * rad; return new Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)); };
    const field = (() => {
      const W = 1440, H = 720;
      const mk = (draw: (path: any) => void) => {
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d', { willReadFrequently: true })!;
        const path = geoPath(geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]), ctx);
        ctx.fillStyle = '#000'; ctx.beginPath(); draw(path); ctx.fill();
        return ctx.getImageData(0, 0, W, H).data;
      };
      const landPx = mk((path) => path(feature(world as any, (world as any).objects.land) as any));
      const homePx = mk((path) => home.forEach((f) => path(f)));
      const at = (d: Uint8ClampedArray, lat: number, lng: number) => d[((Math.min(H - 1, Math.floor(((90 - lat) / 180) * H)) * W + Math.min(W - 1, Math.floor(((lng + 180) / 360) * W))) * 4) + 3] > 120;
      const MINE = new Color('#ff9a55'), REST = new Color('#8f8175');

      // points on land, evenly spread: used by the dots and by the relief
      const pts: { u: Vector3; q: Quaternion; mine: boolean; lat: number; lng: number }[] = [];
      const step = 1.25, o = new Object3D();
      for (let lat = -84; lat <= 84; lat += step) {
        const k = Math.max(1, Math.round(360 * Math.cos(lat * rad) / step));
        for (let i = 0; i < k; i++) {
          const lng = -180 + (i + 0.5) * (360 / k);
          if (!at(landPx, lat, lng)) continue;
          const u = unit(lat, lng);
          o.position.copy(u).multiplyScalar(100.35); o.lookAt(u.clone().multiplyScalar(200)); o.updateMatrix();
          pts.push({ u, q: o.quaternion.clone(), mine: at(homePx, lat, lng), lat, lng });
        }
      }
      const n = pts.length;
      const raw = pts.map((p) => (p.mine ? MINE : REST).clone());
      const base = raw.map((c) => c.clone());
      const cur = new Float32Array(n), cw = new Float32Array(n);
      const d = new Object3D();

      const dots = new InstancedMesh(new CircleGeometry(0.4, 8), new MeshBasicMaterial({ color: '#ffffff' }), n);
      dots.frustumCulled = false;
      pts.forEach((p, i) => { d.position.copy(p.u).multiplyScalar(100.35); d.quaternion.copy(p.q); d.scale.setScalar(1); d.updateMatrix(); dots.setMatrixAt(i, d.matrix); dots.setColorAt(i, base[i]); });

      // relief: the same points as small towers whose height is a parametric wave, lifted by the cursor and by ripples
      const boxGeo = new BoxGeometry(0.85, 0.85, 1); boxGeo.translate(0, 0, 0.5);
      const relief = new InstancedMesh(boxGeo, new MeshBasicMaterial({ color: '#ffffff' }), n);
      relief.frustumCulled = false; relief.visible = false;
      pts.forEach((p, i) => { d.position.copy(p.u).multiplyScalar(100.3); d.quaternion.copy(p.q); d.scale.set(1, 1, 1); d.updateMatrix(); relief.setMatrixAt(i, d.matrix); relief.setColorAt(i, base[i]); });

      // contours: filled in from real elevation data once it has loaded
      const L = { nv: 0, lug: new Float32Array(0), lraw: new Float32Array(0), lbase: new Float32Array(0), lcol: new Float32Array(0), cwL: new Float32Array(0), curL: new Float32Array(0) };
      const lgeo = new BufferGeometry();
      const lines = new LineSegments(lgeo, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
      lines.frustumCulled = false; lines.visible = false;
      const elevP = new Float32Array(n); // 0..1, real elevation at each point (0 until the data has loaded)

      return { dots, relief, lines, pts, raw, base, cur, cw, d, n, L, lgeo, elevP, homePx, at };
    })();

    // ---- the sun: where it is overhead right now, so the globe can show day and night ----
    const sunAt = (ms: number) => {
      const dt = new Date(ms);
      const doy = (Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()) - Date.UTC(dt.getUTCFullYear(), 0, 0)) / 864e5;
      const decl = -23.44 * Math.cos((2 * Math.PI * (doy + 10)) / 365);
      const B = (2 * Math.PI * (doy - 81)) / 364;
      const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
      const hours = dt.getUTCHours() + dt.getUTCMinutes() / 60 + dt.getUTCSeconds() / 3600;
      let lng = -(hours + eot / 60 - 12) * 15; lng = ((lng + 540) % 360) - 180;
      return unit(decl, lng);
    };
    const nightMat = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uSun: { value: new Vector3(1, 0, 0) }, uOn: { value: 0 } },
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vN; uniform vec3 uSun; uniform float uOn; void main(){ float d = dot(normalize(vN), normalize(uSun)); float night = smoothstep(0.12, -0.22, d); float tw = exp(-pow(d / 0.055, 2.0)); vec3 col = mix(vec3(0.015, 0.02, 0.05), vec3(1.0, 0.42, 0.12), tw * 0.55); gl_FragColor = vec4(col, (night * 0.66 + tw * 0.15) * uOn); }',
    });
    const nightMesh = new Mesh(new SphereGeometry(100.25, 96, 64), nightMat);
    const sun = { on: false, offsetMin: 0, v: sunAt(Date.now()), next: 0 };
    let cmode: Mode = 'dots', dirty = false, idle = true, reliefT0 = 0, topoReady = false;

    // ---- real elevation: NASA topography, loaded the first time a land style needs it ----
    // contour levels are on the image's own 0-255 scale (0 is sea level)
    const LEVELS = [1.5, 12, 30, 52, 80, 112, 150, 190, 225];
    const ELEV_MAX = 248;
    let topo: Promise<void> | null = null;
    const loadTopo = () => (topo ??= new Promise<void>((resolve) => {
      const im = new Image();
      im.onerror = () => resolve();
      im.onload = () => {
        const sample = (w: number, h: number) => {
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.imageSmoothingQuality = 'high'; cx.drawImage(im, 0, 0, w, h);
          return cx.getImageData(0, 0, w, h).data;
        };
        // the towers read the full-size image
        const W0 = im.naturalWidth, H0 = im.naturalHeight, px0 = sample(W0, H0);
        const val = (lat: number, lng: number) => px0[(Math.min(H0 - 1, Math.floor(((90 - lat) / 180) * H0)) * W0 + Math.min(W0 - 1, Math.floor(((lng + 180) / 360) * W0))) * 4];
        field.pts.forEach((p, i) => { field.elevP[i] = val(p.lat, p.lng) / ELEV_MAX; });
        // the contour lines read a smoother, smaller copy
        const W = 720, H = 360, px1 = sample(W, H), vals = new Float32Array(W * H);
        for (let i = 0; i < vals.length; i++) vals[i] = px1[i * 4];
        const feats = d3contours().size([W, H]).thresholds(LEVELS)(Array.from(vals));
        const U: number[] = [], R: number[] = [], C: number[] = [];
        const lo = new Color('#7a6e64'), hi = new Color('#ffe4cf'), mlo = new Color('#e8641a'), mhi = new Color('#ffc79c'), col = new Color();
        const edge = (x1: number, y1: number, x2: number, y2: number) => (x1 <= 0.6 && x2 <= 0.6) || (x1 >= W - 0.6 && x2 >= W - 0.6) || (y1 <= 0.6 && y2 <= 0.6) || (y1 >= H - 0.6 && y2 >= H - 0.6);
        feats.forEach((f: any, li: number) => {
          const k = li / (LEVELS.length - 1), radius = 100.3 + 0.3 + li * 0.42; // each level sits a little higher, like a stepped model
          f.coordinates.forEach((poly: number[][][]) => poly.forEach((ring) => {
            for (let j = 0; j < ring.length - 1; j++) {
              const [x1, y1] = ring[j], [x2, y2] = ring[j + 1];
              if (edge(x1, y1, x2, y2)) continue;
              [[x1, y1], [x2, y2]].forEach(([x, y]) => {
                const lng = (x / W) * 360 - 180, lat = 90 - (y / H) * 180, u = unit(lat, lng);
                U.push(u.x, u.y, u.z); R.push(radius);
                col.copy(field.at(field.homePx, lat, lng) ? mlo : lo).lerp(field.at(field.homePx, lat, lng) ? mhi : hi, k);
                C.push(col.r, col.g, col.b);
              });
            }
          }));
        });
        const nv = R.length, L = field.L;
        L.nv = nv; L.lug = new Float32Array(U); L.lraw = new Float32Array(C); L.lbase = new Float32Array(C); L.lcol = new Float32Array(C);
        L.cwL = new Float32Array(nv); L.curL = new Float32Array(nv);
        const pos = new Float32Array(nv * 3);
        for (let i = 0; i < nv; i++) { pos[i * 3] = U[i * 3] * R[i]; pos[i * 3 + 1] = U[i * 3 + 1] * R[i]; pos[i * 3 + 2] = U[i * 3 + 2] * R[i]; }
        field.lgeo.setAttribute('position', new BufferAttribute(pos, 3)); field.lgeo.setAttribute('color', new BufferAttribute(L.lcol, 3));
        topoReady = true; dirty = true; idle = false; sun.next = 0;
        if (cmode === 'relief') reliefT0 = performance.now() / 1000;
        resolve();
      };
      im.src = `${base}data/earth-topology.png`;
    }));

    // ---- you: with day / night on, the globe finds where this device is, and shows the sun from there ----
    let you: { lat: number; lng: number } | null = null, asked = false;
    const locate = () => {
      if (asked) return; asked = true;
      if (!('geolocation' in navigator)) { setLoc('denied'); return; }
      setLoc('asking');
      navigator.geolocation.getCurrentPosition((pos) => {
        you = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLoc('on'); sun.next = 0; stop();
        g.htmlElementsData(htmlFor());
        g.pointOfView({ lat: you.lat, lng: you.lng, altitude: Math.min(fitAlt(), 1.8) }, 1600);
      }, () => setLoc('denied'), { timeout: 10000, maximumAge: 600000 });
    };

    type Ripple = { u: Vector3; t0: number; speed: number; sigma: number; amp: number; life: number };
    let ripples: Ripple[] = [];
    const ripple = (u: Vector3, amp = 1, speed = 1.3, life = 1.7, sigma = 0.1) => { if (!reduce) ripples.push({ u, t0: performance.now() / 1000, speed, sigma, amp, life }); };
    const pointer = { x: 0, y: 0, active: false, dragging: false, sx: 0, sy: 0 };

    const g = (Globe as any)({ animateIn: true, rendererConfig: { antialias: true, alpha: true } })(host)
      .backgroundColor('rgba(0,0,0,0)')
      .globeMaterial(new MeshPhongMaterial({ color: '#16110e', emissive: '#0c0908', shininess: 3, specular: '#1a120c' }))
      .showAtmosphere(true).atmosphereColor('#d9722f').atmosphereAltitude(0.12)
      // the countries I have worked in, outlined
      .polygonsData([...home])
      .polygonCapColor(() => 'rgba(255,92,0,0.045)').polygonSideColor(() => 'rgba(0,0,0,0)')
      .polygonStrokeColor(() => 'rgba(255,130,40,0.5)').polygonAltitude(0.0015)
      .pathsData(grid)
      .pathPoints('pts').pathPointLat((q: number[]) => q[0]).pathPointLng((q: number[]) => q[1]).pathPointAlt(0.0012)
      .pathStroke(null).pathColor((d: any) => (d.major ? 'rgba(255,214,184,0.13)' : 'rgba(255,214,184,0.05)'))
      .pathTransitionDuration(0)
      .ringsData(reduce ? [] : markers)
      .ringLat('lat').ringLng('lng').ringAltitude(0.002)
      .ringColor(() => (t: number) => `rgba(255,110,30,${0.5 * (1 - t) ** 1.5})`)
      .ringMaxRadius((m: Marker) => 3 + Math.min(Math.sqrt(m.n), 3) * 0.8)
      .ringPropagationSpeed(0.9).ringRepeatPeriod(3200)
      // arcs fan out from whatever you hover
      .arcsData([])
      .arcColor(() => ['rgba(255,130,50,0.05)', 'rgba(255,190,130,1)'])
      .arcAltitudeAutoScale(0.3).arcStroke(0.45).arcDashLength(0.45).arcDashGap(0.25)
      .arcDashAnimateTime(reduce ? 0 : 1700).arcsTransitionDuration(0)
      .objectsData(markers)
      .objectLat('lat').objectLng('lng').objectAltitude(BASE_ALT).objectFacesSurface(true).objectLabel(() => '')
      .objectThreeObject((m: Marker) => {
        const L = stemLen(m.n);
        const group = new Group(), pivot = new Object3D();
        const mat = new MeshBasicMaterial({ color: '#ff7a2a', transparent: true, opacity: 0.9 });
        const rod = new Mesh(new CylinderGeometry(0.28, 0.28, L, 8, 1, true), mat);
        rod.rotation.x = Math.PI / 2; rod.position.z = L / 2;
        const foot = new Mesh(new CircleGeometry(1.1, 24), new MeshBasicMaterial({ color: '#ff5c00', transparent: true, opacity: 0.9, depthWrite: false }));
        group.add(foot); pivot.add(rod); group.add(pivot);
        pivot.scale.z = reduce ? 1 : 0.001;
        stems.set(m.key, { pivot, mat, born: performance.now() / 1000 + markers.indexOf(m) * 0.06 });
        return group;
      })
      .htmlElementsData(htmlFor())
      .htmlLat('lat').htmlLng('lng').htmlAltitude((d: any) => d.alt)
      .htmlElement((d: any) => {
        const el = document.createElement('div');
        el.className = 'gl';
        if (d.kind === 'badge') {
          const m: Marker = d.m;
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'gb'; b.style.setProperty('--i', String(d.i));
          b.setAttribute('aria-label', `${m.name}, ${m.n} project${m.n > 1 ? 's' : ''}`);
          const n = document.createElement('span'); n.className = 'gb__n'; n.textContent = String(m.n);
          const t = document.createElement('span'); t.className = 'gb__t'; t.textContent = m.label;
          b.append(n, t); el.appendChild(b); els.set(m.key, b);
          b.addEventListener('mouseenter', () => over(m.key));
          b.addEventListener('mouseleave', () => over(null));
          b.addEventListener('focus', () => over(m.key));
          b.addEventListener('blur', () => over(null));
          b.addEventListener('click', (e) => { e.stopPropagation(); pick(m); });
        } else if (d.kind === 'you') {
          const t = document.createElement('span'); t.className = 'gyou'; t.innerHTML = '<i></i><em>You</em>'; el.appendChild(t);
        } else {
          const t = document.createElement('span');
          t.className = `gl--name${d.mine ? ' gl--mine' : ''}`; t.textContent = d.text; el.appendChild(t);
        }
        return el;
      })
      .htmlElementVisibilityModifier((el: HTMLElement, visible: boolean) => { el.classList.toggle('is-back', !visible); })
      .htmlTransitionDuration(0);
    globe.current = g;
    g.scene().add(field.dots, field.relief, field.lines, nightMesh);

    const find = (k: string | null) => markers.find((m) => m.key === k) ?? null;
    const setArcs = (m: Marker | null) => {
      g.arcsData(m ? markers.filter((o) => o.key !== m.key).map((o) => ({ startLat: m.lat, startLng: m.lng, endLat: o.lat, endLng: o.lng })) : []);
    };
    function over(k: string | null) {
      if (k === hovered) return;
      hovered = k; setHot(k);
      els.forEach((el, key) => el.classList.toggle('is-hot', key === k));
      const m = find(k);
      setArcs(m);
      if (m) {
        ripple(unit(m.lat, m.lng));
        const c = g.getScreenCoords(m.lat, m.lng, BASE_ALT + stemLen(m.n) / 100);
        handlers.current.showAt(m, c.x, c.y, false);
      } else handlers.current.later();
    }
    const stop = () => { touched.current = true; g.controls().autoRotate = false; host.dataset.rot = '0'; setHint(false); };
    const fly = (m: Marker, alt: number) => g.pointOfView({ lat: m.lat, lng: m.lng, altitude: alt }, EASE_FOCUS);
    function pick(m: Marker) {
      stop();
      ripple(unit(m.lat, m.lng), 1, 1.0, 2.2, 0.14);
      const el = els.get(m.key); if (el) { el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop'); }
      if (m.kind === 'country' && !m.single) { setOpen(null); fly(m, 1.05); return; } // opens up into its places
      fly(m, 1.3);
      handlers.current.showAt(m, wrap.current!.clientWidth / 2, wrap.current!.clientHeight / 2, true);
      window.setTimeout(() => { const c = g.getScreenCoords(m.lat, m.lng, BASE_ALT + stemLen(m.n) / 100); handlers.current.showAt(m, c.x, c.y, true); }, EASE_FOCUS + 60);
    }

    api.current = {
      hover: (k) => over(k),
      focus: (k) => { const m = countryMarkers.find((c) => c.key === k); if (m) pick(m); },
      setMode: (m) => {
        if (m === cmode) return;
        cmode = m; dirty = true; idle = false;
        if (m !== 'dots') loadTopo();
        if (m === 'relief') reliefT0 = performance.now() / 1000;
        field.dots.visible = m === 'dots'; field.relief.visible = m === 'relief'; field.lines.visible = m === 'lines';
        const pov = g.pointOfView(); ripple(unit(pov.lat, pov.lng), 1, 1.5, 1.5, 0.12);
      },
      setNight: (on) => { sun.on = on; sun.next = 0; nightMat.uniforms.uOn.value = on ? 1 : 0; dirty = true; g.htmlElementsData(htmlFor()); if (on) locate(); },
      setOffset: (min) => { sun.offsetMin = min; sun.next = 0; },
      clock: () => { const d = new Date(Date.now() + sun.offsetMin * 60000); return d.toUTCString().slice(17, 22) + ' UTC'; },
    };

    // zoom in far enough and each country opens into its places
    const swap = (z: boolean) => {
      zoomed = z; markers = z ? placeMarkers : countryMarkers;
      stems.clear(); els.clear(); hovered = null; setHot(null); setArcs(null);
      setOpen((o) => (o && !o.pinned ? null : o));
      g.objectsData(markers).ringsData(reduce ? [] : markers).htmlElementsData(htmlFor());
    };
    g.onZoom(({ altitude }: { altitude: number }) => {
      if (!zoomed && altitude < 1.3) swap(true);
      else if (zoomed && altitude > 1.45) swap(false);
    });

    const c = g.controls();
    c.enablePan = false; c.zoomSpeed = 0.7; c.rotateSpeed = 0.55; c.minDistance = 128; c.maxDistance = 560;
    c.enableDamping = true; c.dampingFactor = 0.08;
    c.autoRotate = !reduce; c.autoRotateSpeed = 0.35; host.dataset.rot = reduce ? '0' : '1';
    g.pointOfView({ lat: 22, lng: 98, altitude: 1.7 });

    // size the globe to the stage, so it fills it without being cut off
    const fitAlt = () => {
      const r = wrap.current!.getBoundingClientRect();
      const s = Math.min(r.width, r.height);
      const theta = Math.atan((r.width < r.height ? 0.97 : 0.88) * (s / r.height) * Math.tan((25 * Math.PI) / 180));
      return Math.min(4.4, 1 / Math.sin(theta) - 1);
    };
    const fit = () => {
      const r = wrap.current!.getBoundingClientRect();
      g.width(r.width).height(r.height);
      if (touched.current) return;
      const pov = g.pointOfView();
      g.pointOfView({ lat: pov.lat, lng: pov.lng, altitude: fitAlt() });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(wrap.current!);

    // pointer: a soft light follows the cursor over the dots; a click on the globe sends a ripple
    const rel = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const onMove = (e: PointerEvent) => { const p = rel(e); pointer.x = p.x; pointer.y = p.y; pointer.active = e.pointerType === 'mouse'; };
    const onDown = (e: PointerEvent) => { const p = rel(e); pointer.dragging = true; pointer.sx = p.x; pointer.sy = p.y; };
    const onUp = (e: PointerEvent) => {
      pointer.dragging = false;
      const p = rel(e);
      if (Math.hypot(p.x - pointer.sx, p.y - pointer.sy) < 5 && (e.target as HTMLElement).tagName === 'CANVAS') {
        const hit = g.toGlobeCoords(p.x, p.y); if (hit) ripple(unit(hit.lat, hit.lng), 0.9, 1.1, 1.6, 0.09);
      }
    };
    const onLeave = () => { pointer.active = false; };
    host.addEventListener('pointermove', onMove); host.addEventListener('pointerdown', onDown); host.addEventListener('pointerup', onUp); host.addEventListener('pointerleave', onLeave);

    // one animation loop: stems rise, the globe lights up under the cursor and ripples, the sun moves
    const SOFT = new Color('#fff0e2'), HOT = new Color('#ff6a1a'), tmp = new Color();
    const easeBack = (x: number) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
    const mulFor = (u: Vector3 | { x: number; y: number; z: number }, dx: number, dy: number, dz: number) => {
      if (!sun.on) return 1;
      const dd = dx * sun.v.x + dy * sun.v.y + dz * sun.v.z;
      const k = Math.min(1, Math.max(0, (dd + 0.12) / 0.42));
      return 0.34 + 0.66 * k * k * (3 - 2 * k);
    };
    // after ten quiet seconds the globe goes back to its opening view and starts turning again
    let lastAct = performance.now();
    const act = () => { lastAct = performance.now(); };
    const root = wrap.current!;
    ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((ev) => root.addEventListener(ev, act, { passive: true }));
    const settle = () => {
      touched.current = false; setHint(true);
      const home = sun.on && you ? you : { lat: 22, lng: 98 };
      g.pointOfView({ lat: home.lat, lng: home.lng, altitude: fitAlt() }, 1800);
      const cc = g.controls(); cc.autoRotate = !reduce; host.dataset.rot = reduce ? '0' : '1';
    };
    let raf = 0, lastClock = '';
    const tick = () => {
      const t = performance.now() / 1000;
      if (touched.current && performance.now() - lastAct > 10000 && !openRef.current) settle();
      stems.forEach((v, k) => {
        const x = Math.min(1, Math.max(0, (t - v.born) / 0.7));
        v.pivot.scale.z = Math.max(0.001, easeBack(x));
        v.mat.opacity += ((hovered === k ? 1 : 0.9) - v.mat.opacity) * 0.2;
      });

      // the sun, refreshed every few seconds (or at once when you drag the time)
      if (performance.now() > sun.next) {
        sun.next = performance.now() + 4000;
        sun.v.copy(sunAt(Date.now() + sun.offsetMin * 60000));
        nightMat.uniforms.uSun.value.copy(sun.v);
        const { pts, raw, base } = field, { lraw, lbase, lug, nv } = field.L;
        for (let i = 0; i < pts.length; i++) base[i].copy(raw[i]).multiplyScalar(mulFor(pts[i].u, pts[i].u.x, pts[i].u.y, pts[i].u.z));
        for (let i = 0; i < nv; i++) { const m = mulFor(sun.v, lug[i * 3], lug[i * 3 + 1], lug[i * 3 + 2]); lbase[i * 3] = lraw[i * 3] * m; lbase[i * 3 + 1] = lraw[i * 3 + 1] * m; lbase[i * 3 + 2] = lraw[i * 3 + 2] * m; }
        dirty = true;
        const c = api.current.clock(); if (c !== lastClock) { lastClock = c; setClock(c); }
        if (you) {
          const dd = unit(you.lat, you.lng).dot(sun.v);
          const when = new Date(Date.now() + sun.offsetMin * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setYouInfo(`${when} · ${dd > 0.1 ? 'Daylight' : dd > -0.12 ? 'Twilight' : 'Night'}`);
        }
      }

      let cu: Vector3 | null = null;
      if (pointer.active && !pointer.dragging && !reduce) { const hit = g.toGlobeCoords(pointer.x, pointer.y); if (hit) cu = unit(hit.lat, hit.lng); }
      ripples = ripples.filter((r) => t - r.t0 < r.life);
      const COS = Math.cos(0.24);
      const influence = (ux: number, uy: number, uz: number) => {
        let soft = 0, hot = 0;
        if (cu) { const dd = ux * cu.x + uy * cu.y + uz * cu.z; if (dd > COS) { const a = Math.acos(Math.min(1, dd)); soft = (1 - a / 0.24) ** 2; } }
        for (let j = 0; j < ripples.length; j++) {
          const r = ripples[j], age = t - r.t0, a = Math.acos(Math.min(1, Math.max(-1, ux * r.u.x + uy * r.u.y + uz * r.u.z)));
          const w = Math.exp(-((a - age * r.speed) ** 2) / (2 * r.sigma * r.sigma)) * r.amp * (1 - age / r.life);
          if (w > hot) hot = w;
        }
        return [soft, hot] as const;
      };
      const active = !!cu || ripples.length > 0;

      if (cmode === 'lines') {
        if (topoReady && (active || dirty || !idle)) {
          const { nv, lug, lbase, lcol, cwL, curL } = field.L, lgeo = field.lgeo;
          let busy = false;
          for (let i = 0; i < nv; i++) {
            const ux = lug[i * 3], uy = lug[i * 3 + 1], uz = lug[i * 3 + 2];
            const [soft, hot] = active ? influence(ux, uy, uz) : [0, 0];
            cwL[i] += (soft - cwL[i]) * 0.3; curL[i] += (hot - curL[i]) * 0.5;
            const s = cwL[i] < 0.003 ? 0 : cwL[i], h = curL[i] < 0.003 ? 0 : curL[i]; cwL[i] = s; curL[i] = h;
            let r = lbase[i * 3], gg = lbase[i * 3 + 1], b = lbase[i * 3 + 2];
            if (s > 0) { const k = Math.min(1, s * 0.85); r += (SOFT.r - r) * k; gg += (SOFT.g - gg) * k; b += (SOFT.b - b) * k; busy = true; }
            if (h > 0) { const k = Math.min(1, h); r += (HOT.r - r) * k; gg += (HOT.g - gg) * k; b += (HOT.b - b) * k; busy = true; }
            lcol[i * 3] = r; lcol[i * 3 + 1] = gg; lcol[i * 3 + 2] = b;
          }
          (lgeo.getAttribute('color') as BufferAttribute).needsUpdate = true;
          idle = !busy; dirty = false;
        }
      } else if (cmode === 'relief') {
        // tower height is the real elevation under each point; towers rise south to north when the style is chosen
        const { pts, base, cur, cw, d, relief, elevP } = field;
        const rising = topoReady && t - reliefT0 < 1.6;
        if (active || dirty || !idle || rising) {
          let busy = false;
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i], u = p.u;
            const [soft, hot] = active ? influence(u.x, u.y, u.z) : [0, 0];
            cw[i] += (soft - cw[i]) * 0.3; cur[i] += (hot - cur[i]) * 0.5;
            const s = cw[i] < 0.003 ? 0 : cw[i], h = cur[i] < 0.003 ? 0 : cur[i]; cw[i] = s; cur[i] = h;
            const e = elevP[i];
            const full = 0.7 + 9.5 * Math.pow(e, 0.8);
            const k = reduce || !topoReady ? 1 : Math.min(1, Math.max(0, (t - reliefT0 - ((p.lat + 90) / 180) * 0.6) / 0.8));
            const height = Math.max(0.05, full * (1 - (1 - k) ** 3)) + s * 5 + h * 9;
            d.position.copy(u).multiplyScalar(100.3); d.quaternion.copy(p.q); d.scale.set(1, 1, height); d.updateMatrix();
            relief.setMatrixAt(i, d.matrix);
            tmp.copy(base[i]).lerp(SOFT, Math.min(1, s * 0.85 + e * 0.4)).lerp(HOT, Math.min(1, h));
            relief.setColorAt(i, tmp);
            if (s || h) busy = true;
          }
          relief.instanceMatrix.needsUpdate = true; if (relief.instanceColor) relief.instanceColor.needsUpdate = true;
          idle = !busy; dirty = false;
        }
      } else if (active || dirty || !idle) {
        let busy = false;
        const { pts, base, cur, cw, d, dots } = field;
        for (let i = 0; i < pts.length; i++) {
          const u = pts[i].u;
          const [soft, hot] = active ? influence(u.x, u.y, u.z) : [0, 0];
          cw[i] += (soft - cw[i]) * 0.3; cur[i] += (hot - cur[i]) * 0.5;
          const s = cw[i], h = cur[i];
          if (dirty || s > 0.01 || h > 0.01 || cw[i] !== 0 || cur[i] !== 0) {
            if (s < 0.003) cw[i] = 0; if (h < 0.003) cur[i] = 0;
            tmp.copy(base[i]).lerp(SOFT, Math.min(1, s * 0.85)).lerp(HOT, Math.min(1, h));
            dots.setColorAt(i, tmp);
            d.position.copy(u).multiplyScalar(100.35 + Math.max(s * 0.5, h * 1.6)); d.quaternion.copy(pts[i].q); d.scale.setScalar(1 + Math.max(s * 1.1, h * 1.5)); d.updateMatrix();
            dots.setMatrixAt(i, d.matrix); if (cw[i] !== 0 || cur[i] !== 0) busy = true;
          }
        }
        dots.instanceMatrix.needsUpdate = true; if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
        idle = !busy; dirty = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // an opening ripple out of the first country
    const intro = window.setTimeout(() => { const m = countryMarkers[0]; if (m && !touched.current) ripple(unit(m.lat, m.lng), 1, 0.9, 2.4, 0.12); }, 1600);

    c.addEventListener('start', () => { stop(); setOpen((o) => (o && !o.pinned ? null : o)); });
    return () => {
      ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((ev) => root.removeEventListener(ev, act));
      cancelAnimationFrame(raf); window.clearTimeout(intro); ro.disconnect(); cancel();
      host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerdown', onDown); host.removeEventListener('pointerup', onUp); host.removeEventListener('pointerleave', onLeave);
      g._destructor?.(); host.innerHTML = '';
    };
  }, [pins]);

  // before you touch it the globe turns slowly, and rests while a quick view is open
  useEffect(() => { const c = globe.current?.controls(); if (c) c.autoRotate = !touched.current && !open && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }, [open]);

  useEffect(() => { api.current.setMode(mode); }, [mode]);
  useEffect(() => { api.current.setNight(night); }, [night]);
  useEffect(() => { api.current.setOffset(offset); }, [offset]);

  const dock = () => { cancel(); setOpen({ name: 'No fixed location', items: unplaced, x: 0, y: 0, pinned: true, mode: 'side' }); };
  const ww = wrap.current?.clientWidth ?? 1200, wh = wrap.current?.clientHeight ?? 700;
  const narrow = ww < 640;
  let style: React.CSSProperties = {};
  if (open && open.mode === 'pin' && !narrow) {
    const w = 316, h = Math.min(400, wh - 96);
    const right = open.x + 30 + w < ww - 8;
    const left = right ? open.x + 30 : open.x - 30 - w;
    const top = Math.min(Math.max(76, open.y - 44), wh - h - 16);
    style = { left: Math.max(12, left), top, width: w, maxHeight: h, transformOrigin: `${right ? '0' : '100%'} ${Math.round(open.y - top)}px` };
  }
  const countries = index.length;
  const docked = narrow ? 'gcard--dock' : open?.mode === 'side' ? 'gcard--side' : '';

  return (
    <div className="globe" ref={wrap} onClick={() => setOpen((o) => (o?.pinned ? null : o))}>
      <div className="globe__canvas" ref={holder} />

      <nav className="gindex" aria-label="Projects by country">
        <span className="gindex__title">By country</span>
        <ul>
          {index.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                className={hot === r.key ? 'is-hot' : ''}
                onMouseEnter={() => api.current.hover(r.key)}
                onMouseLeave={() => api.current.hover(null)}
                onFocus={() => api.current.hover(r.key)}
                onBlur={() => api.current.hover(null)}
                onClick={(e) => { e.stopPropagation(); api.current.focus(r.key); }}
              >
                <i />
                <span>{r.name}</span>
                <b>{r.n}</b>
              </button>
            </li>
          ))}
          {unplaced.length > 0 && (
            <li>
              <button type="button" className="gindex__rest" onClick={(e) => { e.stopPropagation(); dock(); }}>
                <i />
                <span>No fixed location</span>
                <b>{unplaced.length}</b>
              </button>
            </li>
          )}
        </ul>
      </nav>

      <div className="gctl">
        {night && (
          <div className="gctl__time">
            <span className="gctl__you">{loc === 'asking' ? 'Finding you…' : loc === 'on' ? `You · ${youInfo}` : loc === 'denied' ? 'Location off · real sun only' : ''}</span>
            <span>{offset === 0 ? 'Live' : `${offset > 0 ? '+' : '−'}${Math.floor(Math.abs(offset) / 60)}h`}</span>
            <input type="range" min={-720} max={720} step={15} value={offset} aria-label="Time of day" onChange={(e) => setOffsetState(+e.target.value)} onDoubleClick={() => setOffsetState(0)} />
            <b>{clock}</b>
            {offset !== 0 && <button type="button" onClick={() => setOffsetState(0)}>Now</button>}
          </div>
        )}
        <div className="gctl__bar">
          <div className="gctl__seg" role="group" aria-label="Land style">
            {(['dots', 'lines', 'relief'] as Mode[]).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setModeState(m)}>{m}</button>
            ))}
          </div>
          <button type="button" className="gctl__night" aria-pressed={night} onClick={() => setNightState((v) => !v)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
            Day / night
          </button>
        </div>
      </div>
      <div className={`globe__hint${hint ? '' : ' is-gone'}`}>Drag to rotate &nbsp;·&nbsp; Scroll to zoom</div>
      <div className="globe__stats">
        <span><b>{total}</b> projects</span>
        <span><b>{pins.length}</b> places</span>
        <span><b>{countries}</b> countries</span>
      </div>
      {unplaced.length > 0 && (
        <button type="button" className="globe__chip" onClick={(e) => { e.stopPropagation(); dock(); }}>
          No fixed location · {unplaced.length}
        </button>
      )}

      {open && (
        <div
          key={open.name}
          className={`gcard ${docked}`}
          style={style}
          onMouseEnter={cancel}
          onMouseLeave={() => { if (!open.pinned) later(); }}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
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
              <li key={p.href} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <a href={p.href}>
                  <span className="gcard__img">{p.image && <img src={p.image} alt="" loading="lazy" />}</span>
                  <span className="gcard__txt">
                    <b>{p.title}</b>
                    <em>{[p.year, p.category].filter(Boolean).join(' · ')}</em>
                    {(p.place || p.role || p.subtitle) && <small>{p.place || p.role || p.subtitle}</small>}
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
