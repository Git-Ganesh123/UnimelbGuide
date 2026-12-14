// Procedural canvas textures: facades, ground surfaces, POI icons and text labels.
import * as THREE from 'three';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

function noise(ctx, w, h, amt, alpha = 0.06) {
  for (let i = 0; i < amt; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * Math.random()})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

// One texture tile = 2 bays (8 m) wide x 2 floors (7 m) tall.
// Wall colour is supplied by vertex colours, so walls are drawn near-white.
export function facadeTexture(kind) {
  const key = 'facade-' + kind;
  if (cache.has(key)) return cache.get(key);
  const W = 256, H = 224;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#f4f1ea';
  x.fillRect(0, 0, W, H);
  noise(x, W, H, 2500, 0.07);
  const glass = (gx, gy, gw, gh, tint = '#5d7a99') => {
    const g = x.createLinearGradient(gx, gy, gx + gw, gy + gh);
    g.addColorStop(0, '#9cc3e6');
    g.addColorStop(0.5, tint);
    g.addColorStop(1, '#bcd9f2');
    x.fillStyle = g;
    x.fillRect(gx, gy, gw, gh);
  };
  const floor = H / 2, bay = W / 2;
  for (let fy = 0; fy < 2; fy++) {
    for (let bx = 0; bx < 2; bx++) {
      const ox = bx * bay, oy = fy * floor;
      if (kind === 'com') {
        // curtain wall
        glass(ox + 3, oy + 3, bay - 6, floor - 6, '#6f93b8');
        x.fillStyle = 'rgba(255,255,255,0.85)';
        x.fillRect(ox, oy + floor - 8, bay, 8);
        x.fillRect(ox + bay / 2 - 2, oy, 4, floor);
        x.fillStyle = 'rgba(255,255,255,0.18)';
        x.beginPath(); x.moveTo(ox + 10, oy + floor - 12); x.lineTo(ox + 40, oy + 8); x.lineTo(ox + 52, oy + 8); x.lineTo(ox + 22, oy + floor - 12); x.fill();
      } else if (kind === 'uni') {
        // sandstone / brick with tall framed windows and a string course
        x.fillStyle = 'rgba(0,0,0,0.10)';
        x.fillRect(ox, oy + floor - 10, bay, 5);
        const wx = ox + 30, wy = oy + 20, ww = bay - 60, wh = floor - 44;
        x.fillStyle = '#e9e3d6'; x.fillRect(wx - 6, wy - 6, ww + 12, wh + 14);
        glass(wx, wy, ww, wh, '#5d86b0');
        x.fillStyle = '#e9e3d6';
        x.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        x.fillRect(wx, wy + wh * 0.4, ww, 4);
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(wx - 8, wy + wh + 6, ww + 16, 4);
      } else if (kind === 'res') {
        const wx = ox + 18, wy = oy + 18, ww = bay - 36, wh = floor - 46;
        glass(wx, wy, ww, wh, '#6a87a3');
        x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        // balcony slab + rail
        x.fillStyle = 'rgba(60,60,60,0.35)'; x.fillRect(ox + 8, oy + floor - 26, bay - 16, 6);
        x.fillStyle = 'rgba(40,40,40,0.55)';
        for (let r = ox + 10; r < ox + bay - 10; r += 7) x.fillRect(r, oy + floor - 40, 2, 14);
        x.fillRect(ox + 8, oy + floor - 41, bay - 16, 3);
      } else if (kind === 'civic') {
        const wx = ox + 36, wy = oy + 14, ww = bay - 72, wh = floor - 34;
        x.fillStyle = '#e5ddd0';
        x.beginPath(); x.arc(wx + ww / 2, wy + 12, ww / 2 + 6, Math.PI, 0); x.fill();
        x.fillRect(wx - 6, wy + 12, ww + 12, wh);
        x.save(); x.beginPath(); x.arc(wx + ww / 2, wy + 12, ww / 2, Math.PI, 0); x.lineTo(wx + ww, wy + wh); x.lineTo(wx, wy + wh); x.closePath(); x.clip();
        glass(wx, wy - 20, ww, wh + 30, '#566f8a'); x.restore();
      } else if (kind === 'util') {
        x.fillStyle = 'rgba(0,0,0,0.08)';
        for (let r = ox; r < ox + bay; r += 16) x.fillRect(r, oy, 2, floor);
        if (fy === 0 && bx === 1) glass(ox + 30, oy + 40, 60, 30, '#61798f');
      } else {
        const wx = ox + 24, wy = oy + 22, ww = bay - 48, wh = floor - 50;
        x.fillStyle = '#ddd6c8'; x.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);
        glass(wx, wy, ww, wh, '#5e7b98');
        x.fillStyle = '#ddd6c8'; x.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      }
    }
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

// ---------- landmark facades (same 8 m x 7 m tile, drawn in their own colours) ----------
function brick(x, ox, oy, w, h, base = '#9a4b34') {
  x.fillStyle = base; x.fillRect(ox, oy, w, h);
  for (let r = 0, y = oy; y < oy + h; y += 5, r++) {
    for (let bx = ox - (r % 2) * 6; bx < ox + w; bx += 12) {
      const k = 0.85 + Math.random() * 0.3;
      const c = new THREE.Color(base).multiplyScalar(k);
      x.fillStyle = '#' + c.getHexString(); x.fillRect(bx + 0.5, y + 0.5, 11, 4);
    }
  }
}

export function landmarkTexture(style) {
  const key = 'lm-' + style;
  if (cache.has(key)) return cache.get(key);
  const W = 256, H = 224;
  const [c, x] = canvas(W, H);
  const glass = (gx, gy, gw, gh, tint = '#5d7a99') => {
    const g = x.createLinearGradient(gx, gy, gx + gw, gy + gh);
    g.addColorStop(0, '#9cc3e6'); g.addColorStop(0.5, tint); g.addColorStop(1, '#bcd9f2');
    x.fillStyle = g; x.fillRect(gx, gy, gw, gh);
  };
  if (style === 'brickgrid') {
    // Little Hall: light precast grid frame, deep-set windows, slim vertical fins
    x.fillStyle = '#e8e2d6'; x.fillRect(0, 0, W, H); noise(x, W, H, 2500, 0.06);
    for (let fy = 0; fy < 2; fy++) for (let bx = 0; bx < 4; bx++) {
      const ox = bx * 64, oy = fy * 112;
      x.fillStyle = '#bfb6a6'; x.fillRect(ox + 8, oy + 12, 48, 88); // reveal shadow
      glass(ox + 12, oy + 16, 42, 82, '#4f6f8f');
      x.fillStyle = 'rgba(30,30,30,0.55)'; x.fillRect(ox + 12, oy + 16, 42, 5);
      x.fillStyle = '#d9d1c2'; x.fillRect(ox + 31, oy + 16, 3, 82);
      x.fillStyle = '#c96f3f'; x.fillRect(ox + 58, oy + 6, 4, 100); // terracotta fin
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(ox + 62, oy + 6, 2, 100);
    }
    x.fillStyle = '#d4ccbd'; x.fillRect(0, 104, W, 8); x.fillRect(0, 216, W, 8);
  } else if (style === 'gothic') {
    // sandstone Gothic Revival: ashlar blocks, pointed-arch windows with tracery
    x.fillStyle = '#d9c7a1'; x.fillRect(0, 0, W, H);
    for (let y = 0, r = 0; y < H; y += 14, r++) for (let bx = -(r % 2) * 20; bx < W; bx += 40) {
      x.fillStyle = `rgba(${120 + Math.random() * 40},${100 + Math.random() * 30},70,${0.08 + Math.random() * 0.1})`; x.fillRect(bx + 1, y + 1, 38, 12);
    }
    noise(x, W, H, 3000, 0.08);
    for (let fy = 0; fy < 2; fy++) for (let bx = 0; bx < 2; bx++) {
      const ox = bx * 128, oy = fy * 112, wx = ox + 40, ww = 48, wy = oy + 30, wh = 70;
      x.fillStyle = '#c4ae86';
      x.beginPath(); x.moveTo(wx - 7, wy + wh + 4); x.lineTo(wx - 7, wy + 18); x.quadraticCurveTo(wx - 7, wy - 14, wx + ww / 2, wy - 22); x.quadraticCurveTo(wx + ww + 7, wy - 14, wx + ww + 7, wy + 18); x.lineTo(wx + ww + 7, wy + wh + 4); x.fill();
      x.save(); x.beginPath(); x.moveTo(wx, wy + wh); x.lineTo(wx, wy + 18); x.quadraticCurveTo(wx, wy - 6, wx + ww / 2, wy - 14); x.quadraticCurveTo(wx + ww, wy - 6, wx + ww, wy + 18); x.lineTo(wx + ww, wy + wh); x.closePath(); x.clip();
      glass(wx, wy - 16, ww, wh + 18, '#4d6a86'); x.restore();
      x.fillStyle = '#c4ae86'; x.fillRect(wx + ww / 2 - 2, wy - 10, 4, wh + 10); x.fillRect(wx, wy + 30, ww, 3);
      x.fillStyle = 'rgba(70,50,30,0.35)'; x.fillRect(wx - 10, wy + wh + 4, ww + 20, 5);
      // buttress
      x.fillStyle = 'rgba(90,70,40,0.18)'; x.fillRect(ox, oy, 10, 112);
    }
    x.fillStyle = 'rgba(90,70,40,0.25)'; x.fillRect(0, 108, W, 5);
  } else if (style === 'heritage') {
    // red-brick Victorian/Edwardian with arched windows and render bands
    brick(x, 0, 0, W, H, '#a5573c');
    for (let fy = 0; fy < 2; fy++) for (let bx = 0; bx < 2; bx++) {
      const ox = bx * 128, oy = fy * 112, wx = ox + 38, ww = 52, wy = oy + 30, wh = 64;
      x.fillStyle = '#efe6d2';
      x.beginPath(); x.arc(wx + ww / 2, wy, ww / 2 + 6, Math.PI, 0); x.fill(); x.fillRect(wx - 6, wy + wh, ww + 12, 6);
      glass(wx, wy, ww, wh, '#4e6a86');
      x.save(); x.beginPath(); x.arc(wx + ww / 2, wy, ww / 2, Math.PI, 0); x.clip(); glass(wx, wy - ww / 2, ww, ww / 2, '#4e6a86'); x.restore();
      x.fillStyle = '#efe6d2'; x.fillRect(wx + ww / 2 - 2, wy - ww / 2, 4, wh + ww / 2); x.fillRect(wx, wy + 22, ww, 3);
    }
    x.fillStyle = '#efe6d2'; x.fillRect(0, 106, W, 6);
  } else if (style === 'fins') {
    // Arts West: white frame with a rhythm of coloured vertical fins
    x.fillStyle = '#f3f1ec'; x.fillRect(0, 0, W, H);
    glass(0, 14, W, 84, '#58799b'); glass(0, 126, W, 84, '#58799b');
    const cols = ['#e8e4dc', '#c9b49a', '#e8e4dc', '#9fb6c9', '#e8e4dc', '#d9c27f', '#e8e4dc', '#b9c9a8'];
    for (let i = 0; i < 16; i++) {
      x.fillStyle = cols[i % cols.length]; x.fillRect(i * 16 + 2, 0, 7, H);
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(i * 16 + 9, 0, 2, H);
    }
    x.fillStyle = '#f3f1ec'; x.fillRect(0, 98, W, 28); x.fillRect(0, 210, W, 14);
  } else if (style === 'modern') {
    // 1950s modernist (Baillieu, Wilson Hall, Beaurepaire): ribbon glazing between pale stone spandrels
    x.fillStyle = '#e7e0d1'; x.fillRect(0, 0, W, H); noise(x, W, H, 1500, 0.05);
    for (let fy = 0; fy < 2; fy++) {
      const oy = fy * 112;
      glass(0, oy + 22, W, 66, '#557796');
      x.fillStyle = '#3a4048';
      for (let i = 0; i <= 16; i++) x.fillRect(i * 16 - 1, oy + 22, 3, 66); // thin mullions
      x.fillRect(0, oy + 52, W, 2);
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, oy + 88, W, 4);
    }
  } else if (style === 'concrete') {
    // 1960s-70s concrete towers (Redmond Barry, Raymond Priestley, John Medley): deep fins and recessed windows
    x.fillStyle = '#d3cfc6'; x.fillRect(0, 0, W, H); noise(x, W, H, 3500, 0.08);
    for (let fy = 0; fy < 2; fy++) for (let i = 0; i < 4; i++) {
      const ox = i * 64, oy = fy * 112;
      x.fillStyle = '#9a968e'; x.fillRect(ox + 10, oy + 14, 44, 76);
      glass(ox + 14, oy + 18, 36, 68, '#4b6582');
      x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(ox + 14, oy + 18, 36, 6);
      x.fillStyle = '#e1ddd5'; x.fillRect(ox, oy, 8, 112); // projecting fin
      x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(ox + 8, oy, 3, 112);
    }
    x.fillStyle = '#e1ddd5'; x.fillRect(0, 98, W, 14); x.fillRect(0, 210, W, 14);
  } else if (style === 'tanbrick') {
    // John Medley towers: tan brick (a nod to the Old Quad's sandstone) with staggered windows
    brick(x, 0, 0, W, H, '#c79f6e');
    for (let fy = 0; fy < 2; fy++) for (let i = 0; i < 4; i++) {
      const ox = i * 64 + (fy ? 18 : 0), oy = fy * 112;
      x.fillStyle = '#e4d6bd'; x.fillRect(ox + 10, oy + 84, 34, 6); // precast sill
      glass(ox + 12, oy + 22, 30, 62, '#4b6582');
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(ox + 12, oy + 22, 30, 5);
    }
  } else if (style === 'brownbrick') {
    // interwar brown brick with steel-framed windows (Union House)
    brick(x, 0, 0, W, H, '#8f5b43');
    for (let fy = 0; fy < 2; fy++) for (let bx = 0; bx < 2; bx++) {
      const ox = bx * 128, oy = fy * 112, wx = ox + 22, ww = 84, wy = oy + 24, wh = 62;
      x.fillStyle = '#d9cdb8'; x.fillRect(wx - 5, wy + wh, ww + 10, 6);
      glass(wx, wy, ww, wh, '#4e6680');
      x.fillStyle = '#2f3237';
      for (let k = 1; k < 4; k++) x.fillRect(wx + (ww / 4) * k - 1, wy, 2, wh);
      x.fillRect(wx, wy + wh / 2, ww, 2);
    }
  } else if (style === 'timber') {
    // Melbourne Connect / Student Pavilion: glazing behind warm timber-look battens
    glass(0, 0, W, H, '#6a8db2');
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(0, 104, W, 8); x.fillRect(0, 216, W, 8);
    for (let i = 0; i < 20; i++) {
      const g = x.createLinearGradient(i * 13, 0, i * 13 + 6, 0);
      g.addColorStop(0, '#b77a45'); g.addColorStop(1, '#8d5a30');
      x.fillStyle = g; x.fillRect(i * 13 + 3, 0, 5, H);
    }
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

// Ground floor band: one tile = 8 m wide x 4.2 m tall.
export function groundFloorTexture(kind) {
  const key = 'gf-' + kind;
  if (cache.has(key)) return cache.get(key);
  const W = 256, H = 136;
  const [c, x] = canvas(W, H);
  const glass = (gx, gy, gw, gh, tint = '#6283a6') => {
    const g = x.createLinearGradient(gx, gy, gx + gw * 0.6, gy + gh);
    g.addColorStop(0, '#a9cbe8'); g.addColorStop(0.55, tint); g.addColorStop(1, '#8fb2d2');
    x.fillStyle = g; x.fillRect(gx, gy, gw, gh);
  };
  x.fillStyle = '#f1ede6'; x.fillRect(0, 0, W, H); noise(x, W, H, 1500, 0.06);
  if (kind === 'shop') {
    for (let b = 0; b < 2; b++) {
      const ox = b * 128;
      x.fillStyle = '#454b54'; x.fillRect(ox + 8, 34, 112, 102);
      glass(ox + 12, 40, 104, 92);
      x.fillStyle = '#454b54'; x.fillRect(ox + 74, 40, 4, 92); x.fillRect(ox + 12, 112, 62, 3);
      // door
      x.fillStyle = 'rgba(20,24,30,0.35)'; x.fillRect(ox + 82, 50, 30, 82);
      // awning / signage band (white so the wall tint colours it)
      x.fillStyle = '#ffffff'; x.fillRect(ox + 4, 14, 120, 16);
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(ox + 4, 30, 120, 4);
      x.fillStyle = 'rgba(0,0,0,0.5)'; for (let k = 0; k < 6; k++) x.fillRect(ox + 20 + k * 9, 19, 6, 6);
    }
  } else if (kind === 'uni') {
    x.fillStyle = '#cfc8ba'; x.fillRect(0, 118, W, 18);
    for (let b = 0; b < 2; b++) {
      const ox = b * 128;
      x.fillStyle = '#d8d1c3'; x.fillRect(ox + 14, 18, 100, 102);
      glass(ox + 20, 24, 88, 96);
      x.fillStyle = '#e9e3d6'; x.fillRect(ox + 62, 24, 4, 96); x.fillRect(ox + 20, 60, 88, 3);
    }
    x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(0, 0, W, 6);
  } else if (kind === 'res') {
    for (let b = 0; b < 2; b++) {
      const ox = b * 128;
      if (b === 0) {
        x.fillStyle = '#30343a'; x.fillRect(ox + 20, 30, 88, 106);
        glass(ox + 24, 34, 80, 102, '#56708c');
        x.fillStyle = '#30343a'; x.fillRect(ox + 62, 34, 4, 102);
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(ox + 10, 20, 108, 8);
      } else {
        glass(ox + 30, 36, 68, 56, '#5a7590');
        x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(ox + 26, 92, 76, 4);
      }
    }
  } else if (kind === 'brick') {
    brick(x, 0, 0, W, H, '#8e4a33');
    for (let b = 0; b < 4; b++) {
      const ox = b * 64;
      x.fillStyle = '#5b2f22'; x.fillRect(ox + 8, 24, 48, 112);
      glass(ox + 11, 27, 42, 109, '#4a6584');
      x.fillStyle = '#2d2f33'; x.fillRect(ox + 31, 27, 3, 109);
    }
    x.fillStyle = '#d7cfc0'; x.fillRect(0, 0, W, 8);
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

export function groundTexture(kind) {
  const key = 'ground-' + kind;
  if (cache.has(key)) return cache.get(key);
  const S = 256;
  const [c, x] = canvas(S, S);
  if (kind === 'grass') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 6000; i++) {
      const g = 200 + Math.random() * 55;
      x.fillStyle = `rgba(${g - 40},${g},${g - 60},0.35)`;
      x.fillRect(Math.random() * S, Math.random() * S, 1.5, 3);
    }
    // soft mowing stripes
    x.fillStyle = 'rgba(255,255,255,0.10)';
    x.fillRect(0, 0, S, S / 2);
  } else if (kind === 'asphalt') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    noise(x, S, S, 9000, 0.25);
  } else if (kind === 'pavers') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    x.strokeStyle = 'rgba(0,0,0,0.13)'; x.lineWidth = 2;
    for (let r = 0; r < 8; r++) {
      for (let q = 0; q < 4; q++) {
        const off = (r % 2) * 32;
        x.strokeRect(q * 64 + off - 64, r * 32, 64, 32);
        x.strokeRect(q * 64 + off, r * 32, 64, 32);
      }
    }
    noise(x, S, S, 3000, 0.12);
  } else if (kind === 'bluestone') {
    // Melbourne laneway setts: rows of dark basalt blocks with lighter joints and a centre drain
    x.fillStyle = '#d9dde2'; x.fillRect(0, 0, S, S);
    const rows = 16, bw = 32;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bw / 2), y = (r * S) / rows;
      for (let q = -1; q < S / bw + 1; q++) {
        const v = 150 + Math.random() * 60;
        x.fillStyle = `rgb(${v - 8},${v - 4},${v + 4})`;
        x.fillRect(q * bw + off + 1.5, y + 1.5, bw - 3, S / rows - 3);
      }
    }
    x.fillStyle = 'rgba(60,66,74,0.35)'; x.fillRect(S * 0.47, 0, S * 0.06, S);
    noise(x, S, S, 2500, 0.1);
  } else if (kind === 'concrete') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    noise(x, S, S, 6000, 0.08);
    x.strokeStyle = 'rgba(0,0,0,0.07)'; x.lineWidth = 2;
    x.strokeRect(0, 0, S, S);
  } else if (kind === 'water') {
    const g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#dfefff');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
      const px = Math.random() * S, py = Math.random() * S;
      x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + 8, py - 4, px + 16, py); x.stroke();
    }
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

