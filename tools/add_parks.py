"""Named parks, gardens and playgrounds.

Adds every named park / garden / lawn from OpenStreetMap (Overture land_use) as a "park"
place you can search for and walk to, and drops a playground model at each mapped
playground (land_use playground areas and Overture places with category playground).

Usage: python tools/add_parks.py raw/land_use.parquet raw/places.parquet data
Re-running is safe: earlier park places and playgrounds are replaced.
"""
import json, math, sys, warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Polygon, MultiPolygon, Point
from shapely.ops import transform  # noqa: deprecated alias, still fine

LONLAT = {'parkville': (144.950, -37.8115, 144.974, -37.7840), 'southbank': (144.957, -37.8315, 144.977, -37.8165)}
PARK = {'park', 'garden', 'village_green', 'recreation_ground', 'dog_park'}


def main(lu_path, places_path, data_dir):
    lu = pq.read_table(lu_path, columns=['names', 'class', 'geometry', 'bbox']).to_pylist()
    pl = pq.read_table(places_path, columns=['names', 'basic_category', 'geometry', 'bbox']).to_pylist()
    for camp, (x0, y0, x1, y1) in LONLAT.items():
        path = f'{data_dir}/{camp}.json'
        d = json.load(open(path))
        lon0, lat0 = d['origin']
        kx = math.cos(math.radians(lat0)) * 111320.0; kz = 110574.0
        P = lambda lon, lat, z=None: ((lon - lon0) * kx, -(lat - lat0) * kz)
        inside = lambda b: b['xmax'] > x0 and b['xmin'] < x1 and b['ymax'] > y0 and b['ymin'] < y1
        bx0, bz0, bx1, bz1 = d['bounds']
        in_map = lambda x, z: bx0 < x < bx1 and bz0 < z < bz1

        d['pois'] = [p for p in d['pois'] if p.get('c') != 'park']
        d['furn'] = [f for f in d.get('furn', []) if f[0] != 'y']
        seen = set()
        parks, plays = [], []
        for r in lu:
            n = (r['names'] or {}).get('primary')
            if not inside(r['bbox']):
                continue
            g = transform(P, wkb.loads(r['geometry']))
            if r['class'] == 'playground':
                c = g.representative_point()
                if in_map(c.x, c.y):
                    plays.append((c.x, c.y, n))
                continue
            if r['class'] not in PARK or not n or n in seen or not n.isascii():
                continue
            if not isinstance(g, (Polygon, MultiPolygon)) or g.area < 400:
                continue
            c = g.representative_point()
            if not in_map(c.x, c.y):
                continue
            seen.add(n)
            parks.append({'n': n, 'c': 'park', 'x': round(c.x, 1), 'z': round(c.y, 1), 'a': f"{max(0.1, round(g.area / 10000, 1))} ha {r['class'].replace('_', ' ')}"})
        for r in pl:
            if r['basic_category'] != 'playground' or not inside(r['bbox']):
                continue
            g = transform(P, wkb.loads(r['geometry']))
            c = g.representative_point()
            n = (r['names'] or {}).get('primary')
            if in_map(c.x, c.y) and not any(math.hypot(c.x - x, c.y - z) < 25 for x, z, _ in plays):
                plays.append((c.x, c.y, n))
        for x, z, n in plays:
            sport = bool(n and any(w in n for w in ('Court', 'Fitness')))
            if not sport:
                d['furn'].append(['y', round(x, 1), round(z, 1), 0])
            if n and n.isascii() and n not in seen:
                seen.add(n)
                parks.append({'n': n, 'c': 'park', 'x': round(x, 1), 'z': round(z, 1), 'a': 'Outdoor sport' if sport else 'Playground'})
        d['pois'].extend(parks)
        json.dump(d, open(path, 'w'), separators=(',', ':'))
        print(f'{camp}: {len(parks)} parks and playgrounds, {len(plays)} play areas')


if __name__ == '__main__':
    main(*sys.argv[1:4])
