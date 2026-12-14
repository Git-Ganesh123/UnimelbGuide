"""Turn raw Overture Maps parquet files into the compact JSON worlds the sim loads.

Usage: python tools/build_data.py <raw_dir> <out_dir>

raw_dir must hold building.parquet, segment.parquet, land_use.parquet,
water.parquet, land.parquet, infrastructure.parquet and place.parquet,
as written by tools/fetch_overture.py.

Coordinates in the output are metres from each campus origin:
x = east, z = south (so -z is north, matching three.js conventions).
"""
import json, math, re, sys, os
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree

RAW, OUT = sys.argv[1], sys.argv[2]

CAMPUSES = {
    'parkville': dict(
        title='Parkville',
        origin=(144.9610, -37.7985),          # South Lawn
        bounds=(144.9500, -37.8115, 144.9740, -37.7840),
        default_spawn='Old Arts Building',
    ),
    'southbank': dict(
        title='Southbank',
        origin=(144.9685, -37.8248),          # Sturt St / VCA
        bounds=(144.9570, -37.8315, 144.9770, -37.8165),
        default_spawn='Southbank The Hub (863)',
    ),
}

# Residences from "Student Accommodation, 16 Aug 2023" (University Space Management).
# (label, beds, kind, list of name patterns to look for in OSM buildings / places)
RESIDENCES = [
    ('Lisa Bellear House', 285, 'uni', [r'^Lisa Bellear House']),
    ('International House', 349, 'uni', [r'^International House, Centre for Learning', r'^International House']),
    ('University College', 258, 'uni', [r'^University College']),
    ('Trinity College', None, 'college', [r'^Trinity College$', r'^Trinity College']),
    ('Ormond College', None, 'college', [r'^Ormond College Main', r'^Ormond College']),
    ("Queen's College", None, 'college', [r"^Queen'?s College$"]),
    ('Newman College', None, 'college', [r'^Newman College$']),
    ("St Mary's College", None, 'college', [r"^St Mary's College$"]),
    ('Janet Clarke Hall', None, 'college', [r'^Janet Clarke Hall']),
    ("St Hilda's College", None, 'college', [r"^St Hilda'?s College"]),
    ('Ridley College', None, 'college', [r'^Ridley']),
    ('Whitley College', None, 'college', [r'^Whitley']),
    ('Melbourne Connect (The Lofts)', 527, 'uni', [r'^The Lofts at Melbourne Connect']),
    ('Graduate House', 170, 'uni', [r'^Graduate House']),
    ('Student Village Melbourne', 648, 'commercial', [r'^Student Village']),
    ('Little Hall', 669, 'uni', [r'^Little Hall']),
    ('UniLodge Lincoln House', 579, 'commercial', [r'^UniLodge Lincoln House']),
    ('Medley Hall', 70, 'uni', [r'^Medley Hall']),
    # Commercial student accommodation (orange on the map)
    ('Urbanest Swanston Street', None, 'commercial', [r'^Urbanest Swanston']),
    ('Urbanest Berkeley', None, 'commercial', [r'^Urbanest$']),
    ('Journal Student Living', None, 'commercial', [r'^Journal Student Living']),
    ('Scape Berkeley 2', None, 'commercial', [r'^Scape Berkeley']),
    ('Scape Cornell Place', None, 'commercial', [r'^Scape Cornell']),
    ('Scape Uni Square', None, 'commercial', [r'^Scape Uni Square']),
    ('Scape Swanston', None, 'commercial', [r'^Scape Swanston']),
    ('UniLodge at Melbourne', None, 'commercial', [r'^UniLodge At Melbourne']),
    ('UniLodge on Campus', None, 'commercial', [r'^UniLodge on Campus']),
    ('Iglu Melbourne City', None, 'commercial', [r'^Iglu Melbourne City']),
    ('Iglu Melbourne Central', None, 'commercial', [r'^Iglu Melbourne Central']),
    ('Student Living on Villiers', None, 'commercial', [r'^Student Living on Villiers']),
    ('College Square on Swanston', None, 'commercial', [r'^College Square Campus']),
    ('UniLodge on Flinders', None, 'commercial', [r'^UniLodge on Flinders']),
]

TRAIN_STATIONS = {'Parkville', 'State Library', 'Melbourne Central', 'Flagstaff',
                  'Flinders Street', 'Town Hall', 'Anzac'}