// Road ribbon texture: u across the road (0..1), v along the road (1 unit = 10 m)
export function roadTexture() {
  if (cache.has('road')) return cache.get('road');
  const W = 128, H = 256;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 5000, 0.22);
  // markings are drawn as separate geometry (markings.js) so they can stop at junctions
  const t = tex(c);
  cache.set('road', t);
  return t;
}

// ---------- POI icons ----------
export const POI_CATS = {
  convenience: { label: 'Convenience store', short: 'Convenience', color: '#16a34a' },
  supermarket: { label: 'Supermarket', short: 'Groceries', color: '#0f9f8f' },
  food: { label: 'Restaurant', short: 'Food', color: '#ea580c' },
  fastfood: { label: 'Fast food', short: 'Fast food', color: '#dc2626' },
  cafe: { label: 'Cafe', short: 'Coffee', color: '#92400e' },
  pharmacy: { label: 'Pharmacy', short: 'Pharmacy', color: '#db2777' },
  health: { label: 'Medical', short: 'Health', color: '#e11d48' },
  atm: { label: 'Bank / ATM', short: 'Bank & ATM', color: '#2563eb' },
  post: { label: 'Post office', short: 'Post', color: '#b91c1c' },
  library: { label: 'Library', short: 'Library', color: '#7c3aed' },
  books: { label: 'Bookshop', short: 'Books', color: '#6d28d9' },
  gym: { label: 'Gym / pool', short: 'Gym', color: '#0369a1' },
  bar: { label: 'Bar / pub', short: 'Bars', color: '#a21caf' },
  police: { label: 'Police', short: 'Police', color: '#1e3a8a' },
  toilets: { label: 'Public toilets', short: 'Toilets', color: '#475569' },
  park: { label: 'Park / garden', short: 'Parks', color: '#2f855a' },
};

