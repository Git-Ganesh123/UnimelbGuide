// UniMelb Campus Sim: entry point, render loop, player, camera, controls and UI.
import * as THREE from 'three';
import { World, cleanName } from './world.js';
import { Crowd } from './npcs.js';
import { makePerson, animatePerson, randomLook, SHIRT } from './character.js';
import { Router, RouteLine, routeProgress } from './route.js';
import { CampusMap } from './map.js';
import { POI_CATS, drawGlyph } from './textures.js';
import { initTimetable } from './timetable.js';
import { infoFor } from './info.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (touch) document.body.classList.add('touch');
const lowPower = touch || (navigator.hardwareConcurrency || 8) <= 4;

// ---------------------------------------------------------------- renderer
{
  const t = document.createElement('canvas');
  if (!(t.getContext('webgl2') || t.getContext('webgl'))) {
    $('#startBtn').querySelector('.lbl').textContent = 'This browser has 3D graphics (WebGL) turned off';
    $('#startInfo').textContent = 'Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration on.';
    throw new Error('WebGL unavailable');
  }
}
const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.3 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cfe8fb', 300, 1700);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 6000);
camera.position.set(300, 200, 300);

// Sky: stylised gradient dome; Melbourne's sun sits to the north
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 50), THREE.MathUtils.degToRad(155));
function makeSky(radius) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#1f6fd1') }, mid: { value: new THREE.Color('#5aa7ef') }, hor: { value: new THREE.Color('#cfe8fb') }, sun: { value: sunDir } },
    vertexShader: 'varying vec3 vW; void main(){ vW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sun; varying vec3 vW;
      void main(){ float h = max(vW.y, 0.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.25, h)); c = mix(c, top, smoothstep(0.25, 0.9, h));
        float s = max(dot(normalize(vW), normalize(sun)), 0.0);
        c += vec3(1.0,0.95,0.8) * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.18);
        if (vW.y < 0.0) c = hor;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  m.toneMapped = false;
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), m);
}
const sky = makeSky(5000);
scene.add(sky);
const pmrem = new THREE.PMREMGenerator(renderer);
const skyScene = new THREE.Scene();
skyScene.add(makeSky(100));
const envMap = pmrem.fromScene(skyScene).texture;
window.__envMap = envMap;

const hemi = new THREE.HemisphereLight('#d6ebff', '#a8977a', 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
sun.castShadow = true;
const SH = lowPower ? 55 : 80;
sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 600 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// Soft low-poly clouds
const clouds = new THREE.Group();
{
  // lit mostly by their own glow so the shaded side stays a soft white, never rock-grey
  const cm = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#dde6f0', emissiveIntensity: 0.75, roughness: 1, transparent: true, opacity: 0.92, fog: false });
  const cg = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 22; i++) {
    const c = new THREE.Group();
    // a wide, flat-bottomed bank of puffs reads as a cloud, not a floating lump
    const n = 6 + ((Math.random() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(cg, cm);
      const mid = 1 - Math.abs(k - (n - 1) / 2) / n;
      m.position.set((k - n / 2) * 24 + Math.random() * 10, mid * 14 + Math.random() * 6, (Math.random() - 0.5) * 30);
      m.scale.setScalar((18 + Math.random() * 12) * (0.7 + mid * 0.6));
      m.scale.y *= 0.55;
      c.add(m);
    }
    const a = Math.random() * Math.PI * 2, r = 900 + Math.random() * 1500;
    c.position.set(Math.cos(a) * r, 380 + Math.random() * 160, Math.sin(a) * r);
    clouds.add(c);
  }
  scene.add(clouds);
}

// Waypoint beacon
const beacon = new THREE.Group();
{
  const bm = new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 90, 20, 1, true), bm);
  beam.position.y = 45;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.6, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.85, depthWrite: false }));
  ring.position.y = 0.12;
  beacon.add(beam, ring);
  beacon.userData.ring = ring;
  beacon.visible = false;
  scene.add(beacon);
}

// ---------------------------------------------------------------- state
const state = {
  campus: 'parkville', world: null, data: null, map: null, crowd: null,
  playing: false, view: 'third', spawnTab: 'building', spawn: null, shirt: SHIRT[0],
  player: null, pos: new THREE.Vector3(), vy: 0, onGround: true,
  yaw: 0, pitch: 0.32, dist: 6.5, camD: 6.5, modelYaw: 0, speed: 0,
  waypoint: null, filter: null, intro: 0, introFrom: null, run: false,
  cache: {},
};
const keys = new Set();

// ---------------------------------------------------------------- loading
async function fetchJSON(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !res.body.getReader) return res.json();
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    onProgress(total ? got / total : Math.min(0.95, got / 1.6e6), got);
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

function setLoading(frac, text) {
  $('#loadBar').style.width = Math.round(frac * 100) + '%';
  const b = $('#startBtn');
  b.disabled = frac < 1;
  b.querySelector('.lbl').textContent = frac < 1 ? text : 'Start sim';
}

let directory = {};
let community = null;
const CATS = new Set(['convenience', 'supermarket', 'food', 'fastfood', 'cafe', 'pharmacy', 'health', 'atm', 'post', 'library', 'books', 'gym', 'bar', 'police', 'toilets', 'park']);

