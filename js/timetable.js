// "My timetable": students add their classes (or import the .ics file MyTimetable gives them)
// and the sim routes them to the right building.
//
// UniMelb timetable locations look like "PAR-104-L1-101-Collaborative Learning Space (30)":
// campus (PAR = Parkville), building number (104), level, room, room name. The building
// number is enough to find the building on the map. Everything stays in this browser
// (localStorage); nothing is uploaded anywhere.

const KEY = 'myTimetable.v1';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CAMPUS = { PAR: 'parkville', SOU: 'southbank' };

export function loadClasses() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function saveClasses(list) { localStorage.setItem(KEY, JSON.stringify(list)); }

// "PAR-104-L1-101-Room" → { campus: 'parkville', building: '104', level: 'L1', room: '101', label }
export function parseLocation(text) {
  const t = (text || '').trim();
  const m = t.match(/\b(PAR|SOU|[A-Z]{3})-(\d{2,4}[A-Z]?)(?:-([A-Z]?\d+|G|B\d?))?(?:-([\w.]+))?(?:-(.*))?/i);
  if (m) {
    return {
      campus: CAMPUS[m[1].toUpperCase()] || null,
      building: m[2].replace(/^0+/, ''),
      level: m[3] || '',
      room: m[4] || '',
      label: (m[5] || '').replace(/\(\d+\)\s*$/, '').trim(),
    };
  }
  const num = t.match(/\b(?:building|bldg)?\s*#?(\d{3})\b/i);
  return { campus: null, building: num ? num[1] : '', level: '', room: '', label: t };
}

// Find where to walk to: the building's start point (just outside its entrance) if it has one,
// otherwise the middle of the footprint; falls back to a name search
export function findBuilding(data, loc, fallbackName) {
  if (!data) return null;
  if (loc.building) {
    const sp = data.spawns.find((s) => s.d === loc.building && (s.t === 'building' || s.t === 'residence'));
    if (sp) return { n: sp.n, x: sp.x, z: sp.z };
    const b = data.buildings.find((b) => String(b.d || '') === loc.building);
    if (b) return { n: b.n || 'Building ' + loc.building, ...centroid(b.p) };
  }
  // name search, without the building number or room code ("149 Old Arts" → "old arts")
  const q = (loc.label || fallbackName || '').toLowerCase().replace(/\b[a-z]{3}-[\w-]+/g, ' ').replace(/\b\d+[a-z]?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.length >= 4) {
    const sp = data.spawns.find((s) => s.n.toLowerCase().includes(q));
    if (sp) return { n: sp.n, x: sp.x, z: sp.z };
    const b = data.buildings.find((b) => b.n && b.n.toLowerCase().includes(q));
    if (b) return { n: b.n, ...centroid(b.p) };
  }
  return null;
}
function centroid(p) {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return { x: x / (p.length / 2), z: z / (p.length / 2) };
}

// Minimal iCalendar reader for the file MyTimetable exports: one class per weekly slot
export function parseICS(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT' && ev) {
      if (ev.start) {
        const key = `${ev.summary}|${ev.start.getDay()}|${ev.start.getHours()}:${ev.start.getMinutes()}`;
        if (!out.some((o) => o.key === key)) {
          out.push({
            key,
            subject: (ev.summary || 'Class').replace(/\\,/g, ',').slice(0, 80),
            day: (ev.start.getDay() + 6) % 7,
            time: `${String(ev.start.getHours()).padStart(2, '0')}:${String(ev.start.getMinutes()).padStart(2, '0')}`,
            mins: ev.end ? Math.round((ev.end - ev.start) / 60000) : 60,
            where: (ev.location || '').replace(/\\,/g, ',').slice(0, 120),
          });
        }
      }
      ev = null;
    } else if (ev) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const name = line.slice(0, i).split(';')[0].toUpperCase(), val = line.slice(i + 1);
      if (name === 'SUMMARY') ev.summary = val;
      else if (name === 'LOCATION') ev.location = val;
      else if (name === 'DTSTART') ev.start = icsDate(val);
      else if (name === 'DTEND') ev.end = icsDate(val);
    }
  }
  return out.map(({ key, ...c }) => c);
}
function icsDate(v) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const a = [+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)];
  return m[7] ? new Date(Date.UTC(...a)) : new Date(...a);
}

