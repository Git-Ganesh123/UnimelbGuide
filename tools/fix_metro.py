"""Tidy the Metro Tunnel structures at street level.

Overture maps the station entrance canopies as `transportation/train_station` buildings
and the tunnel's vent and plant kiosks as `service` buildings, all without heights, so
build_data.py drew them as solid 5-12 m boxes on the footpath. This turns station
entrances into walk-through canopies and drops the kiosks to a believable 2.6 m.

Usage: python3 tools/fix_metro.py /tmp/osm/building.parquet data
"""
import json, math, sys, pathlib
import pyarrow.parquet as pq
from shapely import wkb


def main(src, data_dir):
    rows = pq.read_table(src, columns=['class', 'height', 'names', 'geometry']).to_pylist()
    marks = []
    for r in rows:
        if r['height'] is not None or r['class'] not in ('train_station', 'service'):
            continue
        c = wkb.loads(r['geometry']).centroid
        marks.append((c.x, c.y, r['class'], (r['names'] or {}).get('primary')))
    for f in sorted(pathlib.Path(data_dir).glob('*.json')):
        d = json.loads(f.read_text())
        if 'origin' not in d or 'buildings' not in d:
            continue
        lon0, lat0 = d['origin']
        kx, kz = math.cos(math.radians(lat0)) * 111320, 110574
        pts = [((x - lon0) * kx, -(y - lat0) * kz, c, n) for x, y, c, n in marks]
        cell = {}
        for p in pts:
            cell.setdefault((int(p[0] // 20), int(p[1] // 20)), []).append(p)
        st = sv = 0
        for b in d['buildings']:
            p = b['p']
            cx, cz = sum(p[0::2]) / (len(p) / 2), sum(p[1::2]) / (len(p) / 2)
            hit = None
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    for q in cell.get((int(cx // 20) + i, int(cz // 20) + j), []):
                        if math.hypot(q[0] - cx, q[1] - cz) < 2.5:
                            hit = q
            if not hit:
                continue
            if hit[2] == 'train_station':
                b['cp'] = 1; b['h'] = 4.6; b['k'] = 'util'
                if not (hit[3] or b.get('n')):
                    near = [sp for sp in d.get('spawns', []) if sp['t'] == 'train' and math.hypot(sp['x'] - cx, sp['z'] - cz) < 400]
                    b['n'] = (min(near, key=lambda sp: math.hypot(sp['x'] - cx, sp['z'] - cz))['n'] + ' entrance') if near else 'Station entrance'
                else:
                    b['n'] = hit[3] or b['n']
                st += 1
            elif b.get('h', 0) <= 7 and not b.get('n'):
                b['h'] = 2.6
                sv += 1
        f.write_text(json.dumps(d, separators=(',', ':')))
        print(f.name, 'station canopies', st, 'kiosks lowered', sv)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
