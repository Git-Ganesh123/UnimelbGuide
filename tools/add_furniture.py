"""Street furniture: real mapped benches, bins, bike racks, drinking fountains, bollards,
artworks and hedges from OpenStreetMap (Overture `base/infrastructure`), plus planters,
benches and trees laid out in large paved plazas that have nothing mapped in them.

Usage: python tools/add_furniture.py raw/infrastructure.parquet data
Adds `furn` ([type, x, z, yaw] rows) and `hedges` (polylines) to data/<campus>.json.
"""
import json, math, sys
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Point, Polygon, LineString
from shapely.ops import nearest_points
from shapely.strtree import STRtree

LONLAT = {'parkville': (144.950, -37.8115, 144.974, -37.7840), 'southbank': (144.957, -37.8315, 144.977, -37.8165)}
TYPES = {'bench': 'b', 'bicycle_parking': 'k', 'waste_basket': 'w', 'recycling': 'w', 'drinking_water': 'f',
         'bollard': 'o', 'artwork': 'a', 'fountain': 'F', 'post_box': 'p', 'vending_machine': 'v', 'information': 'i'}
WALK = {'footway', 'path', 'pedestrian', 'steps', 'cycleway', 'living_street'}


def main(infra, data_dir):
    t = pq.read_table(infra, columns=['class', 'geometry'])
    cls = t.column('class').to_pylist(); geo = t.column('geometry').to_pylist()
    for camp, bb in LONLAT.items():
        path = f'{data_dir}/{camp}.json'
        d = json.load(open(path))
        lon0, lat0 = d['origin']
        kx = math.cos(math.radians(lat0)) * 111320.0; kz = 110574.0
        P = lambda lon, lat: ((lon - lon0) * kx, -(lat - lat0) * kz)
        lines = [LineString(list(zip(r['p'][0::2], r['p'][1::2]))) for r in d['roads'] if r['c'] in WALK and len(r['p']) >= 4]
        roads_all = [LineString(list(zip(r['p'][0::2], r['p'][1::2]))) for r in d['roads'] if len(r['p']) >= 4]
        widths = [r['w'] for r in d['roads'] if len(r['p']) >= 4]
        ltree = STRtree(lines); rtree = STRtree(roads_all)
        bpolys = []
        for b in d['buildings']:
            try:
                pg = Polygon(list(zip(b['p'][0::2], b['p'][1::2]))).buffer(0)
                if not pg.is_empty: bpolys.append(pg)
            except Exception:
                pass
        btree = STRtree(bpolys)
        furn, hedges, xings = [], [], []
        VEH = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'living_street', 'service'}
        vroads = [(LineString(list(zip(r['p'][0::2], r['p'][1::2]))), r['w']) for r in d['roads'] if r['c'] in VEH and len(r['p']) >= 4]
        vtree = STRtree([v[0] for v in vroads])

        def yaw_facing_path(pt):
            near = ltree.query(pt.buffer(15))
            if not len(near):
                return 0.0
            ln = min((lines[int(i)] for i in near), key=lambda l: l.distance(pt))
            q = nearest_points(ln, pt)[0]
            dx, dz = q.x - pt.x, q.y - pt.y
            if math.hypot(dx, dz) < 0.05:
                s = ln.project(q); a = ln.interpolate(max(0, s - 1)); b2 = ln.interpolate(s + 1)
                dx, dz = -(b2.y - a.y), (b2.x - a.x)
            return math.atan2(dx, dz)

        for c, g in zip(cls, geo):
            if c not in TYPES and c not in ('hedge', 'crossing'):
                continue
            shp = wkb.loads(g)
            if not (bb[0] <= shp.bounds[0] <= bb[2] and bb[1] <= shp.bounds[1] <= bb[3]):
                continue
            if c == 'crossing':
                if shp.geom_type != 'Point':
                    continue
                x, z = P(shp.x, shp.y)
                pt = Point(x, z)
                near = vtree.query(pt.buffer(3))
                if not len(near):
                    continue
                ln, w = min((vroads[int(i)] for i in near), key=lambda v: v[0].distance(pt))
                if ln.distance(pt) > 3 or w < 5:
                    continue
                s_ = ln.project(pt); a = ln.interpolate(max(0, s_ - 1)); b2 = ln.interpolate(min(ln.length, s_ + 1))
                q = ln.interpolate(s_)
                xings.append([round(q.x, 1), round(q.y, 1), round(math.atan2(b2.x - a.x, b2.y - a.y), 3), w])
                continue
            if c == 'hedge':
                if shp.geom_type == 'LineString':
                    hedges.append([round(v, 1) for x, y in shp.coords for v in P(x, y)])
                elif shp.geom_type == 'Polygon':
                    hedges.append([round(v, 1) for x, y in shp.exterior.coords for v in P(x, y)])
                continue
            if shp.geom_type != 'Point':
                shp = shp.centroid
            x, z = P(shp.x, shp.y)
            pt = Point(x, z)
            # nothing inside buildings
            if any(bpolys[int(i)].contains(pt) for i in btree.query(pt)):
                continue
            furn.append([TYPES[c], round(x, 1), round(z, 1), round(yaw_facing_path(pt), 2)])

        # ---- empty plazas: lay out planters with a bench and a tree ----
        taken = [Point(f[1], f[2]) for f in furn] + [Point(d['trees'][i], d['trees'][i + 1]) for i in range(0, len(d['trees']), 2)]
        ttree = STRtree(taken) if taken else None
        new_trees = []
        added = 0
        for a in d['areas']:
            if a['c'] not in ('paved',):
                continue
            try:
                pg = Polygon(list(zip(a['p'][0::2], a['p'][1::2]))).buffer(0)
            except Exception:
                continue
            if pg.is_empty or pg.area < 900:
                continue
            x0, z0, x1, z1 = pg.bounds
            step = 17.0
            row = 0
            zz = z0 + step / 2
            while zz < z1:
                xx = x0 + step / 2 + (step / 2 if row % 2 else 0)
                while xx < x1:
                    pt = Point(xx, zz)
                    ok = pg.buffer(-3).contains(pt)
                    if ok and any(lines[int(i)].distance(pt) < 3.2 for i in ltree.query(pt.buffer(3.2))):
                        ok = False
                    if ok:
                        for i in rtree.query(pt.buffer(14)):
                            if roads_all[int(i)].distance(pt) < widths[int(i)] / 2 + 2.5 and d['roads'][0] is not None:
                                # keep clear of the paved ribbons drawn for roads and paths
                                ok = False; break
                    if ok and any(bpolys[int(i)].distance(pt) < 5 for i in btree.query(pt.buffer(5))):
                        ok = False
                    if ok and ttree is not None and any(taken[int(i)].distance(pt) < 6 for i in ttree.query(pt.buffer(6))):
                        ok = False
                    if ok:
                        yaw = yaw_facing_path(pt)
                        kind = (row + int(xx // step)) % 3
                        if kind == 0:
                            new_trees += [round(xx, 1), round(zz, 1)]
                            furn.append(['g', round(xx, 1), round(zz, 1), yaw])  # round tree grate bench
                        else:
                            furn.append(['P', round(xx, 1), round(zz, 1), yaw])  # planter with shrubs
                            bx, bz = xx + math.sin(yaw) * 1.6, zz + math.cos(yaw) * 1.6
                            furn.append(['b', round(bx, 1), round(bz, 1), round(yaw, 2)])
                        added += 1
                    xx += step
                zz += step; row += 1
        d['trees'] = d['trees'] + new_trees
        d['furn'] = furn
        d['hedges'] = hedges
        d['xings'] = xings
        json.dump(d, open(path, 'w'), separators=(',', ':'))
        from collections import Counter
        print(camp, Counter(f[0] for f in furn), 'hedges', len(hedges), 'plaza spots', added, 'crossings', len(xings))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
