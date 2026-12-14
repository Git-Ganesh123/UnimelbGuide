// Stylised but human-proportioned people: a jointed rig (hips, knees, shoulders, elbows, neck)
// whose limb segments are merged, vertex-coloured meshes sharing one material.
import * as THREE from 'three';

export const SKIN = ['#f6d5bf', '#ecc0a0', '#dba67f', '#c58b62', '#a26a45', '#7d4d31', '#5a3522'];
export const HAIR = ['#16110e', '#2b1d14', '#4a3020', '#7a5232', '#b88a4f', '#d8b878', '#3a3a3a', '#8a3b22', '#c9c4bd'];
export const SHIRT = ['#2563eb', '#e11d48', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#f97316', '#111827', '#f3f4f6', '#be185d', '#065f46', '#9a3412', '#1e3a8a', '#64748b', '#facc15', '#a3a3a3'];
export const PANTS = ['#1f2937', '#334155', '#1e3a8a', '#374151', '#57534e', '#0f172a', '#78716c', '#1d4ed8', '#3f6212', '#c2b280'];
const SHOES = ['#f8fafc', '#111827', '#e5e7eb', '#7c2d12', '#1f2937', '#dc2626'];
const PACKS = ['#111827', '#1e3a8a', '#7f1d1d', '#065f46', '#57534e', '#a16207', '#4c1d95'];

const pick = (a) => a[(Math.random() * a.length) | 0];

export function randomLook() {
  const r = Math.random;
  return {
    skin: pick(SKIN), hair: pick(HAIR), shirt: pick(SHIRT), pants: pick(PANTS), shoes: pick(SHOES), packColor: pick(PACKS),
    hairStyle: pick(['short', 'short', 'long', 'long', 'bun', 'curly', 'buzz', 'ponytail']),
    sleeves: r() < 0.55 ? 'short' : 'long',
    legs: r() < 0.68 ? 'pants' : r() < 0.6 ? 'shorts' : 'skirt',
    pack: r() < 0.55, cap: r() < 0.1, glasses: r() < 0.22, beard: r() < 0.18,
    build: 0.92 + r() * 0.16, height: 0.94 + r() * 0.12,
  };
}

// ---------- geometry helpers ----------
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
const tmpC = new THREE.Color();

function lathe(profile, seg = 14) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
}
// tapered limb from y=0 down to y=-len with rounded (capsule) ends and a soft muscle bulge
function limbGeo(r0, r1, len, seg = 12, bulge = 0.08) {
  const p = [];
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; p.push([r0 * Math.sin(a), r0 * Math.cos(a)]); }
  const n = 8;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    p.push([(r0 + (r1 - r0) * t) * (1 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.6))), -len * t]);
  }
  for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 + (i / 4) * Math.PI / 2; p.push([r1 * Math.sin(a), -len + r1 * Math.cos(a)]); }
  return lathe(p, seg);
}

