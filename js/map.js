// 2D campus map: pre-rendered once, used by the minimap and the full-screen map.
import { POI_CATS } from './textures.js';

const ROADC = { motorway: '#ffffff', trunk: '#ffffff', primary: '#ffffff', secondary: '#ffffff', tertiary: '#ffffff', residential: '#ffffff',
  unclassified: '#ffffff', living_street: '#ffffff', service: '#f6f3ee', footway: '#f1ebe0', pedestrian: '#f1ebe0', steps: '#e4dccd', path: '#e6d8b8', cycleway: '#cfe3c6' };

export class CampusMap {
  constructor(data, scale) {
    this.data = data;
    const [x0, z0, x1, z1] = data.bounds;
    this.x0 = x0; this.z0 = z0;
    this.S = scale;
    const W = Math.ceil((x1 - x0) * scale), H = Math.ceil((z1 - z0) * scale);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    this.canvas = c;
    const g = c.getContext('2d');
    const S = scale, tx = (x) => (x - x0) * S, tz = (z) => (z - z0) * S;
    g.fillStyle = '#ebe6dc'; g.fillRect(0, 0, W, H);
    const poly = (p, o) => {
      g.beginPath();
      for (const r of [p, ...(o || [])]) {
        g.moveTo(tx(r[0]), tz(r[1]));
        for (let i = 2; i < r.length; i += 2) g.lineTo(tx(r[i]), tz(r[i + 1]));
        g.closePath();
      }
      g.fill('evenodd');
    };
    const AC = { green: '#b9dc9a', pitch: '#a6d488', paved: '#e2dbcd', water: '#8ec7ee', pool: '#9fdcf3' };
    for (const a of data.areas) { g.fillStyle = AC[a.c]; poly(a.p, a.o); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    const order = (r) => (r.w >= 6 ? 1 : 0);
    const roads = data.roads.slice().sort((a, b) => order(a) - order(b));
    for (const pass of [0, 1]) {
      for (const r of roads) {
        if (pass === 0 && r.w < 6) continue;
        g.strokeStyle = pass === 0 ? '#cfc8ba' : (ROADC[r.c] || '#fff');
        g.lineWidth = Math.max(1, r.w * S + (pass === 0 ? 2 : 0));
        g.beginPath();
        g.moveTo(tx(r.p[0]), tz(r.p[1]));
        for (let i = 2; i < r.p.length; i += 2) g.lineTo(tx(r.p[i]), tz(r.p[i + 1]));
        g.stroke();
      }
    }
    g.strokeStyle = '#7b8794'; g.lineWidth = Math.max(1, 1.2 * S);
    for (const r of data.rails) {
      g.setLineDash(r.c === 'tram' ? [] : [4, 3]);
      g.beginPath(); g.moveTo(tx(r.p[0]), tz(r.p[1]));
      for (let i = 2; i < r.p.length; i += 2) g.lineTo(tx(r.p[i]), tz(r.p[i + 1]));
      g.stroke();
    }
    g.setLineDash([]);
    const BC = { uni: '#2b56a8', res: '#c99a6a', com: '#a3abb7', civic: '#b9a58a', util: '#c4bfb5', gen: '#c2bcb0' };
    for (const b of data.buildings) {
      g.fillStyle = b.cp ? 'rgba(160,160,160,.35)' : BC[b.k] || BC.gen;
      poly(b.p, b.o);
    }
    g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1;
    // street names (major roads) for orientation
    g.font = `600 ${Math.max(10, 11 * S * 1.4)}px Archivo, Arial, sans-serif`;
    g.fillStyle = '#5b6170'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const seen = new Map();
    for (const r of data.roads) {
      if (!r.n || r.w < 7) continue;
      let len = 0;
      for (let i = 2; i < r.p.length; i += 2) len += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);
      if (len < 90) continue;
      const k = r.n;
      const mid = (r.p.length / 4) | 0;
      const mx = r.p[mid * 2], mz = r.p[mid * 2 + 1];
      const prev = seen.get(k) || [];
      if (prev.some(([px, pz]) => Math.hypot(px - mx, pz - mz) < 300)) continue;
      prev.push([mx, mz]); seen.set(k, prev);
      const a = Math.max(0, mid - 1), b = Math.min(r.p.length / 2 - 1, mid + 1);
      let ang = Math.atan2(r.p[b * 2 + 1] - r.p[a * 2 + 1], r.p[b * 2] - r.p[a * 2]);
      if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      g.save(); g.translate(tx(mx), tz(mz)); g.rotate(ang);
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.strokeText(r.n, 0, 0);
      g.fillText(r.n, 0, 0); g.restore();
    }
  }

  w2m(x, z) { return [(x - this.x0) * this.S, (z - this.z0) * this.S]; }
  m2w(mx, mz) { return [mx / this.S + this.x0, mz / this.S + this.z0]; }

  drawMini(ctx, px, pz, heading, waypoint, pois, filter, route) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const zoom = W / (260 * this.S); // ~260 m across
    ctx.save();
    ctx.fillStyle = '#ebe6dc'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    const [mx, mz] = this.w2m(px, pz);
    ctx.translate(-mx, -mz);
    ctx.drawImage(this.canvas, 0, 0);
    // POIs
    for (const p of pois) {
      if (filter && !filter.has(p.c)) continue;
      const [qx, qz] = this.w2m(p.x, p.z);
      if (Math.abs(qx - mx) > W / zoom || Math.abs(qz - mz) > H / zoom) continue;
      ctx.fillStyle = (POI_CATS[p.c] || {}).color || '#333';
      ctx.beginPath(); ctx.arc(qx, qz, 3.2 / zoom, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2 / zoom; ctx.stroke();
    }
    if (route) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const [w, col] of [[7, '#ffffff'], [4, '#2563eb']]) {
        ctx.strokeStyle = col; ctx.lineWidth = w / zoom; ctx.beginPath();
        for (let i = 0; i < route.length; i += 2) { const [qx, qz] = this.w2m(route[i], route[i + 1]); i ? ctx.lineTo(qx, qz) : ctx.moveTo(qx, qz); }
        ctx.stroke();
      }
    }
    if (waypoint) {
      const [wx, wz] = this.w2m(waypoint.x, waypoint.z);
      ctx.fillStyle = '#ff5a3c';
      ctx.beginPath(); ctx.arc(wx, wz, 6 / zoom, 0, 7); ctx.fill();
    }
    ctx.restore();
    if (waypoint) {
      // edge arrow when off-map
      const dx = waypoint.x - px, dz = waypoint.z - pz;
      const d = Math.hypot(dx, dz) * this.S * zoom;
      if (d > W / 2 - 10) {
        const a = Math.atan2(dz, dx);
        ctx.save(); ctx.translate(W / 2 + Math.cos(a) * (W / 2 - 14), H / 2 + Math.sin(a) * (H / 2 - 14)); ctx.rotate(a);
        ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -6); ctx.lineTo(-6, 6); ctx.fill(); ctx.restore();
      }
    }
    // player arrow
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(heading);
    ctx.fillStyle = '#ff5a3c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    // N marker
    ctx.fillStyle = '#0b1f4d'; ctx.font = '800 13px Archivo, Arial'; ctx.textAlign = 'center';
    ctx.fillText('N', W / 2, 16);
  }
}
