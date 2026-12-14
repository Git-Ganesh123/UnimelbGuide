// Walking directions: A* over the road and footpath network, drawn as a glowing blue ribbon
// with arrows that scroll toward the destination.
import * as THREE from 'three';

// Prefer the obvious way: main paths and streets over narrow tracks and service lanes.
const COST = { footway: 1, path: 1.12, pedestrian: 0.92, living_street: 1, steps: 1.25, cycleway: 1.05, track: 1.3, service: 1.35, unknown: 1.3 };
const CELL = 24;

class Heap {
  constructor() { this.a = []; }
  push(k, v) {
    const a = this.a; a.push([k, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

export class Router {
  constructor(roads, inside = null) {
    const ids = new Map();
    this.x = []; this.z = []; this.adj = [];
    const node = (x, z) => {
      const k = Math.round(x) + ':' + Math.round(z);
      let i = ids.get(k);
      if (i === undefined) { i = this.x.length; ids.set(k, i); this.x.push(x); this.z.push(z); this.adj.push([]); }
      return i;
    };
    this.segs = []; // [a, b, costFactor]
    this.inside = inside;
    this.grid = new Map();
    for (const r of roads) {
      if (r.c === 'motorway') continue;
      // vehicle roads: you walk the footpath beside them, an obvious choice
      let f = COST[r.c] ?? 1.0;
      if ((r.c === 'footway' || r.c === 'path') && r.w && r.w < 2) f *= 1.1;
      const p = r.p;
      let prev = node(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) {
        const cur = node(p[i], p[i + 1]);
        if (cur === prev) continue;
        // skip passages through buildings (indoor corridors, arcades you can't walk in here)
        if (inside) {
          const ax = this.x[prev], az = this.z[prev], bx = this.x[cur], bz = this.z[cur];
          const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5));
          let blocked = false;
          for (let k = 1; k < n && !blocked; k++) blocked = inside(ax + (bx - ax) * k / n, az + (bz - az) * k / n);
          if (blocked) { prev = cur; continue; }
        }
        const len = Math.hypot(this.x[cur] - this.x[prev], this.z[cur] - this.z[prev]);
        this.adj[prev].push(cur, len * f);
        this.adj[cur].push(prev, len * f);
        const si = this.segs.length;
        this.segs.push(prev, cur);
        this.index(si, prev, cur);
        prev = cur;
      }
    }
    this.stitch();
    this.components();
  }

  // Footpaths often stop a metre short of the street they meet. Join each dead end to the
  // nearest other segment within 8 m so the network is walkable end to end.
  stitch() {
    const N = this.x.length;
    for (let i = 0; i < N; i++) {
      if (this.adj[i].length !== 2) continue; // degree 1 (adj holds pairs)
      const x = this.x[i], z = this.z[i];
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      let best = null;
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
        for (const si of this.grid.get(gx + ',' + gz) || []) {
          const a = this.segs[si], b = this.segs[si + 1];
          if (a === i || b === i) continue;
          const ax = this.x[a], az = this.z[a], dx = this.x[b] - ax, dz = this.z[b] - az;
          const l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
          if (d < 8 && (!best || d < best.d)) best = { a, b, t, d, l: Math.sqrt(l2) };
        }
      }
      if (!best || this.adj[i].includes(best.a) && this.adj[i].includes(best.b)) continue;
      if (this.inside) {
        const px = this.x[best.a] + (this.x[best.b] - this.x[best.a]) * best.t, pz = this.z[best.a] + (this.z[best.b] - this.z[best.a]) * best.t;
        if (this.inside((x + px) / 2, (z + pz) / 2)) continue;
      }
      const ca = best.d + best.t * best.l, cb = best.d + (1 - best.t) * best.l;
      this.adj[i].push(best.a, ca, best.b, cb);
      this.adj[best.a].push(i, ca);
      this.adj[best.b].push(i, cb);
    }
  }

  // label connected components; snapping only uses the largest one so a route always exists
  components() {
    const N = this.x.length;
    const comp = new Int32Array(N).fill(-1);
    const sizes = [];
    for (let s = 0; s < N; s++) {
      if (comp[s] >= 0) continue;
      const id = sizes.length;
      let n = 0;
      const st = [s]; comp[s] = id;
      while (st.length) {
        const u = st.pop(); n++;
        const a = this.adj[u];
        for (let k = 0; k < a.length; k += 2) if (comp[a[k]] < 0) { comp[a[k]] = id; st.push(a[k]); }
      }
      sizes.push(n);
    }
    let main = 0;
    for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[main]) main = i;
    this.comp = comp; this.main = main;
  }

