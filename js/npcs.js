// Pedestrians that stroll along the footpath network near the player.
import { makePerson, animatePerson, disposePerson, setShadows } from './character.js';

export class Crowd {
  constructor(world, scene, count) {
    this.world = world;
    this.scene = scene;
    this.count = count;
    this.people = [];
    // Build a node graph from footpath polylines
    const nodes = new Map();
    const key = (x, z) => Math.round(x * 1.0) + ':' + Math.round(z * 1.0);
    this.edges = world.walkLines.map((p, i) => {
      const n = p.length;
      const e = { p, i, a: key(p[0], p[1]), b: key(p[n - 2], p[n - 1]), len: 0, mx: p[(n >> 2) * 2] ?? p[0], mz: p[(n >> 2) * 2 + 1] ?? p[1] };
      for (let k = 2; k < n; k += 2) e.len += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      for (const nk of [e.a, e.b]) {
        let arr = nodes.get(nk);
        if (!arr) nodes.set(nk, (arr = []));
        arr.push(e);
      }
      return e;
    }).filter((e) => e.len > 4);
    this.nodes = nodes;
  }

  pickEdgeNear(x, z, rMin, rMax) {
    for (let t = 0; t < 60; t++) {
      const e = this.edges[(Math.random() * this.edges.length) | 0];
      const d = Math.hypot(e.mx - x, e.mz - z);
      if (d > rMin && d < rMax) return e;
    }
    return null;
  }

  spawnOne(px, pz, near) {
    const e = this.pickEdgeNear(px, pz, near ? 6 : 50, near ? 110 : 150);
    if (!e) return null;
    const m = makePerson(undefined, false);
    const person = { mesh: m, e, s: Math.random() * e.len, dir: Math.random() < 0.5 ? 1 : -1, speed: 1.1 + Math.random() * 0.6, side: (Math.random() - 0.5) * 1.2, pause: 0 };
    this.scene.add(m);
    this.people.push(person);
    return person;
  }

  locate(e, s) {
    const p = e.p;
    let acc = 0;
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1];
      const l = Math.hypot(dx, dz);
      if (acc + l >= s || i === p.length - 2) {
        const t = Math.min(1, (s - acc) / (l || 1));
        return [p[i - 2] + dx * t, p[i - 1] + dz * t, dx / (l || 1), dz / (l || 1)];
      }
      acc += l;
    }
    return [p[0], p[1], 0, 1];
  }

  update(dt, px, pz) {
    if (!this.edges.length) return;
    while (this.people.length < this.count) {
      if (!this.spawnOne(px, pz, this.people.length < this.count / 2)) break;
    }
    for (let k = this.people.length - 1; k >= 0; k--) {
      const n = this.people[k];
      const mx = n.mesh.position.x, mz = n.mesh.position.z;
      if (Math.hypot(mx - px, mz - pz) > 190) {
        this.scene.remove(n.mesh);
        disposePerson(n.mesh);
        this.people.splice(k, 1);
        continue;
      }
      const near = Math.hypot(mx - px, mz - pz) < 45;
      if (near !== n.shadow) { n.shadow = near; setShadows(n.mesh, near); }
      let speed = n.speed;
      if (n.pause > 0) { n.pause -= dt; speed = 0; }
      else if (Math.random() < dt * 0.015) n.pause = 2 + Math.random() * 5;
      n.s += n.dir * speed * dt;
      if (n.s > n.e.len || n.s < 0) {
        const endKey = n.s > n.e.len ? n.e.b : n.e.a;
        const opts = (this.nodes.get(endKey) || []).filter((x) => x !== n.e);
        if (opts.length) {
          const ne = opts[(Math.random() * opts.length) | 0];
          n.dir = ne.a === endKey ? 1 : -1;
          n.s = n.dir > 0 ? 0 : ne.len;
          n.e = ne;
        } else {
          n.dir *= -1;
          n.s = Math.max(0, Math.min(n.e.len, n.s));
        }
      }
      const [x, z, tx, tz] = this.locate(n.e, n.s);
      const fx = tx * n.dir, fz = tz * n.dir;
      // keep to one side of the path
      n.mesh.position.set(x - fz * n.side * 0.5, 0, z + fx * n.side * 0.5);
      const yaw = Math.atan2(fx, fz);
      let dy = yaw - n.mesh.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      n.mesh.rotation.y += dy * Math.min(1, dt * 8);
      animatePerson(n.mesh, speed, dt);
    }
  }

  clear() {
    for (const n of this.people) { this.scene.remove(n.mesh); disposePerson(n.mesh); }
    this.people = [];
  }
}
