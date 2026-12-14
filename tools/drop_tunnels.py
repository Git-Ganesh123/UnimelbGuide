"""Remove underground railway (the Metro Tunnel, City Loop) from the map data.

Overture marks those stretches with the is_tunnel rail flag; build_data.py drew them on the
surface, which put phantom tracks across Swanston and Grattan Streets. This clips every
rail in data/<campus>.json against the tunnelled parts of the source segments.

Usage: python3 tools/drop_tunnels.py /tmp/osm/segment.parquet data
"""
import json, math, sys, pathlib
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import LineString, MultiLineString
from shapely.ops import substring, unary_union


def main(seg_path, data_dir):
    t = pq.read_table(seg_path, columns=['subtype', 'class', 'rail_flags', 'geometry']).to_pylist()
    tunnels = []  # lon/lat linestrings
    for r in t:
        if r['subtype'] != 'rail' or not r['rail_flags']:
            continue
        g = wkb.loads(r['geometry'])
        for f in r['rail_flags']:
            if 'is_tunnel' in (f['values'] or []):
                a, b = f['between'] or [0.0, 1.0]
                tunnels.append(substring(g, a, b, normalized=True))
    print('tunnel pieces', len(tunnels))
    for f in sorted(pathlib.Path(data_dir).glob('*.json')):
        d = json.loads(f.read_text())
        if 'rails' not in d or 'origin' not in d:
            continue
        lon0, lat0 = d['origin'][0], d['origin'][1]
        kx, kz = math.cos(math.radians(lat0)) * 111320, 110574
        loc = [LineString([((x - lon0) * kx, -(y - lat0) * kz) for x, y in g.coords]) for g in tunnels]
        zone = unary_union([g.buffer(6) for g in loc]) if loc else None
        out, cut = [], 0
        for r in d['rails']:
            if zone is None or r['c'] == 'tram':
                out.append(r); continue
            line = LineString(list(zip(r['p'][0::2], r['p'][1::2])))
            if not line.intersects(zone):
                out.append(r); continue
            cut += 1
            rest = line.difference(zone)
            parts = rest.geoms if isinstance(rest, MultiLineString) else [rest]
            for g in parts:
                if g.is_empty or g.length < 30:
                    continue
                out.append(dict(c=r['c'], p=[round(v, 1) for xy in g.coords for v in xy]))
        d['rails'] = out
        f.write_text(json.dumps(d, separators=(',', ':')))
        print(f.name, 'clipped', cut, 'rails ->', len(out))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