  index(si, a, b) {
    const x0 = Math.min(this.x[a], this.x[b]), x1 = Math.max(this.x[a], this.x[b]);
    const z0 = Math.min(this.z[a], this.z[b]), z1 = Math.max(this.z[a], this.z[b]);
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const k = gx + ',' + gz;
        let arr = this.grid.get(k);
        if (!arr) this.grid.set(k, (arr = []));
        arr.push(si);
      }
    }
  }

  // nearest point on the network: { a, b, x, z, t, d }
  snap(x, z) {
    let best = null;
    for (let ring = 0; ring < 20 && !best; ring++) {
      const r = ring + 1;
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let gx = cx - r; gx <= cx + r; gx++) {
        for (let gz = cz - r; gz <= cz + r; gz++) {
          const arr = this.grid.get(gx + ',' + gz);
          if (!arr) continue;
          for (const si of arr) {
            const a = this.segs[si], b = this.segs[si + 1];
            if (this.comp[a] !== this.main) continue;
            const ax = this.x[a], az = this.z[a], dx = this.x[b] - ax, dz = this.z[b] - az;
            const l2 = dx * dx + dz * dz || 1;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
            const px = ax + dx * t, pz = az + dz * t;
            const d = Math.hypot(x - px, z - pz);
            if (!best || d < best.d) best = { a, b, x: px, z: pz, t, d };
          }
        }
      }
    }
    return best;
  }

  // returns a flat [x, z, x, z ...] polyline from (sx, sz) to (gx, gz), or null
  route(sx, sz, gx, gz) {
    const S = this.snap(sx, sz), G = this.snap(gx, gz);
    if (!S || !G) return null;
    const out = [sx, sz, S.x, S.z];
    if (S.a === G.a && S.b === G.b) { out.push(G.x, G.z); return out; }
    const N = this.x.length;
    const g = new Float64Array(N).fill(Infinity);
    const from = new Int32Array(N).fill(-1);
    const goalExtra = new Map([[G.a, Math.hypot(G.x - this.x[G.a], G.z - this.z[G.a])], [G.b, Math.hypot(G.x - this.x[G.b], G.z - this.z[G.b])]]);
    const h = (i) => Math.hypot(this.x[i] - G.x, this.z[i] - G.z);
    const heap = new Heap();
    for (const i of [S.a, S.b]) {
      const c = Math.hypot(S.x - this.x[i], S.z - this.z[i]);
      if (c < g[i]) { g[i] = c; heap.push(c + h(i), i); }
    }
    let bestEnd = -1, bestCost = Infinity, expanded = 0;
    while (heap.size && expanded < 60000) {
      const [f, i] = heap.pop();
      if (f >= bestCost) break;
      if (f > g[i] + h(i) + 1e-6) continue;
      expanded++;
      if (goalExtra.has(i)) {
        const c = g[i] + goalExtra.get(i);
        if (c < bestCost) { bestCost = c; bestEnd = i; }
      }
      const adj = this.adj[i];
      for (let k = 0; k < adj.length; k += 2) {
        const j = adj[k], c = g[i] + adj[k + 1];
        if (c < g[j]) { g[j] = c; from[j] = i; heap.push(c + h(j), j); }
      }
    }
    if (bestEnd < 0) return null;
    const chain = [];
    for (let i = bestEnd; i >= 0; i = from[i]) chain.push(i);
    chain.reverse();
    for (const i of chain) out.push(this.x[i], this.z[i]);
    out.push(G.x, G.z);
    return simplify(out);
  }
}