export function drawGlyph(x, cat, cx, cy, s) {
  // s = half-size of the glyph box; white strokes on coloured disc
  x.save();
  x.translate(cx, cy);
  x.strokeStyle = '#fff'; x.fillStyle = '#fff';
  x.lineWidth = s * 0.16; x.lineCap = 'round'; x.lineJoin = 'round';
  const L = (a, b, c, d) => { x.beginPath(); x.moveTo(a * s, b * s); x.lineTo(c * s, d * s); x.stroke(); };
  switch (cat) {
    case 'food': // fork + knife
      L(-0.35, -0.7, -0.35, 0.7); L(-0.55, -0.7, -0.55, -0.25); L(-0.15, -0.7, -0.15, -0.25);
      x.beginPath(); x.arc(-0.35 * s, -0.25 * s, 0.2 * s, 0, Math.PI); x.stroke();
      x.beginPath(); x.moveTo(0.4 * s, 0.7 * s); x.lineTo(0.4 * s, -0.7 * s); x.quadraticCurveTo(0.75 * s, -0.3 * s, 0.4 * s, 0.05 * s); x.stroke();
      break;
    case 'fastfood': // burger
      x.beginPath(); x.arc(0, -0.05 * s, 0.6 * s, Math.PI, 0); x.closePath(); x.fill();
      x.fillRect(-0.62 * s, 0.1 * s, 1.24 * s, 0.14 * s);
      x.beginPath(); x.roundRect(-0.6 * s, 0.32 * s, 1.2 * s, 0.28 * s, 0.1 * s); x.fill();
      break;
    case 'cafe': // cup
      x.beginPath(); x.moveTo(-0.55 * s, -0.25 * s); x.lineTo(0.35 * s, -0.25 * s); x.lineTo(0.25 * s, 0.55 * s); x.lineTo(-0.45 * s, 0.55 * s); x.closePath(); x.fill();
      x.beginPath(); x.arc(0.42 * s, 0.08 * s, 0.2 * s, -Math.PI / 2, Math.PI / 2); x.stroke();
      L(-0.25, -0.75, -0.2, -0.45); L(0.05, -0.75, 0.1, -0.45);
      break;
    case 'convenience': // shopping bag
      x.beginPath(); x.roundRect(-0.55 * s, -0.25 * s, 1.1 * s, 0.95 * s, 0.1 * s); x.fill();
      x.beginPath(); x.arc(0, -0.25 * s, 0.3 * s, Math.PI, 0); x.stroke();
      break;
    case 'supermarket': // trolley
      x.beginPath(); x.moveTo(-0.75 * s, -0.55 * s); x.lineTo(-0.5 * s, -0.55 * s); x.lineTo(-0.3 * s, 0.25 * s); x.lineTo(0.5 * s, 0.25 * s); x.lineTo(0.65 * s, -0.35 * s); x.lineTo(-0.42 * s, -0.35 * s); x.stroke();
      x.beginPath(); x.arc(-0.22 * s, 0.55 * s, 0.13 * s, 0, 7); x.fill();
      x.beginPath(); x.arc(0.42 * s, 0.55 * s, 0.13 * s, 0, 7); x.fill();
      break;
    case 'pharmacy': case 'health': // cross
      x.fillRect(-0.18 * s, -0.62 * s, 0.36 * s, 1.24 * s);
      x.fillRect(-0.62 * s, -0.18 * s, 1.24 * s, 0.36 * s);
      break;
    case 'atm': // dollar
      x.font = `900 ${1.5 * s}px Archivo, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('$', 0, 0.06 * s);
      break;
    case 'post': // envelope
      x.strokeRect(-0.65 * s, -0.42 * s, 1.3 * s, 0.9 * s);
      x.beginPath(); x.moveTo(-0.65 * s, -0.42 * s); x.lineTo(0, 0.1 * s); x.lineTo(0.65 * s, -0.42 * s); x.stroke();
      break;
    case 'library': case 'books': // open book
      x.beginPath(); x.moveTo(0, -0.35 * s); x.quadraticCurveTo(-0.35 * s, -0.6 * s, -0.75 * s, -0.45 * s); x.lineTo(-0.75 * s, 0.5 * s); x.quadraticCurveTo(-0.35 * s, 0.35 * s, 0, 0.6 * s); x.quadraticCurveTo(0.35 * s, 0.35 * s, 0.75 * s, 0.5 * s); x.lineTo(0.75 * s, -0.45 * s); x.quadraticCurveTo(0.35 * s, -0.6 * s, 0, -0.35 * s); x.closePath(); x.stroke();
      L(0, -0.35, 0, 0.6);
      break;
    case 'gym': // dumbbell
      L(-0.4, 0, 0.4, 0);
      x.fillRect(-0.72 * s, -0.38 * s, 0.25 * s, 0.76 * s); x.fillRect(0.47 * s, -0.38 * s, 0.25 * s, 0.76 * s);
      break;
    case 'bar': // glass
      x.beginPath(); x.moveTo(-0.55 * s, -0.6 * s); x.lineTo(0.55 * s, -0.6 * s); x.lineTo(0, 0.05 * s); x.closePath(); x.fill();
      L(0, 0.05, 0, 0.6); L(-0.35, 0.62, 0.35, 0.62);
      break;
    case 'police': // shield
      x.beginPath(); x.moveTo(0, -0.7 * s); x.lineTo(0.6 * s, -0.45 * s); x.quadraticCurveTo(0.55 * s, 0.4 * s, 0, 0.72 * s); x.quadraticCurveTo(-0.55 * s, 0.4 * s, -0.6 * s, -0.45 * s); x.closePath(); x.fill();
      break;
    case 'toilets':
      x.font = `800 ${0.95 * s}px Archivo, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('WC', 0, 0.05 * s);
      break;
    case 'tram': // tram front
      x.beginPath(); x.roundRect(-0.5 * s, -0.6 * s, 1 * s, 1.1 * s, 0.2 * s); x.stroke();
      x.fillRect(-0.32 * s, -0.42 * s, 0.64 * s, 0.35 * s);
      L(-0.3, 0.75, -0.15, 0.5); L(0.3, 0.75, 0.15, 0.5); L(0, -0.6, 0, -0.85);
      break;
    case 'train':
      x.beginPath(); x.roundRect(-0.55 * s, -0.7 * s, 1.1 * s, 1.15 * s, 0.35 * s); x.fill();
      x.fillStyle = '#0b2a5c'; x.fillRect(-0.36 * s, -0.48 * s, 0.72 * s, 0.38 * s);
      x.beginPath(); x.arc(-0.28 * s, 0.2 * s, 0.09 * s, 0, 7); x.arc(0.28 * s, 0.2 * s, 0.09 * s, 0, 7); x.fill();
      L(-0.4, 0.8, -0.2, 0.5); L(0.4, 0.8, 0.2, 0.5);
      break;
    case 'park': // tree
      x.beginPath(); x.arc(0, -0.25 * s, 0.5 * s, 0, 7); x.fill();
      x.beginPath(); x.arc(-0.35 * s, 0.05 * s, 0.3 * s, 0, 7); x.arc(0.35 * s, 0.05 * s, 0.3 * s, 0, 7); x.fill();
      x.fillRect(-0.09 * s, 0.1 * s, 0.18 * s, 0.6 * s);
      break;
    case 'residence': // house
      x.beginPath(); x.moveTo(-0.7 * s, -0.05 * s); x.lineTo(0, -0.7 * s); x.lineTo(0.7 * s, -0.05 * s); x.closePath(); x.fill();
      x.fillRect(-0.5 * s, -0.1 * s, 1 * s, 0.75 * s);
      break;
    default: // building / pin
      x.fillRect(-0.5 * s, -0.6 * s, 1 * s, 1.25 * s);
  }
  x.restore();
}