// Merge data/community.json (places, start points and notes added by contributors) into a campus.
async function mergeCommunity(id, data) {
  if (data._community) return;
  data._community = true;
  if (community === null) {
    try { community = await fetchJSON('data/community.json', () => {}); } catch (e) { community = {}; }
  }
  const c = community[id];
  if (!c) return;
  const [lon0, lat0] = data.origin;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320, kz = 110574;
  const xy = (o) => [(o.lon - lon0) * kx, -(o.lat - lat0) * kz];
  data.notes = {};
  for (const p of c.places || []) {
    if (!CATS.has(p.category) || typeof p.lat !== 'number') continue;
    const [x, z] = xy(p);
    data.pois.push({ n: String(p.name), c: p.category, x, z, ...(p.note ? { a: String(p.note) } : {}), community: true });
  }
  for (const s of c.startPoints || []) {
    if (!['building', 'residence', 'tram', 'train'].includes(s.type) || typeof s.lat !== 'number') continue;
    const [x, z] = xy(s);
    const yaw = -((s.facing || 0) * Math.PI) / 180;
    data.spawns.push({ n: String(s.name), t: s.type, x, z, yaw, tx: x, tz: z, note: s.note ? String(s.note) : undefined, community: true });
  }
  for (const b of c.buildingNotes || []) if (b.match && b.note) data.notes[String(b.match)] = String(b.note);
}
async function loadCampus(id) {
  state.campus = id;
  setLoading(0, 'Loading campus…');
  if (state.world) { state.world.dispose(); state.world = null; }
  if (state.crowd) { state.crowd.clear(); state.crowd = null; }
  const data = state.cache[id] || (state.cache[id] = await fetchJSON(`data/${id}.json`, (f, got) => setLoading(f * 0.3, `Downloading map data… ${(got / 1e6).toFixed(1)} MB`)));
  if (state.campus !== id) return;
  await mergeCommunity(id, data);
  state.data = data;
  const world = new World(scene, data, { mobile: lowPower });
  state.world = world;
  await world.build((f, msg) => setLoading(0.3 + f * 0.68, msg + '…'));
  if (state.campus !== id) { world.dispose(); return; }
  world.poiFilter = state.filter;
  state.map = new CampusMap(data, id === 'parkville' ? 0.7 : 1.0);
  state.router = new Router(data.roads, (x, z) => world.insideBuilding(x, z));
  setWaypoint(null);
  state.crowd = new Crowd(world, scene, lowPower ? 16 : 42);
  renderSpawnList();
  setLoading(1);
  const def = data.spawns.find((s) => s.n === data.default_spawn) || data.spawns[0];
  if (!state.spawn || state.spawn.campus !== id) selectSpawn(def);
}

// ---------------------------------------------------------------- menu
const TYPE_META = {
  building: { label: 'University building', color: '#2b56a8', glyph: 'building' },
  residence: { label: 'Residence', color: '#c2763f', glyph: 'residence' },
  train: { label: 'Train station', color: '#0b4ea2', glyph: 'train' },
  tram: { label: 'Tram stop', color: '#1f8a4c', glyph: 'tram' },
};

function spawnSub(s) {
  if (s.note) return s.note;
  if (s.t === 'residence') {
    const k = s.rk === 'commercial' ? 'Commercial student housing' : s.rk === 'college' ? 'Residential college' : 'University residence';
    return s.beds ? `${k} · ${s.beds} beds` : k;
  }
  if (s.t === 'building') {
    const e = s.d && directory[s.d];
    if (e && e.inside.length) return `Building ${s.d} · ${e.inside.map((x) => x.name).slice(0, 2).join(', ')}`;
    return s.d ? `Building ${s.d}` : TYPE_META.building.label;
  }
  return TYPE_META[s.t].label;
}

function glyphCanvas(kind, color, size = 28) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.beginPath(); x.roundRect(0, 0, size * 2, size * 2, size * 0.5); x.fill();
  drawGlyph(x, kind, size, size, size * 0.62);
  return c;
}

function renderSpawnList() {
  const ul = $('#spawnList');
  const q = $('#spawnSearch').value.trim().toLowerCase();
  const list = state.data.spawns.filter((s) => (q ? true : s.t === state.spawnTab) && (!q || s.n.toLowerCase().includes(q) || spawnSub(s).toLowerCase().includes(q)));
  const addr = (n) => (/^\d/.test(n) ? 1 : 0);
  list.sort((a, b) => addr(a.n) - addr(b.n) || cleanName(a.n).localeCompare(cleanName(b.n), undefined, { numeric: true }));
  ul.replaceChildren(...list.slice(0, 250).map((s) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.dataset.n = s.n;
    li.setAttribute('aria-selected', state.spawn && state.spawn.n === s.n ? 'true' : 'false');
    const ic = glyphCanvas(TYPE_META[s.t].glyph, TYPE_META[s.t].color, 14);
    ic.className = 'ic';
    const div = document.createElement('div');
    const b = document.createElement('span'); b.textContent = cleanName(s.n);
    const sm = document.createElement('small'); sm.textContent = spawnSub(s);
    div.append(b, sm);
    li.append(ic, div);
    li.onclick = () => selectSpawn(s);
    li.ondblclick = () => startSim();
    return li;
  }));
  if (!list.length) {
    const li = document.createElement('li'); li.textContent = 'No matches on this campus.'; ul.append(li);
  }
}

function selectSpawn(s) {
  state.spawn = { ...s, campus: state.campus };
  $('#startInfo').textContent = 'Starting at ' + cleanName(s.n) + ' · ' + spawnSub(s);
  for (const li of $('#spawnList').children) {
    const on = li.dataset.n === s.n;
    li.setAttribute('aria-selected', on ? 'true' : 'false');
  }
}

