"""Move start points to buildings' real main entrances.

The sim puts a building's front doors on the wall facing its start point, so a start point
on the wrong side gives the building a door on the wrong side. Each entry below moves that
building's start point to just outside its real main entrance, facing the building.

Usage: python3 tools/fix_entrances.py data/parkville.json
"""
import json, math, sys

# name: (x, z, facing) in local metres; facing is the direction you look, in degrees
# clockwise from north (90 = east, 270 = west)
ENTRANCES = {
    # main doors are on the east facade, its main (glazed) elevation
    'Baillieu Library': (-117.0, -14.0, 270),
}


def main(path):
    d = json.load(open(path))
    for sp in d['spawns']:
        if sp['n'] in ENTRANCES:
            x, z, facing = ENTRANCES[sp['n']]
            a = math.radians(facing)
            # the sim walks forward along (-sin yaw, -cos yaw) with z pointing south
            yaw = math.atan2(-math.sin(a), math.cos(a))
            sp.update(x=x, z=z, yaw=round(yaw, 3))
            print('moved', sp['n'])
    open(path, 'w').write(json.dumps(d, separators=(',', ':')))


if __name__ == '__main__':
    main(sys.argv[1])