export function poiIconTexture(cat) {
  const key = 'poi-' + cat;
  if (cache.has(key)) return cache.get(key);
  const S = 128;
  const [c, x] = canvas(S, S);
  const col = (POI_CATS[cat] || { color: '#0b2a5c' }).color;
  x.fillStyle = 'rgba(0,0,0,0.25)';
  x.beginPath(); x.arc(S / 2, S / 2 + 3, S / 2 - 6, 0, 7); x.fill();
  x.fillStyle = col;
  x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 8, 0, 7); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 7;
  x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 10, 0, 7); x.stroke();
  drawGlyph(x, cat, S / 2, S / 2, S * 0.26);
  const t = tex(c, false);
  cache.set(key, t);
  return t;
}

// Text label sprite texture (white pill, dark text)
export function labelTexture(text, sub, color = '#0b1f4d') {
  const key = 'lbl-' + text + '|' + (sub || '') + color;
  if (cache.has(key)) return cache.get(key);
  const font = '700 40px Archivo, "Helvetica Neue", Arial, sans-serif';
  const subFont = '500 28px Archivo, "Helvetica Neue", Arial, sans-serif';
  const [m, mx] = canvas(8, 8);
  mx.font = font;
  let w = mx.measureText(text).width;
  if (sub) { mx.font = subFont; w = Math.max(w, mx.measureText(sub).width); }
  const W = Math.min(1024, Math.ceil(w + 56)), H = sub ? 112 : 72;
  const [c, x] = canvas(W, H + 14);
  x.fillStyle = 'rgba(8,20,50,0.25)';
  x.beginPath(); x.roundRect(4, 6, W - 8, H, 22); x.fill();
  x.fillStyle = 'rgba(255,255,255,0.96)';
  x.beginPath(); x.roundRect(2, 2, W - 4, H, 22); x.fill();
  x.fillStyle = color;
  x.fillRect(2, 14, 8, H - 24);
  x.fillStyle = '#0b1530';
  x.font = font; x.textBaseline = 'middle';
  x.fillText(text, 26, sub ? 38 : H / 2 + 2, W - 40);
  if (sub) {
    x.fillStyle = '#4a5878'; x.font = subFont;
    x.fillText(sub, 26, 82, W - 40);
  }
  // pointer
  x.fillStyle = 'rgba(255,255,255,0.96)';
  x.beginPath(); x.moveTo(W / 2 - 12, H); x.lineTo(W / 2 + 12, H); x.lineTo(W / 2, H + 12); x.fill();
  const t = tex(c, false);
  t.userData = { w: W, h: H + 14 };
  cache.set(key, t);
  return t;
}