$('#campusSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $('#campusSeg').children) x.setAttribute('aria-selected', x === b ? 'true' : 'false');
  if (b.dataset.campus !== state.campus) { state.spawn = null; loadCampus(b.dataset.campus); }
});
$('#spawnTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.spawnTab = b.dataset.t;
  for (const x of $('#spawnTabs').children) x.classList.toggle('on', x === b);
  $('#spawnSearch').value = '';
  if (state.data) renderSpawnList();
});
$('#spawnSearch').addEventListener('input', () => state.data && renderSpawnList());
$('#viewSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.view = b.dataset.view;
  for (const x of $('#viewSeg').children) x.setAttribute('aria-selected', x === b ? 'true' : 'false');
});
{
  const sw = $('#shirtSwatches');
  for (const c of SHIRT.slice(0, 8)) {
    const b = document.createElement('button');
    b.style.background = c;
    b.setAttribute('aria-label', 'Shirt colour ' + c);
    b.setAttribute('aria-pressed', c === state.shirt ? 'true' : 'false');
    b.onclick = () => { state.shirt = c; for (const x of sw.children) x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); };
    sw.append(b);
  }
}
$('#startBtn').addEventListener('click', () => startSim());

// Split the intro note into words so they can float in one after another
{
  let i = 0;
  for (const el of document.querySelectorAll('#intro p')) {
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    words.forEach((w, k) => {
      const s = document.createElement('span');
      s.className = 'w'; s.style.setProperty('--i', i++);
      s.textContent = w + (k < words.length - 1 ? ' ' : '');
      el.append(s);
    });
  }
}

// Feature suggestions go to a private form in a new tab, so the sim keeps running
const IDEAS_FORM = 'https://tally.so/r/0VMVOP';
$('#btnIdea')?.addEventListener('click', () => window.open(IDEAS_FORM, '_blank', 'noopener'));

function startSim() {
  if (!state.world || !state.spawn) return;
  if (state.player) scene.remove(state.player);
  const look = randomLook();
  look.shirt = state.shirt; look.pack = true; look.scale = 1;
  state.player = makePerson(look, true);
  scene.add(state.player);
  teleport(state.spawn.x, state.spawn.z, state.spawn.yaw);
  state.introFrom = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  state.intro = 1.0;
  state.pitch = state.view === 'third' ? 0.32 : -0.05;
  state.playing = true;
  $('#menu').classList.add('hide');
  setTimeout(() => { if (state.playing) $('#menu').hidden = true; }, 600);
  $('#hud').hidden = false;
  $('#placeKicker').textContent = state.data.title + ' campus';
  toast(cleanName(state.spawn.n));
  const hint = $('#hint'); hint.classList.add('fade');
  if (!state.hasMoved) { const mh = $('#moveHint'); mh.hidden = false; mh.classList.remove('fade'); }
}

function openMenu() {
  state.playing = false;
  closePanels();
  $('#hud').hidden = true;
  $('#menu').hidden = false;
  requestAnimationFrame(() => $('#menu').classList.remove('hide'));
  renderSpawnList();
}

function teleport(x, z, yaw) {
  state.pos.set(x, 0, z);
  if (yaw !== undefined) { state.yaw = yaw; state.modelYaw = yaw + Math.PI; }
  state.vy = 0;
  if (state.crowd) state.crowd.clear();
}

// ---------------------------------------------------------------- HUD helpers
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

const routeLine = new RouteLine(scene);
let routeT = 0;
// One route per destination: it stays put while you follow it and is only worked out
// again if you wander well away from it.
function updateRoute(force) {
  if (!state.waypoint || !state.router) { routeLine.set(null); state.route = null; return; }
  const { x, z } = state.pos;
  if (!force && state.route) {
    const pr = routeProgress(state.route, x, z);
    state.routeLeft = pr.total - pr.along + pr.d;
    if (pr.d < 25) return;
  }
  const pts = state.router.route(x, z, state.waypoint.x, state.waypoint.z);
  state.route = pts;
  state.routeLeft = pts ? routeProgress(pts, x, z).total : null;
  routeLine.set(pts && Math.hypot(state.waypoint.x - x, state.waypoint.z - z) > 10 ? pts : null);
}

function setWaypoint(wp) {
  state.waypoint = wp;
  if (state.router) updateRoute(true);
  $('#waypoint').hidden = !wp;
  beacon.visible = !!wp;
  if (wp) {
    beacon.position.set(wp.x, 0, wp.z);
    $('#wpName').textContent = wp.n;
    $('#mapTeleport').disabled = false;
  } else $('#mapTeleport').disabled = true;
}
$('#wpClear').onclick = () => setWaypoint(null);

function closePanels() {
  $('#nearby').hidden = true;
  $('#mapView').hidden = true;
  $('#timetable').hidden = true;
  $('#about').hidden = true;
  $('#btnTimetable').classList.remove('on');
  $('#btnNearby').classList.remove('on');
  $('#btnMap').classList.remove('on');
}
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) { $('#' + c.dataset.close).hidden = true; for (const b of ['#btnNearby', '#btnMap', '#btnTimetable']) $(b).classList.remove('on'); }
});

