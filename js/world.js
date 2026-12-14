// Builds the 3D campus from the compact JSON data and answers spatial queries
// (collision, nearest building, camera occlusion).
import * as THREE from 'three';
import { buildRoadMarkings } from './markings.js';
import { StreetLife, merge, T as TM } from './street.js';
import { buildSports, buildClockTower } from './landmarks.js';
import { welcomeTexture, signTexture, posterTexture, facadeTexture, landmarkTexture, groundFloorTexture, groundTexture, roadTexture, poiIconTexture, labelTexture, drawGlyph } from './textures.js';

const CHUNK = 250;
const CELL = 16;
const tick = () => new Promise((r) => setTimeout(r, 0));

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const PALETTE = {
  uni: ['#d9c49b', '#cdb58a', '#a75c45', '#e6dac2', '#8c96a3', '#c9ccd1', '#b88a62', '#e9e1cf'],
  res: ['#ebe5da', '#cfd8dc', '#d9b998', '#bccab8', '#f0e3c9', '#c9a68c', '#dfe3e6', '#e4cfb6'],
  com: ['#d4e3f0', '#bccad8', '#e7ebef', '#adc2d6', '#d9dee3', '#c5d6e4'],
  civic: ['#dbc9a8', '#b46a5b', '#e8dfcc', '#c4a27b'],
  util: ['#c2bdb2', '#a3a8ad', '#d3cbbb', '#b5afa4'],
  gen: ['#e4dbcb', '#cbbda9', '#d8d2c6', '#bcae9e', '#e8d8c0', '#c2c7cc'],
};
const ROOF = {
  uni: ['#8d8f93', '#7b7f86', '#9a8f80'], res: ['#9c9ea2', '#b4674c', '#7d8187', '#a95f45'],
  com: ['#8e9399', '#a2a7ad'], civic: ['#7d8288', '#6f7a72'], util: ['#9da1a5', '#8c8f93'], gen: ['#8f9398', '#a3684f', '#9a9da2'],
};

const ROAD_GROUP = {
  motorway: 'road', trunk: 'road', primary: 'road', secondary: 'road', tertiary: 'road', residential: 'road',
  unclassified: 'road', living_street: 'road', unknown: 'service', service: 'service', track: 'path',
  footway: 'foot', pedestrian: 'plaza', steps: 'foot', path: 'path', cycleway: 'cycle',
};
const ROAD_Y = { service: 0.035, road: 0.04, cycle: 0.055, path: 0.05, foot: 0.065, plaza: 0.045 };

function safeColor(c, fallback) {
  try { if (c) return new THREE.Color(c); } catch (e) { /* ignore */ }
  return new THREE.Color(fallback);
}

class Acc {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (!this.n.length) g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function toVec2(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return out;
}

// Triangulate polygon (outer + holes) into an accumulator at height y, facing up.
function addCap(acc, outer, holes, y, uvScale, color) {
  const o = toVec2(outer);
  const hs = (holes || []).map(toVec2);
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(o, hs); } catch (e) { return; }
  const all = o.concat(...hs);
  for (const t of tris) {
    let [a, b, c] = t.map((i) => all[i]);
    // up-facing: cross((b-a),(c-a)).y must be > 0 in x/z => (bz-az)(cx-ax) - (bx-ax)(cz-az) > 0
    const cr = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
    if (cr < 0) [b, c] = [c, b];
    for (const v of [a, b, c]) {
      acc.p.push(v.x, y, v.y);
      acc.n.push(0, 1, 0);
      acc.uv.push(v.x / uvScale, v.y / uvScale);
      if (color) acc.c.push(color.r, color.g, color.b);
    }
  }
}

function addWalls(acc, ring, y0, y1, color, uOff = 0, vScale = 7, vOff = 0, aoBase = true) {
  const n = ring.length / 2;
  let along = uOff;
  for (let i = 0; i < n; i++) {
    const ax = ring[i * 2], az = ring[i * 2 + 1];
    const j = (i + 1) % n;
    const bx = ring[j * 2], bz = ring[j * 2 + 1];
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const nx = dz / len, nz = -dx / len;
    const u0 = along / 8, u1 = (along + len) / 8;
    along += len;
    const v0 = (y0 - vOff) / vScale, v1 = (y1 - vOff) / vScale;
    const quad = [[ax, y0, az, u0, v0], [bx, y1, bz, u1, v1], [bx, y0, bz, u1, v0], [ax, y0, az, u0, v0], [ax, y1, az, u0, v1], [bx, y1, bz, u1, v1]];
    for (const [x, y, z, u, v] of quad) {
      acc.p.push(x, y, z); acc.n.push(nx, 0, nz); acc.uv.push(u, v);
      const ao = aoBase && y <= y0 + 0.01 ? 0.72 : 1.0;
      acc.c.push(color.r * ao, color.g * ao, color.b * ao);
    }
  }
}

// Outward offset of a closed ring by d metres (mitred, clamped at sharp corners).
function offsetRing(ring, d) {
  const n = ring.length / 2;
  let a2 = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a2 += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]; }
  const sgn = a2 > 0 ? -1 : 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n, q = (i + 1) % n;
    const x = ring[i * 2], z = ring[i * 2 + 1];
    let ax = x - ring[p * 2], az = z - ring[p * 2 + 1], bx = ring[q * 2] - x, bz = ring[q * 2 + 1] - z;
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    let nx = (az + bz), nz = -(ax + bx);
    const ln = Math.hypot(nx, nz) || 1; nx /= ln; nz /= ln;
    const cos = Math.max(0.35, nx * az - nz * ax);
    out.push(x + sgn * nx * d / cos, z + sgn * nz * d / cos);
  }
  return out;
}
function reverseRing(r) {
  const o = [];
  for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]);
  return o;
}

