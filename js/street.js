// Street furniture and traffic: instanced street lamps along roads and simple cars that drive
// on the left along the vehicle road network, pausing for pedestrians in front of them.
import * as THREE from 'three';

const VEHICLE = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'living_street']);
const CAR_COLORS = ['#f8fafc', '#e5e7eb', '#111827', '#9ca3af', '#1d4ed8', '#b91c1c', '#475569', '#0f766e', '#f59e0b', '#64748b', '#fafaf9', '#27272a'];

// merge simple geometries (non-indexed) into one, optional per-part colour
function merge(parts) {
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
const T = (x, y, z, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
const TR = (x, y, z, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

export class StreetLife {
  constructor(world, mobile) {
    this.world = world;
    this.group = world.group;
    this.roads = world.data.roads.filter((r) => VEHICLE.has(r.c)).map((r) => {
      let len = 0;
      for (let i = 2; i < r.p.length; i += 2) len += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);
      const n = r.p.length;
      return { p: r.p, w: r.w || 7, len, a: key(r.p[0], r.p[1]), b: key(r.p[n - 2], r.p[n - 1]), mx: r.p[(n >> 2) * 2], mz: r.p[(n >> 2) * 2 + 1] };
    }).filter((r) => r.len > 8);
    this.ends = new Map();
    for (const r of this.roads) for (const k of [r.a, r.b]) { let a = this.ends.get(k); if (!a) this.ends.set(k, (a = [])); a.push(r); }
    this.buildFurniture(world.data.furn || [], world.data.hedges || []);
    this.buildCrossings(world.data.xings || []);
    this.buildLamps(mobile ? 1800 : 4000);
    this.buildCars(mobile ? 22 : 48);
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
      if (d > 30 && d < 200) { car.r = r; car.dir = Math.random() < 0.5 ? 1 : -1; car.s = Math.random() * r.len; car.v = car.vmax * 0.6; return true; }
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
    if (!this.cars || !this.cars.length) return;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (!car.r || Math.hypot(car.x - px, car.z - pz) > 240) {
        if (!this.place(car, px, pz)) continue;
      }
      // brake for the player (and anyone else) standing just ahead in the lane
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      let blocked = false;
      const ahead = (x, z) => { const dx = x - car.x, dz = z - car.z, a = dx * fx + dz * fz; return a > 0 && a < 8 && Math.abs(dx * fz - dz * fx) < 1.6; };
      if (ahead(px, pz)) blocked = true;
      else if (people) for (const q of people) if (ahead(q.mesh.position.x, q.mesh.position.z)) { blocked = true; break; }
      const target = blocked ? 0 : car.vmax;
      car.v += (target - car.v) * Math.min(1, dt * (blocked ? 4 : 0.8));
      car.s += car.dir * car.v * dt;
      if (car.s > car.r.len || car.s < 0) {
        const endKey = car.s > car.r.len ? car.r.b : car.r.a;
        const opts = (this.ends.get(endKey) || []).filter((x) => x !== car.r);
        if (opts.length) {
          const ne = opts[(Math.random() * opts.length) | 0];
          car.dir = ne.a === endKey ? 1 : -1; car.s = car.dir > 0 ? 0 : ne.len; car.r = ne;
        } else { car.dir *= -1; car.s = Math.max(0, Math.min(car.r.len, car.s)); }
      }
      const [x, z, tx, tz] = this.locate(car.r, car.s);
      const hx = tx * car.dir, hz = tz * car.dir;
      const lane = car.r.w >= 6 ? car.r.w * 0.24 : 0;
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