// Building name sign: navy plaque with white lettering and the building number.
export function signTexture(name, num) {
  const W = 512, H = 112;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#0b1f4d'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff'; x.fillRect(0, H - 6, W, 6);
  let left = 22;
  if (num) {
    x.fillStyle = '#ffffff'; x.beginPath(); x.roundRect(16, 18, 92, 76, 10); x.fill();
    x.fillStyle = '#0b1f4d'; x.font = '800 44px Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(num, 62, 58, 80);
    left = 128;
  }
  x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = '#ffffff';
  let size = 60;
  x.font = `700 ${size}px Archivo, Arial, sans-serif`;
  while (x.measureText(name).width > W - left - 20 && size > 22) { size -= 2; x.font = `700 ${size}px Archivo, Arial, sans-serif`; }
  x.fillText(name, left, 56, W - left - 16);
  const t = tex(c, false);
  t.anisotropy = 4;
  return t;
}

// A few generic campus noticeboard posters (made up, no real events or logos).
const POSTERS = [
  ['#ff5a3c', '#fff7ed', 'CLUBS', 'WEEK', 'Find your people'],
  ['#2563eb', '#eff6ff', 'FREE', 'BBQ', 'Thursday 12pm, South Lawn'],
  ['#16a34a', '#f0fdf4', 'STUDY', 'LATE', 'Libraries open till 10pm'],
  ['#7c3aed', '#f5f3ff', 'O-WEEK', 'HELLO!', 'Welcome to campus'],
  ['#0891b2', '#ecfeff', 'TALK TO', 'SOMEONE', 'Free student counselling'],
  ['#f59e0b', '#fffbeb', 'GIG', 'NIGHT', 'Live music, Friday'],
];
export function posterTexture(i) {
  const key = 'poster-' + i;
  if (cache.has(key)) return cache.get(key);
  const [bg, fg, a, b, sub] = POSTERS[i % POSTERS.length];
  const W = 128, H = 180;
  const [c, x] = canvas(W, H);
  x.fillStyle = fg; x.fillRect(0, 0, W, H);
  x.fillStyle = bg; x.fillRect(6, 6, W - 12, 112);
  x.fillStyle = 'rgba(255,255,255,.25)';
  x.beginPath(); x.arc(W - 20, 30, 34, 0, 7); x.fill();
  x.fillStyle = '#ffffff'; x.font = '900 26px Archivo, Arial, sans-serif'; x.textAlign = 'center';
  x.fillText(a, W / 2, 56, W - 20); x.fillText(b, W / 2, 90, W - 20);
  x.fillStyle = '#1f2937'; x.font = '600 11px Archivo, Arial, sans-serif';
  x.fillText(sub, W / 2, 140, W - 14);
  x.fillStyle = bg; x.fillRect(30, 156, W - 60, 8);
  const t = tex(c, false);
  cache.set(key, t);
  return t;
}

