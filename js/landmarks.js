// Iconic landmarks and sports grounds: the Old Arts clock tower, running track lanes,
// oval boundary lines, mowing stripes and cricket pitches, and field markings.
import * as THREE from 'three';

const Y = 0.075;

function ringShape(flat) {
  const s = new THREE.Shape();
  for (let i = 0; i < flat.length; i += 2) (i ? s.lineTo(flat[i], flat[i + 1]) : s.moveTo(flat[i], flat[i + 1]));
  return s;
}
function flatToPath(flat) {
  const p = new THREE.Path();
  for (let i = 0; i < flat.length; i += 2) (i ? p.lineTo(flat[i], flat[i + 1]) : p.moveTo(flat[i], flat[i + 1]));
  return p;
}
// ShapeGeometry is built in x/y; lay it flat on x/z at height y
function flatShape(shape, y) {
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}
// thin line ribbon along a flat [x,z...] polyline
function lineGeo(flat, w, y, closed) {
  const pos = [];
  const n = flat.length / 2;
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % n;
    const ax = flat[i * 2], az = flat[i * 2 + 1], bx = flat[j * 2], bz = flat[j * 2 + 1];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / l * w / 2, nz = (bx - ax) / l * w / 2;
    pos.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz, ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function rectPts(ax, inset = 0) {
  const [cx, cz, a, L, W] = ax;
  const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const hl = L / 2 - inset, hw = W / 2 - inset;
  return [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].flatMap(([s, t]) => [cx + ux * s + vx * t, cz + uz * s + vz * t]);
}
function circlePts(cx, cz, r, n = 32) {
  const o = [];
  for (let i = 0; i < n; i++) o.push(cx + Math.cos((i / n) * Math.PI * 2) * r, cz + Math.sin((i / n) * Math.PI * 2) * r);
  return o;
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 0, 32, 8);
  g.fillStyle = 'rgba(0,40,0,0.08)'; g.fillRect(32, 0, 32, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function clockTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d6c49b'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#c9a54a'; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill();
  g.fillStyle = '#fbfaf5'; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.fill();
  g.fillStyle = '#1f2937';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.save(); g.translate(128 + Math.sin(a) * 86, 128 - Math.cos(a) * 86); g.rotate(a);
    g.fillRect(-3, -10, 6, i % 3 ? 14 : 22); g.restore();
  }
  // hands at ten past ten
  g.lineCap = 'round'; g.strokeStyle = '#111827';
  g.lineWidth = 9; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(-1.05) * 55, 128 - Math.cos(-1.05) * 55); g.stroke();
  g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(1.05) * 80, 128 - Math.cos(1.05) * 80); g.stroke();
  g.fillStyle = '#c9a54a'; g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildSports(group, sports) {
  const white = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const tartan = new THREE.MeshStandardMaterial({ color: '#b8503a', roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const infieldMat = new THREE.MeshStandardMaterial({ color: '#4f9a47', roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const stripes = new THREE.MeshBasicMaterial({ map: stripeTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pitchMat = new THREE.MeshStandardMaterial({ color: '#d8c48e', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const add = (g, m) => { const me = new THREE.Mesh(g, m); me.receiveShadow = true; group.add(me); return me; };
  for (const s of sports || []) {
    if (s.k === 'track') {
      const sh = ringShape(s.p);
      if (s.h) sh.holes.push(flatToPath(s.h));
      add(flatShape(sh, Y - 0.005), tartan);
      if (s.h) add(flatShape(ringShape(s.h), Y - 0.005), infieldMat);
      for (const ln of s.lanes) add(lineGeo(ln, 0.06, Y + 0.02, true), white);
      add(lineGeo(s.p, 0.08, Y + 0.02, true), white);
    } else if (s.k === 'oval') {
      // mowing stripes across the long axis
      const g = flatShape(ringShape(s.p), Y - 0.01);
      const [cx, cz, a] = s.ax, ux = Math.cos(a), uz = Math.sin(a);
      const pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) { uv[i * 2] = ((pos.getX(i) - cx) * ux + (pos.getZ(i) - cz) * uz) / 16; uv[i * 2 + 1] = 0; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      add(g, stripes);
      if (s.b) add(lineGeo(s.b, 0.18, Y + 0.02, true), white);
      // cricket pitch (20 m x 3 m) with creases, and a centre square
      const pitch = rectPts([cx, cz, a, 22, 3.1]);
      add(flatShape(ringShape(pitch), Y), pitchMat);
      for (const off of [-10.06, -8.84, 8.84, 10.06]) {
        const px = cx + ux * off, pz = cz + uz * off;
        add(lineGeo([px - uz * 1.8, pz + ux * 1.8, px + uz * 1.8, pz - ux * 1.8], 0.06, Y + 0.022, false), white);
      }
      for (const off of [-10.06, 10.06]) { // stumps
        for (const t of [-0.11, 0, 0.11]) {
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.71, 6), white);
          st.position.set(cx + ux * off - uz * t, 0.355, cz + uz * off + ux * t);
          group.add(st);
        }
      }
      add(lineGeo(circlePts(cx, cz, 27), 0.1, Y + 0.02, true), white);
    } else if (s.k === 'field') {
      const ax = s.ax;
      add(lineGeo(rectPts(ax, 2), 0.1, Y + 0.02, true), white);
      const [cx, cz, a, L, W] = ax, ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
      add(lineGeo([cx + vx * (W / 2 - 2), cz + vz * (W / 2 - 2), cx - vx * (W / 2 - 2), cz - vz * (W / 2 - 2)], 0.1, Y + 0.02, false), white);
      add(lineGeo(circlePts(cx, cz, Math.min(9.15, W / 6)), 0.1, Y + 0.02, true), white);
      // goals at each end
      for (const e of [-1, 1]) {
        const gx = cx + ux * e * (L / 2 - 2), gz = cz + uz * e * (L / 2 - 2);
        const gw = s.n.toLowerCase().includes('hockey') ? 3.66 : 7.3, gh = s.n.toLowerCase().includes('hockey') ? 2.14 : 2.44;
        const goal = new THREE.Group();
        for (const t of [-gw / 2, gw / 2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, gh, 0.1), white);
          post.position.set(0, gh / 2, t); goal.add(post);
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, gw + 0.1), white);
        bar.position.y = gh; goal.add(bar);
        goal.position.set(gx, 0, gz);
        goal.rotation.y = -a;
        goal.traverse((o) => { o.castShadow = true; });
        group.add(goal);
      }
    }
  }
}

// Old Arts clock tower: five stages, castellated, corner turrets, clock faces on all sides.
// Position from the Old Arts footprint: on its east side where it meets the Old Quadrangle.
export function buildClockTower(group, buildings) {
  const oa = buildings.find((b) => b.n === 'Old Arts Building');
  if (!oa) return null;
  const r = oa.p;
  // the east edge (max x) segment nearest the Old Quad south wing link
  let best = null;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const mx = (r[i] + r[j]) / 2, mz = (r[i + 1] + r[j + 1]) / 2, l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (l < 15) continue;
    const score = mx - Math.abs(mz + 62) * 0.05;
    if (!best || score > best.s) best = { s: score, mx, mz, ax: r[i], az: r[i + 1], bx: r[j], bz: r[j + 1], l };
  }
  const ux = (best.bx - best.ax) / best.l, uz = (best.bz - best.az) / best.l;
  // outward normal points east (+x)
  let nx = uz, nz = -ux;
  if (nx < 0) { nx = -nx; nz = -nz; }
  const t = Math.max(0, Math.min(best.l, ((-62) - best.az) / (uz || 1e-6)));
  const px = best.ax + ux * t - nx * 2.2, pz = best.az + uz * t - nz * 2.2;
  const yaw = Math.atan2(nx, nz);

  const stone = new THREE.MeshStandardMaterial({ color: '#d9c79f', roughness: 0.9 });
  const darkStone = new THREE.MeshStandardMaterial({ color: '#bfa97c', roughness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: '#2d3e52', roughness: 0.3, metalness: 0.2 });
  const roof = new THREE.MeshStandardMaterial({ color: '#6f7d84', roughness: 0.7 });
  const T = new THREE.Group();
  const box = (w, h, d, x, y, z, m = stone) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; T.add(b); return b; };
  const S = 6.2, H = 25;
  box(S, H, S, 0, H / 2, 0);
  // string courses between the five stages
  for (const y of [5, 10, 15, 20, H]) box(S + 0.35, 0.35, S + 0.35, 0, y, 0, darkStone);
  // corner buttresses
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.9, H - 2, 0.9, sx * (S / 2 - 0.1), (H - 2) / 2, sz * (S / 2 - 0.1), darkStone);
  // lancet windows on each face, stages 2-4
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, fx = Math.sin(a), fz = Math.cos(a);
    for (const y of [7.5, 12.5]) for (const o of [-0.9, 0.9]) {
      const w = box(0.7, 2.6, 0.12, 0, y, 0, glass);
      w.position.set(fx * (S / 2 + 0.03) + Math.cos(a) * o, y, fz * (S / 2 + 0.03) - Math.sin(a) * o);
      w.rotation.y = a;
    }
  }
  // clock faces
  const clockMat = new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.5 });
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const f = new THREE.Mesh(new THREE.CircleGeometry(1.7, 40), clockMat);
    f.position.set(Math.sin(a) * (S / 2 + 0.05), 17.6, Math.cos(a) * (S / 2 + 0.05));
    f.rotation.y = a;
    T.add(f);
  }
  // castellated parapet
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    for (let i = -2; i <= 2; i++) {
      const m = box(0.75, 1.1, 0.5, 0, H + 0.9, 0);
      m.position.set(Math.sin(a) * (S / 2) + Math.cos(a) * i * 1.3, H + 0.9, Math.cos(a) * (S / 2) - Math.sin(a) * i * 1.3);
      m.rotation.y = a;
    }
  }
  // octagonal corner turrets with little spires
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tu = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 4.2, 8), stone);
    tu.position.set(sx * S / 2, H + 1.6, sz * S / 2); tu.castShadow = true; T.add(tu);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.6, 8), roof);
    cap.position.set(sx * S / 2, H + 4.5, sz * S / 2); cap.castShadow = true; T.add(cap);
  }
  // flagpole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 6), new THREE.MeshStandardMaterial({ color: '#e5e7eb' }));
  pole.position.set(0, H + 2.5, 0); T.add(pole);
  T.position.set(px, 0, pz);
  T.rotation.y = yaw;
  group.add(T);
  return { x: px, z: pz, r: S * 0.75 };
}