function toggleView() {
  state.view = state.view === 'third' ? 'first' : 'third';
  for (const x of $('#viewSeg').children) x.setAttribute('aria-selected', x.dataset.view === state.view ? 'true' : 'false');
  state.pitch = state.view === 'third' ? 0.32 : -0.05;
  toast(state.view === 'third' ? 'Third-person view' : 'First-person view');
}
$('#btnView').onclick = toggleView;
$('#btnMenu').onclick = openMenu;
$('#btnNearby').onclick = () => { const open = $('#nearby').hidden; closePanels(); if (open) { $('#nearby').hidden = false; $('#btnNearby').classList.add('on'); renderNearby(); } };
$('#btnMap').onclick = () => { const open = $('#mapView').hidden; closePanels(); if (open) openBigMap(); };
// ---------------------------------------------------------------- drive your own car
function setDriving(on) {
  state.driving = on;
  $('#btnDrive').classList.toggle('on', on);
  $('#btnDrive').querySelector('span').textContent = on ? 'Walk' : 'Drive';
  if (on && !state.myCar) {
    const g = state.world.street.carGeo;
    state.myCar = new THREE.Group();
    const body = new THREE.Mesh(g.body, new THREE.MeshStandardMaterial({ color: '#0b4ea2', roughness: 0.35, metalness: 0.4 }));
    const dark = new THREE.Mesh(g.dark, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2 }));
    body.castShadow = dark.castShadow = true;
    state.myCar.add(body, dark);
    scene.add(state.myCar);
  }
  if (state.myCar) state.myCar.visible = on;
  state.dist = on ? 9.5 : 6.5;
  toast(on ? 'Driving: same controls, a bit faster. Keep left!' : 'Back on foot');
}
$('#btnDrive').onclick = () => setDriving(!state.driving);

const timetable = initTimetable({ $, state, setWaypoint, toast, closePanels, touch });
$('#btnTimetable').onclick = () => { const open = $('#timetable').hidden; closePanels(); if (open) { timetable.open(); $('#btnTimetable').classList.add('on'); } };
$('#minimap').onclick = () => { closePanels(); openBigMap(); };

// ---------------------------------------------------------------- nearby drawer
const CHIP_ORDER = ['convenience', 'supermarket', 'food', 'cafe', 'fastfood', 'pharmacy', 'atm', 'post', 'library', 'books', 'park', 'gym', 'health', 'bar', 'toilets', 'police'];
let nearCat = null;
{
  const chips = $('#chips');
  const all = document.createElement('button');
  all.textContent = 'All'; all.className = 'on'; all.dataset.c = '';
  chips.append(all);
  for (const c of [...CHIP_ORDER, 'stops', 'homes']) {
    const b = document.createElement('button');
    b.dataset.c = c;
    const i = document.createElement('i');
    i.style.background = c === 'stops' ? '#1f8a4c' : c === 'homes' ? '#c2763f' : POI_CATS[c].color;
    b.append(i, document.createTextNode(c === 'stops' ? 'Tram & train' : c === 'homes' ? 'Residences' : POI_CATS[c].short));
    chips.append(b);
  }
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    nearCat = b.dataset.c || null;
    for (const x of chips.children) x.classList.toggle('on', x === b);
    const f = nearCat && POI_CATS[nearCat] ? new Set([nearCat]) : null;
    state.filter = f;
    if (state.world) state.world.poiFilter = f;
    renderNearby();
  });
  $('#nearSearch').addEventListener('input', renderNearby);
}

function placesForList() {
  const d = state.data;
  const out = [];
  for (const p of d.pois) out.push({ n: p.n, c: p.c, x: p.x, z: p.z, sub: (POI_CATS[p.c] || {}).label + (p.a ? ' · ' + p.a : '') });
  for (const s of d.spawns) {
    if (s.t === 'tram' || s.t === 'train') out.push({ n: s.n, c: 'stops', glyph: s.t, color: TYPE_META[s.t].color, x: s.tx, z: s.tz, sub: TYPE_META[s.t].label });
    else if (s.t === 'residence') out.push({ n: s.n, c: 'homes', glyph: 'residence', color: TYPE_META.residence.color, x: s.x, z: s.z, sub: spawnSub(s) });
    else out.push({ n: cleanName(s.n), c: 'uni', glyph: 'building', color: TYPE_META.building.color, x: s.x, z: s.z, sub: spawnSub(s) });
  }
  return out;
}

function bearingArrow(x, z) {
  const ang = Math.atan2(x - state.pos.x, -(z - state.pos.z)); // clockwise from north
  const heading = -state.yaw;
  return ang - heading;
}

function renderNearby() {
  if (!state.data) return;
  const q = $('#nearSearch').value.trim().toLowerCase();
  let list = placesForList().filter((p) => (!nearCat || p.c === nearCat) && (!q || p.n.toLowerCase().includes(q) || (p.sub || '').toLowerCase().includes(q)));
  if (!nearCat && !q) list = list.filter((p) => p.c !== 'uni');
  for (const p of list) p.d = Math.hypot(p.x - state.pos.x, p.z - state.pos.z);
  list.sort((a, b) => a.d - b.d);
  const ul = $('#nearList');
  ul.replaceChildren(...list.slice(0, 40).map((p) => {
    const li = document.createElement('li');
    const cat = POI_CATS[p.c];
    li.append(glyphCanvas(p.glyph || p.c, p.color || (cat && cat.color) || '#334155', 15));
    const div = document.createElement('div');
    const b = document.createElement('span'); b.textContent = p.n;
    const sm = document.createElement('small'); sm.textContent = p.sub || '';
    div.append(b, sm);
    const em = document.createElement('em');
    const ar = document.createElement('span'); ar.textContent = '↑';
    ar.style.transform = `rotate(${bearingArrow(p.x, p.z)}rad)`;
    em.append(ar, document.createTextNode(fmtDist(p.d)));
    li.append(div, em);
    li.onclick = () => { setWaypoint({ n: p.n, x: p.x, z: p.z }); toast('Destination set: ' + p.n); if (touch) closePanels(); };
    return li;
  }));
}