// Blue street-name blade, City of Melbourne style (white text on blue, thin white border)
// Navy campus wayfinding pylon: gate number and street in white
export function gatePylonTexture(gate, street) {
  const key = 'pylon-' + gate;
  if (cache.has(key)) return cache.get(key);
  const W = 128, H = 352;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#0d2c6b'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff'; x.textAlign = 'center';
  x.font = '700 30px Archivo, Arial, sans-serif'; x.fillText(gate, W / 2, 52);
  x.font = '500 15px Archivo, Arial, sans-serif'; x.fillText(street, W / 2, 78);
  x.fillRect(16, 96, W - 32, 2);
  // a walking figure and an arrow into campus
  x.beginPath(); x.arc(W / 2, 140, 9, 0, Math.PI * 2); x.fill();
  x.fillRect(W / 2 - 4, 152, 8, 30);
  x.save(); x.translate(W / 2, 182); x.rotate(0.35); x.fillRect(-3, 0, 6, 26); x.restore();
  x.save(); x.translate(W / 2, 182); x.rotate(-0.35); x.fillRect(-3, 0, 6, 26); x.restore();
  x.beginPath(); x.moveTo(W / 2, 236); x.lineTo(W / 2 + 18, 262); x.lineTo(W / 2 - 18, 262); x.closePath(); x.fill();
  x.fillRect(W / 2 - 5, 260, 10, 22);
  x.font = '500 13px Archivo, Arial, sans-serif'; x.fillText('Pedestrians', W / 2, 312);
  x.fillText('and cyclists', W / 2, 330);
  const t = tex(c, false);
  cache.set(key, t);
  return t;
}

