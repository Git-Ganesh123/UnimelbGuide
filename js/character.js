// Stylised "sim game" people built from primitives, with a procedural walk cycle.
import * as THREE from 'three';

const G = {};
function geoms() {
  if (G.torso) return G;
  G.torso = new THREE.CapsuleGeometry(0.2, 0.32, 6, 14);
  G.hips = new THREE.CapsuleGeometry(0.17, 0.08, 4, 12);
  G.leg = new THREE.CapsuleGeometry(0.075, 0.62, 4, 10).translate(0, -0.38, 0);
  G.shoe = new THREE.BoxGeometry(0.13, 0.08, 0.24).translate(0, -0.76, 0.04);
  G.arm = new THREE.CapsuleGeometry(0.058, 0.46, 4, 10).translate(0, -0.27, 0);
  G.hand = new THREE.SphereGeometry(0.065, 10, 8).translate(0, -0.56, 0);
  G.neck = new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10);
  G.head = new THREE.SphereGeometry(0.155, 20, 16);
  G.hairShort = new THREE.SphereGeometry(0.165, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  G.hairLong = new THREE.CapsuleGeometry(0.16, 0.18, 6, 16);
  G.eye = new THREE.SphereGeometry(0.022, 8, 6);
  G.pack = new THREE.BoxGeometry(0.32, 0.38, 0.16);
  G.cap = new THREE.CylinderGeometry(0.17, 0.17, 0.07, 18, 1, false);
  G.brim = new THREE.BoxGeometry(0.24, 0.02, 0.14);
  return G;
}

const mats = new Map();
export function mat(color, rough = 0.75) {
  const k = color + '|' + rough;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
  return mats.get(k);
}

export const SKIN = ['#f3cfb3', '#e8b48f', '#d39a6e', '#b37850', '#8d5a3b', '#5e3a24'];
export const HAIR = ['#1b1512', '#3b2618', '#6b4423', '#a9743f', '#d9b36c', '#2a2a2a', '#7a2f1f'];
export const SHIRT = ['#2563eb', '#e11d48', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#f97316', '#111827', '#f3f4f6', '#be185d', '#065f46', '#9a3412', '#1e3a8a'];
export const PANTS = ['#1f2937', '#334155', '#1e3a8a', '#374151', '#57534e', '#0f172a', '#78716c', '#1d4ed8'];

const pick = (a) => a[(Math.random() * a.length) | 0];

export function randomLook() {
  return {
    skin: pick(SKIN), hair: pick(HAIR), shirt: pick(SHIRT), pants: pick(PANTS),
    longHair: Math.random() < 0.4, pack: Math.random() < 0.55, cap: Math.random() < 0.12,
    packColor: pick(['#111827', '#1e3a8a', '#7f1d1d', '#065f46', '#57534e', '#a16207']),
    scale: 0.92 + Math.random() * 0.14,
  };
}

export function makePerson(look = randomLook(), shadows = true) {
  const g = geoms();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const add = (geo, m, parent = body, pos) => {
    const mesh = new THREE.Mesh(geo, m);
    if (pos) mesh.position.set(...pos);
    mesh.castShadow = shadows;
    parent.add(mesh);
    return mesh;
  };
  const skin = mat(look.skin, 0.6), shirt = mat(look.shirt), pants = mat(look.pants), hair = mat(look.hair, 0.9);
  const shoe = mat('#f8fafc', 0.5);

  const hipY = 0.86;
  add(g.hips, pants, body, [0, hipY + 0.05, 0]);
  const torso = add(g.torso, shirt, body, [0, hipY + 0.36, 0]);
  torso.scale.set(1, 1, 0.72);
  add(g.neck, skin, body, [0, hipY + 0.73, 0]);
  const head = new THREE.Group();
  head.position.set(0, hipY + 0.9, 0);
  body.add(head);
  add(g.head, skin, head);
  if (look.longHair) {
    const h = add(g.hairLong, hair, head, [0, -0.02, -0.035]);
    h.scale.set(1.05, 1, 0.95);
  } else {
    const h = add(g.hairShort, hair, head, [0, 0.015, -0.01]);
    h.rotation.x = -0.25;
  }
  if (look.cap) {
    add(g.cap, mat(look.packColor), head, [0, 0.11, 0]);
    add(g.brim, mat(look.packColor), head, [0, 0.085, 0.14]);
  }
  const eyeM = mat('#111111', 0.3);
  add(g.eye, eyeM, head, [-0.055, 0.015, 0.142]);
  add(g.eye, eyeM, head, [0.055, 0.015, 0.142]);
  if (look.pack) add(g.pack, mat(look.packColor), body, [0, hipY + 0.38, -0.2]);

  const limb = (x, y, isLeg) => {
    const piv = new THREE.Group();
    piv.position.set(x, y, 0);
    body.add(piv);
    if (isLeg) { add(g.leg, pants, piv); add(g.shoe, shoe, piv); }
    else { add(g.arm, shirt, piv); add(g.hand, skin, piv); }
    return piv;
  };
  const legL = limb(-0.095, hipY, true), legR = limb(0.095, hipY, true);
  const armL = limb(-0.27, hipY + 0.6, false), armR = limb(0.27, hipY + 0.6, false);
  armL.rotation.z = -0.08; armR.rotation.z = 0.08;

  root.scale.setScalar(look.scale || 1);
  root.userData = { body, head, legL, legR, armL, armR, phase: Math.random() * 6, look };
  return root;
}

// speed in m/s; dt seconds
export function animatePerson(p, speed, dt) {
  const u = p.userData;
  const walk = Math.min(1, speed / 1.5);
  const run = Math.max(0, Math.min(1, (speed - 3) / 4));
  u.phase += dt * (speed > 0.05 ? 1.9 + speed * 1.25 : 0);
  const s = Math.sin(u.phase * 2);
  const amp = speed > 0.05 ? 0.55 * walk + 0.35 * run : 0;
  const lerp = 1 - Math.exp(-dt * 12);
  const tgt = (piv, v) => { piv.rotation.x += (v - piv.rotation.x) * lerp; };
  tgt(u.legL, s * amp);
  tgt(u.legR, -s * amp);
  tgt(u.armL, -s * amp * 0.9 - run * 0.3);
  tgt(u.armR, s * amp * 0.9 - run * 0.3);
  u.armL.rotation.z = -0.08 - run * 0.1; u.armR.rotation.z = 0.08 + run * 0.1;
  u.body.position.y = speed > 0.05 ? Math.abs(Math.cos(u.phase * 2)) * (0.035 + run * 0.05) : 0;
  u.body.rotation.x = run * 0.18;
  // idle breathing
  if (speed <= 0.05) u.body.position.y = Math.sin(performance.now() * 0.002 + u.phase) * 0.006;
}