function fmtDist(d) {
  const mins = Math.max(1, Math.round(d / 80));
  return d < 1000 ? `${Math.round(d / 5) * 5} m · ${mins} min` : `${(d / 1000).toFixed(1)} km · ${mins} min`;
}

// ---------------------------------------------------------------- big map
const big = { canvas: $('#bigMap'), zoom: 1, cx: 0, cz: 0, drag: null, pointers: new Map() };
function openBigMap() {
  $('#mapView').hidden = false;
  $('#btnMap').classList.add('on');
  const c = big.canvas;
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  const m = state.map;
  big.zoom = Math.min(c.width / m.canvas.width, c.height / m.canvas.height) * 2.2;
  big.cx = state.pos.x; big.cz = state.pos.z;
  drawBigMap();
}
function drawBigMap() {
  const c = big.canvas, g = c.getContext('2d'), m = state.map;
  g.fillStyle = '#e8e3d8'; g.fillRect(0, 0, c.width, c.height);
  g.save();
  g.translate(c.width / 2, c.height / 2);
  g.scale(big.zoom, big.zoom);
  const [mx, mz] = m.w2m(big.cx, big.cz);
  g.translate(-mx, -mz);
  g.imageSmoothingEnabled = true;
  g.drawImage(m.canvas, 0, 0);
  const z = big.zoom, dpr = devicePixelRatio;
  for (const p of state.data.pois) {
    if (state.filter && !state.filter.has(p.c)) continue;
    const [qx, qz] = m.w2m(p.x, p.z);
    g.fillStyle = POI_CATS[p.c].color;
    g.beginPath(); g.arc(qx, qz, (4 * dpr) / z, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = (1.4 * dpr) / z; g.stroke();
  }
  for (const s of state.data.spawns) {
    if (s.t !== 'tram' && s.t !== 'train') continue;
    const [qx, qz] = m.w2m(s.tx, s.tz);
    g.fillStyle = TYPE_META[s.t].color;
    const r = ((s.t === 'train' ? 7 : 5) * dpr) / z;
    g.fillRect(qx - r, qz - r, r * 2, r * 2);
  }
  // labels for uni buildings & residences when zoomed in
  if (z > 0.9 * dpr) {
    g.font = `700 ${(12 * dpr) / z}px Archivo, Arial`;
    g.textAlign = 'center'; g.fillStyle = '#0b1f4d'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = (3 * dpr) / z;
    for (const s of state.data.spawns) {
      if (s.t !== 'building' && s.t !== 'residence') continue;
      const [qx, qz] = m.w2m(s.tx, s.tz);
      const t = cleanName(s.n);
      g.strokeText(t, qx, qz); g.fillText(t, qx, qz);
    }
  }
  if (state.route) {
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [w, col] of [[9, 'rgba(255,255,255,.9)'], [5, '#2563eb']]) {
      g.strokeStyle = col; g.lineWidth = (w * dpr) / z; g.beginPath();
      for (let i = 0; i < state.route.length; i += 2) { const [qx, qz] = m.w2m(state.route[i], state.route[i + 1]); i ? g.lineTo(qx, qz) : g.moveTo(qx, qz); }
      g.stroke();
    }
  }
  if (state.waypoint) {
    const [wx, wz] = m.w2m(state.waypoint.x, state.waypoint.z);
    g.fillStyle = '#ff5a3c';
    g.beginPath(); g.arc(wx, wz, (9 * dpr) / z, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(wx, wz, (3.5 * dpr) / z, 0, 7); g.fill();
  }
  const [px, pz] = m.w2m(state.pos.x, state.pos.z);
  g.translate(px, pz); g.rotate(-state.yaw); g.scale(dpr / z, dpr / z);
  g.fillStyle = '#ff5a3c'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function mapToWorld(clientX, clientY) {
  const c = big.canvas, m = state.map, dpr = devicePixelRatio;
  const sx = (clientX * dpr - c.width / 2) / big.zoom, sz = (clientY * dpr - c.height / 2) / big.zoom;
  const [mx, mz] = m.w2m(big.cx, big.cz);
  return m.m2w(mx + sx, mz + sz);
}
big.canvas.addEventListener('pointerdown', (e) => {
  big.canvas.setPointerCapture(e.pointerId);
  big.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
});
big.canvas.addEventListener('pointermove', (e) => {
  const p = big.pointers.get(e.pointerId); if (!p) return;
  if (big.pointers.size === 2) {
    const [a, b] = [...big.pointers.values()];
    const d0 = Math.hypot(a.x - b.x, a.y - b.y);
    p.x = e.clientX; p.y = e.clientY;
    const d1 = Math.hypot(a.x - b.x, a.y - b.y);
    if (d0 > 0) big.zoom = Math.max(0.15, Math.min(12, big.zoom * (d1 / d0)));
  } else {
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    const k = devicePixelRatio / big.zoom / state.map.S;
    big.cx -= dx * k; big.cz -= dy * k;
  }
  drawBigMap();
});
big.canvas.addEventListener('pointerup', (e) => {
  const p = big.pointers.get(e.pointerId);
  big.pointers.delete(e.pointerId);
  if (p && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6 && big.pointers.size === 0) {
    const [x, z] = mapToWorld(e.clientX, e.clientY);
    const nb = state.world.nearestBuilding(x, z, 25);
    let name = nb ? cleanName(nb.b.n) : null;
    if (!name) {
      let bp = null, bd = 30;
      for (const q of state.data.pois) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; bp = q; } }
      name = bp ? bp.n : 'Dropped pin';
    }
    setWaypoint({ n: name, x, z });
    drawBigMap();
  }
});
big.canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  big.zoom = Math.max(0.15, Math.min(12, big.zoom * Math.exp(-e.deltaY * 0.0015)));
  drawBigMap();
}, { passive: false });
$('#mapTeleport').onclick = () => {
  if (!state.waypoint) return;
  // land on a free spot next to the destination
  let { x, z } = state.waypoint;
  for (let r = 0; r < 40 && state.world.hitsBuilding(x, z, 0.6); r += 2) {
    let ok = false;
    for (let a = 0; a < 16 && !ok; a++) {
      const tx = state.waypoint.x + Math.cos(a * 0.39) * r, tz = state.waypoint.z + Math.sin(a * 0.39) * r;
      if (!state.world.hitsBuilding(tx, tz, 0.6)) { x = tx; z = tz; ok = true; }
    }
    if (ok) break;
  }
  teleport(x, z);
  closePanels();
  toast('Teleported to ' + state.waypoint.n);
};