// drop near-duplicate points
function simplify(p) {
  const o = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) {
    const lx = o[o.length - 2], lz = o[o.length - 1];
    if (Math.hypot(p[i] - lx, p[i + 1] - lz) > 0.6 || i === p.length - 2) o.push(p[i], p[i + 1]);
  }
  return o;
}

// distance from (x, z) to the polyline and how far along it that nearest point is
export function routeProgress(p, x, z) {
  let best = Infinity, along = 0, acc = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    const l = Math.sqrt(l2);
    if (d < best) { best = d; along = acc + t * l; }
    acc += l;
  }
  return { d: best, along, total: acc };
}

export function routeLength(p) {
  let d = 0;
  for (let i = 2; i < p.length; i += 2) d += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return d;
}

function arrowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, 'rgba(37,99,235,0)');
  grd.addColorStop(0.12, 'rgba(37,99,235,0.95)');
  grd.addColorStop(0.88, 'rgba(37,99,235,0.95)');
  grd.addColorStop(1, 'rgba(37,99,235,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 128);
  // chevron pointing toward +v (the canvas top is v=1)
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 10; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(16, 70); g.lineTo(32, 50); g.lineTo(48, 70); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class RouteLine {
  constructor(scene) {
    this.tex = arrowTexture();
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: '#60a5fa', transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.glow = new THREE.Mesh(new THREE.BufferGeometry(), this.glowMat);
    this.mesh.renderOrder = 3; this.glow.renderOrder = 2;
    this.mesh.frustumCulled = false; this.glow.frustumCulled = false;
    this.mesh.visible = this.glow.visible = false;
    scene.add(this.glow, this.mesh);
  }

  set(points) {
    this.points = points;
    const show = !!(points && points.length >= 4);
    this.mesh.visible = this.glow.visible = show;
    if (!show) return;
    this.mesh.geometry.dispose(); this.glow.geometry.dispose();
    this.mesh.geometry = ribbonGeo(points, 1.15, 0.16);
    this.glow.geometry = ribbonGeo(points, 2.0, 0.15);
  }

  update(dt) {
    if (this.mesh.visible) this.tex.offset.y -= dt * 1.4;
  }
}

function ribbonGeo(p, w, y) {
  const n = p.length / 2;
  const pos = [], uv = [], idx = [];
  let v = 0;
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], z = p[i * 2 + 1];
    const ip = Math.max(0, i - 1), inx = Math.min(n - 1, i + 1);
    let dx0 = x - p[ip * 2], dz0 = z - p[ip * 2 + 1];
    let dx1 = p[inx * 2] - x, dz1 = p[inx * 2 + 1] - z;
    const l0 = Math.hypot(dx0, dz0) || 1, l1 = Math.hypot(dx1, dz1) || 1;
    dx0 /= l0; dz0 /= l0; dx1 /= l1; dz1 /= l1;
    if (i === 0) { dx0 = dx1; dz0 = dz1; }
    if (i === n - 1) { dx1 = dx0; dz1 = dz0; }
    let tx = dx0 + dx1, tz = dz0 + dz1;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    // miter, limited so sharp corners don't spike
    const cos = Math.max(0.45, tx * dx1 + tz * dz1);
    const hw = (w / 2) / cos;
    const nx = -tz * hw, nz = tx * hw;
    if (i > 0) v += Math.hypot(x - p[ip * 2], z - p[ip * 2 + 1]) / (w * 1.6);
    pos.push(x + nx, y, z + nz, x - nx, y, z - nz);
    uv.push(0, v, 1, v);
    if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