class Builder {
  constructor() { this.parts = []; }
  add(geo, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    tmpC.set(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  build() {
    let total = 0;
    for (const g of this.parts) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    for (const g of this.parts) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
}

const SPH = new THREE.SphereGeometry(1, 24, 18);
const SPH_LO = new THREE.SphereGeometry(1, 12, 9);
const HAIRCAP = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const RBOX = new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
{ // proper rounded box (corner radius 0.2 of the unit box)
  const p = RBOX.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(), r = 0.2, m = 0.5 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-m, Math.min(m, v.x)), Math.max(-m, Math.min(m, v.y)), Math.max(-m, Math.min(m, v.z)));
    v.sub(c).normalize().multiplyScalar(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  RBOX.computeVertexNormals();
}

function darker(hex, k) { return '#' + new THREE.Color(hex).multiplyScalar(k).getHexString(); }

// ---------- person ----------
// Friendly "mini" style: big rounded head, dot eyes and chunky brows, soft rounded limbs.
export function makePerson(look = randomLook(), shadows = true) {
  const L = look;
  if (L.beard === undefined) L.beard = Math.random() < 0.18;
  if (L.top === undefined) L.top = L.sleeves === 'long' ? 'long' : Math.random() < 0.3 ? 'tank' : 'tee';
  const W = L.build || 1;
  const skin = L.skin, shirt = L.shirt, pants = L.pants;
  const root = new THREE.Group();
  const hips = new THREE.Group();
  root.add(hips);
  const meshes = [];
  const mk = (bld, parent) => {
    const m = new THREE.Mesh(bld.build(), material);
    m.castShadow = shadows; m.receiveShadow = false;
    parent.add(m); meshes.push(m);
    return m;
  };
  const HIP_Y = 0.42;
  hips.position.y = HIP_Y;

  // hips / shorts / skirt
  const pel = new Builder();
  pel.add(lathe([[0.001, -0.13], [0.15, -0.125], [0.185, -0.06], [0.185, 0.04], [0.001, 0.05]], 24), pants, { scale: [W, 1, 0.8] });
  if (L.legs === 'skirt') pel.add(lathe([[0.18, 0.02], [0.22, -0.12], [0.25, -0.24], [0.001, -0.24]], 24), pants, { scale: [W, 1, 0.85] });
  mk(pel, hips);

  // torso
  const torso = new THREE.Group();
  torso.position.y = 0.03;
  hips.add(torso);
  const tb = new Builder();
  tb.add(lathe([[0.001, -0.02], [0.17, -0.01], [0.18, 0.12], [0.19, 0.28], [0.17, 0.37], [0.11, 0.42], [0.001, 0.43]], 24), shirt, { scale: [W, 1, 0.74] });
  if (L.pack) {
    tb.add(RBOX, L.packColor, { pos: [0, 0.2, -0.16], scale: [0.27 * W, 0.3, 0.13] });
    tb.add(RBOX, darker(L.packColor, 0.8), { pos: [0, 0.12, -0.23], scale: [0.18, 0.11, 0.05] });
  }
  mk(tb, torso);

  // head: big, softly squared
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.0);
  torso.add(head);
  const hb = new Builder();
  hb.add(SPH, skin, { pos: [0, 0.02, 0], scale: [0.25, 0.25, 0.235] });
  hb.add(SPH, skin, { pos: [0, -0.06, 0.012], scale: [0.235, 0.2, 0.22] }); // cheeks / jaw
  for (const sx of [-1, 1]) hb.add(SPH, skin, { pos: [sx * 0.245, -0.01, -0.01], scale: [0.045, 0.065, 0.04] }); // ears
  const hair = L.hair, brow = darker(hair === '#c9c4bd' ? '#8a8580' : hair, 0.85);
  for (const sx of [-1, 1]) {
    hb.add(RBOX, '#1b1512', { pos: [sx * 0.08, -0.005, 0.225], scale: [0.034, 0.05, 0.025] }); // eye
    hb.add(SPH_LO, '#ffffff', { pos: [sx * 0.08 + 0.007, 0.01, 0.237], scale: [0.007, 0.007, 0.004] }); // glint
    hb.add(RBOX, brow, { pos: [sx * 0.085, 0.075, 0.214], rot: [-0.2, 0, sx * -0.06], scale: [0.085, 0.024, 0.03] }); // brow
  }
  hb.add(SPH_LO, darker(skin, 0.93), { pos: [0, -0.05, 0.226], scale: [0.026, 0.02, 0.018] }); // nose
  if (!L.beard) hb.add(RBOX, darker(skin, 0.62), { pos: [0, -0.11, 0.21], rot: [-0.3, 0, 0], scale: [0.05, 0.012, 0.015] }); // mouth
  else {
    hb.add(RBOX, brow, { pos: [0, -0.155, 0.17], rot: [-0.35, 0, 0], scale: [0.16, 0.1, 0.09] }); // chin beard
    hb.add(RBOX, brow, { pos: [0, -0.095, 0.213], rot: [-0.25, 0, 0], scale: [0.12, 0.025, 0.03] }); // moustache
  }
  if (L.glasses) {
    for (const sx of [-1, 1]) {
      hb.add(RBOX, '#cfe3f2', { pos: [sx * 0.085, 0.0, 0.245], scale: [0.105, 0.07, 0.008] });
      hb.add(BOX, '#2f3640', { pos: [sx * 0.085, 0.037, 0.248], scale: [0.115, 0.014, 0.014] });
      hb.add(BOX, '#2f3640', { pos: [sx * 0.085, -0.037, 0.248], scale: [0.115, 0.01, 0.012] });
      hb.add(BOX, '#2f3640', { pos: [sx * 0.2, 0.03, 0.12], rot: [0, sx * 0.25, 0], scale: [0.012, 0.012, 0.24] });
    }
  }
  const style = L.hairStyle;
  if (style !== 'buzz' || Math.random() < 0.8) {
    const cap = style === 'buzz' ? [0.258, 0.262, 0.245] : [0.27, 0.275, 0.258];
    hb.add(HAIRCAP, hair, { pos: [0, 0.03, -0.012], rot: [-0.32, 0, 0], scale: cap });
    hb.add(SPH, hair, { pos: [0.03, 0.16, 0.13], rot: [0.55, 0, -0.15], scale: [0.2, 0.06, 0.1] }); // fringe
    for (const sx of [-1, 1]) hb.add(SPH, hair, { pos: [sx * 0.215, 0.06, -0.03], scale: [0.05, 0.11, 0.17] }); // sides
  }
  if (style === 'long') {
    hb.add(RBOX, hair, { pos: [0, -0.07, -0.11], scale: [0.52, 0.42, 0.24] });
  } else if (style === 'bun') {
    hb.add(SPH, hair, { pos: [0, 0.22, -0.15], scale: [0.1, 0.1, 0.1] });
  } else if (style === 'ponytail') {
    hb.add(SPH, hair, { pos: [0, 0.1, -0.25], scale: [0.07, 0.07, 0.07] });
    hb.add(limbGeo(0.065, 0.035, 0.2, 12), hair, { pos: [0, 0.07, -0.28], rot: [0.3, 0, 0] });
  } else if (style === 'curly') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      hb.add(SPH_LO, hair, { pos: [Math.cos(a) * 0.2, 0.15 + Math.sin(i * 1.9) * 0.03, Math.sin(a) * 0.19 - 0.03], scale: [0.09, 0.09, 0.09] });
    }
  }
  if (L.cap) {
    hb.add(SPH, L.packColor, { pos: [0, 0.07, -0.01], scale: [0.275, 0.21, 0.265] });
    hb.add(lathe([[0.001, 0], [0.2, 0], [0.2, 0.015], [0.001, 0.02]], 20), darker(L.packColor, 0.85), { pos: [0, 0.1, 0.2], rot: [0.12, 0, 0], scale: [0.9, 1, 0.75] });
  }
  mk(hb, head);

  // arms: one soft rounded piece each, short sleeve on top
  const arm = (sx) => {
    const sh = new THREE.Group();
    sh.position.set(sx * 0.2 * W, 0.34, 0);
    torso.add(sh);
    const ab = new Builder();
    const longS = L.top === 'long';
    ab.add(limbGeo(0.068, 0.066, 0.33, 16, 0.1), longS ? shirt : skin, { rot: [0, 0, sx * 0.05] });
    if (longS) ab.add(SPH, skin, { pos: [sx * -0.02, -0.38, 0], scale: [0.06, 0.065, 0.06] });
    if (L.top === 'tee') ab.add(limbGeo(0.08, 0.077, 0.1, 16, 0.02), shirt, { pos: [0, 0.0, 0] });
    mk(ab, sh);
    const el = new THREE.Group(); // kept for the rig; the arm is one piece
    el.position.y = -0.2;
    sh.add(el);
    return { sh, el };
  };
  const aL = arm(-1), aR = arm(1);

  // legs: short and stubby with chunky shoes
  const leg = (sx) => {
    const hp = new THREE.Group();
    hp.position.set(sx * 0.09 * W, -0.06, 0);
    hips.add(hp);
    const kn = new THREE.Group();
    kn.position.y = -0.12;
    hp.add(kn);
    const up = new Builder();
    const bare = L.legs !== 'pants';
    up.add(limbGeo(0.085, 0.08, 0.13, 16, 0), L.legs === 'skirt' ? skin : pants);
    mk(up, hp);
    const lo = new Builder();
    lo.add(limbGeo(0.08, 0.072, 0.16, 16, 0.05), bare ? skin : pants);
    lo.add(RBOX, L.shoes, { pos: [0, -0.215, 0.025], scale: [0.13, 0.08, 0.2] });
    lo.add(BOX, darker(L.shoes, 0.55), { pos: [0, -0.252, 0.025], scale: [0.132, 0.022, 0.2] });
    mk(lo, kn);
    return { hp, kn };
  };
  const lL = leg(-1), lR = leg(1);

  root.scale.setScalar(1.18 * (L.height || 1));
  root.userData = { hips, torso, head, aL, aR, lL, lR, phase: Math.random() * 6, look: L, meshes, HIP_Y };
  return root;
}