ROAD_W = dict(motorway=14, trunk=13, primary=12, secondary=10, tertiary=8,
              residential=7, unclassified=6, living_street=5, service=4,
              pedestrian=5, footway=2.4, path=2.2, cycleway=2.4, steps=2.4,
              track=3, unknown=4)

GREEN = {'grass', 'garden', 'park', 'recreation_ground', 'village_green', 'meadow',
         'cemetery', 'grave_yard', 'golf_course', 'playground', 'dog_park', 'flowerbed',
         'nature_reserve', 'forest', 'wood', 'scrub', 'heath'}
PITCH = {'pitch', 'stadium', 'track', 'sports_centre'}
PAVED = {'pedestrian', 'plaza', 'parking', 'square'}


def load(name):
    return pq.read_table(os.path.join(RAW, name + '.parquet')).to_pylist()


def projector(origin):
    lon0, lat0 = origin
    kx = math.cos(math.radians(lat0)) * 111320.0
    kz = 110574.0
    return (lambda lon, lat: ((lon - lon0) * kx, -(lat - lat0) * kz)), kx, kz


def proj_geom(g, P):
    import shapely
    import numpy as np
    return shapely.transform(g, lambda a: np.column_stack(P(a[:, 0], a[:, 1])))


def r1(v):
    return round(v, 1)


def ring(coords):
    pts = list(coords)[:-1]
    out = []
    for x, z in pts:
        out += [r1(x), r1(z)]
    return out


def name_of(x):
    n = x.get('names')
    return (n or {}).get('primary') if n else None


def building_kind(cls, name, is_uni):
    if is_uni:
        return 'uni'
    if cls in ('apartments', 'residential', 'dormitory', 'house', 'detached', 'terrace',
               'semidetached_house', 'college', 'hotel'):
        return 'res'
    if cls in ('commercial', 'retail', 'office', 'supermarket', 'kiosk'):
        return 'com'
    if cls in ('church', 'chapel', 'cathedral', 'hospital', 'school', 'library', 'civic',
               'government', 'public', 'train_station', 'transportation', 'museum'):
        return 'civic'
    if cls in ('industrial', 'warehouse', 'service', 'shed', 'garage', 'garages', 'roof',
               'parking', 'shelter', 'hut', 'carport'):
        return 'util'
    return 'gen'


def guess_height(x, kind):
    h = x.get('height')
    f = x.get('num_floors')
    if h and h > 1:
        if f and h < f * 2.6:
            return f * 3.5 + 1  # height tag clearly too low for the floor count
        return min(h, 320)
    if f:
        return f * 3.5 + 1
    return dict(uni=13, res=10, com=12, civic=12, util=5, gen=9)[kind]


POI_RULES = [
    # (category id, test function on (basic, primary, hierarchy, name))
    ('convenience', lambda b, p, h, n: b == 'convenience_store' or '7-eleven' in n or 'ezymart' in n),
    ('supermarket', lambda b, p, h, n: p in ('supermarket', 'grocery_store', 'asian_grocery_store')
     or any(k in n for k in ('woolworths', 'coles', 'aldi', 'iga', 'foodworks'))),
    ('pharmacy', lambda b, p, h, n: b == 'pharmacy_and_drug_store' or 'chemist' in n),
    ('atm', lambda b, p, h, n: b in ('atm', 'bank_or_credit_union')),
    ('post', lambda b, p, h, n: p == 'post_office' or 'australia post' in n or n.endswith(' lpo')),
    ('cafe', lambda b, p, h, n: b in ('cafe', 'coffee_shop')),
    ('fastfood', lambda b, p, h, n: b in ('fast_food_restaurant',)),
    ('food', lambda b, p, h, n: b in ('restaurant', 'casual_eatery')),
    ('library', lambda b, p, h, n: b == 'library' and p == 'library'),
    ('books', lambda b, p, h, n: b == 'books_music_and_video_store'),
    ('gym', lambda b, p, h, n: b in ('gym', 'fitness_studio', 'swimming_pool')),
    ('health', lambda b, p, h, n: p in ('medical_center', 'doctor', 'general_practitioner',
                                         'hospital', 'emergency_room', 'urgent_care_clinic')),
    ('bar', lambda b, p, h, n: b in ('bar', 'pub')),
    ('police', lambda b, p, h, n: b == 'police_station'),
]
POI_MIN_CONF = dict(convenience=0.7, supermarket=0.9, pharmacy=0.8, atm=0.85, post=0.75,
                    cafe=0.9, fastfood=0.9, food=0.92, library=0.8, books=0.85, gym=0.85,
                    health=0.85, bar=0.93, police=0.6)
