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
    pack: r() < 0.55, cap: r() < 0.1, glasses: r() < 0.2,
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

const SPH = new THREE.SphereGeometry(1, 16, 12);
const SPH_LO = new THREE.SphereGeometry(1, 10, 8);
const HAIRCAP = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);

function darker(hex, k) { return '#' + new THREE.Color(hex).multiplyScalar(k).getHexString(); }

// ---------- person ----------
export function makePerson(look = randomLook(), shadows = true) {
  const L = look;
  const W = L.build || 1;
  const skin = L.skin, shirt = L.shirt, pants = L.pants;
  const root = new THREE.Group();
  const hips = new THREE.Group(); // moves for bob
  root.add(hips);
  const meshes = [];
  const mk = (b, parent, pos) => {
    const m = new THREE.Mesh(b.build(), material);
    m.castShadow = shadows; m.receiveShadow = false;
    if (pos) m.position.set(...pos);
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const HIP_Y = 0.93;
  hips.position.y = HIP_Y;

  // pelvis
  const pel = new Builder();
  pel.add(lathe([[0.001, -0.1], [0.13, -0.09], [0.165, -0.02], [0.16, 0.06], [0.001, 0.07]]), L.legs === 'skirt' ? pants : pants, { scale: [W, 1, 0.68] });
  if (L.legs === 'skirt') pel.add(lathe([[0.16, 0.0], [0.2, -0.22], [0.25, -0.42], [0.001, -0.42]], 18), pants, { scale: [W, 1, 0.8] });
  mk(pel, hips);

  // torso (from waist up), neck and head merged
  const torso = new THREE.Group();
  torso.position.y = 0.04;
  hips.add(torso);
  const tb = new Builder();
  tb.add(lathe([[0.001, -0.01], [0.15, 0.0], [0.152, 0.12], [0.17, 0.27], [0.18, 0.36], [0.16, 0.44], [0.1, 0.49], [0.001, 0.5]], 18), shirt, { scale: [W, 1, 0.62] });
  // belt line
  tb.add(CYL, darker(pants, 0.7), { pos: [0, 0.015, 0], scale: [0.153 * W, 0.03, 0.098] });
  // shoulders
  tb.add(SPH, shirt, { pos: [-0.15 * W, 0.415, 0], scale: [0.07, 0.06, 0.068] });
  tb.add(SPH, shirt, { pos: [0.15 * W, 0.415, 0], scale: [0.07, 0.06, 0.068] });
  // chest and shoulder blades
  tb.add(SPH, shirt, { pos: [0, 0.31, 0.03], scale: [0.15 * W, 0.12, 0.085] });
  // collar / neck
  tb.add(CYL, skin, { pos: [0, 0.53, 0.0], scale: [0.048, 0.1, 0.048] });
  if (L.pack) {
    tb.add(BOX, L.packColor, { pos: [0, 0.27, -0.155], scale: [0.29 * W, 0.36, 0.13] });
    tb.add(BOX, darker(L.packColor, 0.75), { pos: [0, 0.18, -0.225], scale: [0.22, 0.14, 0.04] });
    tb.add(BOX, darker(L.packColor, 0.6), { pos: [-0.1 * W, 0.3, 0.02], rot: [0.08, 0, 0], scale: [0.035, 0.4, 0.21] });
    tb.add(BOX, darker(L.packColor, 0.6), { pos: [0.1 * W, 0.3, 0.02], rot: [0.08, 0, 0], scale: [0.035, 0.4, 0.21] });
  }
  mk(tb, torso);

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.005);
  torso.add(head);
  const hb = new Builder();
  hb.add(SPH, skin, { scale: [0.1, 0.122, 0.112] });
  hb.add(SPH, skin, { pos: [0, -0.055, 0.03], scale: [0.078, 0.07, 0.085] }); // jaw
  hb.add(SPH_LO, darker(skin, 0.95), { pos: [0, -0.005, 0.11], scale: [0.017, 0.026, 0.022] }); // nose
  hb.add(SPH_LO, darker(skin, 0.92), { pos: [-0.099, 0, 0], scale: [0.017, 0.03, 0.022] });
  hb.add(SPH_LO, darker(skin, 0.92), { pos: [0.099, 0, 0], scale: [0.017, 0.03, 0.022] });
  for (const sx of [-1, 1]) {
    hb.add(SPH_LO, '#ffffff', { pos: [sx * 0.037, 0.022, 0.093], scale: [0.019, 0.013, 0.01] });
    hb.add(SPH_LO, '#2a1a12', { pos: [sx * 0.037, 0.022, 0.101], scale: [0.009, 0.009, 0.006] });
    hb.add(BOX, darker(L.hair, 0.9), { pos: [sx * 0.038, 0.05, 0.098], rot: [0, 0, sx * -0.12], scale: [0.034, 0.007, 0.01] });
  }
  hb.add(BOX, darker(skin, 0.7), { pos: [0, -0.052, 0.098], scale: [0.03, 0.006, 0.01] }); // mouth
  if (L.glasses) {
    for (const sx of [-1, 1]) hb.add(new THREE.TorusGeometry(1, 0.15, 6, 14), '#1f2937', { pos: [sx * 0.037, 0.022, 0.108], scale: [0.021, 0.017, 0.02] });
    hb.add(BOX, '#1f2937', { pos: [0, 0.025, 0.11], scale: [0.03, 0.004, 0.004] });
  }
  const hair = L.hair;
  const style = L.hairStyle;
  if (style === 'buzz') hb.add(HAIRCAP, hair, { pos: [0, 0.008, -0.004], rot: [-0.35, 0, 0], scale: [0.104, 0.126, 0.116] });
  else hb.add(HAIRCAP, hair, { pos: [0, 0.012, -0.008], rot: [-0.42, 0, 0], scale: [0.11, 0.134, 0.122] });
  if (style === 'long') {
    hb.add(lathe([[0.001, 0.06], [0.1, 0.03], [0.11, -0.08], [0.095, -0.2], [0.001, -0.22]], 16), hair, { pos: [0, 0, -0.035], scale: [1, 1, 0.75] });
  } else if (style === 'bun') {
    hb.add(SPH, hair, { pos: [0, 0.1, -0.08], scale: [0.05, 0.05, 0.05] });
  } else if (style === 'ponytail') {
    hb.add(SPH, hair, { pos: [0, 0.04, -0.12], scale: [0.03, 0.03, 0.03] });
    hb.add(limbGeo(0.03, 0.012, 0.16, 8), hair, { pos: [0, 0.03, -0.13], rot: [0.35, 0, 0] });
  } else if (style === 'curly') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      hb.add(SPH_LO, hair, { pos: [Math.cos(a) * 0.085, 0.06 + Math.sin(i * 1.7) * 0.02, Math.sin(a) * 0.08 - 0.02], scale: [0.045, 0.045, 0.045] });
    }
  }
  if (style === 'short' || style === 'curly' || style === 'buzz') {
    // fringe
    hb.add(SPH_LO, hair, { pos: [0, 0.085, 0.07], scale: [0.075, 0.03, 0.04] });
  } else {
    hb.add(SPH_LO, hair, { pos: [-0.03, 0.085, 0.075], rot: [0, 0, 0.4], scale: [0.065, 0.028, 0.035] });
  }
  if (L.cap) {
    hb.add(SPH, L.packColor, { pos: [0, 0.035, -0.005], scale: [0.115, 0.085, 0.124] });
    hb.add(CYL, L.packColor, { pos: [0, 0.055, 0.11], rot: [0.2, 0, 0], scale: [0.09, 0.012, 0.07] });
  }
  mk(hb, head);

  // arms
  const arm = (sx) => {
    const sh = new THREE.Group();
    sh.position.set(sx * 0.185 * W, 0.415, 0);
    torso.add(sh);
    const up = new Builder();
    const sleeve = L.sleeves === 'long' ? 0.29 : 0.15;
    up.add(limbGeo(0.056, 0.05, sleeve, 12, 0.04), shirt);
    if (sleeve < 0.29) up.add(limbGeo(0.043, 0.037, 0.29 - sleeve + 0.02, 10, 0.12), skin, { pos: [0, -sleeve + 0.01, 0] });
    mk(up, sh);
    const el = new THREE.Group();
    el.position.y = -0.29;
    sh.add(el);
    const fo = new Builder();
    fo.add(limbGeo(0.04, 0.03, 0.25, 10, 0.14), L.sleeves === 'long' ? shirt : skin);
    fo.add(SPH, skin, { pos: [0, -0.31, 0.005], scale: [0.03, 0.055, 0.042] }); // hand
    fo.add(SPH_LO, skin, { pos: [sx * -0.022, -0.29, 0.03], scale: [0.012, 0.03, 0.012] }); // thumb
    mk(fo, el);
    return { sh, el };
  };
  const aL = arm(-1), aR = arm(1);

  // legs
  const leg = (sx) => {
    const hp = new THREE.Group();
    hp.position.set(sx * 0.085 * W, -0.04, 0);
    hips.add(hp);
    const th = new Builder();
    const bare = L.legs !== 'pants';
    if (L.legs === 'shorts') {
      th.add(limbGeo(0.1, 0.088, 0.24, 12, 0.03), pants);
      th.add(limbGeo(0.075, 0.058, 0.22, 12, 0.1), skin, { pos: [0, -0.21, 0] });
    } else if (L.legs === 'skirt') th.add(limbGeo(0.078, 0.056, 0.44, 12, 0.1), skin);
    else th.add(limbGeo(0.095, 0.064, 0.44, 12, 0.08), pants);
    mk(th, hp);
    const kn = new THREE.Group();
    kn.position.y = -0.44;
    hp.add(kn);
    const sb = new Builder();
    sb.add(limbGeo(bare ? 0.05 : 0.058, bare ? 0.036 : 0.05, 0.42, 12, bare ? 0.22 : 0.1), bare ? skin : pants);
    if (bare) sb.add(CYL, '#f1f5f9', { pos: [0, -0.39, 0], scale: [0.04, 0.05, 0.04] }); // sock
    // shoe: rounded upper, toe cap and a contrasting sole
    sb.add(SPH, L.shoes, { pos: [0, -0.425, 0.045], scale: [0.052, 0.042, 0.125] });
    sb.add(SPH, L.shoes, { pos: [0, -0.4, -0.01], scale: [0.048, 0.05, 0.06] });
    sb.add(BOX, darker(L.shoes, 0.55), { pos: [0, -0.452, 0.045], scale: [0.098, 0.022, 0.235] });
    mk(sb, kn);
    return { hp, kn };
  };
  const lL = leg(-1), lR = leg(1);

  root.scale.setScalar(L.height || 1);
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
  const amp = moving ? 0.42 + run * 0.4 : 0;
  const k = 1 - Math.exp(-dt * 14);
  const to = (o, prop, v) => { o.rotation[prop] += (v - o.rotation[prop]) * k; };
  // legs: thigh swings, knee bends mostly while the leg swings forward
  to(u.lL.hp, 'x', -s * amp);
  to(u.lR.hp, 'x', s * amp);
  to(u.lL.kn, 'x', moving ? Math.max(0, c) * amp * (1.3 + run) + 0.05 : 0.02);
  to(u.lR.kn, 'x', moving ? Math.max(0, -c) * amp * (1.3 + run) + 0.05 : 0.02);
  // arms swing opposite to legs, elbows bend more when running
  to(u.aL.sh, 'x', s * amp * 0.85);
  to(u.aR.sh, 'x', -s * amp * 0.85);
  to(u.aL.el, 'x', -(0.18 + run * 1.1 + (moving ? Math.max(0, s) * 0.25 : 0)));
  to(u.aR.el, 'x', -(0.18 + run * 1.1 + (moving ? Math.max(0, -s) * 0.25 : 0)));
  u.aL.sh.rotation.z = -0.07 - run * 0.05;
  u.aR.sh.rotation.z = 0.07 + run * 0.05;
  // body: bob, lean, hip sway and counter-rotation
  u.hips.position.y = u.HIP_Y + (moving ? Math.abs(c) * (0.025 + run * 0.045) - 0.01 : Math.sin(performance.now() * 0.0018 + u.phase) * 0.004);
  to(u.hips, 'y', moving ? s * 0.1 : 0);
  to(u.torso, 'y', moving ? -s * 0.16 : 0);
  to(u.torso, 'x', run * 0.2 + (moving ? 0.04 : 0));
  to(u.head, 'x', -run * 0.12);
}
