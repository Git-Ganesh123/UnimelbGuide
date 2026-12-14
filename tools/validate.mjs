// Checks the repo before a pull request: JS syntax, data JSON shape, community.json entries,
// and that no code loads scripts from other websites.
// Usage: node tools/validate.mjs        (Node 18+, no dependencies)
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

let errors = 0;
const fail = (msg) => { errors++; console.error('✗ ' + msg); };
const ok = (msg) => console.log('✓ ' + msg);

// 1. JavaScript parses
for (const f of readdirSync('js').filter((f) => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', 'js/' + f], { stdio: 'pipe' }); }
  catch (e) { fail(`js/${f} has a syntax error:\n${e.stderr}`); }
}
ok('JavaScript files parse');

// 2. Campus data files
const campuses = {};
for (const id of ['parkville', 'southbank']) {
  let d;
  try { d = JSON.parse(readFileSync(`data/${id}.json`, 'utf8')); }
  catch (e) { fail(`data/${id}.json is not valid JSON: ${e.message}`); continue; }
  for (const k of ['origin', 'bounds', 'buildings', 'roads', 'areas', 'pois', 'spawns']) if (!(k in d)) fail(`data/${id}.json is missing "${k}"`);
  if (!d.spawns?.some((s) => s.n === d.default_spawn)) fail(`data/${id}.json: default_spawn "${d.default_spawn}" is not a start point`);
  campuses[id] = d;
  ok(`data/${id}.json: ${d.buildings.length} buildings, ${d.spawns.length} start points, ${d.pois.length} places`);
}

// 3. community.json
const CATS = ['convenience', 'supermarket', 'food', 'fastfood', 'cafe', 'pharmacy', 'health', 'atm', 'post', 'library', 'books', 'gym', 'bar', 'police', 'toilets', 'park'];
const TYPES = ['building', 'residence', 'tram', 'train'];
let c;
try { c = JSON.parse(readFileSync('data/community.json', 'utf8')); }
catch (e) { fail(`data/community.json is not valid JSON: ${e.message}`); c = {}; }
for (const [id, block] of Object.entries(c)) {
  if (id.startsWith('_')) continue;
  const d = campuses[id];
  if (!d) { fail(`community.json: unknown campus "${id}" (use parkville or southbank)`); continue; }
  const [lon0, lat0] = d.origin, kx = Math.cos((lat0 * Math.PI) / 180) * 111320, kz = 110574;
  const [x0, z0, x1, z1] = d.bounds;
  const where = (o, label) => {
    if (typeof o.lat !== 'number' || typeof o.lon !== 'number') return fail(`${label}: lat and lon must be numbers`);
    const x = (o.lon - lon0) * kx, z = -(o.lat - lat0) * kz;
    if (x < x0 || x > x1 || z < z0 || z > z1) fail(`${label}: ${o.lat}, ${o.lon} is outside the ${id} map area (did you swap lat and lon?)`);
  };
  const named = (o, label) => { if (!o.name || typeof o.name !== 'string') fail(`${label}: needs a "name"`); };
  (block.places || []).forEach((p, i) => {
    const label = `community.json ${id}.places[${i}] "${p.name ?? ''}"`;
    named(p, label); where(p, label);
    if (!CATS.includes(p.category)) fail(`${label}: category must be one of ${CATS.join(', ')}`);
  });
  (block.startPoints || []).forEach((s, i) => {
    const label = `community.json ${id}.startPoints[${i}] "${s.name ?? ''}"`;
    named(s, label); where(s, label);
    if (!TYPES.includes(s.type)) fail(`${label}: type must be one of ${TYPES.join(', ')}`);
    if (s.facing !== undefined && (typeof s.facing !== 'number' || s.facing < 0 || s.facing >= 360)) fail(`${label}: facing is a compass bearing, 0 to 359`);
  });
  (block.buildingNotes || []).forEach((b, i) => {
    const label = `community.json ${id}.buildingNotes[${i}]`;
    if (!b.match || !b.note) return fail(`${label}: needs "match" and "note"`);
    if (!d.buildings.some((x) => x.n && x.n.startsWith(b.match))) fail(`${label}: no building name starts with "${b.match}"`);
  });
}
ok('data/community.json checked');

// 4. Safety: the sim runs entirely from this repo. No code from other websites, no eval.
const RISKY = [
  [/\beval\s*\(/, 'uses eval()'],
  [/\bnew\s+Function\s*\(/, 'uses new Function()'],
  [/document\.write\s*\(/, 'uses document.write()'],
  [/(?:import|fetch|importScripts|WebSocket|sendBeacon)\s*\(?\s*['"`](?:https?:|wss?:)?\/\//, 'loads or sends data to another website'],
  [/\bfrom\s+['"`](?:https?:)?\/\//, 'imports code from another website'],
  [/localStorage\.(?:clear)\b|document\.cookie/, 'touches cookies or clears saved settings'],
];
for (const f of readdirSync('js').filter((f) => f.endsWith('.js'))) {
  const src = readFileSync('js/' + f, 'utf8');
  for (const [re, why] of RISKY) if (re.test(src)) fail(`js/${f} ${why}. For safety the sim only runs its own code; ask in your pull request if you really need this.`);
}
const html = readFileSync('index.html', 'utf8');
for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi))
  if (/^(?:https?:)?\/\//i.test(m[1])) fail(`index.html loads a script from another website (${m[1]}). Copy it into vendor/ instead.`);
for (const m of html.matchAll(/<(?:iframe|object|embed)\b/gi)) fail('index.html embeds another page (iframe/object/embed), which is not allowed.');
for (const m of html.matchAll(/\son[a-z]+\s*=\s*["']/gi)) fail(`index.html has an inline event handler (${m[0].trim()}…). Add listeners in js/ instead.`);
ok('No outside code or risky calls');

if (errors) {
  console.error(`\n${errors} problem(s) found. Each line above says what to change.`);
  console.error('Stuck? See "Troubleshooting" in CONTRIBUTING.md, or ask on your pull request.');
  process.exit(1);
}
console.log('\nAll good.');
