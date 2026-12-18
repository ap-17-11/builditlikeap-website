import { useCallback, useEffect, useRef, useState } from 'react';
import Globe from 'globe.gl';
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhongMaterial, Object3D, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { feature } from 'topojson-client';
import { contours as d3contours } from 'd3-contour';
import { geoArea, geoCentroid, geoContains, geoDistance, geoEquirectangular, geoPath } from 'd3-geo';
import world from 'world-atlas/countries-50m.json';

export interface Proj { title: string; year: string; category: string; type: string; subtitle: string; role: string; location: string; image: string; href: string }
export interface Pin { name: string; lat: number; lng: number; projects: Proj[] }
interface Props { pins: Pin[]; unplaced: Proj[]; base: string }
type Row = Proj & { place?: string };
interface Marker { key: string; name: string; label: string; lat: number; lng: number; n: number; projects: Row[]; kind: 'country' | 'place'; single: boolean }
type Mode = 'dots' | 'lines';
interface Open { name: string; items: Row[]; x: number; y: number; pinned: boolean; mode: 'pin' | 'side' }

const EASE_FOCUS = 1100;
const short: Record<string, string> = { 'United States of America': 'USA' };
const placeName = (s: string) => s.split(',')[0];

/** The works on a 3D globe. Countries show one sphere with a count; zoom in and it splits into places. */
export default function GlobeView({ pins, unplaced, base }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const globe = useRef<any>(null);
  const api = useRef<{ hover: (k: string | null) => void; focus: (k: string) => void; setMode: (m: Mode) => void;}>({ hover() {}, focus() {}, setMode() {} });
  const timer = useRef(0);
  const touched = useRef(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [hint, setHint] = useState(true);
  const [mode, setModeState] = useState<Mode>('dots');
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
      const W = 2160, H = 1080;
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

      // dots stay one size on screen: the shader multiplies each dot by (camera distance / reference distance),
      // so zooming in shrinks them in the world, and the lattice below gets finer to keep the land covered
      const uScale = { value: 1 };
      const dotGeo = new CircleGeometry(0.4, 8);
      const dotMat = () => {
        const m = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1, depthWrite: false });
        m.onBeforeCompile = (sh) => { sh.uniforms.uScale = uScale; sh.vertexShader = 'uniform float uScale;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = vec3(position) * uScale;'); };
        return m;
      };
      const ZAX = new Vector3(0, 0, 1), qq = new Quaternion(), oo = new Object3D();
      type Level = { mesh: InstancedMesh; n: number; ux: Float32Array; uy: Float32Array; uz: Float32Array; qx: Float32Array; qy: Float32Array; qz: Float32Array; qw: Float32Array; base: Float32Array; cur: Float32Array; cw: Float32Array; j: number; full: boolean; centre: Vector3 };
      // an even lattice of land points at `step` degrees; when zoomed in only the part of the globe that can be seen (plus a margin) is filled
      const makeLevel = (j: number, step: number, full: boolean, centre: Vector3, cap: number): Level => {
        const cLat = Math.asin(Math.max(-1, Math.min(1, centre.y))), cLng = Math.atan2(centre.z, centre.x); // scene -> lat, lng (inverse of unit())
        const centreLng = 90 - cLng / rad; // degrees east, after undoing theta = 90 - lng
        const cosCap = Math.cos(cap), sinC = Math.sin(cLat), cosC = Math.cos(cLat);
        const latLo = full ? -84 : Math.max(-84, (cLat - cap) / rad), latHi = full ? 84 : Math.min(84, (cLat + cap) / rad);
        const X: number[] = [], Y: number[] = [], Zs: number[] = [], Q: number[] = [], B: number[] = [];
        for (let lat = Math.ceil(latLo / step) * step; lat <= latHi; lat += step) {
          const cl = Math.cos(lat * rad), k = Math.max(1, Math.round((360 * cl) / step)), dl = 360 / k;
          let i0 = 0, i1 = k - 1, wrap = false;
          if (!full) {
            const num = (cosCap - Math.sin(lat * rad) * sinC) / (cl * cosC || 1e-6);
            if (num > 1) continue;
            if (num > -1) { const hw = Math.acos(num) / rad; i0 = Math.floor((centreLng - hw + 180) / dl) - 1; i1 = Math.ceil((centreLng + hw + 180) / dl) + 1; wrap = true; if (i1 - i0 + 1 >= k) { i0 = 0; i1 = k - 1; wrap = false; } }
          }
          for (let ii = i0; ii <= i1; ii++) {
            const i = wrap ? ((ii % k) + k) % k : ii;
            const lng = -180 + (i + 0.5) * dl;
            if (!at(landPx, lat, lng)) continue;
            const u = unit(lat, lng);
            if (!full && u.dot(centre) < cosCap) continue;
            qq.setFromUnitVectors(ZAX, u);
            X.push(u.x); Y.push(u.y); Zs.push(u.z); Q.push(qq.x, qq.y, qq.z, qq.w);
            const c = at(homePx, lat, lng) ? MINE : REST; B.push(c.r, c.g, c.b);
          }
        }
        const n = X.length, mesh = new InstancedMesh(dotGeo, dotMat(), Math.max(1, n));
        mesh.frustumCulled = false; mesh.count = n;
        const col = new Color();
        for (let i = 0; i < n; i++) {
          oo.position.set(X[i], Y[i], Zs[i]).multiplyScalar(100.35); oo.quaternion.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]); oo.scale.setScalar(1); oo.updateMatrix();
          mesh.setMatrixAt(i, oo.matrix); col.setRGB(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]); mesh.setColorAt(i, col);
        }
        const f = (a: number[], o: number) => Float32Array.from({ length: n }, (_, i) => a[i * 4 + o]);
        return { mesh, n, ux: Float32Array.from(X), uy: Float32Array.from(Y), uz: Float32Array.from(Zs), qx: f(Q, 0), qy: f(Q, 1), qz: f(Q, 2), qw: f(Q, 3), base: Float32Array.from(B), cur: new Float32Array(n), cw: new Float32Array(n), j, full, centre: centre.clone() };
      };

      // contours: filled in from real elevation data once it has loaded
      const L = { nv: 0, lug: new Float32Array(0), lraw: new Float32Array(0), lbase: new Float32Array(0), lcol: new Float32Array(0), cwL: new Float32Array(0), curL: new Float32Array(0) };
      const lgeo = new BufferGeometry();
      const lines = new LineSegments(lgeo, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
      lines.frustumCulled = false; lines.visible = false;

      return { makeLevel, uScale, lines, L, lgeo, homePx, at };
    })();

    let cmode: Mode = 'dots', dirty = false, idle = true, topoReady = false;

    // ---- real elevation: NASA topography, loaded the first time a land style needs it ----
    // contour levels are on the image's own 0-255 scale (0 is sea level)
    const LEVELS = [1.5, 12, 30, 52, 80, 112, 150, 190, 225];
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
                col.copy(lo).lerp(hi, k);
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
        topoReady = true; dirty = true; idle = false;
        resolve();
      };
      im.src = `${base}data/earth-topology.png`;
    }));

    type Ripple = { u: Vector3; t0: number; speed: number; sigma: number; amp: number; life: number };
    let ripples: Ripple[] = [];
    const ripple = (u: Vector3, amp = 1, speed = 1.3, life = 1.7, sigma = 0.1) => { if (!reduce) ripples.push({ u, t0: performance.now() / 1000, speed, sigma, amp, life }); };
    const pointer = { x: 0, y: 0, active: false, dragging: false, sx: 0, sy: 0 };

    const g = (Globe as any)({ animateIn: true, rendererConfig: { antialias: true, alpha: true } })(host)
      .backgroundColor('rgba(0,0,0,0)')
      .globeMaterial(new MeshPhongMaterial({ color: '#16110e', emissive: '#0c0908', shininess: 3, specular: '#1a120c' }))
      .showAtmosphere(true).atmosphereColor('#d9722f').atmosphereAltitude(0.12)
      // graticule hairlines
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
      // the whole pin is a target, not just the number: hovering or clicking the stem or its foot does the same as the badge
      .onObjectHover((o: any) => over(o ? o.key : null))
      .onObjectClick((o: any) => { if (o) pick(o); })
      .objectThreeObject((m: Marker) => {
        const L = stemLen(m.n);
        const group = new Group(), pivot = new Object3D();
        const mat = new MeshBasicMaterial({ color: '#ff7a2a', transparent: true, opacity: 0.9 });
        const rod = new Mesh(new CylinderGeometry(0.28, 0.28, L, 8, 1, true), mat);
        rod.rotation.x = Math.PI / 2; rod.position.z = L / 2;
        const foot = new Mesh(new CircleGeometry(1.1, 24), new MeshBasicMaterial({ color: '#ff5c00', transparent: true, opacity: 0.9, depthWrite: false }));
        // a wider, invisible copy of the stem and foot, so the pin is easy to hit
        const hitMat = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
        const hitRod = new Mesh(new CylinderGeometry(2.4, 2.4, L + 4, 8, 1, false), hitMat);
        hitRod.rotation.x = Math.PI / 2; hitRod.position.z = (L + 4) / 2 - 2;
        const hitFoot = new Mesh(new CircleGeometry(3.2, 16), hitMat);
        group.add(foot, hitFoot); pivot.add(rod); group.add(pivot); group.add(hitRod);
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
          b.append(n); el.appendChild(b); els.set(m.key, b);
          b.addEventListener('mouseenter', () => over(m.key));
          b.addEventListener('mouseleave', () => over(null));
          b.addEventListener('focus', () => over(m.key));
          b.addEventListener('blur', () => over(null));
          b.addEventListener('click', (e) => { e.stopPropagation(); pick(m); });
        } else {
          const t = document.createElement('span');
          t.className = `gl--name${d.mine ? ' gl--mine' : ''}`; t.textContent = d.text; el.appendChild(t);
        }
        return el;
      })
      .htmlElementVisibilityModifier((el: HTMLElement, visible: boolean) => { el.classList.toggle('is-back', !visible); })
      .htmlTransitionDuration(0);
    // the dots: one live level at a time (denser the closer you are), with the previous one fading out behind it
    const D0 = 270; // the camera distance at which a dot looks as it always did
    const dotsGroup = new Group();
    const initialView = unit(22, 98);
    const STEP0 = 1.25; // lattice step (degrees) at the reference distance
    let lv = field.makeLevel(0, STEP0, true, initialView, Math.PI);
    dotsGroup.add(lv.mesh);
    const fading: { lv: typeof lv; t0: number; dir: 1 | -1 }[] = [];
    let lastRebuild = 0;
    const retune = (now: number) => {
      const cam = g.camera(), dist = cam.position.length();
      const q = (dist - 100.35) / (D0 - 100.35); // perspective size depends on the distance to the surface, not to the centre
      field.uScale.value = q;
      if (now - lastRebuild < 140) return;
      const j = Math.max(-16, Math.min(12, Math.round(4 * Math.log2(q))));
      // how much of the globe is actually on screen: the corner ray of the view, or the horizon, whichever comes first
      const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.sqrt(1 + cam.aspect * cam.aspect));
      const sinB = (dist * Math.sin(half)) / 100.35;
      const seen = sinB < 1 ? Math.asin(sinB) - half : Math.acos(100.35 / dist);
      const cap = Math.min(Math.acos(Math.min(1, 100.35 / dist)), seen) + 0.3;
      const full = cap > 1.4;
      const centre = cam.position.clone().normalize();
      if (lv.j === j && lv.full === full && (full || lv.centre.angleTo(centre) < 0.13)) return;
      lastRebuild = now;
      const next = field.makeLevel(j, STEP0 * 2 ** (j / 4), full, centre, cap);
      next.mesh.material.opacity = 0; dotsGroup.add(next.mesh);
      fading.push({ lv: next, t0: now, dir: 1 }, { lv, t0: now, dir: -1 });
      lv = next; dirty = true; idle = false;
    };
    g.scene().add(dotsGroup, field.lines);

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
        dotsGroup.visible = m === 'dots'; field.lines.visible = m === 'lines';
        const pov = g.pointOfView(); ripple(unit(pov.lat, pov.lng), 1, 1.5, 1.5, 0.12);
      },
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
    const SOFT = new Color('#fff0e2'), HOT = new Color('#ff6a1a'), tmp = new Color(), dotTmp = new Object3D();
    const easeBack = (x: number) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
    // after ten quiet seconds the globe goes back to its opening view and starts turning again
    let lastAct = performance.now();
    const act = () => { lastAct = performance.now(); };
    const root = wrap.current!;
    ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((ev) => root.addEventListener(ev, act, { passive: true }));
    const settle = () => {
      touched.current = false; setHint(true);
      g.pointOfView({ lat: 22, lng: 98, altitude: fitAlt() }, 1800);
      const cc = g.controls(); cc.autoRotate = !reduce; host.dataset.rot = reduce ? '0' : '1';
    };
    let raf = 0;
    const tick = () => {
      const t = performance.now() / 1000;
      if (touched.current && performance.now() - lastAct > 10000 && !openRef.current) settle();
      // anything the quick view covers is hidden, so nothing ever sits on top of its text (some phone browsers paint the badges above it)
      const card = openRef.current ? document.querySelector('.gcard') as HTMLElement | null : null;
      const cr = card ? card.getBoundingClientRect() : null;
      document.querySelectorAll('.gl').forEach((el) => {
        let under = false;
        if (cr) { const r = el.getBoundingClientRect(); under = r.right > cr.left - 8 && r.left < cr.right + 8 && r.bottom > cr.top - 8 && r.top < cr.bottom + 8; }
        if (el.classList.contains('is-under') !== under) el.classList.toggle('is-under', under);
      });
      stems.forEach((v, k) => {
        const x = Math.min(1, Math.max(0, (t - v.born) / 0.7));
        v.pivot.scale.z = Math.max(0.001, easeBack(x));
        v.mat.opacity += ((hovered === k ? 1 : 0.9) - v.mat.opacity) * 0.2;
      });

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
      } else {
        if (cmode === 'dots') retune(performance.now());
        // cross-fade between density levels
        for (let k = fading.length - 1; k >= 0; k--) {
          const f = fading[k], x = Math.min(1, (performance.now() - f.t0) / 280);
          (f.lv.mesh.material as MeshBasicMaterial).opacity = f.dir === 1 ? x : 1 - x;
          if (x >= 1) { fading.splice(k, 1); if (f.dir === -1) { dotsGroup.remove(f.lv.mesh); (f.lv.mesh.material as MeshBasicMaterial).dispose(); f.lv.mesh.dispose(); } }
        }
        if (active || dirty || !idle) {
          let busy = false;
          const { n, ux, uy, uz, qx, qy, qz, qw, base, cur, cw, mesh } = lv, d = dotTmp;
          for (let i = 0; i < n; i++) {
            const [soft, hot] = active ? influence(ux[i], uy[i], uz[i]) : [0, 0];
            cw[i] += (soft - cw[i]) * 0.3; cur[i] += (hot - cur[i]) * 0.5;
            const s = cw[i], h = cur[i];
            if (dirty || s > 0.01 || h > 0.01 || cw[i] !== 0 || cur[i] !== 0) {
              if (s < 0.003) cw[i] = 0; if (h < 0.003) cur[i] = 0;
              tmp.setRGB(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]).lerp(SOFT, Math.min(1, s * 0.85)).lerp(HOT, Math.min(1, h));
              mesh.setColorAt(i, tmp);
              d.position.set(ux[i], uy[i], uz[i]).multiplyScalar(100.35 + Math.max(s * 0.5, h * 1.6)); d.quaternion.set(qx[i], qy[i], qz[i], qw[i]); d.scale.setScalar(1 + Math.max(s * 1.1, h * 1.5)); d.updateMatrix();
              mesh.setMatrixAt(i, d.matrix); if (cw[i] !== 0 || cur[i] !== 0) busy = true;
            }
          }
          mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          idle = !busy; dirty = false;
        }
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
        <div className="gctl__bar">
          <div className="gctl__seg" role="group" aria-label="Land style">
            {(['dots', 'lines'] as Mode[]).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setModeState(m)}>{m}</button>
            ))}
          </div>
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
