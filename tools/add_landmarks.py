"""Sports grounds with proper markings: running tracks (lanes), ovals (boundary line,
mowing stripes, cricket pitch) and rectangular fields (touch lines, halfway line).
Geometry comes from OpenStreetMap leisure=track / leisure=pitch (Overture land_use).

Usage: python tools/add_landmarks.py raw/land_use.parquet data
Adds `sports` to data/<campus>.json.
"""
import json, math, sys
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Polygon

LONLAT = {'parkville': (144.950, -37.8115, 144.974, -37.7840), 'southbank': (144.957, -37.8315, 144.977, -37.8165)}


def flat(coords):
    return [round(v, 1) for xy in coords for v in xy]


def axis(pg):
    r = pg.minimum_rotated_rectangle
    c = list(r.exterior.coords)[:4]
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l2 > l1:
        e1, l1, l2 = e2, l2, l1
    return [round(r.centroid.x, 1), round(r.centroid.y, 1), round(math.atan2(e1[1], e1[0]), 4), round(l1, 1), round(l2, 1)]


def main(lu_path, data_dir):
    rows = pq.read_table(lu_path).to_pylist()
    for camp, bb in LONLAT.items():
        path = f'{data_dir}/{camp}.json'
        d = json.load(open(path))
        lon0, lat0 = d['origin']
        kx = math.cos(math.radians(lat0)) * 111320.0; kz = 110574.0
        P = lambda lon, lat: ((lon - lon0) * kx, -(lat - lat0) * kz)
        sports = []
        polys = []
        for r in rows:
            if r['subtype'] != 'recreation' or r['class'] not in ('track', 'pitch'):
                continue
            g = wkb.loads(r['geometry'])
            if g.geom_type != 'Polygon':
                continue
            c = g.centroid
            if not (bb[0] < c.x < bb[2] and bb[1] < c.y < bb[3]):
                continue
            pg = Polygon([P(x, y) for x, y in g.exterior.coords], [[P(x, y) for x, y in h.coords] for h in g.interiors]).buffer(0)
            if pg.is_empty:
                continue
            name = (r.get('names') or {}).get('primary') or ''
            polys.append((r['class'], name, pg, r.get('surface')))
        for cls, name, pg, surf in polys:
            if cls == 'track' and pg.area > 1500:
                # lanes: offsets of the outer edge, stopping before the infield
                outer = Polygon(pg.exterior.coords)
                infield = max((q for c2, n2, q, s2 in polys if c2 == 'pitch' and outer.contains(q.representative_point())), key=lambda q: q.area, default=None)
                lanes = []
                for i in range(1, 9):
                    o = outer.buffer(-1.22 * i, join_style=1)
                    if o.is_empty or o.geom_type != 'Polygon' or (infield is not None and o.area < infield.area * 1.04):
                        break
                    lanes.append(flat(o.exterior.coords))
                inner = Polygon(lanes[-1][0::2] and list(zip(lanes[-1][0::2], lanes[-1][1::2]))) if lanes else None
                sports.append({'k': 'track', 'n': name, 'p': flat(outer.exterior.coords), 'h': flat(inner.exterior.coords) if inner else None, 'lanes': lanes})
            elif cls == 'pitch' and surf in (None, 'recreation_grass', 'grass') and pg.area > 2500:
                ax = axis(pg)
                oval = 'oval' in name.lower() or (pg.area > 9000 and ax[3] / max(ax[4], 1) < 1.5)
                if oval:
                    b = pg.buffer(-3.5, join_style=1)
                    sports.append({'k': 'oval', 'n': name, 'p': flat(Polygon(pg.exterior.coords).exterior.coords),
                                   'b': flat(b.exterior.coords) if not b.is_empty and b.geom_type == 'Polygon' else None, 'ax': ax})
                elif ax[3] > 40 and ax[4] > 25 and not any(w in name.lower() for w in ('tennis', 'bowls', 'croquet')):
                    sports.append({'k': 'field', 'n': name, 'ax': ax})
        # an oval is drawn once: drop smaller ovals inside a bigger one (e.g. "University Cricket Oval")
        ovals = [s for s in sports if s['k'] == 'oval']
        keep = []
        opolys = [Polygon(list(zip(o['p'][0::2], o['p'][1::2]))) for o in ovals]
        tpolys = [Polygon(list(zip(t['p'][0::2], t['p'][1::2]))) for t in sports if t['k'] == 'track']
        for s in sports:
            if s['k'] == 'field':
                from shapely.geometry import Point as _P
                cpt = _P(s['ax'][0], s['ax'][1])
                if any(o.contains(cpt) for o in opolys):
                    continue
                s['inTrack'] = any(t.contains(cpt) for t in tpolys)
            if s['k'] == 'oval':
                me = Polygon(list(zip(s['p'][0::2], s['p'][1::2])))
                if any(o is not s and Polygon(list(zip(o['p'][0::2], o['p'][1::2]))).area > me.area and Polygon(list(zip(o['p'][0::2], o['p'][1::2]))).contains(me.representative_point()) for o in ovals):
                    continue
            keep.append(s)
        d['sports'] = keep
        json.dump(d, open(path, 'w'), separators=(',', ':'))
        print(camp, [(s['k'], s['n']) for s in keep])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