// "Welcome  [shield]  Wominjeka" in white serif on university navy
export function welcomeTexture() {
  if (cache.has('welcome')) return cache.get('welcome');
  const W = 1024, H = 102;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#0d2c6b'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 6, W, 2); x.fillRect(0, H - 8, W, 2);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '600 52px Georgia, "Times New Roman", serif';
  x.fillText('Welcome', W * 0.27, H / 2 + 3);
  x.fillText('Wominjeka', W * 0.72, H / 2 + 3);
  // a plain shield between the words
  const sx = W / 2, sy = 20;
  x.beginPath(); x.moveTo(sx - 20, sy); x.lineTo(sx + 20, sy); x.lineTo(sx + 20, sy + 30);
  x.quadraticCurveTo(sx + 20, sy + 52, sx, sy + 62); x.quadraticCurveTo(sx - 20, sy + 52, sx - 20, sy + 30); x.closePath(); x.fill();
  x.fillStyle = '#0d2c6b'; x.fillRect(sx - 14, sy + 20, 28, 4);
  const t = tex(c, false);
  t.anisotropy = 4;
  cache.set('welcome', t);
  return t;
}

export function streetBladeTexture(name) {
  const key = 'blade-' + name;
  if (cache.has(key)) return cache.get(key);
  const W = 512, H = 96;
  const [c, x] = canvas(W, H);
  x.fillStyle = '#1d4f91'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.strokeRect(7, 7, W - 14, H - 14);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 54;
  const label = name.toUpperCase();
  x.font = `700 ${size}px Archivo, Arial, sans-serif`;
  while (x.measureText(label).width > W - 40 && size > 20) { size -= 2; x.font = `700 ${size}px Archivo, Arial, sans-serif`; }
  x.fillText(label, W / 2, H / 2 + 2, W - 36);
  const t = tex(c, false);
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

// Shopfront fascia: the shop's name in plain lettering on its category colour (no logos)
export function fasciaTexture(name, color) {
  const key = 'fascia-' + name + color;
  if (cache.has(key)) return cache.get(key);
  const W = 512, H = 96;
  const [c, x] = canvas(W, H);
  x.fillStyle = color; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 0, W, 8);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 56;
  x.font = `800 ${size}px Archivo, Arial, sans-serif`;
  while (x.measureText(name).width > W - 36 && size > 18) { size -= 2; x.font = `800 ${size}px Archivo, Arial, sans-serif`; }
  x.fillText(name, W / 2, H / 2 + 3, W - 30);
  const t = tex(c, false);
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

// Road sign faces: 'S' stop (red octagon), 'G' give way (red-rimmed inverted triangle)
export function roadSignTexture(kind) {
  const key = 'roadsign-' + kind;
  if (cache.has(key)) return cache.get(key);
  const S = 256;
  const [c, x] = canvas(S, S);
  x.clearRect(0, 0, S, S);
  if (kind === 'S') {
    const poly = (r, col) => {
      x.beginPath();
      for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; x.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); }
      x.closePath(); x.fillStyle = col; x.fill();
    };
    poly(124, '#ffffff'); poly(114, '#c8102e');
    x.fillStyle = '#ffffff'; x.font = '900 76px Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('STOP', S / 2, S / 2 + 4);
  } else {
    const tri = (inset, col) => { x.beginPath(); x.moveTo(8 + inset, 20 + inset * 0.6); x.lineTo(S - 8 - inset, 20 + inset * 0.6); x.lineTo(S / 2, S - 14 - inset * 1.2); x.closePath(); x.fillStyle = col; x.fill(); };
    tri(0, '#c8102e'); tri(26, '#ffffff');
    x.fillStyle = '#111111'; x.font = '800 30px Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('GIVE', S / 2, 78); x.fillText('WAY', S / 2, 110);
  }
  const t = tex(c, false);
  cache.set(key, t);
  return t;
}