export function disposePerson(p) {
  for (const m of p.userData.meshes) m.geometry.dispose();
}

export function setShadows(p, on) {
  if (p.userData.shadow === on) return;
  p.userData.shadow = on;
  for (const m of p.userData.meshes) m.castShadow = on;
}

// speed in m/s; dt seconds
export function animatePerson(p, speed, dt) {
  const u = p.userData;
  const moving = speed > 0.05;
  const run = Math.max(0, Math.min(1, (speed - 3.2) / 3.5));
  u.phase += dt * (moving ? 2.2 + speed * 1.15 : 0);
  const ph = u.phase * 2;
  const s = Math.sin(ph), c = Math.cos(ph);
  const amp = moving ? 0.55 + run * 0.35 : 0;
  const k = 1 - Math.exp(-dt * 14);
  const to = (o, prop, v) => { o.rotation[prop] += (v - o.rotation[prop]) * k; };
  // legs: thigh swings, knee bends mostly while the leg swings forward
  to(u.lL.hp, 'x', -s * amp);
  to(u.lR.hp, 'x', s * amp);
  to(u.lL.kn, 'x', moving ? Math.max(0, c) * amp * (0.9 + run) : 0);
  to(u.lR.kn, 'x', moving ? Math.max(0, -c) * amp * (0.9 + run) : 0);
  // arms swing opposite to legs, elbows bend more when running
  to(u.aL.sh, 'x', s * amp * 0.85);
  to(u.aR.sh, 'x', -s * amp * 0.85);

  u.aL.sh.rotation.z = -0.12 - run * 0.08;
  u.aR.sh.rotation.z = 0.12 + run * 0.08;
  to(u.torso, 'z', moving ? s * 0.06 : 0); // little waddle
  // body: bob, lean, hip sway and counter-rotation
  u.hips.position.y = u.HIP_Y + (moving ? Math.abs(c) * (0.03 + run * 0.04) - 0.005 : Math.sin(performance.now() * 0.0018 + u.phase) * 0.004);
  to(u.hips, 'y', moving ? s * 0.1 : 0);
  to(u.torso, 'y', moving ? -s * 0.16 : 0);
  to(u.torso, 'x', run * 0.2 + (moving ? 0.04 : 0));
  to(u.head, 'x', -run * 0.12);
}