// ---------------------------------------------------------------- input
const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run', KeyQ: 'tl', KeyE: 'tr', Space: 'jump' };
addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (!state.playing) { if (e.code === 'Enter' && !$('#startBtn').disabled) startSim(); return; }
  const k = KEYMAP[e.code];
  if (k) { keys.add(k); e.preventDefault(); }
  if (e.code === 'KeyV') toggleView();
  if (e.code === 'KeyM') $('#btnMap').click();
  if (e.code === 'KeyN') $('#btnNearby').click();
  if (e.code === 'KeyT') $('#btnTimetable').click();
  if (e.code === 'KeyC') $('#btnDrive').click();
  if (e.code === 'Escape') { if (!$('#mapView').hidden || !$('#nearby').hidden) closePanels(); else openMenu(); }
});
// walking speed multiplier (saved between visits)
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
state.speedMul = (() => { const v = parseFloat(localStorage.getItem('walkSpeed')); return SPEEDS.includes(v) ? v : 1; })();
function setSpeed(step) {
  const i = Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(state.speedMul) + step));
  state.speedMul = SPEEDS[i];
  try { localStorage.setItem('walkSpeed', String(state.speedMul)); } catch (e) { /* private mode */ }
  $('#spdVal').textContent = state.speedMul + '×';
  $('#spdDown').disabled = i === 0;
  $('#spdUp').disabled = i === SPEEDS.length - 1;
  if (step) toast('Walk speed ' + state.speedMul + '×');
}
setSpeed(0);
$('#spdDown').onclick = () => setSpeed(-1);
$('#spdUp').onclick = () => setSpeed(1);
addEventListener('keydown', (e) => {
  if (!state.playing || e.target.tagName === 'INPUT') return;
  if (e.code === 'BracketLeft' || e.code === 'Minus' || e.code === 'NumpadSubtract') setSpeed(-1);
  if (e.code === 'BracketRight' || e.code === 'Equal' || e.code === 'NumpadAdd') setSpeed(1);
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
addEventListener('blur', () => keys.clear());

const look = { id: null, x: 0, y: 0 };
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const cvs = renderer.domElement;
cvs.addEventListener('pointerdown', (e) => {
  if (!state.playing) return;
  if (e.pointerType === 'touch' && e.clientX < innerWidth / 2 && e.clientY > innerHeight * 0.45) return; // joystick zone handles it
  look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
  cvs.setPointerCapture(e.pointerId);
});
cvs.addEventListener('pointermove', (e) => {
  if (e.pointerId !== look.id) return;
  const k = e.pointerType === 'touch' ? 0.0065 : 0.0045;
  state.yaw -= (e.clientX - look.x) * k;
  state.pitch += (state.view === 'first' ? -1 : 1) * (e.clientY - look.y) * k;
  look.x = e.clientX; look.y = e.clientY;
});
const endLook = (e) => { if (e.pointerId === look.id) look.id = null; };
cvs.addEventListener('pointerup', endLook);
cvs.addEventListener('pointercancel', endLook);
cvs.addEventListener('wheel', (e) => { state.dist = Math.max(2.5, Math.min(18, state.dist * Math.exp(e.deltaY * 0.001))); }, { passive: true });

const jz = $('#joyZone'), jb = $('#joy'), jk = $('#joy i');
jz.addEventListener('pointerdown', (e) => {
  joy.id = e.pointerId;
  jz.setPointerCapture(e.pointerId);
  const r = jb.getBoundingClientRect();
  joy.ox = r.left + r.width / 2; joy.oy = r.top + r.height / 2;
  moveJoy(e);
});
function moveJoy(e) {
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
  const l = Math.hypot(dx, dy), max = 56;
  if (l > max) { dx *= max / l; dy *= max / l; }
  joy.x = dx / max; joy.y = dy / max;
  jk.style.transform = `translate(${dx}px, ${dy}px)`;
}
jz.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) moveJoy(e); });
const endJoy = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; jk.style.transform = ''; };
jz.addEventListener('pointerup', endJoy);
jz.addEventListener('pointercancel', endJoy);
$('#tRun').onclick = () => { state.run = !state.run; $('#tRun').classList.toggle('on', state.run); };
$('#tJump').onpointerdown = () => { keys.add('jump'); setTimeout(() => keys.delete('jump'), 120); };

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (!$('#mapView').hidden) openBigMap();
});

