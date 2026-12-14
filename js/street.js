// Street furniture and traffic: instanced street lamps along roads and simple cars that drive
// on the left along the vehicle road network, pausing for pedestrians in front of them.
import * as THREE from 'three';
import { isBikeRoad, BIKE_W } from './markings.js';
import { streetBladeTexture, fasciaTexture, roadSignTexture, POI_CATS } from './textures.js';

const VEHICLE = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'living_street']);
const CAR_COLORS = ['#f8fafc', '#e5e7eb', '#111827', '#9ca3af', '#1d4ed8', '#b91c1c', '#475569', '#0f766e', '#f59e0b', '#64748b', '#fafaf9', '#27272a'];

// merge simple geometries (non-indexed) into one, optional per-part colour
export function merge(parts) {
  const geos = parts.map(([g, m, c]) => {
    const x = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m || new THREE.Matrix4());
    if (c) {
      const col = new THREE.Color(c), n = x.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
      x.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    return x;
  });
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal'].concat(geos[0].attributes.color ? ['color'] : []);
  for (const nm of names) {
    const arr = new Float32Array(total * 3);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; }
    out.setAttribute(nm, new THREE.BufferAttribute(arr, 3));
  }
  for (const g of geos) g.dispose();
  out.computeBoundingSphere();
  return out;
}
export const T = (x, y, z, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
export const TR = (x, y, z, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

export class StreetLife {
  constructor(world, mobile) {
    this.world = world;
    this.group = world.group;
    // public, named streets only: unnamed lanes are campus drives, car parks and private
    // driveways, where through traffic doesn't belong
    this.roads = world.data.roads.filter((r) => VEHICLE.has(r.c) && (r.n || ['primary', 'secondary', 'trunk', 'tertiary'].includes(r.c))).map((r) => {
      let len = 0;
      for (let i = 2; i < r.p.length; i += 2) len += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);
      const n = r.p.length;
      return { p: r.p, w: r.w || 7, bike: isBikeRoad(r), len, a: key(r.p[0], r.p[1]), b: key(r.p[n - 2], r.p[n - 1]), mx: r.p[(n >> 2) * 2], mz: r.p[(n >> 2) * 2 + 1] };
    }).filter((r) => r.len > 8 && !this.throughBuilding(r.p));
    this.ends = new Map();
    for (const r of this.roads) for (const k of [r.a, r.b]) { let a = this.ends.get(k); if (!a) this.ends.set(k, (a = [])); a.push(r); }
    // road rules: junctions with traffic lights run a two-phase cycle; stop / give-way signs
    // make cars halt (or slow) before pulling out
    this.signals = new Map(); this.stops = new Map(); this.clock = 0;
    const traffic = world.data.traffic || [];
    for (const [k, rs] of this.ends) {
      if (rs.length < 2) continue;
      const [kx, kz] = k.split(':').map(Number);
      let L = false, S = null;
      for (const t of traffic) {
        const d = Math.hypot(t[1] - kx, t[2] - kz);
        if (t[0] === 'L' && d < 25) L = true;
        else if ((t[0] === 'S' || t[0] === 'G') && d < 14) S = t[0];
      }
      if (L && rs.length >= 3) {
        const r0 = rs[0], at0 = r0.a === k ? this.locate(r0, 0) : this.locate(r0, r0.len);
        this.signals.set(k, { theta: Math.atan2(at0[2], at0[3]), off: Math.random() * 34, w: Math.max(...rs.map((r) => r.w)) });
      } else if (S) this.stops.set(k, S);
    }
    this.buildFurniture(world.data.furn || [], world.data.hedges || []);
    this.buildCrossings(world.data.xings || []);
    this.buildLamps(mobile ? 1800 : 4000);
    this.lod = [];
    this.buildTraffic(world.data.traffic || []);
    this.buildStreetSigns();
    this.buildShopSigns(world.data.pois || []);
    this.buildGates(world.data.gates || []);
    this.buildCars(mobile ? 22 : 48);
  }

  // Objects with their own textures are only shown near the player (keeps draw calls low)
  addNear(obj, x, z) { obj.visible = false; this.group.add(obj); this.lod.push([obj, x, z]); }
  updateNear(px, pz) {
    const R = this.world.mobile ? 110 : 170;
    for (const [o, x, z] of this.lod) o.visible = Math.abs(x - px) < R && Math.abs(z - pz) < R;
  }

  // Traffic lights ('L'), stop ('S') and give-way ('G') signs from tools/add_traffic.py
  buildTraffic(list) {
    const by = { L: [], S: [], G: [] };
    for (const t of list) (by[t[0]] || []).push(t);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 });
    if (by.L.length) {
      const g = merge([
        [new THREE.CylinderGeometry(0.09, 0.11, 3.4, 8), T(0, 1.7, 0), '#2f3540'],
        [new THREE.BoxGeometry(0.34, 0.95, 0.26), T(0, 2.95, 0.05), '#1b1f24'],
        [new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10), TR(0, 3.25, 0.19, Math.PI / 2, 0, 0), '#ef4444'],
        [new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10), TR(0, 2.95, 0.19, Math.PI / 2, 0, 0), '#3b3220'],
        [new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10), TR(0, 2.65, 0.19, Math.PI / 2, 0, 0), '#1f3b2a'],
        [new THREE.BoxGeometry(0.16, 0.24, 0.1), T(0, 1.15, 0.1), '#facc15'],
        [new THREE.BoxGeometry(0.26, 0.36, 0.18), T(0, 2.2, -0.12), '#1b1f24'],
      ]);
      const mesh = new THREE.InstancedMesh(g, mat, by.L.length);
      by.L.forEach((t, i) => mesh.setMatrixAt(i, T(t[1], 0, t[2], t[3])));
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    for (const k of ['S', 'G']) {
      const L = by[k];
      if (!L.length) continue;
      const pole = new THREE.InstancedMesh(merge([[new THREE.CylinderGeometry(0.04, 0.05, 2.5, 6), T(0, 1.25, 0), '#9aa3ad'], [new THREE.BoxGeometry(0.7, 0.7, 0.03), T(0, 2.25, -0.03), '#8d949c']]), mat, L.length);
      const face = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.75).translate(0, 2.25, 0), new THREE.MeshStandardMaterial({ map: roadSignTexture(k), transparent: true, alphaTest: 0.5, roughness: 0.5 }), L.length);
      L.forEach((t, i) => { const m = T(t[1], 0, t[2], t[3]); pole.setMatrixAt(i, m); face.setMatrixAt(i, m); });
      pole.castShadow = true;
      this.group.add(pole, face);
    }
  }

  // Blue street-name signs on a pole at the corner of each junction of two named roads
  buildStreetSigns() {
    const nodes = new Map();
    for (const r of this.world.data.roads) {
      if (!VEHICLE.has(r.c) || !r.n) continue;
      const p = r.p, n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const k = key(p[i * 2], p[i * 2 + 1]);
        const j = i < n - 1 ? i + 1 : i - 1;
        let e = nodes.get(k);
        if (!e) nodes.set(k, (e = { x: p[i * 2], z: p[i * 2 + 1], roads: new Map() }));
        if (!e.roads.has(r.n)) e.roads.set(r.n, { dx: p[j * 2] - p[i * 2], dz: p[j * 2 + 1] - p[i * 2 + 1], w: r.w || 7 });
      }
    }
    const poleGeo = new THREE.CylinderGeometry(0.045, 0.05, 3.3, 6).translate(0, 1.65, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#8f98a3', roughness: 0.5, metalness: 0.5 });
    const blade = new THREE.PlaneGeometry(1.5, 0.3);
    const placed = [];
    for (const e of nodes.values()) {
      if (e.roads.size < 2) continue;
      if (placed.some(([x, z]) => Math.abs(x - e.x) < 25 && Math.abs(z - e.z) < 25)) continue;
      const names = [...e.roads.keys()].slice(0, 2);
      const a = e.roads.get(names[0]), b = e.roads.get(names[1]);
      const la = Math.hypot(a.dx, a.dz) || 1, lb = Math.hypot(b.dx, b.dz) || 1;
      // corner between the two roads, just past both kerbs
      const ox = a.dx / la * (b.w / 2 + 1.2) + b.dx / lb * (a.w / 2 + 1.2), oz = a.dz / la * (b.w / 2 + 1.2) + b.dz / lb * (a.w / 2 + 1.2);
      const x = e.x + ox, z = e.z + oz;
      if (this.world.hitsBuilding(x, z, 0.5)) continue;
      placed.push([e.x, e.z]);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.add(new THREE.Mesh(poleGeo, poleMat));
      names.forEach((nm, i) => {
        const d = e.roads.get(nm), l = Math.hypot(d.dx, d.dz) || 1;
        const m = new THREE.Mesh(blade, new THREE.MeshStandardMaterial({ map: streetBladeTexture(nm), side: THREE.DoubleSide, roughness: 0.5 }));
        m.position.y = 3.0 - i * 0.36;
        m.rotation.y = Math.atan2(-d.dz / l, d.dx / l); // blade runs along its street
        g.add(m);
      });
      this.addNear(g, x, z);
    }
    this.streetSignCount = placed.length;
  }

  // Shop signs: the name in plain lettering on a fascia above the shopfront, plus an awning
  buildShopSigns(pois) {
    const SHOPS = new Set(['convenience', 'supermarket', 'food', 'fastfood', 'cafe', 'pharmacy', 'bar', 'books', 'post', 'atm', 'gym']);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const awnMat = {};
    let n = 0;
    for (const p of pois) {
      if (!SHOPS.has(p.c) || n > 700) continue;
      const w = this.world.nearestWall ? this.world.nearestWall(p.x, p.z, 4) : null;
      if (!w || w.h < 4) continue;
      const col = (POI_CATS[p.c] || {}).color || '#0b1f4d';
      const len = Math.min(5.5, Math.max(2.6, p.n.length * 0.28), w.l * 0.8);
      const g = new THREE.Group();
      g.position.set(w.x + w.nx * 0.08, 0, w.z + w.nz * 0.08);
      g.rotation.y = Math.atan2(w.nx, w.nz);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(len, len / 5.33), new THREE.MeshStandardMaterial({ map: fasciaTexture(p.n, col), roughness: 0.6 }));
      f.position.set(0, 3.55, 0.06);
      g.add(f);
      if (p.c === 'cafe' || p.c === 'food' || p.c === 'bar' || p.c === 'fastfood') {
        const a = new THREE.Mesh(box, (awnMat[col] ||= new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 })));
        a.scale.set(len + 0.4, 0.08, 1.3); a.position.set(0, 2.95, 0.65); a.rotation.x = 0.18;
        g.add(a);
      }
      this.addNear(g, p.x, p.z);
      n++;
    }
    this.shopSignCount = n;
  }

  // true when a road's centreline passes through a building (covered driveways, mapping
  // overlaps): cars never use those, so they can't drive into walls
  throughBuilding(p) {
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2));
      for (let k = 0; k <= n; k++) if (this.world.insideBuilding(ax + (dx * k) / n, az + (dz * k) / n)) return true;
    }
    return false;
  }

  buildLamps(cap) {
    const pts = [];
    const spawns = this.world.data.spawns || [];
    const nearSpawn = (x, z) => spawns.some((sp) => Math.abs(sp.x - x) < 9 && Math.abs(sp.z - z) < 9);
    for (const r of this.roads) {
      if (r.w < 6.5 || pts.length / 3 >= cap) continue;
      const p = r.p;
      let next = 12, acc = 0, side = 1;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l = Math.hypot(dx, dz);
        while (next <= acc + l) {
          const t = (next - acc) / l, ux = dx / l, uz = dz / l;
          const off = r.w / 2 + 1.1;
          const x = ax + dx * t + uz * off * side, z = az + dz * t - ux * off * side;
          if (!this.world.hitsBuilding(x, z, 1.2) && !nearSpawn(x, z)) pts.push(x, z, Math.atan2(-ux * side, -uz * side));
          side = -side; next += 34;
        }
        acc += l;
      }
    }
    const n = pts.length / 3;
    if (!n) return;
    const geo = merge([
      [new THREE.CylinderGeometry(0.07, 0.11, 6.4, 8), T(0, 3.2, 0), '#5b636e'],
      [new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), T(0, 0.25, 0), '#5b636e'],
      [new THREE.BoxGeometry(1.5, 0.08, 0.08), T(0.72, 6.3, 0), '#5b636e'],
      [new THREE.BoxGeometry(0.62, 0.14, 0.3), T(1.4, 6.24, 0), '#2c3138'],
      [new THREE.BoxGeometry(0.5, 0.04, 0.22), T(1.4, 6.16, 0), '#fff4c7'],
    ]);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      // arm points along local +x; rotate so it reaches over the road
      m.copy(T(pts[i * 3], 0, pts[i * 3 + 1], pts[i * 3 + 2]));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = true;
    this.group.add(mesh);
    this.lamps = mesh;
  }

  // Real mapped benches, bins, bike racks, fountains etc. (see tools/add_furniture.py)
  buildFurniture(furn, hedges) {
    const C = { timber: '#b07a4a', metal: '#4b5563', steel: '#c4c9cf', green: '#2f6b3a', bush: '#4f8f3a', bush2: '#65a64a', concrete: '#c9c4ba', red: '#d62828', navy: '#0b1f4d', water: '#5aa9e6' };
    const box = (w, h, d, x, y, z, c, ry = 0) => [new THREE.BoxGeometry(w, h, d), T(x, y, z, ry), c];
    const cyl = (r0, r1, h, x, y, z, c, seg = 12) => [new THREE.CylinderGeometry(r0, r1, h, seg), T(x, y, z), c];
    const sph = (r, x, y, z, c, sy = 1) => [new THREE.SphereGeometry(r, 10, 8).scale(1, sy, 1), T(x, y, z), c];
    const MODELS = {
      b: [box(1.8, 0.06, 0.45, 0, 0.45, 0, C.timber), box(1.8, 0.32, 0.05, 0, 0.72, -0.22, C.timber), box(0.06, 0.45, 0.42, -0.8, 0.22, 0, C.metal), box(0.06, 0.45, 0.42, 0.8, 0.22, 0, C.metal), box(0.06, 0.4, 0.05, -0.8, 0.7, -0.24, C.metal), box(0.06, 0.4, 0.05, 0.8, 0.7, -0.24, C.metal)],
      w: [cyl(0.27, 0.25, 0.9, 0, 0.45, 0, C.green), cyl(0.3, 0.3, 0.06, 0, 0.92, 0, '#1f2937')],
      k: [-0.6, 0, 0.6].flatMap((x) => [box(0.05, 0.8, 0.05, x, 0.4, -0.35, C.steel), box(0.05, 0.8, 0.05, x, 0.4, 0.35, C.steel), box(0.05, 0.05, 0.75, x, 0.8, 0, C.steel)]),
      f: [cyl(0.09, 0.12, 0.95, 0, 0.47, 0, C.steel), cyl(0.2, 0.12, 0.12, 0, 0.98, 0, C.steel)],
      o: [cyl(0.1, 0.11, 0.9, 0, 0.45, 0, '#374151'), sph(0.1, 0, 0.9, 0, '#374151', 0.6)],
      a: [box(0.9, 0.5, 0.9, 0, 0.25, 0, C.concrete), [new THREE.TorusKnotGeometry(0.55, 0.16, 48, 8), T(0, 1.4, 0), '#e4572e']],
      i: [box(0.08, 1.2, 0.08, -0.45, 0.6, 0, C.metal), box(0.08, 1.2, 0.08, 0.45, 0.6, 0, C.metal), box(1.1, 1.0, 0.08, 0, 1.6, 0, C.navy), box(0.95, 0.8, 0.09, 0, 1.6, 0, '#e8eef9')],
      p: [box(0.12, 0.7, 0.12, 0, 0.35, 0, C.red), box(0.45, 0.55, 0.38, 0, 0.95, 0, C.red), box(0.3, 0.04, 0.02, 0, 1.05, 0.2, '#111827')],
      v: [box(1.0, 1.85, 0.8, 0, 0.93, 0, '#1d4ed8'), box(0.7, 1.1, 0.02, -0.08, 1.1, 0.41, '#bfe3ff')],
      F: [cyl(2.0, 2.1, 0.5, 0, 0.25, 0, C.concrete, 28), cyl(1.8, 1.8, 0.04, 0, 0.45, 0, C.water, 28), cyl(0.25, 0.35, 1.1, 0, 0.7, 0, C.concrete)],
      P: [box(3.0, 0.55, 1.4, 0, 0.27, 0, C.concrete), box(2.8, 0.04, 1.2, 0, 0.56, 0, '#5b4433'), sph(0.5, -0.9, 0.85, 0, C.bush, 0.8), sph(0.6, 0.1, 0.9, 0.05, C.bush2, 0.8), sph(0.45, 0.95, 0.82, -0.05, C.bush, 0.8)],
      g: [[new THREE.TorusGeometry(1.5, 0.22, 6, 24).rotateX(Math.PI / 2), T(0, 0.45, 0), C.timber], [new THREE.CylinderGeometry(1.75, 1.75, 0.03, 24), T(0, 0.02, 0), '#3f3a34']],
      // playground: soft-fall pad, swing set, slide with platform, climbing dome
      y: [
        box(11, 0.04, 8, 0, 0.02, 0, '#c2553a'),
        ...[-2.4, 2.4].flatMap((x) => [[new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), TR(x, 1.25, -2.4, 0.32, 0, 0), C.steel], [new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), TR(x, 1.25, -1.2, -0.32, 0, 0), C.steel]]),
        box(4.9, 0.08, 0.08, 0, 2.45, -1.8, C.steel),
        ...[-1, 1].flatMap((x) => [box(0.02, 1.7, 0.02, x - 0.2, 1.6, -1.8, '#374151'), box(0.02, 1.7, 0.02, x + 0.2, 1.6, -1.8, '#374151'), box(0.55, 0.06, 0.22, x, 0.75, -1.8, '#1f2937')]),
        box(1.4, 0.12, 1.4, 2.6, 1.5, 1.8, '#f2b134'), ...[[2.0, 1.2], [3.2, 1.2], [2.0, 2.4], [3.2, 2.4]].map(([x, z]) => cyl(0.06, 0.06, 2.4, x, 1.2, z, '#2563eb')),
        box(0.08, 0.6, 1.4, 1.95, 1.85, 1.8, '#2563eb'), box(0.08, 0.6, 1.4, 3.25, 1.85, 1.8, '#2563eb'),
        [new THREE.BoxGeometry(0.9, 0.06, 3.2), TR(2.6, 0.82, -0.25, -0.5, 0, 0), '#e4572e'],
        box(0.7, 0.05, 0.2, 2.6, 0.5, 2.7, '#f2b134'), box(0.7, 0.05, 0.2, 2.6, 1.0, 2.7, '#f2b134'),
        box(3.2, 0.25, 2.6, -3, 0.12, 1.9, C.timber), box(2.9, 0.06, 2.3, -3, 0.24, 1.9, '#e9d8a6'),
        cyl(0.12, 0.16, 0.45, -3, 0.22, -1.2, '#374151'), [new THREE.BoxGeometry(3.2, 0.08, 0.28), TR(-3, 0.5, -1.2, 0, 0, 0.12), '#f2b134'],
      ],
    };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    const byType = {};
    for (const f of furn) (byType[f[0]] ||= []).push(f);
    this.furniture = [];
    for (const k in byType) {
      if (!MODELS[k]) continue;
      const list = byType[k];
      const mesh = new THREE.InstancedMesh(merge(MODELS[k]), mat, list.length);
      list.forEach((f, i) => mesh.setMatrixAt(i, T(f[1], 0, f[2], f[3] || 0)));
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
      this.furniture.push(mesh);
    }
    // hedges: green boxes along each mapped hedge line
    const segs = [];
    for (const h of hedges) for (let i = 2; i < h.length; i += 2) segs.push([h[i - 2], h[i - 1], h[i], h[i + 1]]);
    if (segs.length) {
      const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#3f7f35', roughness: 1 }), segs.length);
      const q = new THREE.Quaternion(), e = new THREE.Euler();
      segs.forEach(([ax, az, bx, bz], i) => {
        const l = Math.hypot(bx - ax, bz - az);
        q.setFromEuler(e.set(0, Math.atan2(bx - ax, bz - az), 0));
        hm.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, 0, (az + bz) / 2), q, new THREE.Vector3(0.8, 1.1, l + 0.4)));
      });
      hm.castShadow = true;
      this.group.add(hm);
    }
  }

  // The university's numbered gates: Gothic bluestone pillars with pointed caps (the Reed and
  // Barnes design from Grattan Street, 1876) and black wrought-iron gates standing open
  buildGates(gates) {
    if (!gates.length) return;
    const parts = [], B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const STONE = '#5d6168', CAP = '#c9b994', IRON = '#1c1f24';
    for (const [x, z, yaw, w, name] of gates) {
      const M = (lx, ly, lz, ry = 0) => {
        const c = Math.cos(yaw), s2 = Math.sin(yaw);
        // local x is across the path, local z along it
        return T(x + lx * c + lz * s2, ly, z - lx * s2 + lz * c, yaw + ry);
      };
      // Gate 10 on Grattan Street is the university's historic main entrance: taller Gothic
      // pillars with lanterns, side pedestrian gates and the 1892 red brick and wrought-iron
      // boundary fence running along Grattan Street
      const grand = name === 'Gate 10';
      const half = grand ? 4 : w / 2;
      if (grand) {
        for (const sd of [-1, 1]) {
          for (const px of [sd * (half + 0.6), sd * (half + 3.2)]) {
            const big = Math.abs(px) < half + 1;
            const hgt = big ? 4.2 : 2.9, wd = big ? 1.1 : 0.8;
            parts.push([B(wd + 0.2, 0.35, wd + 0.2), M(px, 0.17, 0), '#4a4e55']);
            parts.push([B(wd, hgt, wd), M(px, 0.35 + hgt / 2, 0), STONE]);
            parts.push([B(wd + 0.16, 0.18, wd + 0.16), M(px, 0.44 + hgt, 0), CAP]);
            parts.push([new THREE.ConeGeometry(wd * 0.78, big ? 1.5 : 1.0, 4).rotateY(Math.PI / 4), M(px, 0.53 + hgt + (big ? 0.75 : 0.5), 0), STONE]);
            if (big) {
              parts.push([B(0.05, 0.5, 0.05), M(px, 2.6 + hgt, 0), IRON]);
              parts.push([B(0.34, 0.5, 0.34), M(px, 3.0 + hgt, 0), IRON]);
              parts.push([B(0.26, 0.38, 0.26), M(px, 3.0 + hgt, 0), '#fff2c2']);
              parts.push([new THREE.ConeGeometry(0.28, 0.3, 4).rotateY(Math.PI / 4), M(px, 3.4 + hgt, 0), IRON]);
            } else parts.push([new THREE.SphereGeometry(0.12, 8, 6), M(px, 0.53 + hgt + 1.05, 0), CAP]);
          }
          // pedestrian gate leaf between the pillars, standing open
          for (let b = 0.1; b < 1.6; b += 0.2) parts.push([B(0.028, 1.9, 0.028), M(sd * (half + 1.3), 1.15, b), IRON]);
          parts.push([B(0.05, 0.06, 1.6), M(sd * (half + 1.3), 2.05, 0.8), IRON]);
          // boundary fence: brick plinth and piers, iron palisade with spear tops
          const f0 = half + 3.8, f1 = half + 22;
          parts.push([B(f1 - f0, 0.6, 0.45), M(sd * (f0 + f1) / 2, 0.3, 0), '#9b4a32']);
          parts.push([B(f1 - f0, 0.08, 0.55), M(sd * (f0 + f1) / 2, 0.64, 0), CAP]);
          for (let f = f0 + 3; f <= f1; f += 3.2) {
            parts.push([B(0.55, 1.9, 0.55), M(sd * f, 0.95, 0), '#9b4a32']);
            parts.push([B(0.65, 0.1, 0.65), M(sd * f, 1.95, 0), CAP]);
          }
          for (let f = f0 + 0.1; f < f1; f += 0.16) parts.push([B(0.024, 1.1, 0.024), M(sd * f, 1.2, 0), IRON]);
          parts.push([B(f1 - f0, 0.04, 0.04), M(sd * (f0 + f1) / 2, 1.65, 0), IRON]);
          parts.push([B(f1 - f0, 0.04, 0.04), M(sd * (f0 + f1) / 2, 0.85, 0), IRON]);
        }
      }
      for (const sd of [-1, 1]) {
        if (grand) {
          const lx = sd * (half - 0.1), L = half - 0.1;
          parts.push([B(0.06, 0.08, L), M(lx, 2.7, L / 2), IRON]);
          parts.push([B(0.06, 0.08, L), M(lx, 0.3, L / 2), IRON]);
          parts.push([B(0.05, 0.05, L), M(lx, 2.2, L / 2), IRON]);
          for (let b = 0.1; b < L; b += 0.2) parts.push([B(0.03, 2.6, 0.03), M(lx, 1.5, b), IRON]);
          continue;
        }
        const px = sd * (half + 0.45);
        parts.push([B(0.9, 0.3, 0.9), M(px, 0.15, 0), '#4a4e55']);
        parts.push([B(0.78, 2.9, 0.78), M(px, 1.6, 0), STONE]);
        parts.push([B(0.94, 0.16, 0.94), M(px, 3.1, 0), CAP]);
        parts.push([new THREE.ConeGeometry(0.62, 1.0, 4).rotateY(Math.PI / 4), M(px, 3.68, 0), STONE]);
        parts.push([new THREE.SphereGeometry(0.12, 8, 6), M(px, 4.22, 0), CAP]);
        // a short run of iron fence either side
        parts.push([B(0.05, 0.05, 0.05), M(px + sd * 2.5, 1.7, 0), IRON]);
        for (let f = 0.6; f <= 2.6; f += 0.2) parts.push([B(0.03, 1.5, 0.03), M(px + sd * f, 0.95, 0), IRON]);
        parts.push([B(2.2, 0.05, 0.05), M(px + sd * 1.6, 1.6, 0), IRON]);
        parts.push([B(2.2, 0.05, 0.05), M(px + sd * 1.6, 0.35, 0), IRON]);
        // gate leaf swung open, lying along the path just inside the pillar
        const lx = sd * (half - 0.1), L = half - 0.1;
        parts.push([B(0.05, 0.06, L), M(lx, 2.2, L / 2), IRON]);
        parts.push([B(0.05, 0.06, L), M(lx, 0.25, L / 2), IRON]);
        parts.push([B(0.05, 0.05, L), M(lx, 1.9, L / 2), IRON]);
        for (let b = 0.1; b < L; b += 0.22) parts.push([B(0.028, 2.15, 0.028), M(lx, 1.2, b), IRON]);
        parts.push([new THREE.ConeGeometry(0.035, 0.14, 4), M(lx, 2.32, L / 2), IRON]);
      }
      // name plaque on the pillar's road-side face
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.18), new THREE.MeshStandardMaterial({ map: streetBladeTexture(name), roughness: 0.6 }));
      sign.applyMatrix4(M(half + (grand ? 0.6 : 0.45), 2.45, grand ? -0.56 : -0.4, Math.PI));
      this.addNear(sign, x, z);
    }
    const mesh = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // Pedestrian crossings: zebra stripes on local streets, twin white lines on main roads
  buildCrossings(xings) {
    const kept = [];
    for (const c of xings) if (!kept.some((k) => Math.abs(k[0] - c[0]) < 5 && Math.abs(k[1] - c[1]) < 5)) kept.push(c);
    const mats = [];
    for (const [x, z, yaw, w] of kept) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), ax = fz, az = -fx; // along road, across road
      const half = w / 2 - 0.4;
      if (w < 10) {
        for (let t = -half + 0.3; t <= half - 0.2; t += 1.0) mats.push([x + ax * t, z + az * t, yaw, 0.5, 3.0]);
      } else {
        for (const o of [-1.4, 1.4]) mats.push([x + fx * o, z + fz * o, yaw, w - 1, 0.25, true]);
      }
    }
    if (!mats.length) return;
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), mats.length);
    const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
    mats.forEach(([x, z, yaw, a, b, across], i) => {
      // stripe: 'a' wide across the road, 'b' long along it (twin lines: a = road width, b thin)
      q.setFromEuler(e.set(0, yaw, 0));
      m.compose(new THREE.Vector3(x, 0.09, z), q, across ? new THREE.Vector3(a, 1, b) : new THREE.Vector3(a, 1, b));
      mesh.setMatrixAt(i, m);
    });
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  buildCars(count) {
    this.cars = [];
    if (!this.roads.length) return;
    const body = merge([
      [new THREE.BoxGeometry(1.78, 0.62, 4.3), T(0, 0.62, 0)],
      [new THREE.BoxGeometry(1.7, 0.18, 1.1), TR(0, 0.98, 1.45, 0.12, 0, 0)],
      [new THREE.BoxGeometry(1.62, 0.12, 2.1), T(0, 1.5, -0.25)],
    ]);
    const dark = merge([
      [new THREE.BoxGeometry(1.64, 0.5, 2.3), T(0, 1.2, -0.25), '#1e293b'],
      [new THREE.BoxGeometry(1.8, 0.2, 4.34), T(0, 0.36, 0), '#1f2329'],
      ...[[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]].map(([x, z]) => [new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12), TR(x, 0.34, z, 0, 0, Math.PI / 2), '#111111']),
      [new THREE.BoxGeometry(0.34, 0.12, 0.04), T(-0.6, 0.72, 2.16), '#fff7d6'],
      [new THREE.BoxGeometry(0.34, 0.12, 0.04), T(0.6, 0.72, 2.16), '#fff7d6'],
      [new THREE.BoxGeometry(0.4, 0.12, 0.04), T(-0.6, 0.76, -2.16), '#dc2626'],
      [new THREE.BoxGeometry(0.4, 0.12, 0.04), T(0.6, 0.76, -2.16), '#dc2626'],
    ]);
    this.carGeo = { body, dark };
    this.bodyMesh = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4, envMap: window.__envMap || null, envMapIntensity: 0.6 }), count);
    this.darkMesh = new THREE.InstancedMesh(dark, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2 }), count);
    for (const m of [this.bodyMesh, this.darkMesh]) { m.castShadow = true; m.frustumCulled = false; this.group.add(m); }
    const c = new THREE.Color();
    const hidden = T(0, -500, 0);
    for (let i = 0; i < count; i++) {
      this.bodyMesh.setMatrixAt(i, hidden); this.darkMesh.setMatrixAt(i, hidden);
      this.bodyMesh.setColorAt(i, c.set(CAR_COLORS[i % CAR_COLORS.length]));
      this.cars.push({ r: null, s: 0, dir: 1, v: 0, vmax: 8 + Math.random() * 4, x: 0, z: 0, yaw: 0 });
    }
    this.bodyMesh.instanceColor.needsUpdate = true;
    this.tmp = new THREE.Matrix4();
  }

  place(car, px, pz) {
    for (let t = 0; t < 40; t++) {
      const r = this.roads[(Math.random() * this.roads.length) | 0];
      const d = Math.hypot(r.mx - px, r.mz - pz);
      if (d > 30 && d < 200 && !this.cars.some((o) => o !== car && o.r && Math.hypot(o.x - r.mx, o.z - r.mz) < 25)) { car.r = r; car.done = null; car.dir = Math.random() < 0.5 ? 1 : -1; car.s = Math.random() * r.len; car.v = car.vmax * 0.6; return true; }
    }
    return false;
  }

  locate(r, s) {
    const p = r.p;
    let acc = 0;
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz);
      if (acc + l >= s || i === p.length - 2) {
        const t = Math.max(0, Math.min(1, (s - acc) / (l || 1)));
        return [p[i - 2] + dx * t, p[i - 1] + dz * t, dx / (l || 1), dz / (l || 1)];
      }
      acc += l;
    }
    return [p[0], p[1], 1, 0];
  }

  update(dt, px, pz, people) {
    this.clock += dt;
    this.nearT = (this.nearT || 0) - dt;
    if (this.nearT <= 0) { this.nearT = 0.5; this.updateNear(px, pz); }
    if (!this.cars || !this.cars.length) return;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (!car.r || Math.hypot(car.x - px, car.z - pz) > 240) {
        if (!this.place(car, px, pz)) continue;
      }
      // ---- rules of the road ----
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      let target = car.vmax;
      const distEnd = car.dir > 0 ? car.r.len - car.s : car.s;
      const endKey = car.dir > 0 ? car.r.b : car.r.a;
      const sig = this.signals.get(endKey);
      if (sig) {
        // which phase this approach belongs to, and whether it's green
        const [, , tx, tz] = this.locate(car.r, car.dir > 0 ? car.r.len : 0);
        const ang = Math.atan2(tx * car.dir, tz * car.dir) - sig.theta;
        const grp = Math.abs(Math.cos(ang)) > 0.707 ? 0 : 1;
        const t = (this.clock + sig.off) % 34, ph = grp ? t - 17 : t;
        const go = ph >= 0 && ph < 14, amber = ph >= 14 && ph < 17;
        const line = sig.w / 2 + 4.5;
        if (!go && !(amber && distEnd < line + 6) && distEnd > line - 1.5) target = Math.min(target, Math.max(0, distEnd - line) * 0.7);
      }
      const stop = this.stops.get(endKey);
      if (stop && car.done !== endKey && distEnd < 14) {
        target = Math.min(target, Math.max(stop === 'S' ? 0 : 2.5, (distEnd - 4) * 0.7));
        if (car.v < 0.4 || (stop === 'G' && distEnd < 5)) { car.hold = (car.hold || 0) + dt; if (car.hold > (stop === 'S' ? 1.2 : 0.3)) { car.done = endKey; car.hold = 0; } }
      }
      // keep a gap to whatever is ahead in this lane: other cars, the player, pedestrians
      const ahead = (x, z, range) => { const dx = x - car.x, dz = z - car.z, a = dx * fx + dz * fz; return a > 0 && a < range && Math.abs(dx * fz - dz * fx) < 1.7 ? a : 0; };
      let a = ahead(px, pz, 10);
      if (a) target = Math.min(target, Math.max(0, a - 5) * 0.8);
      if (people) for (const q of people) { a = ahead(q.mesh.position.x, q.mesh.position.z, 8); if (a) { target = 0; break; } }
      car.stuck = car.v < 0.2 ? (car.stuck || 0) + dt : 0;
      for (let j = 0; j < this.cars.length; j++) {
        if (j === i) continue;
        const o = this.cars[j];
        if (!o.r) continue;
        a = ahead(o.x, o.z, 16);
        if (!a) continue;
        const same = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz > 0.3;
        if (same) target = Math.min(target, Math.max(0, a - 6.5) * 0.9 + (a > 8 ? o.v * 0.5 : 0));
        else if (a < 9) {
          // crossing paths at a junction: the car with the lower number goes first, and
          // nobody waits forever
          const oAheadOfMe = (() => { const dx = car.x - o.x, dz = car.z - o.z, b = dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw); return b > 0 && b < 9 && Math.abs(dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw)) < 1.7; })();
          if (!(oAheadOfMe && i < j) && car.stuck < 6) target = 0;
        }
      }
      const target2 = Math.max(0, target);
      car.v += (target2 - car.v) * Math.min(1, dt * (target2 < car.v ? 3 : 0.8));
      if (car.v < 0.05 && target2 === 0) car.v = 0;
      car.s += car.dir * car.v * dt;
      if (car.s > car.r.len || car.s < 0) {
        const endKey = car.s > car.r.len ? car.r.b : car.r.a;
        const opts = (this.ends.get(endKey) || []).filter((x) => x !== car.r);
        // prefer roads that carry on roughly the way the car is heading (no sharp U-turns)
        const [, , htx, htz] = this.locate(car.r, car.s > car.r.len ? car.r.len : 0);
        const hx0 = htx * car.dir, hz0 = htz * car.dir;
        const turn = (ne) => { const d = ne.a === endKey ? 1 : -1; const [, , tx, tz] = this.locate(ne, d > 0 ? 0 : ne.len); return (tx * d) * hx0 + (tz * d) * hz0; };
        // carry straight on through a junction most of the time; only turn now and then, or
        // when the road itself bends or ends
        const good = opts.filter((ne) => turn(ne) > -0.3).sort((a, b) => turn(b) - turn(a));
        const pick = good.length ? good : opts;
        if (pick.length) {
          const straight = turn(pick[0]) > 0.8;
          const ne = straight && Math.random() < 0.85 ? pick[0] : pick[(Math.random() * pick.length) | 0];
          car.dir = ne.a === endKey ? 1 : -1; car.s = car.dir > 0 ? 0 : ne.len; car.r = ne;
        } else { car.r = null; continue; } // dead end: respawn elsewhere instead of spinning round
      }
      const [x, z, tx, tz] = this.locate(car.r, car.s);
      const hx = tx * car.dir, hz = tz * car.dir;
      const lane = car.r.bike ? (car.r.w / 2 - 0.45 - BIKE_W) / 2 : car.r.w >= 6 ? car.r.w * 0.24 : 0;
      // drive on the left: left of heading (hx, hz) is (hz, -hx)
      car.x = x + hz * lane; car.z = z - hx * lane;
      const yaw = Math.atan2(hx, hz);
      let dy = yaw - car.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      car.yaw += dy * Math.min(1, dt * 6);
      this.tmp.copy(T(car.x, 0, car.z, car.yaw));
      this.bodyMesh.setMatrixAt(i, this.tmp);
      this.darkMesh.setMatrixAt(i, this.tmp);
    }
    this.bodyMesh.instanceMatrix.needsUpdate = true;
    this.darkMesh.instanceMatrix.needsUpdate = true;
  }
}

function key(x, z) { return Math.round(x) + ':' + Math.round(z); }