POI_CAP = dict(food=170, cafe=110, bar=50, fastfood=60)
BAD_NAME = re.compile(r'^(collins st|swanston street|flinders street|exhibition street|la trobe street|'
                      r'\d+ \w+ +street|parkville station|freshwater place|melbourne connect)$', re.I)


def build(key, cfg, data):
    P, kx, kz = projector(cfg['origin'])
    x0, y0, x1, y1 = cfg['bounds']
    bb = box(x0, y0, x1, y1)
    (bx0, bz1), (bx1, bz0) = P(x0, y0), P(x1, y1)
    clip = box(bx0, bz0, bx1, bz1)

    def inside(b):
        return b['xmax'] > x0 and b['xmin'] < x1 and b['ymax'] > y0 and b['ymin'] < y1

    # ---------------- buildings ----------------
    buildings, bpolys, bnames = [], [], []
    for x in data['building']:
        if not inside(x['bbox']) or x.get('is_underground'):
            continue
        g = wkb.loads(x['geometry'])
        polys = [g] if isinstance(g, Polygon) else list(getattr(g, 'geoms', []))
        name = name_of(x)
        cls = x.get('class')
        is_uni = cls in ('university',) or bool(name and re.search(r'\(\d{3}[A-Z]?\)|\bBuilding \d{3}\b', name or '')) \
            or bool(name and name.startswith('Southbank') and cls == 'university')
        if key == 'southbank' and name and re.search(r'\((8\d\d)\)', name):
            is_uni = True
        if is_uni and name and re.match(r'^Building \d{1,2}[A-Z]?\b', name):
            is_uni = False  # RMIT city campus numbering
        if key == 'parkville' and is_uni and x['bbox']['ymin'] < -37.8072:
            is_uni = False  # south of Victoria St = RMIT / CBD
        kind = building_kind(cls, name, is_uni)
        h = guess_height(x, kind)
        mh = x.get('min_height') or 0
        for pg in polys:
            pg = proj_geom(pg, P)
            if not pg.is_valid:
                pg = pg.buffer(0)
                if not isinstance(pg, Polygon):
                    continue
            if pg.area < 6:
                continue
            pg = orient(pg.simplify(0.35, preserve_topology=True), 1.0)
            if not isinstance(pg, Polygon) or pg.is_empty:
                continue
            rec = dict(p=ring(pg.exterior.coords), h=r1(h), k=kind)
            holes = [ring(i.coords) for i in pg.interiors if Polygon(i).area > 20]
            if holes:
                rec['o'] = holes
            if mh > 0.5:
                rec['m'] = r1(mh)
            if cls in ('roof', 'shelter', 'carport'):
                rec['cp'] = 1
            if name:
                rec['n'] = name
                m = re.search(r'\((?:Building |Buildng )?(\d{3})[A-Z]?\b|\bBuilding (\d{3})\b', name)
                if m and key == 'parkville':
                    rec['d'] = m.group(1) or m.group(2)
            if x.get('facade_color'):
                rec['fc'] = x['facade_color']
            if x.get('roof_color'):
                rec['rc'] = x['roof_color']
            if x.get('roof_shape') in ('gabled', 'hipped', 'pyramidal', 'dome', 'round') and pg.area < 900:
                rec['rs'] = x['roof_shape']
            buildings.append(rec)
            bpolys.append(pg)
            bnames.append(name)
    btree = STRtree(bpolys)

    # ---------------- roads & rails ----------------
    roads, rails, walk_lines = [], [], []
    for x in data['segment']:
        if not inside(x['bbox']):
            continue
        flags = set()
        for r in (x.get('road_flags') or []):
            if r.get('between') is None:
                flags.update(r['values'])
        lvl = [r['value'] for r in (x.get('level_rules') or []) if r.get('between') is None]
        if 'is_tunnel' in flags or 'is_indoor' in flags or (lvl and lvl[0] < 0):
            continue
        g = proj_geom(wkb.loads(x['geometry']), P).intersection(clip)
        if g.is_empty:
            continue
        lines = [g] if isinstance(g, LineString) else [l for l in getattr(g, 'geoms', []) if isinstance(l, LineString)]
        st, cl = x['subtype'], x['class']
        for ln in lines:
            ln = ln.simplify(0.3)
            pts = []
            for a, b in ln.coords:
                pts += [r1(a), r1(b)]
            if len(pts) < 4:
                continue
            if st == 'rail':
                if cl in ('tram', 'standard_gauge', 'light_rail'):
                    rails.append(dict(c=cl, p=pts))
                continue
            if st != 'road':
                continue
            rec = dict(c=cl, w=ROAD_W.get(cl, 5), p=pts)
            nm = name_of(x)
            if nm and cl not in ('footway', 'path', 'service', 'steps', 'cycleway'):
                rec['n'] = nm
            if 'is_bridge' in flags:
                rec['b'] = 1
            roads.append(rec)
            if cl in ('footway', 'path', 'pedestrian', 'living_street', 'residential', 'cycleway', 'steps', 'service'):
                walk_lines.append((cl, ln))

    from shapely.ops import linemerge
    from shapely.geometry import MultiLineString
    merged = []
    for cl in set(r['c'] for r in rails):
        ls = [LineString(list(zip(r['p'][0::2], r['p'][1::2]))) for r in rails if r['c'] == cl]
        m = linemerge(MultiLineString(ls))
        for l in ([m] if isinstance(m, LineString) else list(m.geoms)):
            pts = []
            for a, b in l.coords:
                pts += [r1(a), r1(b)]
            merged.append(dict(c=cl, p=pts))
    rails = merged

    # ---------------- areas ----------------
    areas = []

    def add_area(g, c):
        g = proj_geom(g, P)
        if not g.is_valid:
            g = g.buffer(0)
        g = g.intersection(clip)
        for pg in ([g] if isinstance(g, Polygon) else list(getattr(g, 'geoms', []))):
            if not isinstance(pg, Polygon) or pg.area < 15:
                continue
            pg = orient(pg.simplify(0.5, preserve_topology=True), 1.0)
            rec = dict(c=c, p=ring(pg.exterior.coords))
            holes = [ring(i.coords) for i in pg.interiors if Polygon(i).area > 15]
            if holes:
                rec['o'] = holes
            areas.append(rec)

    for x in data['land_use']:
        if not inside(x['bbox']):
            continue
        cl = x['class']
        c = 'green' if cl in GREEN else 'pitch' if cl in PITCH else 'paved' if cl in PAVED else None
        if not c:
            continue
        g = wkb.loads(x['geometry'])
        if g.geom_type in ('Polygon', 'MultiPolygon'):
            add_area(g, c)
    for x in data['land']:
        if not inside(x['bbox']):
            continue
        g = wkb.loads(x['geometry'])
        if g.geom_type in ('Polygon', 'MultiPolygon') and x['class'] in GREEN | {'grass'}:
            add_area(g, 'green')
    for x in data['water']:
        if not inside(x['bbox']):
            continue
        g = wkb.loads(x['geometry'])
        if g.geom_type in ('Polygon', 'MultiPolygon'):
            add_area(g, 'pool' if x['class'] == 'swimming_pool' else 'water')
    order = dict(green=0, pitch=1, paved=2, water=3, pool=4)
    areas.sort(key=lambda a: order[a['c']])

    # ---------------- trees ----------------
    trees = []
    for x in data['land']:
        if x['subtype'] == 'tree' and inside(x['bbox']):
            g = wkb.loads(x['geometry'])
            if g.geom_type == 'Point':
                tx, tz = P(g.x, g.y)
                trees += [r1(tx), r1(tz)]

    # ---------------- walkable sample points (for spawn placement) ----------------
    samples = []
    for cl, ln in walk_lines:
        n = max(1, int(ln.length / 3))
        for i in range(n + 1):
            samples.append(ln.interpolate(i / n, normalized=True))
    stree = STRtree(samples)

    def free_spot_near(target, max_d=70, ideal=7.0):
        """Walkable sample near `target` that is clear of buildings, preferring ~`ideal` m away
        so the building is in view when you arrive."""
        cand = stree.query(target.buffer(max_d))
        best, bs = None, 1e9
        for ci in cand:
            p = samples[ci]
            d = target.distance(p)
            if d < 0.5:
                continue
            score = abs(d - ideal) + (0 if d >= 3 else 10)
            if score < bs:
                hit = btree.query(p.buffer(1.5))
                if any(bpolys[j].distance(p) < 1.5 for j in hit):
                    continue
                best, bs = p, score
        if best is None:
            c = target.centroid
            return c.x, c.y
        return best.x, best.y

    def spawn(label, kind, geom, extra=None):
        sx, sz = free_spot_near(geom)
        c = geom.centroid if geom.geom_type != 'Point' else geom
        yaw = math.atan2(-(c.x - sx), -(c.y - sz)) if (abs(c.x - sx) + abs(c.y - sz)) > 0.5 else 0
        rec = dict(n=label, t=kind, x=r1(sx), z=r1(sz), yaw=round(yaw, 3), tx=r1(c.x), tz=r1(c.y))
        if extra:
            rec.update(extra)
        return rec

    spawns = []
    # Uni buildings: pick largest polygon per name
    best = {}
    for i, (pg, nm) in enumerate(zip(bpolys, bnames)):
        if nm and buildings[i]['k'] == 'uni':
            if nm not in best or pg.area > bpolys[best[nm]].area:
                best[nm] = i
    # also key civic / library buildings named in the campus maps
    extra_names = {'parkville': [r'^Baillieu Library', r'^Melbourne Connect$', r'^Graduate House',
                                 r'^Eastern Resource Centre', r'^Melbourne Business School$',
                                 r'^Law Building', r'^Doherty Institute', r'^Ian Potter',
                                 r'^Kathleen Syme', r'^Royal Dental', r'^Melbourne Business School'],
                   'southbank': [r'^NGV International', r'^Melbourne Recital Centre', r'^Arts Centre',
                                 r'^Hamer Hall', r'^Malthouse', r'^Australian Centre for Contemporary Art',
                                 r'^Southbank Melbourne Theatre Company$']}
    for i, nm in enumerate(bnames):
        if nm and any(re.search(p, nm) for p in extra_names[key]):
            if nm not in best or bpolys[i].area > bpolys[best[nm]].area:
                best[nm] = i
    skip_res = re.compile(r'^(RMIT|Buliding|International House|Ormond College|Janet Clarke|Trinity College|Queen|Newman|St Mary|St Hilda)')
    for nm, i in sorted(best.items()):
        if skip_res.match(nm):
            continue
        ex = {'d': buildings[i]['d']} if buildings[i].get('d') else None
        spawns.append(spawn(nm, 'building', bpolys[i], ex))

    # Residences
    places = data['place']
    for label, beds, rkind, pats in RESIDENCES:
        found = None
        for pat in pats:
            idx = [i for i, nm in enumerate(bnames) if nm and re.search(pat, nm)]
            if idx:
                found = max(idx, key=lambda i: bpolys[i].area)
                geom = bpolys[found]
                break
        if found is None:
            for pat in pats:
                cand = [x for x in places if name_of(x) and re.search(pat, name_of(x)) and inside(x['bbox'])]
                if cand:
                    g = wkb.loads(cand[0]['geometry'])
                    gx, gz = P(g.x, g.y)
                    geom = Point(gx, gz)
                    hit = btree.query(geom.buffer(25))
                    if len(hit):
                        j = min(hit, key=lambda j: bpolys[j].distance(geom))
                        geom = bpolys[j]
                        found = j
                    else:
                        found = -1
                    break
        if found is None:
            continue
        if found >= 0 and buildings[found]['k'] not in ('uni',):
            buildings[found]['k'] = 'res'
        if found >= 0 and not buildings[found].get('n'):
            buildings[found]['n'] = label
        ex = dict(rk=rkind)
        if beds:
            ex['beds'] = beds
        spawns.append(spawn(label, 'residence', geom, ex))

    # Transit
    stops = {}
    for x in data['infrastructure']:
        if x['subtype'] != 'transit' or not inside(x['bbox']):
            continue
        nm = name_of(x)
        if not nm:
            continue
        g = wkb.loads(x['geometry'])
        c = g.centroid
        px, pz = P(c.x, c.y)
        if x['class'] == 'railway_station' and nm in TRAIN_STATIONS:
            stops.setdefault(('train', nm + ' Station'), []).append((px, pz))
        elif x['class'] in ('platform', 'stop_position') and nm.startswith('Stop '):
            stops.setdefault(('tram', 'Tram ' + nm.replace('(closed until further notice)', '').strip()), []).append((px, pz))
    # Parkville station entrances are mapped as buildings
    for i, nm in enumerate(bnames):
        if nm and nm.startswith('Royal Pde') and 'Entrance' in nm:
            c = bpolys[i].centroid
            stops.setdefault(('train', 'Parkville Station'), []).append((c.x, c.y))
    for (t, nm), pts in sorted(stops.items()):
        mx = sum(p[0] for p in pts) / len(pts)
        mz = sum(p[1] for p in pts) / len(pts)
        if not (bx0 + 20 < mx < bx1 - 20 and bz0 + 20 < mz < bz1 - 20):
            continue
        # Stand on the platform/footpath; if inside a building (e.g. station hall) step out.
        p = Point(mx, mz)
        sx, sz = free_spot_near(p, 40, 3.5)
        yaw = math.atan2(-(mx - sx), -(mz - sz)) if abs(mx - sx) + abs(mz - sz) > 0.5 else 0
        spawns.append(dict(n=nm, t=t, x=r1(sx), z=r1(sz), yaw=round(yaw, 3), tx=r1(mx), tz=r1(mz)))

    # ---------------- POIs ----------------
    pois, counts = [], {}
    cands = []
    for x in places:
        if not inside(x['bbox']):
            continue
        if x.get('operating_status') and x['operating_status'] != 'open':
            continue
        nm = name_of(x) or ''
        if not nm or BAD_NAME.match(nm.strip()):
            continue
        tax = x.get('taxonomy') or {}
        b, p, h = x.get('basic_category'), tax.get('primary'), tax.get('hierarchy') or []
        cat = None
        for cid, fn in POI_RULES:
            if fn(b, p, h, nm.lower()):
                cat = cid
                break
        if not cat or (x.get('confidence') or 0) < POI_MIN_CONF[cat]:
            continue
        g = wkb.loads(x['geometry'])
        px, pz = P(g.x, g.y)
        addr = None
        if x.get('addresses'):
            a = x['addresses'][0]
            addr = a.get('freeform')
        cands.append((x['confidence'], cat, nm.strip(), px, pz, addr))
    cands.sort(key=lambda c: -c[0])
    seen = set()
    for conf, cat, nm, px, pz, addr in cands:
        k = (nm.lower(), round(px / 15), round(pz / 15))
        if k in seen:
            continue
        seen.add(k)
        if counts.get(cat, 0) >= POI_CAP.get(cat, 999):
            continue
        counts[cat] = counts.get(cat, 0) + 1
        rec = dict(n=nm, c=cat, x=r1(px), z=r1(pz))
        if addr:
            rec['a'] = addr
        pois.append(rec)
    for x in data['infrastructure']:
        if x['class'] == 'toilets' and inside(x['bbox']):
            g = wkb.loads(x['geometry']).centroid
            px, pz = P(g.x, g.y)
            pois.append(dict(n=name_of(x) or 'Public toilets', c='toilets', x=r1(px), z=r1(pz)))

    out = dict(id=key, title=cfg['title'], origin=cfg['origin'],
               bounds=[r1(bx0), r1(bz0), r1(bx1), r1(bz1)],
               default_spawn=cfg['default_spawn'],
               buildings=buildings, roads=roads, rails=rails, areas=areas,
               trees=trees, pois=pois, spawns=spawns,
               source='Overture Maps Foundation release 2026-11-18.0 (includes OpenStreetMap data, ODbL)')
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, key + '.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
    print(key, 'buildings', len(buildings), 'roads', len(roads), 'rails', len(rails), 'areas', len(areas),
          'trees', len(trees) // 2, 'pois', len(pois), counts, 'spawns', len(spawns),
          'size', os.path.getsize(os.path.join(OUT, key + '.json')))


if __name__ == '__main__':
    data = {n: load(n) for n in ['building', 'segment', 'land_use', 'water', 'land', 'infrastructure', 'place']}
    for k, cfg in CAMPUSES.items():
        build(k, cfg, data)