// ---------------------------------------------------------------- simulation
const tmpV = new THREE.Vector3(), tmpT = new THREE.Vector3();
let hudT = 0, miniT = 0, nearT = 0, lastNear = -2, arrived = false;

function updatePlayer(dt) {
  const w = state.world;
  let f = 0, s = 0;
  if (keys.has('f')) f += 1;
  if (keys.has('b')) f -= 1;
  if (keys.has('l')) s -= 1;
  if (keys.has('r')) s += 1;
  if (keys.has('tl')) state.yaw += dt * 1.8;
  if (keys.has('tr')) state.yaw -= dt * 1.8;
  if (joy.id !== null) { f = -joy.y; s = joy.x; }
  const mag = Math.min(1, Math.hypot(f, s));
  const running = keys.has('run') || state.run;
  const target = mag * (running ? 7.5 : 3.4) * state.speedMul * (state.driving ? 2.2 : 1);
  state.speed += (target - state.speed) * Math.min(1, dt * 10);
  if (mag > 0.05 && !state.hasMoved) {
    state.hasMoved = true;
    const mh = $('#moveHint'); mh.classList.add('fade');
    setTimeout(() => { mh.hidden = true; }, 700);
    const hint = $('#hint'); hint.classList.remove('fade');
    setTimeout(() => hint.classList.add('fade'), 7000);
  }
  if (mag > 0.05) {
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
    let mx = fx * f + rx * s, mz = fz * f + rz * s;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const step = state.speed * dt;
    const n = Math.ceil(step / 0.25);
    for (let i = 0; i < n; i++) {
      state.pos.x += (mx * step) / n; state.pos.z += (mz * step) / n;
      w.collide(state.pos, state.driving ? 1.1 : 0.38);
    }
    const desired = Math.atan2(mx, mz);
    let dy = desired - state.modelYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    state.modelYaw += dy * Math.min(1, dt * (state.driving ? 4 : 12));
  }
  const [x0, z0, x1, z1] = state.data.bounds;
  state.pos.x = Math.max(x0 + 5, Math.min(x1 - 5, state.pos.x));
  state.pos.z = Math.max(z0 + 5, Math.min(z1 - 5, state.pos.z));
  if (keys.has('jump') && state.onGround && !state.driving) { state.vy = 4.6; state.onGround = false; }
  state.vy -= 13 * dt;
  state.pos.y += state.vy * dt;
  if (state.pos.y <= 0) { state.pos.y = 0; state.vy = 0; state.onGround = true; }
  const p = state.player;
  p.position.copy(state.pos);
  p.rotation.y = state.modelYaw;
  p.visible = state.view === 'third' && !state.driving;
  if (state.myCar && state.driving) { state.myCar.position.set(state.pos.x, 0, state.pos.z); state.myCar.rotation.y = state.modelYaw; }
  animatePerson(p, state.onGround ? state.speed * (mag > 0.05 ? 1 : 0) : 0, dt);
}

function updateCamera(dt) {
  const fp = state.view === 'first';
  if (fp) state.pitch = Math.max(-1.35, Math.min(1.35, state.pitch));
  else state.pitch = Math.max(-0.25, Math.min(1.3, state.pitch));
  const goal = new THREE.Vector3(), q = new THREE.Quaternion();
  if (fp) {
    goal.set(state.pos.x, state.pos.y + (state.driving ? 1.3 : 1.62), state.pos.z);
    q.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  } else {
    tmpT.set(state.pos.x, state.pos.y + 1.55, state.pos.z);
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    let d = state.dist;
    const cx = tmpT.x + Math.sin(state.yaw) * cp * d, cz = tmpT.z + Math.cos(state.yaw) * cp * d;
    const t = state.world.occlude(tmpT.x, tmpT.z, cx, cz);
    let lift = 0;
    if (t < 1) { const d2 = Math.max(1.7, d * t - 0.35); lift = (d - d2) * 0.35; d = d2; }
    state.camD += (d - state.camD) * Math.min(1, dt * (d < state.camD ? 14 : 4));
    d = state.camD;
    goal.set(tmpT.x + Math.sin(state.yaw) * cp * d, Math.max(0.4, tmpT.y + sp * d + lift), tmpT.z + Math.cos(state.yaw) * cp * d);
    const m = new THREE.Matrix4().lookAt(goal, tmpT, new THREE.Vector3(0, 1, 0));
    q.setFromRotationMatrix(m);
  }
  if (state.intro > 0) {
    state.intro = Math.max(0, state.intro - dt / 1.8);
    const k = 1 - state.intro;
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    camera.position.lerpVectors(state.introFrom.pos, goal, e);
    camera.quaternion.slerpQuaternions(state.introFrom.quat, q, e);
  } else {
    camera.position.copy(goal);
    camera.quaternion.copy(q);
  }
}

let moreInfo = null;
function showMore(inf) {
  moreInfo = inf;
  $('#placeMore').hidden = !inf;
}
$('#placeMore').onclick = () => {
  if (!moreInfo) return;
  closePanels();
  $('#aboutTitle').textContent = moreInfo.title;
  $('#aboutText').textContent = moreInfo.about;
  $('#aboutHours').hidden = !moreInfo.hours;
  if (moreInfo.hours) $('#aboutHoursLink').href = moreInfo.hours;
  $('#about').hidden = false;
};

