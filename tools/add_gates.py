"""Add the university's numbered campus gates (Gate 1 to Gate 14, the Carriage Gates)
from Overture infrastructure (barrier/gate points) to data/<campus>.json as `gates`:
[[x, z, yaw, width, name], ...]. yaw is the direction of the path running through the gate.

Usage: python3 tools/add_gates.py /tmp/osm/infrastructure.parquet data
"""
import json, math, sys, pathlib
import pyarrow.parquet as pq
from shapely import wkb

WALK = {'footway', 'path', 'pedestrian', 'service', 'living_street', 'cycleway', 'steps', 'residential', 'unknown'}


def main(src, data_dir):
    rows = pq.read_table(src, columns=['subtype', 'class', 'names', 'geometry']).to_pylist()
    gates = []
    for r in rows:
        nm = (r['names'] or {}).get('primary') or ''
        if r['class'] == 'gate' and (nm.startswith('Gate ') or 'Gates' in nm):
            g = wkb.loads(r['geometry']).centroid
            gates.append((g.x, g.y, nm))
    for f in sorted(pathlib.Path(data_dir).glob('*.json')):
        d = json.loads(f.read_text())
        if 'origin' not in d:
            continue
        lon0, lat0 = d['origin']
        kx, kz = math.cos(math.radians(lat0)) * 111320, 110574
        x0, z0, x1, z1 = d['bounds']
        out = []
        for lon, lat, nm in gates:
            x, z = (lon - lon0) * kx, -(lat - lat0) * kz
            if not (x0 < x < x1 and z0 < z < z1):
                continue
            # the path through the gate: nearest walkable segment
            best = None
            for rd in d['roads']:
                if rd['c'] not in WALK:
                    continue
                p = rd['p']
                for i in range(2, len(p), 2):
                    ax, az, bx, bz = p[i - 2], p[i - 1], p[i], p[i + 1]
                    dx, dz = bx - ax, bz - az
                    l2 = dx * dx + dz * dz or 1
                    t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2))
                    dd = math.hypot(x - ax - dx * t, z - az - dz * t)
                    if best is None or dd < best[0]:
                        best = (dd, dx, dz, rd.get('w', 3))
            if best is None or best[0] > 8:
                continue
            _, dx, dz, w = best
            out.append([round(x, 1), round(z, 1), round(math.atan2(dx, dz), 3), round(min(max(w + 1.2, 3.6), 8), 1), nm])
        d['gates'] = out
        f.write_text(json.dumps(d, separators=(',', ':')))
        print(f.name, 'gates', len(out), [g[4] for g in out])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
