"""Open up the John Medley Building so you can walk under its bridge.

Overture maps the building as one footprint covering both towers and the bridge between
them, so it was drawn as a solid block across the main walkway from Grattan Street (Gate 10).
In reality it is two seven-storey tan brick towers joined by a four-level concrete bridge
from the second to the fifth floor, with the "Welcome / Wominjeka" banner on its Grattan
Street side. This splits the footprint into the two towers and a raised bridge.

Usage: python3 tools/fix_medley.py data/parkville.json
"""
import json, sys

NAME = 'John Medley Building (191)'
FLOOR = 3.6  # storey height used for the towers


def main(path):
    d = json.load(open(path))
    out, done = [], False
    for b in d['buildings']:
        if b.get('n') != NAME or len(b['p']) != 26:
            out.append(b)
            continue
        q = [(b['p'][i], b['p'][i + 1]) for i in range(0, 26, 2)]
        A, B, C, D, E, F, G, H, I, J, K, L, M = q
        base = {k: v for k, v in b.items() if k not in ('p', 'h')}
        flat = lambda pts: [round(v, 1) for p in pts for v in p]
        top = 7 * FLOOR
        out.append({**base, 'p': flat([A, B, J, K, L, M]), 'h': top})  # west tower
        out.append({**base, 'p': flat([C, D, E, F, G, H]), 'h': top})  # east tower
        # bridge: floors 2 to 5 (four levels), open underneath for the walkway
        out.append({**base, 'p': flat([B, C, H, I, J]), 'm': round(2 * FLOOR, 1), 'h': round(6 * FLOOR, 1), 's': 'concrete', 'wj': 1})
        done = True
    if not done:
        print('John Medley Building already split or not found; nothing changed')
        return
    d['buildings'] = out
    open(path, 'w').write(json.dumps(d, separators=(',', ':')))
    print('split John Medley Building into two towers and a bridge')


if __name__ == '__main__':
    main(sys.argv[1])