function updateHud(dt) {
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.25;
    const nb = state.world.nearestBuilding(state.pos.x, state.pos.z, 22);
    const card = $('#placeName'), info = $('#placeInfo');
    if (nb) {
      card.textContent = cleanName(nb.b.n);
      const e = nb.b.d && directory[nb.b.d];
      const parts = [];
      if (nb.b.d) parts.push('Building ' + nb.b.d + (e ? ' · map grid ' + e.grid : ''));
      if (e && e.inside.length) parts.push(e.inside.map((x) => x.name).join(', '));
      const note = state.data.notes && Object.keys(state.data.notes).find((k) => nb.b.n.startsWith(k));
      if (note) parts.push(state.data.notes[note]);
      const res = state.data.spawns.find((s) => s.t === 'residence' && s.n === nb.b.n);
      if (res) parts.push(spawnSub(res));
      info.textContent = parts.join(' — ');
      showMore(infoFor(cleanName(nb.b.n)) || infoFor(nb.b.n));
    } else {
      // nearest stop or POI
      let best = null, bd = 25;
      for (const s of state.data.spawns) if ((s.t === 'tram' || s.t === 'train')) { const d = Math.hypot(s.tx - state.pos.x, s.tz - state.pos.z); if (d < bd) { bd = d; best = s.n; } }
      card.textContent = best || 'Exploring ' + state.data.title;
      info.textContent = best ? 'Look for the stop sign' : 'Head for a marker or open Nearby to find food, shops and stops.';
      // parks and squares have no building, so check the nearest named park too
      let park = null;
      for (const p of state.data.pois) if (p.c === 'park' && Math.hypot(p.x - state.pos.x, p.z - state.pos.z) < 60) { park = infoFor(p.n); if (park) break; }
      showMore(park);
    }
    // compass
    const deg = ((-state.yaw * 180) / Math.PI % 360 + 360) % 360;
    const strip = $('#compassStrip');
    if (!strip.childElementCount) {
      const L = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      for (let r = -1; r <= 1; r++) for (let i = 0; i < 8; i++) {
        const s = document.createElement('span');
        s.textContent = L[i]; if (i === 0) s.className = 'c';
        s.style.left = ((r * 360 + i * 45) * 2) + 'px';
        strip.append(s);
      }
    }
    strip.style.transform = `translateX(${120 - deg * 2}px)`;
    // waypoint
    if (state.waypoint) {
      const d = Math.hypot(state.waypoint.x - state.pos.x, state.waypoint.z - state.pos.z);
      $('#wpDist').textContent = fmtDist(state.route && d > 10 && state.routeLeft ? Math.max(d, state.routeLeft) : d);
      if (d < 14 && !arrived) { arrived = true; toast('You have arrived: ' + state.waypoint.n); }
      if (d > 30) arrived = false;
    }
  }
  if (state.waypoint) $('#wpArrow').style.transform = `rotate(${bearingArrow(state.waypoint.x, state.waypoint.z)}rad)`;
  miniT -= dt;
  if (miniT <= 0) {
    miniT = 0.1;
    const mm = $('#minimap');
    const g = mm.getContext('2d');
    state.map.drawMini(g, state.pos.x, state.pos.z, -state.yaw, state.waypoint, state.data.pois, state.filter, state.route);
  }
  nearT -= dt;
  if (nearT <= 0 && !$('#nearby').hidden) { nearT = 1; renderNearby(); }
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let flyT = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  if (state.world && state.world.ready) {
    state.world.showLabels = state.playing;
    if (state.playing && state.player) {
      updatePlayer(dt);
      updateCamera(dt);
      updateHud(dt);
      routeT -= dt;
      if (routeT <= 0) { routeT = 0.4; updateRoute(false); }
      routeLine.update(dt);
      state.crowd.update(dt, state.pos.x, state.pos.z);
      state.world.street.update(dt, state.pos.x, state.pos.z, state.crowd.people);
      state.world.update(dt, state.pos, camera);
    } else {
      flyT += dt;
      const a = flyT * 0.05;
      const fx = state.spawn ? state.spawn.x : 0, fz = state.spawn ? state.spawn.z : 0;
      camera.position.set(fx + Math.cos(a) * 320, 190, fz + Math.sin(a) * 320);
      camera.lookAt(fx, 0, fz);
      tmpV.set(fx, 0, fz);
      state.world.update(dt, tmpV, camera);
      if (state.crowd) state.crowd.update(dt, fx, fz);
      state.world.street.update(dt, fx, fz, null);
    }
  }
  const focus = state.playing ? state.pos : (state.spawn ? tmpV : new THREE.Vector3());
  sun.position.copy(focus).addScaledVector(sunDir, 300);
  sun.target.position.copy(focus);
  sky.position.copy(camera.position);
  clouds.position.x = camera.position.x * 0.9 + Math.sin(clock.elapsedTime * 0.01) * 40;
  clouds.position.z = camera.position.z * 0.9;
  if (beacon.visible) {
    const s = 1 + 0.25 * Math.sin(clock.elapsedTime * 3);
    beacon.userData.ring.scale.set(s, 1, s);
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- boot
(async () => {
  try {
    directory = await fetchJSON('data/directory.json', () => {});
  } catch (e) { directory = {}; }
  frame();
  try {
    await loadCampus('parkville');
  } catch (e) {
    console.error(e);
    $('#startBtn').querySelector('.lbl').textContent = 'Could not load the campus. Check your connection and reload.';
  }
})();

// Expose for debugging / automated checks
window.__sim = { state, scene, camera, renderer, teleport, startSim, setWaypoint };
