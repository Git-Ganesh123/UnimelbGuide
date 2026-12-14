"""Traffic lights, stop signs and give-way signs at the places OpenStreetMap maps them
(Overture `base/infrastructure` classes traffic_signals, stop, give_way).

Each sign is placed on the kerb to the left of the traffic it faces (Australia drives on
the left), turned to face oncoming cars. Traffic lights stand on the kerb corners.

Usage: python tools/add_traffic.py raw/infrastructure.parquet data
Adds `traffic`: [[kind, x, z, yaw], ...] with kind 'L' (lights), 'S' (stop), 'G' (give way).
"""
import json, math, sys
import pyarrow.parquet as pq
from shapely import wkb

LONLAT = {'parkville': (144.950, -37.8115, 144.974, -37.7840), 'southbank': (144.957, -37.8315, 144.977, -37.8165)}
VEH = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'living_street'}
KIND = {'traffic_signals': 'L', 'stop': 'S', 'give_way': 'G'}


def main(infra, data_dir):
    t = pq.read_table(infra, columns=['class', 'geometry']).to_pylist()
    for camp in LONLAT:
        path = f'{data_dir}/{camp}.json'
        d = json.load(open(path))
        lon0, lat0 = d['origin']
        kx = math.cos(math.radians(lat0)) * 111320.0; kz = 110574.0
        x0, z0, x1, z1 = d['bounds']
        segs = []
        for r in d['roads']:
            if r['c'] in VEH:
                p = r['p']
                segs += [(p[i - 2], p[i - 1], p[i], p[i + 1], r.get('w', 7)) for i in range(2, len(p), 2)]

        def nearest(x, z):
            best = None
            for ax, az, bx, bz, w in segs:
                if abs(ax - x) > 60 and abs(bx - x) > 60:
                    continue
                dx, dz = bx - ax, bz - az; l2 = dx * dx + dz * dz or 1
                tt = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2))
                px, pz = ax + dx * tt, az + dz * tt
                dd = math.hypot(x - px, z - pz)
                if best is None or dd < best[0]:
                    l = math.sqrt(l2)
                    best = (dd, px, pz, dx / l, dz / l, w)
            return best

        out, placed = [], []
        for r in t:
            k = KIND.get(r['class'])
            if not k:
                continue
            g = wkb.loads(r['geometry'])
            if g.geom_type != 'Point':
                continue
            x, z = (g.x - lon0) * kx, -(g.y - lat0) * kz
            if not (x0 < x < x1 and z0 < z < z1):
                continue
            if any(kk == k and math.hypot(x - px, z - pz) < (18 if k == 'L' else 6) for kk, px, pz in placed):
                continue
            nb = nearest(x, z)
            if not nb or nb[0] > 12:
                continue
            _, px, pz, ux, uz, w = nb
            placed.append((k, x, z))
            off = w / 2 + 0.9
            if k == 'L':
                # lights on two opposite kerb corners, a little back from the junction
                for s in (1, -1):
                    out.append([k, round(px + uz * off * s - ux * 6 * s, 1), round(pz - ux * off * s - uz * 6 * s, 1), round(math.atan2(-ux * s, -uz * s), 3)])
            else:
                # sign on the kerb, facing traffic driving along the road towards the junction
                out.append([k, round(px - uz * off, 1), round(pz + ux * off, 1), round(math.atan2(-ux, -uz), 3)])
        # Junctions OSM doesn't tag: where a side street (residential / unclassified) ends on a
        # main road with no lights or sign nearby, add a stop sign on the side street.
        MAJOR = {'primary', 'secondary', 'tertiary', 'trunk'}
        ends = {}
        for r in d['roads']:
            if r['c'] in MAJOR:
                for i in range(0, len(r['p']), 2):
                    ends.setdefault((round(r['p'][i]), round(r['p'][i + 1])), set()).add('major')
        added = 0
        for r in d['roads']:
            if r['c'] not in ('residential', 'unclassified'):
                continue
            p = r['p']
            for (ex, ez, qx, qz) in ((p[0], p[1], p[2], p[3]), (p[-2], p[-1], p[-4], p[-3])):
                if 'major' not in ends.get((round(ex), round(ez)), ()):
                    continue
                if any(math.hypot(ex - px, ez - pz) < 25 for _, px, pz in placed):
                    continue
                dx, dz = ex - qx, ez - qz; l = math.hypot(dx, dz) or 1
                ux, uz = dx / l, dz / l  # direction of travel towards the junction
                w = r.get('w', 7); off = w / 2 + 0.9
                bx, bz = ex - ux * 5, ez - uz * 5
                out.append(['S', round(bx + uz * off, 1), round(bz - ux * off, 1), round(math.atan2(-ux, -uz), 3)])
                placed.append(('S', ex, ez)); added += 1
        # Marked crossings on every leg of a junction with traffic lights (where OSM has none)
        legs = {}
        for r in d['roads']:
            if r['c'] not in VEH:
                continue
            p = r['p']; n = len(p) // 2
            for i in range(n):
                k = (round(p[2 * i]), round(p[2 * i + 1]))
                for j in (i - 1, i + 1):
                    if 0 <= j < n:
                        legs.setdefault(k, []).append((p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1], r.get('w', 7)))
        lights = [(px, pz) for kk, px, pz in placed if kk == 'L']
        xings = d.get('xings', [])
        made = 0
        for k, ls in legs.items():
            if len(ls) < 3:
                continue
            nx, nz = ls[0][0], ls[0][1]
            if not any(math.hypot(nx - lx, nz - lz) < 25 for lx, lz in lights):
                continue
            for (ax, az, bx, bz, w) in ls:
                dx, dz = bx - ax, bz - az; l = math.hypot(dx, dz)
                other = max(o[4] for o in ls if o is not None)
                dist = other / 2 + 2.5
                if l < dist + 2:
                    continue
                cx, cz = ax + dx / l * dist, az + dz / l * dist
                if any(abs(q[0] - cx) < 7 and abs(q[1] - cz) < 7 for q in xings):
                    continue
                xings.append([round(cx, 1), round(cz, 1), round(math.atan2(dx, dz), 3), w]); made += 1
        d['xings'] = xings
        print(camp, 'junction crossings added:', made)
        d['traffic'] = out
        json.dump(d, open(path, 'w'), separators=(',', ':'))
        print(camp, {k: sum(1 for o in out if o[0] == k) for k in 'LSG'})


if __name__ == '__main__':
    main(*sys.argv[1:3])