// Next class from now (this week, wrapping round to next week)
export function nextClass(list, now = new Date()) {
  const nowMin = ((now.getDay() + 6) % 7) * 1440 + now.getHours() * 60 + now.getMinutes();
  let best = null, bestD = Infinity;
  for (const c of list) {
    const [h, m] = c.time.split(':').map(Number);
    const start = c.day * 1440 + h * 60 + m;
    let d = start - nowMin;
    if (d < -(c.mins || 60)) d += 7 * 1440; // finished: next week's
    if (d < bestD) { bestD = d; best = c; }
  }
  return best ? { c: best, inMin: bestD } : null;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const when = (m) => (m <= 0 ? 'on now' : m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.floor(m / 60)} h ${m % 60} min` : `in ${Math.floor(m / 1440)} day${m >= 2880 ? 's' : ''}`);

// Wire up the panel. ctx: { $, state, setWaypoint, toast, closePanels }
export function initTimetable(ctx) {
  const { $ } = ctx;
  const panel = $('#timetable'), list = $('#ttList'), form = $('#ttForm');
  let classes = loadClasses();

  const go = (c) => {
    const loc = parseLocation(c.where);
    const data = ctx.state.data;
    if (loc.campus && data && loc.campus !== data.id) return ctx.toast(`That class is on the ${loc.campus[0].toUpperCase() + loc.campus.slice(1)} campus. Switch campus from the Menu first.`);
    const b = findBuilding(data, loc, c.where);
    if (!b) return ctx.toast(`Couldn't find "${c.where}" on this map. Try the building number, like 104.`);
    const room = [loc.level && `Level ${loc.level.replace(/^L/i, '')}`, loc.room && `room ${loc.room}`].filter(Boolean).join(', ');
    ctx.setWaypoint({ n: `${c.subject} · ${b.n}${room ? ' (' + room + ')' : ''}`, x: b.x, z: b.z });
    ctx.toast(`Heading to ${b.n}${room ? ', ' + room : ''}. Follow the blue line.`);
    if (ctx.touch) ctx.closePanels();
  };

  const render = () => {
    classes.sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
    const nx = nextClass(classes);
    $('#ttNext').innerHTML = nx
      ? `<small>Next class ${when(nx.inMin)}</small><b>${esc(nx.c.subject)}</b><span>${DAYS[nx.c.day]} ${esc(nx.c.time)} · ${esc(nx.c.where || 'no room yet')}</span><button id="ttGoNext">Take me there</button>`
      : '<small>No classes yet</small><span>Add your classes below, or import the calendar file from MyTimetable.</span>';
    if (nx) $('#ttGoNext').onclick = () => go(nx.c);
    list.innerHTML = '';
    let lastDay = -1;
    classes.forEach((c, i) => {
      if (c.day !== lastDay) { const h = document.createElement('li'); h.className = 'tt-day'; h.textContent = DAYS[c.day]; list.append(h); lastDay = c.day; }
      const li = document.createElement('li');
      li.innerHTML = `<button class="tt-go" title="Take me there"><b>${esc(c.time)}</b> ${esc(c.subject)}<small>${esc(c.where || 'no room yet')}</small></button><button class="tt-del" aria-label="Remove">×</button>`;
      li.querySelector('.tt-go').onclick = () => go(c);
      li.querySelector('.tt-del').onclick = () => { classes.splice(i, 1); saveClasses(classes); render(); };
      list.append(li);
    });
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const c = { subject: String(f.get('subject')).trim().slice(0, 80), day: +f.get('day'), time: String(f.get('time')), mins: 60, where: String(f.get('where')).trim().slice(0, 120) };
    if (!c.subject || !c.time) return;
    classes.push(c); saveClasses(classes); form.reset(); render();
    ctx.toast('Class added');
  };
  $('#ttImport').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const got = parseICS(await file.text());
    let added = 0;
    for (const c of got) if (!classes.some((o) => o.subject === c.subject && o.day === c.day && o.time === c.time)) { classes.push(c); added++; }
    saveClasses(classes); render(); e.target.value = '';
    ctx.toast(added ? `Imported ${added} class${added > 1 ? 'es' : ''}` : 'No new classes found in that file');
  };
  $('#ttClear').onclick = () => { if (confirm('Remove all your classes from this device?')) { classes = []; saveClasses(classes); render(); } };

  // building suggestions for the location box
  const fill = () => {
    const dl = $('#ttBuildings');
    if (!ctx.state.data || dl.dataset.campus === ctx.state.data.id) return;
    dl.dataset.campus = ctx.state.data.id;
    dl.innerHTML = '';
    for (const s of ctx.state.data.spawns) if (s.t === 'building') { const o = document.createElement('option'); o.value = s.d ? `${s.d} ${s.n.replace(/\s*\(Building \d+\)/, '')}` : s.n; dl.append(o); }
  };
  return { open: () => { fill(); classes = loadClasses(); render(); panel.hidden = false; }, render };
}