// Landmarks get hand-drawn facades (name prefix -> style).
const LANDMARKS = [
  [/^Little Hall/i, 'brickgrid'],
  [/^(Old Quadrangle|Old Arts|Ormond College Main|Newman College|Newman Chapel|Trinity College(?! Foundation)|Queen's College|Janet Clarke)/i, 'gothic'],
  [/^(Old Physics|Chemistry Building|Grainger Museum|Old Geology|Old Metallurgy|Old Engineering|Medical Building|Babel)/i, 'heritage'],
  [/^Arts West/i, 'fins'],
  [/^(Melbourne Connect|Student Pavilion)/i, 'timber'],
  [/^(Baillieu Library|Wilson Hall|Beaurepaire)/i, 'modern'],
  [/^(Redmond Barry|Raymond Priestley|Doug McDonell)/i, 'concrete'],
  [/^John Medley/i, 'tanbrick'],
  [/^(Building 130|Union House)$/i, 'brownbrick'],
];
const WHITE = new THREE.Color(0.97, 0.97, 0.97);
// In-person wall colours for well-known buildings (name prefix -> colour)
const COLOURS = [
  [/^Building 130$|^Union House/i, '#a8735a'], // brown brick
  [/^Beaurepaire/i, '#e3d8c3'], [/^Babel/i, '#e2d1ab'], // cream brick
  [/^Redmond Barry/i, '#d2cec5'], [/^Doug McDonell/i, '#bdb8ae'], // concrete
  [/^Raymond Priestley/i, '#d4c6aa'], [/^Baillieu Library/i, '#dcd3c2'],
  [/^Sidney Myer Asia/i, '#45484d'], [/^Glyn Davis/i, '#ddd8cc'],
];

function ribbon(acc, pts, w, y, vScale, uAcross = 1) {
  const n = pts.length / 2;
  if (n < 2) return;
  const L = [], R = [], V = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], z = pts[i * 2 + 1];
    let nx = 0, nz = 0;
    const seg = (a, b) => {
      const dx = pts[b * 2] - pts[a * 2], dz = pts[b * 2 + 1] - pts[a * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    if (i > 0) { const [a, b] = seg(i - 1, i); nx += a; nz += b; }
    if (i < n - 1) { const [a, b] = seg(i, i + 1); nx += a; nz += b; }
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    let miter = 1;
    if (i > 0 && i < n - 1) {
      const [a, b] = seg(i, i + 1);
      miter = Math.min(2.5, 1 / Math.max(0.2, nx * a + nz * b));
    }
    if (i > 0) dist += Math.hypot(x - pts[i * 2 - 2], z - pts[i * 2 - 1]);
    const h = (w / 2) * miter;
    L.push([x + nx * h, z + nz * h]); R.push([x - nx * h, z - nz * h]); V.push(dist / vScale);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = L[i], b = R[i], c = L[i + 1], d = R[i + 1];
    const q = [[a, 0, V[i]], [d, uAcross, V[i + 1]], [b, uAcross, V[i]], [a, 0, V[i]], [c, 0, V[i + 1]], [d, uAcross, V[i + 1]]];
    // ensure up facing
    const cr = (d[1] - a[1]) * (b[0] - a[0]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (cr < 0) { [q[1], q[2]] = [q[2], q[1]]; [q[4], q[5]] = [q[5], q[4]]; }
    for (const [p, u, v] of q) { acc.p.push(p[0], y, p[1]); acc.n.push(0, 1, 0); acc.uv.push(u, v); }
  }
}

function pointInRing(x, z, r) {
  let inside = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2], zi = r[i * 2 + 1], xj = r[j * 2], zj = r[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function ringArea(r) {
  let a = 0;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) a += r[j * 2] * r[i * 2 + 1] - r[i * 2] * r[j * 2 + 1];
  return Math.abs(a / 2);
}

export class World {
  constructor(scene, data, { mobile = false } = {}) {
    this.scene = scene;
    this.data = data;
    this.mobile = mobile;
    this.group = new THREE.Group();
    this.group.name = 'world-' + data.id;
    scene.add(this.group);
    this.grid = new Map();
    this.segs = [];
    this.treeCircles = [];
    this.labelPool = [];
    this.poiSprites = [];
    this.trams = [];
    this.labelTimer = 0;
    this.t = 0;
  }

  cellKey(cx, cz) { return cx * 73856093 ^ cz * 19349663; }

  addSeg(ax, az, bx, bz, b) {
    const idx = this.segs.length;
    this.segs.push([ax, az, bx, bz, b]);
    const x0 = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL);
    const z0 = Math.floor(Math.min(az, bz) / CELL), z1 = Math.floor(Math.max(az, bz) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = this.cellKey(cx, cz);
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(idx);
    }
  }

  async build(progress = () => {}) {
    const d = this.data;
    const [bx0, bz0, bx1, bz1] = d.bounds;
    this.bounds = d.bounds;

    // ---------- ground ----------
    progress(0.05, 'Laying the ground');
    const gw = bx1 - bx0 + 600, gh = bz1 - bz0 + 600;
    const gtex = groundTexture('concrete').clone();
    gtex.needsUpdate = true;
    gtex.repeat.set(gw / 6, gh / 6);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gh).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#c4bcae', map: gtex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
    );
    ground.position.set((bx0 + bx1) / 2, 0, (bz0 + bz1) / 2);
    ground.receiveShadow = true;
    this.group.add(ground);
    const far = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#9fb88a', roughness: 1, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 }));
    far.position.set((bx0 + bx1) / 2, -0.05, (bz0 + bz1) / 2);
    this.group.add(far);

    // ---------- areas ----------
    progress(0.12, 'Planting lawns and gardens');
    const areaAcc = { green: new Acc(), pitch: new Acc(), paved: new Acc(), water: new Acc(), pool: new Acc() };
    const areaY = { green: 0.02, pitch: 0.025, paved: 0.03, water: 0.015, pool: 0.035 };
    this.greens = [];
    for (const a of d.areas) {
      addCap(areaAcc[a.c], a.p, a.o, areaY[a.c], a.c === 'paved' ? 4 : 8);
      if (a.c === 'green') this.greens.push(a);
    }
    const areaMat = {
      green: new THREE.MeshStandardMaterial({ color: '#7fbf5b', map: groundTexture('grass'), roughness: 1 }),
      pitch: new THREE.MeshStandardMaterial({ color: '#5aa845', map: groundTexture('grass'), roughness: 1 }),
      paved: new THREE.MeshStandardMaterial({ color: '#e0d8ca', map: groundTexture('pavers'), roughness: 0.95 }),
      water: new THREE.MeshStandardMaterial({ color: '#3d8fd1', map: groundTexture('water'), roughness: 0.15, metalness: 0.1 }),
      pool: new THREE.MeshStandardMaterial({ color: '#45c1e6', map: groundTexture('water'), roughness: 0.1 }),
    };
    this.waterMats = [areaMat.water, areaMat.pool];
    for (const k in areaAcc) {
      if (!areaAcc[k].p.length) continue;
      const m = new THREE.Mesh(areaAcc[k].geometry(), areaMat[k]);
      m.receiveShadow = true;
      m.renderOrder = 1;
      this.group.add(m);
    }
    await tick();

    // ---------- roads ----------
    progress(0.22, 'Paving roads and footpaths');
    const roadAcc = {};
    const walk = [];
    for (const r of d.roads) {
      const g = ROAD_GROUP[r.c] || 'service';
      (roadAcc[g] ||= new Acc());
      ribbon(roadAcc[g], r.p, r.w, ROAD_Y[g], g === 'road' ? 12 : 4, g === 'road' ? 1 : r.w / 4);
      if (r.c === 'footway' || r.c === 'path' || r.c === 'pedestrian' || r.c === 'living_street' || r.c === 'steps' || r.c === 'cycleway') walk.push(r.p);
    }
    this.walkLines = walk;
    const rt = roadTexture();
    const roadMat = {
      road: new THREE.MeshStandardMaterial({ color: '#5a5e64', map: rt, roughness: 0.92 }),
      // service lanes and laneways: Melbourne bluestone
      service: new THREE.MeshStandardMaterial({ color: '#6a717c', map: groundTexture('bluestone'), roughness: 0.95 }),
      foot: new THREE.MeshStandardMaterial({ color: '#e7dfd1', map: groundTexture('pavers'), roughness: 0.95 }),
      plaza: new THREE.MeshStandardMaterial({ color: '#e3d9c6', map: groundTexture('pavers'), roughness: 0.95 }),
      path: new THREE.MeshStandardMaterial({ color: '#d6c49c', map: groundTexture('asphalt'), roughness: 1 }),
      cycle: new THREE.MeshStandardMaterial({ color: '#79a96c', map: groundTexture('asphalt'), roughness: 0.95 }),
    };
    for (const k of ['service', 'road', 'plaza', 'path', 'cycle', 'foot']) {
      if (!roadAcc[k]) continue;
      const m = new THREE.Mesh(roadAcc[k].geometry(), roadMat[k]);
      m.receiveShadow = true;
      m.renderOrder = 2;
      this.group.add(m);
    }
    // lane lines, centre lines, stop and give-way lines
    this.markings = buildRoadMarkings(d);
    this.group.add(this.markings);
    // rails
    const railAcc = new Acc();
    this.tramLines = [];
    for (const r of d.rails) {
      for (const off of [-0.72, 0.72]) {
        const p = r.p, n = p.length / 2, q = [];
        for (let i = 0; i < n; i++) {
          const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
          const dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1];
          const l = Math.hypot(dx, dz) || 1;
          q.push(p[i * 2] - (dz / l) * off, p[i * 2 + 1] + (dx / l) * off);
        }
        ribbon(railAcc, q, 0.12, 0.08, 4);
      }
      if (r.c === 'tram') {
        let len = 0;
        for (let i = 2; i < r.p.length; i += 2) len += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);
        if (len > 220) this.tramLines.push({ p: r.p, len });
      }
    }
    if (railAcc.p.length) {
      const m = new THREE.Mesh(railAcc.geometry(), new THREE.MeshStandardMaterial({ color: '#9aa1a8', metalness: 0.8, roughness: 0.35 }));
      m.renderOrder = 3;
      this.group.add(m);
    }
    await tick();

    // ---------- buildings ----------
    progress(0.35, 'Raising ' + d.buildings.length.toLocaleString() + ' buildings');
    const chunks = new Map();
    const getChunk = (x, z) => {
      const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
      let c = chunks.get(k);
      if (!c) chunks.set(k, (c = { walls: {}, roof: new Acc() }));
      return c;
    };
    this.named = [];
    this.bInfo = [];
    const kinds = ['uni', 'res', 'com', 'civic', 'util', 'gen'];
    for (let i = 0; i < d.buildings.length; i++) {
      const b = d.buildings[i];
      const r = rng(i + 7);
      let kind = b.k;
      if (b.h > 38 && kind !== 'uni') kind = 'com';
      const pal = PALETTE[b.k] || PALETTE.gen;
      const base = new THREE.Color(pal[(r() * pal.length) | 0]);
      const col = b.fc ? safeColor(b.fc, base).lerp(base, 0.35) : base.clone();
      if (b.fc) { const hsl = {}; col.getHSL(hsl); col.setHSL(hsl.h, Math.min(hsl.s, 0.55), Math.max(0.28, Math.min(0.86, hsl.l))); }
      else col.offsetHSL(0, 0, (r() - 0.5) * 0.06);
      const roofCol = safeColor(b.rc, (ROOF[b.k] || ROOF.gen)[(r() * 3) | 0]);
      let cx = 0, cz = 0;
      const n = b.p.length / 2;
      for (let j = 0; j < n; j++) { cx += b.p[j * 2]; cz += b.p[j * 2 + 1]; }
      cx /= n; cz /= n;
      const ch = getChunk(cx, cz);
      const y0 = b.m || 0;
      const h = Math.max(b.h, y0 + 2.5);
      if (b.cp) {
        // canopy: thin roof on posts, walk-through
        const y = Math.max(2.8, h);
        addCap(ch.roof, b.p, b.o, y, 6, roofCol);
        addWalls((ch.walls.util ||= new Acc()), b.p, y - 0.35, y, col);
        // steel posts along the edges, so the roof stands on something
        let area = 0;
        for (let j = 0; j < n; j++) { const k = (j + 1) % n; area += b.p[j * 2] * b.p[k * 2 + 1] - b.p[k * 2] * b.p[j * 2 + 1]; }
        const sgn = area > 0 ? 1 : -1, POST = new THREE.Color('#3b4048');
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n;
          const ax = b.p[j * 2], az = b.p[j * 2 + 1], ex = b.p[k * 2] - ax, ez = b.p[k * 2 + 1] - az;
          const len = Math.hypot(ex, ez);
          if (len < 1.5) continue;
          const steps = Math.max(1, Math.ceil(len / 7));
          for (let s = 0; s < steps; s++) {
            let px = ax + (ex * s) / steps, pz = az + (ez * s) / steps;
            const dx = cx - px, dz = cz - pz, dl = Math.hypot(dx, dz) || 1;
            px += (dx / dl) * 0.6; pz += (dz / dl) * 0.6;
            const q = 0.14, ring = sgn > 0 ? [px - q, pz - q, px + q, pz - q, px + q, pz + q, px - q, pz + q] : [px - q, pz + q, px + q, pz + q, px + q, pz - q, px - q, pz - q];
            addWalls(ch.roof, ring, 0, y - 0.3, POST, 0, 7, 0, false);
          }
        }
      } else {
        const uOff = r() * 8;
        const lm = b.s ? [null, b.s] : b.n ? LANDMARKS.find(([re]) => re.test(b.n)) : null;
        const known = b.n ? COLOURS.find(([re]) => re.test(b.n)) : null;
        if (known) col.set(known[1]);
        const style = lm ? 'lm_' + lm[1] : kind;
        const wc = lm ? WHITE : col;
        // ground-floor band: shopfronts, lobbies, stone plinths
        let gf = null;
        if (y0 < 0.5 && h >= 7 && kind !== 'util' && (!lm || lm[1] === 'brickgrid')) {
          gf = lm ? 'brick' : kind === 'res' ? 'res' : kind === 'uni' || kind === 'civic' ? 'uni' : (kind === 'com' || h >= 9) ? 'shop' : null;
        }
        const GF = 4.2;
        const wy0 = gf ? GF : y0;
        if (gf) {
          addWalls((ch.walls['gf_' + gf] ||= new Acc()), b.p, 0, GF, lm ? WHITE : col, uOff, GF, 0, true);
          for (const hole of b.o || []) addWalls(ch.walls['gf_' + gf], hole, 0, GF, lm ? WHITE : col, uOff, GF, 0, true);
        }
        addWalls((ch.walls[style] ||= new Acc()), b.p, wy0, h, wc, uOff, 7, 0, !gf);
        for (const hole of b.o || []) addWalls(ch.walls[style], hole, wy0, h, wc, uOff, 7, 0, !gf);
        addCap(ch.roof, b.p, b.o, h, 6, roofCol);
        // cornice / parapet: a slightly projecting band with a capping
        if (h >= 6 && b.p.length <= 400) {
          const cc = (lm ? new THREE.Color('#e7dfcf') : col.clone().lerp(WHITE, 0.45));
          const off = offsetRing(b.p, h > 20 ? 0.32 : 0.22);
          const top = h + (h > 20 ? 0.7 : 0.45);
          addWalls(ch.roof, off, h - (h > 20 ? 0.6 : 0.4), top, cc, 0, 7, 0, false);
          addWalls(ch.roof, reverseRing(b.p), h, top, cc.clone().multiplyScalar(0.8), 0, 7, 0, false);
          addCap(ch.roof, off, [b.p], top, 6, cc);
        }
        if (y0 > 0.5) addCap(ch.roof, b.p, b.o, y0, 6, col); // underside of overhang (approx)
        if (y0 < 3) {
          const rings = [b.p, ...(b.o || [])];
          for (const rg of rings) {
            const m = rg.length / 2;
            for (let j = 0; j < m; j++) {
              const k = (j + 1) % m;
              this.addSeg(rg[j * 2], rg[j * 2 + 1], rg[k * 2], rg[k * 2 + 1], i);
            }
          }
        }
      }
      this.bInfo.push({ cx, cz, h });
      if (b.wj) this.addWelcomeBanner(b, y0);
      if (b.n) this.named.push(i);
      if (i % 800 === 0) { progress(0.35 + 0.35 * (i / d.buildings.length), 'Raising buildings'); await tick(); }
    }
    const wallMats = {};
    const styles = new Set();
    for (const [, c] of chunks) for (const k in c.walls) styles.add(k);
    for (const k of styles) {
      const map = k.startsWith('lm_') ? landmarkTexture(k.slice(3)) : k.startsWith('gf_') ? groundFloorTexture(k.slice(3)) : facadeTexture(k);
      const glassy = k === 'com' || k === 'lm_timber';
      const m = new THREE.MeshStandardMaterial({
        map, bumpMap: map, bumpScale: 1.2, vertexColors: true,
        roughness: glassy ? 0.3 : 0.85, metalness: glassy ? 0.3 : 0.0, envMap: glassy ? window.__envMap : null, envMapIntensity: 0.9,
      });
      // Tint only the wall, not the glass: windows are the bluish texels of the facade texture.
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
          #ifdef USE_MAP
            float wmask = clamp((sampledDiffuseColor.b - sampledDiffuseColor.r) * 5.0, 0.0, 1.0);
          #else
            float wmask = 0.0;
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb * vColor, diffuseColor.rgb * 1.15 * (0.75 + 0.25 * length(vColor) / 1.4), wmask);
        `);
      };
      wallMats[k] = m;
    }
    const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: groundTexture('concrete') });
    this.buildingMeshes = [];
    for (const [, c] of chunks) {
      for (const k in c.walls) {
        const m = new THREE.Mesh(c.walls[k].geometry(), wallMats[k]);
        m.castShadow = true; m.receiveShadow = true;
        this.group.add(m);
        this.buildingMeshes.push(m);
      }
      if (c.roof.p.length) {
        const m = new THREE.Mesh(c.roof.geometry(), roofMat);
        m.castShadow = true; m.receiveShadow = true;
        this.group.add(m);
        this.buildingMeshes.push(m);
      }
    }
    await tick();

    // ---------- trees ----------
    progress(0.75, 'Growing trees');
    this.buildTrees();
    await tick();
    progress(0.82, 'Lighting streets');
    this.street = new StreetLife(this, this.mobile);
    await tick();

    // ---------- POIs, stops ----------
    progress(0.86, 'Mapping shops, food and stops');
    this.buildPOIs();
    this.buildStops();
    this.buildTrams();
    this.buildLabels();
    this.buildSigns();
    buildSports(this.group, d.sports);
    const tower = buildClockTower(this.group, d.buildings);
    this.tower = tower;
    if (tower) {
      const oi = d.buildings.findIndex((b) => b.n === 'Old Arts Building');
      const h = tower.r;
      const c = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([a, b]) => [tower.x + a, tower.z + b]);
      for (let k = 0; k < 4; k++) this.addSeg(c[k][0], c[k][1], c[(k + 1) % 4][0], c[(k + 1) % 4][1], oi);
    }
    this.ready = true;
    progress(1, 'Ready');
  }

  buildTrees() {
    const d = this.data;
    const pts = d.trees.slice();
    // Scatter extra trees across large lawns and parks
    const r = rng(99);
    let budget = this.mobile ? 2500 : 6000;
    for (const a of this.greens) {
      const area = ringArea(a.p);
      if (area < 1200) continue;
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      let want = Math.min(400, Math.floor(area / 520));
      for (let t = 0; t < want * 3 && want > 0 && budget > 0; t++) {
        const x = minx + r() * (maxx - minx), z = minz + r() * (maxz - minz);
        if (!pointInRing(x, z, a.p)) continue;
        if ((a.o || []).some((h) => pointInRing(x, z, h))) continue;
        if (this.hitsBuilding(x, z, 3)) continue;
        pts.push(x, z); want--; budget--;
      }
    }
    // ---- tidy: no trees on roads or inside walls ----
    const roadIdx = this.roadIndex();
    const kept = [];
    let moved = 0, dropped = 0;
    for (let i = 0; i < pts.length; i += 2) {
      let x = pts[i], z = pts[i + 1];
      const hit = roadIdx.nearest(x, z);
      if (hit && hit.d < hit.w / 2 + 0.8) {
        // a street tree mapped on the carriageway: move it to the kerb on its side of the road
        const off = hit.w / 2 + 1.3;
        x = hit.px + hit.nx * off; z = hit.pz + hit.nz * off;
        const again = roadIdx.nearest(x, z);
        if (again && again.d < again.w / 2 + 0.8) { dropped++; continue; }
        moved++;
      }
      if (this.insideBuilding(x, z) || this.hitsBuilding(x, z, 1.6)) { dropped++; continue; }
      kept.push(x, z);
    }
    this.treeStats = { moved, dropped };
    const n = kept.length / 2;

    // ---- four kinds of tree, mixed by a seeded random so the layout is stable ----
    // elm (broad, two-lobed crown), round (plane / gum), poplar (tall and narrow), conifer
    const mk = () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true });
    const leafMat = mk();
    const KINDS = [
      { w: 0.42, trunk: [0.18, 0.3, 3.2], crowns: [[2.6, 0, 5.0, 0, 1, 0.8], [2.0, 1.2, 5.9, 0.5, 1, 0.8], [1.8, -1.1, 5.6, -0.6, 1, 0.8]] },
      { w: 0.3, trunk: [0.15, 0.24, 2.8], crowns: [[2.3, 0, 4.4, 0, 1, 1], [1.6, 0.8, 5.4, 0.3, 1, 1]] },
      { w: 0.14, trunk: [0.12, 0.2, 2.4], crowns: [[1.3, 0, 5.2, 0, 3.0, 1]] },
      { w: 0.14, cone: true, trunk: [0.12, 0.2, 1.6], crowns: [[2.2, 0, 3.6, 0, 2.6], [1.7, 0, 5.4, 0, 2.2], [1.1, 0, 7.0, 0, 1.8]] },
    ];
    const pick = (v) => { let a = 0; for (let k = 0; k < KINDS.length; k++) { a += KINDS[k].w; if (v < a) return k; } return 0; };
    const rr = rng(5);
    const per = KINDS.map(() => []);
    for (let i = 0; i < n; i++) {
      const x = kept[i * 2], z = kept[i * 2 + 1];
      const kind = pick(rr());
      // sizes vary a lot: young street trees to big old elms
      const sc = 0.55 + rr() * rr() * 1.1 + rr() * 0.25;
      const tall = 0.85 + rr() * 0.4;
      per[kind].push([x, z, sc, tall, rr() * 6.28, rr()]);
      this.treeCircles.push([x, z, 0.32 * sc]);
      const k = this.cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(-1 - (this.treeCircles.length - 1));
    }
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 1 });
    const greens = ['#4f9a3c', '#5ea844', '#3f8a3a', '#6fae4a', '#7bb04f', '#4c8f45', '#8bb85a', '#5d8f3e'];
    const darkGreens = ['#2f6b3a', '#3a7344', '#2c5f35', '#356b3f'];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const c = new THREE.Color();
    const meshes = [];
    KINDS.forEach((K, ki) => {
      const list = per[ki];
      if (!list.length) return;
      const [r0, r1, th] = K.trunk;
      const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(r0, r1, th, 6).translate(0, th / 2, 0), trunkMat, list.length);
      const cms = K.crowns.map(([r, ox, oy, oz, sy = 1, sxz = 1]) => {
        const g = K.cone ? new THREE.ConeGeometry(r, sy, 7) : new THREE.IcosahedronGeometry(r, 1);
        if (!K.cone) g.scale(sxz, sy, sxz);
        g.translate(ox, oy, oz);
        return new THREE.InstancedMesh(g, leafMat, list.length);
      });
      list.forEach(([x, z, sc, tall, rot, tone], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        sv.set(sc, sc * tall, sc);
        pv.set(x, 0, z);
        m.compose(pv, q, sv);
        tm.setMatrixAt(i, m);
        const pal = K.cone ? darkGreens : greens;
        c.set(pal[(tone * pal.length) | 0]);
        cms.forEach((cm, j) => { cm.setMatrixAt(i, m); cm.setColorAt(i, j ? c.clone().offsetHSL(0, 0, 0.035 * j) : c); });
      });
      meshes.push(tm, ...cms);
    });
    for (const im of meshes) {
      im.castShadow = true; im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.group.add(im);
    }
    this.treeCount = n;
  }

  // Spatial index of the carriageways (not footpaths): nearest(x, z) gives the closest
  // point on a road centreline, its width, and the unit normal pointing towards (x, z)
  roadIndex() {
    if (this._roadIdx) return this._roadIdx;
    const CARS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'living_street', 'service']);
    const grid = new Map(), C = 24;
    const segs = [];
    for (const r of this.data.roads) {
      if (!CARS.has(r.c)) continue;
      const w = r.w || 6;
      for (let i = 2; i < r.p.length; i += 2) {
        const sgi = segs.push([r.p[i - 2], r.p[i - 1], r.p[i], r.p[i + 1], w]) - 1;
        const x0 = Math.min(r.p[i - 2], r.p[i]) - w, x1 = Math.max(r.p[i - 2], r.p[i]) + w;
        const z0 = Math.min(r.p[i - 1], r.p[i + 1]) - w, z1 = Math.max(r.p[i - 1], r.p[i + 1]) + w;
        for (let gx = Math.floor(x0 / C); gx <= Math.floor(x1 / C); gx++) for (let gz = Math.floor(z0 / C); gz <= Math.floor(z1 / C); gz++) {
          const k = gx + ',' + gz; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(sgi);
        }
      }
    }
    const nearest = (x, z) => {
      let best = null;
      for (const i of grid.get(Math.floor(x / C) + ',' + Math.floor(z / C)) || []) {
        const [ax, az, bx, bz, w] = segs[i];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
        // compare by how far inside the road edge the point is
        if (!best || d - w / 2 < best.d - best.w / 2) {
          let nx = x - px, nz = z - pz;
          if (d < 0.05) { const l = Math.sqrt(l2); nx = dz / l; nz = -dx / l; } else { nx /= d; nz /= d; }
          best = { d, w, px, pz, nx, nz };
        }
      }
      return best;
    };
    return (this._roadIdx = { nearest });
  }

  // Where to stand a place's marker: out on the footpath in front of the building, never
  // inside or against a wall (shops are mapped at a point inside their building)
  markerSpot(p) {
    if (p._m) return p._m;
    let x = p.x, z = p.z;
    if (this.insideBuilding(x, z)) {
      const w = this.nearestWall(x, z, 40);
      if (w) { x = w.x - w.nx * 2.4; z = w.z - w.nz * 2.4; }
    } else {
      const w = this.nearestWall(x, z, 2.4);
      if (w) { x = w.x + w.nx * 2.4; z = w.z + w.nz * 2.4; }
    }
    if (this.insideBuilding(x, z)) { x = p.x; z = p.z; }
    return (p._m = { x, z });
  }

  buildPOIs() {
    const mats = {};
    for (const p of this.data.pois) {
      const m = (mats[p.c] ||= new THREE.SpriteMaterial({ map: poiIconTexture(p.c), depthWrite: false }));
      const s = new THREE.Sprite(m);
      const at = this.markerSpot(p);
      s.position.set(at.x, 3.6, at.z);
      s.scale.set(1.7, 1.7, 1);
      s.userData = { poi: p, baseY: 3.6 + Math.random() * 0.3, ph: Math.random() * 6 };
      s.renderOrder = 10;
      this.group.add(s);
      this.poiSprites.push(s);
    }
    // thin poles under icons
    const poleG = new THREE.CylinderGeometry(0.035, 0.035, 2.8, 5).translate(0, 1.4, 0);
    const poles = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 }), this.data.pois.length);
    const mm = new THREE.Matrix4();
    this.data.pois.forEach((p, i) => { const at = this.markerSpot(p); mm.makeTranslation(at.x, 0, at.z); poles.setMatrixAt(i, mm); });
    poles.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    this.group.add(poles);
  }

  buildStops() {
    // tram stop poles with signs; station signs
    const signTex = (t, label) => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const x = c.getContext('2d');
      x.fillStyle = t === 'train' ? '#0b4ea2' : '#1f8a4c';
      x.beginPath(); x.roundRect(0, 0, 256, 256, 28); x.fill();
      drawGlyph(x, t, 128, 96, 62);
      x.fillStyle = '#fff';
      x.font = '800 44px Archivo, Arial, sans-serif'; x.textAlign = 'center';
      x.fillText(label, 128, 222, 236);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      return tx;
    };
    const poleM = new THREE.MeshStandardMaterial({ color: '#2f3640', metalness: 0.6, roughness: 0.4 });
    const poleG = new THREE.CylinderGeometry(0.06, 0.06, 3.4, 8).translate(0, 1.7, 0);
    const shelterG = new THREE.BoxGeometry(3.2, 0.12, 1.4);
    const glassM = new THREE.MeshStandardMaterial({ color: '#bfe3f2', transparent: true, opacity: 0.35, roughness: 0.05 });
    const roofM = new THREE.MeshStandardMaterial({ color: '#1f8a4c', roughness: 0.5 });
    for (const s of this.data.spawns) {
      if (s.t !== 'tram' && s.t !== 'train') continue;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(poleG, poleM); pole.castShadow = true;
      g.add(pole);
      const m = s.n.match(/Stop (\d+[A-Z]?)/);
      const label = s.t === 'train' ? 'Station' : 'Stop ' + (m ? m[1] : '');
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: signTex(s.t, label), side: THREE.DoubleSide, roughness: 0.5 }));
      sign.position.set(0, 3.0, 0.07);
      g.add(sign);
      if (s.t === 'tram') {
        const plat = this.tramPlatform(s);
        if (plat) {
          // flag pole stands at the front of the platform
          g.position.set(plat.flag[0], 0.28, plat.flag[1]);
          g.rotation.y = plat.ry;
          this.group.add(g);
          continue;
        }
      }
      g.position.set(s.tx, 0, s.tz);
      g.rotation.y = (s.yaw || 0) + Math.PI / 2;
      this.group.add(g);
    }
  }

  // Level-access tram platform like the Swanston Street "superstops": raised slab beside the
  // track with a yellow tactile edge, railings on the road side, a shelter with a bench and a
  // passenger information screen, and ramps at both ends. Merged into one mesh per stop.
  tramPlatform(s) {
    let best = null;
    for (const r of this.data.rails) {
      if (r.c !== 'tram') continue;
      const p = r.p;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((s.tx - ax) * dx + (s.tz - az) * dz) / l2));
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(s.tx - px, s.tz - pz);
        if (!best || d < best.d) { const l = Math.sqrt(l2); best = { d, px, pz, tx: dx / l, tz: dz / l }; }
      }
    }
    if (!best || best.d > 14) return null;
    const ry = Math.atan2(best.tx, best.tz);
    // local +x is (tz, -tx); flip so +x points away from the track, towards the stop
    const side = (s.tx - best.px) * best.tz - (s.tz - best.pz) * best.tx >= 0 ? 1 : -1;
    const cx = best.px + best.tz * side * 2.75, cz = best.pz - best.tx * side * 2.75;
    const M = (x, y, z) => TM(cx + best.tz * side * x + best.tx * z, y, cz - best.tx * side * x + best.tz * z, ry);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const L = 26, parts = [], glass = [];
    parts.push([box(2.8, 0.28, L), M(0, 0.14, 0), '#c9c4ba']);
    parts.push([box(0.5, 0.02, L), M(-1.12, 0.29, 0), '#f2c230']);
    parts.push([box(0.06, 0.02, L), M(-1.39, 0.29, 0), '#f4f1e8']);
    for (const e of [-1, 1]) parts.push([box(2.8, 0.14, 3), M(0, 0.07, e * (L / 2 + 1.5)), '#bdb8ad']);
    for (let z = -L / 2 + 0.5; z <= L / 2 - 0.4; z += 2.5) parts.push([box(0.06, 1.0, 0.06), M(1.3, 0.78, z), '#8f99a3']);
    parts.push([box(0.07, 0.07, L - 0.8), M(1.3, 1.28, 0), '#8f99a3']);
    parts.push([box(0.05, 0.05, L - 0.8), M(1.3, 0.8, 0), '#8f99a3']);
    // shelter
    parts.push([box(2.0, 0.12, 7), M(0.35, 2.95, 0), '#2d3439']);
    parts.push([box(2.02, 0.24, 7.02), M(0.35, 2.83, 0), '#1f8a4c']);
    for (const z of [-3.3, 3.3]) parts.push([box(0.1, 2.6, 0.1), M(1.15, 1.58, z), '#2d3439']);
    parts.push([box(0.45, 0.06, 2.6), M(0.85, 0.75, -0.6), '#7a5a3c']);
    parts.push([box(0.06, 0.45, 2.6), M(1.05, 0.95, -0.6), '#7a5a3c']);
    for (const z of [-1.6, 0.4]) parts.push([box(0.4, 0.45, 0.06), M(0.85, 0.5, z), '#3a3f45']);
    parts.push([box(0.08, 0.38, 1.2), M(-0.1, 2.45, 1.8), '#111418']);
    parts.push([box(0.09, 0.26, 1.05), M(-0.1, 2.45, 1.8), '#f59e0b']);
    parts.push([box(0.04, 0.3, 0.04), M(-0.1, 2.69, 1.5), '#2d3439']);
    parts.push([box(0.04, 0.3, 0.04), M(-0.1, 2.69, 2.1), '#2d3439']);
    parts.push([box(0.18, 1.9, 1.3), M(1.1, 1.25, 3.9), '#e9eef3']);
    glass.push([box(0.04, 2.2, 6.5), M(1.2, 1.4, 0)]);
    glass.push([box(1.7, 2.2, 0.04), M(0.4, 1.4, -3.3)]);
    const mesh = new THREE.Mesh(merge(parts), this.tramStopMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
    const gl = new THREE.Mesh(merge(glass), this.tramGlassMat ||= new THREE.MeshStandardMaterial({ color: '#bfe3f2', transparent: true, opacity: 0.35, roughness: 0.05 }));
    this.group.add(gl);
    const f = M(0.9, 0, L / 2 - 2).elements;
    return { flag: [f[12], f[14]], ry: ry + Math.PI / 2 };
  }

  buildTrams() {
    if (!this.tramLines.length) return;
    const lines = this.tramLines.sort((a, b) => b.len - a.len).slice(0, this.mobile ? 4 : 8);
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#f5f7f6'; x.fillRect(0, 0, 512, 128);
      x.fillStyle = '#57b947'; x.fillRect(0, 92, 512, 14);
      x.fillStyle = '#1d6b3a'; x.fillRect(0, 106, 512, 22);
      for (let i = 0; i < 8; i++) {
        x.fillStyle = '#2c3e50';
        x.beginPath(); x.roundRect(14 + i * 62, 18, 50, 54, 6); x.fill();
        x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(18 + i * 62, 22, 12, 46);
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const sideM = new THREE.MeshStandardMaterial({ map: mk(), roughness: 0.4, metalness: 0.1 });
    const plainM = new THREE.MeshStandardMaterial({ color: '#f5f7f6', roughness: 0.4 });
    const darkM = new THREE.MeshStandardMaterial({ color: '#1f2933', roughness: 0.6 });
    for (const L of lines) {
      const tram = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const car = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 7.6), [sideM, sideM, plainM, darkM, plainM, plainM]);
        car.position.set(0, 1.75, (k - 1) * 7.9);
        car.castShadow = true;
        tram.add(car);
        const pant = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 1.6), darkM);
        pant.position.set(0, 3.5, (k - 1) * 7.9); pant.rotation.x = 0.5;
        if (k === 1) tram.add(pant);
      }
      this.group.add(tram);
      this.trams.push({ mesh: tram, line: L, s: Math.random() * L.len, dir: Math.random() < 0.5 ? 1 : -1, wait: 0 });
    }
  }

  // Name plaques on the facade each start point faces, with a couple of noticeboard posters
  buildSigns() {
    const d = this.data;
    const geo = new THREE.PlaneGeometry(1, 1);
    const posterMats = [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshStandardMaterial({ map: posterTexture(i), roughness: 0.8 }));
    const board = new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.7 });
    let pi = 0;
    const doors = [];
    for (const sp of d.spawns) {
      if (sp.t !== 'building' && sp.t !== 'residence') continue;
      // find the wall point nearest the spawn on the target building
      const nb = this.nearestBuilding ? this.nearestBuilding(sp.x, sp.z, 25) : null;
      if (!nb || !nb.b || nb.b.cp) continue;
      const r = nb.b.p;
      let best = null;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length;
        const ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        if (l2 < 9) continue;
        const t = Math.max(0.15, Math.min(0.85, ((sp.x - ax) * dx + (sp.z - az) * dz) / l2));
        const px = ax + dx * t, pz = az + dz * t, dd = Math.hypot(sp.x - px, sp.z - pz);
        if (!best || dd < best.dd) best = { px, pz, dx, dz, l: Math.sqrt(l2), dd };
      }
      if (!best || best.dd > 30) continue;
      let nx = best.dz / best.l, nz = -best.dx / best.l;
      if (nx * (sp.x - best.px) + nz * (sp.z - best.pz) < 0) { nx = -nx; nz = -nz; }
      const yaw = Math.atan2(nx, nz);
      const name = cleanName(sp.n);
      // main entrance on the side facing the footpath the start point is on
      if (best.l > 3.2 && nb.b.h > 3.4) doors.push(TM(best.px, 0, best.pz, yaw));
      const h = Math.min(nb.b.h - 0.6, 3.75);
      const sign = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: signTexture(name, sp.d || ''), roughness: 0.6 }));
      sign.scale.set(2.8, 0.62, 1);
      sign.position.set(best.px + nx * 0.06, Math.max(3.35, h), best.pz + nz * 0.06);
      sign.rotation.y = yaw;
      this.group.add(sign);
      if (sp.t === 'building' && best.l > 7) {
        // noticeboard with two posters beside the sign
        const ux = best.dx / best.l, uz = best.dz / best.l;
        const cx = best.px + ux * 2.4 + nx * 0.05, cz = best.pz + uz * 2.4 + nz * 0.05;
        const bd = new THREE.Mesh(geo, board);
        bd.scale.set(1.9, 1.3, 1); bd.position.set(cx, 1.55, cz); bd.rotation.y = yaw;
        this.group.add(bd);
        for (const o of [-0.45, 0.45]) {
          const ps = new THREE.Mesh(geo, posterMats[pi++ % posterMats.length]);
          ps.scale.set(0.78, 1.1, 1);
          ps.position.set(cx + ux * o + nx * 0.02, 1.55, cz + uz * o + nz * 0.02);
          ps.rotation.y = yaw;
          this.group.add(ps);
        }
      }
    }
    if (doors.length) {
      // glass double doors in a dark frame, a canopy, a step and a doormat (local +z faces out)
      const g = merge([
        [new THREE.BoxGeometry(2.5, 2.75, 0.14), TM(0, 1.375, 0.02), '#1f2933'],
        [new THREE.BoxGeometry(1.0, 2.35, 0.05), TM(-0.53, 1.25, 0.1), '#7fa6c4'],
        [new THREE.BoxGeometry(1.0, 2.35, 0.05), TM(0.53, 1.25, 0.1), '#7fa6c4'],
        [new THREE.BoxGeometry(0.04, 0.5, 0.05), TM(-0.12, 1.15, 0.16), '#d7dde3'],
        [new THREE.BoxGeometry(0.04, 0.5, 0.05), TM(0.12, 1.15, 0.16), '#d7dde3'],
        [new THREE.BoxGeometry(3.2, 0.16, 1.5), TM(0, 2.95, 0.75), '#e6e2da'],
        [new THREE.BoxGeometry(3.0, 0.12, 1.2), TM(0, 0.06, 0.62), '#bdb8ae'],
        [new THREE.BoxGeometry(1.6, 0.02, 0.8), TM(0, 0.13, 0.62), '#3b3f45'],
      ]);
      const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 }), doors.length);
      doors.forEach((mx, i) => mesh.setMatrixAt(i, mx));
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
      this.doorCount = doors.length;
    }
  }

  buildLabels() {
    for (let i = 0; i < (this.mobile ? 6 : 10); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
      s.visible = false;
      s.renderOrder = 11;
      this.group.add(s);
      this.labelPool.push(s);
    }
    this.poiLabels = [];
    for (let i = 0; i < (this.mobile ? 5 : 8); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
      s.visible = false;
      s.renderOrder = 12;
      this.group.add(s);
      this.poiLabels.push(s);
    }
  }

  pointOnLine(L, s) {
    const p = L.p;
    let acc = 0;
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1];
      const l = Math.hypot(dx, dz);
      if (acc + l >= s) {
        const t = (s - acc) / (l || 1);
        return [p[i - 2] + dx * t, p[i - 1] + dz * t, Math.atan2(dx, dz)];
      }
      acc += l;
    }
    const n = p.length;
    return [p[n - 2], p[n - 1], 0];
  }

  // -------- spatial queries --------
  // true when (x, z) is inside a building footprint (canopies and courtyards excluded)
  insideBuilding(x, z) {
    if (!this.bGrid) {
      this.bGrid = new Map();
      this.data.buildings.forEach((b, i) => {
        if (b.cp) return;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let k = 0; k < b.p.length; k += 2) { x0 = Math.min(x0, b.p[k]); x1 = Math.max(x1, b.p[k]); z0 = Math.min(z0, b.p[k + 1]); z1 = Math.max(z1, b.p[k + 1]); }
        for (let gx = Math.floor(x0 / 32); gx <= Math.floor(x1 / 32); gx++) for (let gz = Math.floor(z0 / 32); gz <= Math.floor(z1 / 32); gz++) {
          const k = gx + ',' + gz; let a = this.bGrid.get(k); if (!a) this.bGrid.set(k, (a = [])); a.push(i);
        }
      });
    }
    for (const i of this.bGrid.get(Math.floor(x / 32) + ',' + Math.floor(z / 32)) || []) {
      const b = this.data.buildings[i];
      if (pointInRing(x, z, b.p) && !(b.o || []).some((h) => pointInRing(x, z, h))) return true;
    }
    return false;
  }

  forCells(x, z, r, fn) {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const a = this.grid.get(this.cellKey(cx, cz));
      if (a) fn(a);
    }
  }

  hitsBuilding(x, z, r) {
    let hit = false;
    this.forCells(x, z, r, (a) => {
      for (const i of a) {
        if (i < 0) continue;
        const [ax, az, bx, bz] = this.segs[i];
        if (segDist(x, z, ax, az, bx, bz) < r) { hit = true; return; }
      }
    });
    return hit;
  }

  collide(p, r) {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      this.forCells(p.x, p.z, r + 0.5, (a) => {
        for (const i of a) {
          let qx, qz, rr = r;
          if (i < 0) {
            const t = this.treeCircles[-1 - i];
            qx = t[0]; qz = t[1]; rr = r + t[2];
          } else {
            const [ax, az, bx, bz] = this.segs[i];
            const dx = bx - ax, dz = bz - az;
            const l2 = dx * dx + dz * dz || 1;
            let t = ((p.x - ax) * dx + (p.z - az) * dz) / l2;
            t = Math.max(0, Math.min(1, t));
            qx = ax + dx * t; qz = az + dz * t;
          }
          const ex = p.x - qx, ez = p.z - qz;
          const dist = Math.hypot(ex, ez);
          if (dist < rr && dist > 1e-6) {
            const push = (rr - dist) / dist;
            p.x += ex * push; p.z += ez * push;
            moved = true;
          }
        }
      });
      if (!moved) break;
    }
  }

  // Fraction t (0..1) along player->camera where a building wall blocks the view
  occlude(px, pz, cx, cz) {
    let best = 1;
    const len = Math.hypot(cx - px, cz - pz);
    const steps = Math.ceil(len / CELL) + 1;
    const seen = new Set();
    for (let k = 0; k <= steps; k++) {
      const x = px + ((cx - px) * k) / steps, z = pz + ((cz - pz) * k) / steps;
      this.forCells(x, z, 1, (a) => {
        for (const i of a) {
          if (i < 0 || seen.has(i)) continue;
          seen.add(i);
          const [ax, az, bx, bz] = this.segs[i];
          const t = segIntersect(px, pz, cx, cz, ax, az, bx, bz);
          if (t !== null && t < best) best = t;
        }
      });
    }
    return best;
  }

  nearestBuilding(x, z, maxD = 30) {
    let best = -1, bd = maxD;
    this.forCells(x, z, maxD, (a) => {
      for (const i of a) {
        if (i < 0) continue;
        const [ax, az, bx, bz, b] = this.segs[i];
        const dd = segDist(x, z, ax, az, bx, bz);
        if (dd < bd && this.data.buildings[b].n) { bd = dd; best = b; }
      }
    });
    return best >= 0 ? { i: best, d: bd, b: this.data.buildings[best] } : null;
  }

  // Nearest building wall to (x, z) within maxD: the closest point on it, the outward normal
  // (towards x, z), the wall length and the building's height
  nearestWall(x, z, maxD = 4) {
    let best = null;
    this.forCells(x, z, maxD, (a) => {
      for (const i of a) {
        if (i < 0) continue;
        const [ax, az, bx, bz, b] = this.segs[i];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        if (l2 < 4) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
        if (d < maxD && (!best || d < best.d)) best = { d, x: px, z: pz, dx, dz, l: Math.sqrt(l2), b };
      }
    });
    if (!best) return null;
    let nx = best.dz / best.l, nz = -best.dx / best.l;
    if (nx * (x - best.x) + nz * (z - best.z) < 0) { nx = -nx; nz = -nz; }
    const bld = this.data.buildings[best.b];
    return { x: best.x, z: best.z, nx, nz, l: best.l, h: bld ? bld.h : 0 };
  }

  // -------- per-frame --------
  update(dt, player, camera) {
    this.t += dt;
    for (const m of this.waterMats) if (m.map) m.map.offset.set(this.t * 0.01, this.t * 0.006);
    // trams
    for (const tr of this.trams) {
      if (tr.wait > 0) { tr.wait -= dt; } else {
        tr.s += tr.dir * dt * 7.5;
        if (tr.s > tr.line.len - 12 || tr.s < 12) { tr.dir *= -1; tr.wait = 4 + Math.random() * 4; tr.s = Math.max(12, Math.min(tr.line.len - 12, tr.s)); }
        else if (Math.random() < dt * 0.02) tr.wait = 6;
      }
      const a = this.pointOnLine(tr.line, tr.s - 8);
      const b = this.pointOnLine(tr.line, tr.s + 8);
      tr.mesh.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
      tr.mesh.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    }
    // POI sprites bob, fade by distance
    const px = player.x, pz = player.z;
    for (const s of this.poiSprites) {
      const dx = s.position.x - px, dz = s.position.z - pz;
      const d2 = dx * dx + dz * dz;
      s.visible = d2 < 380 * 380 && (!this.poiFilter || this.poiFilter.has(s.userData.poi.c));
      if (s.visible) {
        s.position.y = s.userData.baseY + Math.sin(this.t * 2 + s.userData.ph) * 0.12;
        const k = Math.max(1, Math.sqrt(d2) / 45);
        s.scale.set(1.7 * k, 1.7 * k, 1);
      }
    }
    this.labelTimer -= dt;
    if (this.labelTimer <= 0) {
      this.labelTimer = 0.35;
      this.refreshLabels(px, pz);
    }
    for (const s of [...this.labelPool, ...this.poiLabels]) {
      if (!s.visible) continue;
      const dx = s.position.x - camera.position.x, dz = s.position.z - camera.position.z;
      const d = Math.hypot(dx, dz);
      const k = Math.max(1, d / 30) * s.userData.base;
      s.scale.set(k * s.userData.aspect, k, 1);
    }
  }

  // The "Welcome / Wominjeka" banner hung under the John Medley bridge, facing Grattan Street
  // (the south-most edge of the bridge footprint)
  addWelcomeBanner(b, y0) {
    const p = b.p, n = p.length / 2;
    let best = null;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, mz = (p[j * 2 + 1] + p[k * 2 + 1]) / 2;
      if (!best || mz > best.mz) best = { j, k, mz };
    }
    // widen to the neighbouring edge when the south face is split in two
    let a = best.j, c = best.k;
    const zA = p[((a + n - 1) % n) * 2 + 1], zC = p[((c + 1) % n) * 2 + 1];
    if (zA > zC && zA > best.mz - 4) a = (a + n - 1) % n; else if (zC > best.mz - 4) c = (c + 1) % n;
    const ax = p[a * 2], az = p[a * 2 + 1], cx2 = p[c * 2], cz2 = p[c * 2 + 1];
    const len = Math.hypot(cx2 - ax, cz2 - az), mx = (ax + cx2) / 2, mz = (az + cz2) / 2;
    let nx = -(cz2 - az) / len, nz = (cx2 - ax) / len;
    if (nz < 0) { nx = -nx; nz = -nz; } // face south, towards the street
    const W = Math.min(len - 1, 17), H = 1.7;
    const mat = new THREE.MeshStandardMaterial({ map: welcomeTexture(), roughness: 0.7, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
    m.position.set(mx + nx * 0.25, y0 + 0.3 + H / 2, mz + nz * 0.25);
    m.rotation.y = Math.atan2(nx, nz);
    this.group.add(m);
  }

  refreshLabels(px, pz) {
    if (!this.showLabels) { for (const s of [...this.labelPool, ...this.poiLabels]) s.visible = false; return; }
    const b = this.data.buildings;
    const near = [];
    for (const i of this.named) {
      const bi = this.bInfo[i];
      const d = Math.hypot(bi.cx - px, bi.cz - pz);
      if (d < 160) near.push([d - (b[i].k === 'uni' ? 40 : 0), i, d]);
    }
    near.sort((a, c) => a[0] - c[0]);
    const seenNames = new Set();
    let k = 0;
    for (const [, i, d] of near) {
      if (k >= this.labelPool.length) break;
      if (d < 22) continue; // the HUD card already names the building you're beside
      const name = b[i].n;
      if (seenNames.has(name)) continue;
      seenNames.add(name);
      const s = this.labelPool[k++];
      const tex = labelTexture(cleanName(name), null, b[i].k === 'uni' ? '#0b3b8c' : '#64748b');
      if (s.material.map !== tex) { s.material.map = tex; s.material.needsUpdate = true; }
      const bi = this.bInfo[i];
      s.position.set(bi.cx, Math.min(bi.h, 45) + 3.2, bi.cz);
      s.userData.aspect = tex.userData.w / tex.userData.h;
      s.userData.base = 1.8;
      s.visible = true;
    }
    for (; k < this.labelPool.length; k++) this.labelPool[k].visible = false;
    // POI name labels
    const pn = [];
    for (const s of this.poiSprites) {
      if (!s.visible) continue;
      const d = Math.hypot(s.position.x - px, s.position.z - pz);
      if (d < 45) pn.push([d, s]);
    }
    pn.sort((a, c) => a[0] - c[0]);
    let j = 0;
    for (const [, s] of pn) {
      if (j >= this.poiLabels.length) break;
      const p = s.userData.poi;
      const L = this.poiLabels[j++];
      const tex = labelTexture(p.n, null, '#334155');
      if (L.material.map !== tex) { L.material.map = tex; L.material.needsUpdate = true; }
      L.position.set(s.position.x, 5.4, s.position.z);
      L.userData.aspect = tex.userData.w / tex.userData.h;
      L.userData.base = 0.9;
      L.visible = true;
    }
    for (; j < this.poiLabels.length; j++) this.poiLabels[j].visible = false;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}

export function cleanName(n) {
  return n.replace(/\s*\((?:Building |Buildng )?\d{3}[A-Z]?(?: & \d{3}[A-Z]?)?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((x - ax) * dx + (z - az) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

function segIntersect(px, pz, qx, qz, ax, az, bx, bz) {
  const rx = qx - px, rz = qz - pz, sx = bx - ax, sz = bz - az;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((ax - px) * sz - (az - pz) * sx) / den;
  const u = ((ax - px) * rz - (az - pz) * rx) / den;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return t;
  return null;
}
