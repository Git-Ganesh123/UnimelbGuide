<div align="center">

# 🎓 UniMelb Campus Sim

**Walk the University of Melbourne before your first day.**

A browser-based 3D walking simulator of the **Parkville** and **Southbank** campuses, built from real map data.
Pick a building, a residence or the tram stop you'll arrive at, hit **Start sim**, and explore.
No install, no login.

[**▶ Play it**](https://git-ganesh123.github.io/UnimelbGuide/) · [Contribute](CONTRIBUTING.md) · [Contributors](CONTRIBUTORS.md) · [How it works](#how-it-works) · [Run locally](#run-it-locally) · [Controls](#controls)

![Checks](https://github.com/Git-Ganesh123/UnimelbGuide/actions/workflows/ci.yml/badge.svg) ![Licence: PolyForm Noncommercial](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-blue) ![Good first issues](https://img.shields.io/github/issues/Git-Ganesh123/UnimelbGuide/good%20first%20issue?label=good%20first%20issues) ![Visitors](https://ganeshsitecount.goatcounter.com/counter/TOTAL.svg)

<sub>An unofficial, community-built student project (free for non-commercial use). Not affiliated with or endorsed by the University of Melbourne.</sub>

![Start screen with a live flyover of Parkville](docs/start-screen.jpg)

</div>

---

## Why

Starting uni is overwhelming. Which building is "Arts West"? Where's the nearest 7-Eleven to Little Hall? Which tram stop do I get off at? This sim lets new students wander the real layout of campus, find the places that make day-to-day life easier, and arrive on day one already knowing their way around.

## Features

| | |
|---|---|
| 🏛️ **Real campus geometry** | 7,350 building footprints with real heights, every road, footpath, lawn, sports field and the Yarra, generated from OpenStreetMap via Overture Maps. |
| 📍 **Start anywhere** | 150+ University buildings, 30 residences (from the University's accommodation map: colleges, Lisa Bellear House, International House, Little Hall, UniLodge, Scape, Urbanest…), 4 train stations (including Flinders Street, plus the new **Parkville** and **State Library** Metro Tunnel stations) and about 60 tram stops. |
| 🚶 **First or third person** | Switch any time with **V**. Smooth camera that ducks under trees and won't clip through walls. |
| 🎮 **Keyboard, mouse and touch** | WASD *and* arrow keys, drag to look, on-screen joystick plus Run and Jump buttons on phones and tablets. |
| 🛒 **Student essentials nearby** | 1,000+ markers for 7-Elevens and convenience stores, supermarkets, cafes, restaurants, pharmacies, ATMs, post offices, libraries, gyms and toilets. Filter them, see distance and walking time, and set one as your destination. |
| 🔵 **Walking directions** | Pick any building, residence, shop or stop and a blue line with moving arrows leads you there along real footpaths. It re-routes as you walk and also shows on the minimap and campus map. |
| 🧭 **Wayfinding** | Compass, north-up minimap, a full-screen pannable campus map with street names, a destination beacon, walking time and teleport. |
| 🏫 **Campus directory built in** | Walk up to a building and the card tells you its number, map grid and what's inside (schools, libraries, theatres, galleries), taken from the official Parkville campus map. |
| 🏗️ **Detailed buildings** | Shopfront and lobby ground floors, cornices, and the Old Arts clock tower, the University Track with its lanes, ovals with mowing stripes and cricket pitches, and hand-drawn facades for landmarks such as Little Hall, the Old Quad, Old Arts, Arts West, Melbourne Connect, Baillieu Library, Wilson Hall, the Beaurepaire Centre, Union House and the concrete towers. Zebra crossings and signalised crossings are painted where OpenStreetMap marks them. |
| 🚋 **Living world** | Trams glide along the real tram lines, cars drive on the left and stop for you, real mapped benches, bins, bike racks, drinking fountains and artworks sit where they are on the ground, planters fill the big plazas, students with faces, hairstyles and backpacks wander the footpaths, and street lamps line the roads. |
| 🗓️ **My timetable** | Add your classes (or import the `.ics` file from MyTimetable), paste the room code like `PAR-104-L1-101`, and press **Take me there**: the blue line walks you to the right building, with the level and room on the card. Classes stay in your browser only. |
| 🚗 **Drive a car** | Press **C** (or **Drive**) to swap walking for a small car. Same controls, a bit faster. |
| 🚦 **Streets that follow the rules** | Lane lines, centre lines, stop and give-way lines, bike lanes on Swanston, Grattan, Royal Parade and the other main streets near campus, traffic lights, stop signs and blue street-name signs on every corner. Cars keep left, stop at red lights and stop signs, keep their distance and stay off campus. Cobbled bluestone laneways. |
| 🚪 **Gates, entrances and parks** | Campus Gates 1–14 with the Gothic stone pillars and iron fence of Gate 10, the historic Grattan Street entrance; building entrances and shop signs on the street side; Lincoln Square and 50+ other parks and playgrounds; level-access tram platforms with shelters. |
| ℹ️ **About this place** | Landmarks such as Old Arts, Wilson Hall and Baillieu Library have a short history, and libraries link to their current opening hours. |
| 📱 **Runs anywhere** | Plain static site. Works on desktop and mobile browsers with WebGL. |

<table>
<tr>
<td><img src="docs/third-person.jpg" alt="Third-person view outside Baillieu Library"></td>
<td><img src="docs/first-person.jpg" alt="First-person view between Parkville buildings"></td>
</tr>
<tr>
<td><img src="docs/nearby.jpg" alt="Nearby panel filtered to convenience stores"></td>
<td><img src="docs/campus-map.jpg" alt="Full campus map with tram stops and your position"></td>
</tr>
</table>

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Walk | `W` `A` `S` `D` or `↑` `←` `↓` `→` | Left-thumb joystick |
| Run | hold `Shift` | **Run** button |
| Walking speed (0.5× to 3×) | `[` / `]` (or `-` / `+`), or the − / + buttons | − / + buttons |
| Look around | drag with the mouse | drag on the right half of the screen |
| Turn (keyboard only) | `Q` / `E` | |
| Jump | `Space` | **Jump** button |
| First / third person | `V` | 👁 button |
| Campus map | `M` (or click the minimap) | 🗺 button |
| Nearby places | `N` | 📍 button |
| My timetable | `T` | 🗓 button |
| Drive / walk | `C` | 🚗 button |
| Change start / campus | `Esc` | ☰ button |
| Zoom camera | mouse wheel | |

## How it works

```
Overture Maps (S3, open data) ──► tools/fetch_overture.py ──► raw/*.parquet
University campus map PDFs     ──► tools/extract_directory.py ─┐
                                                              ▼
                                 tools/build_data.py ──► data/parkville.json
                                                         data/southbank.json
                                                         data/directory.json
                                                              │
                                     index.html + js/*.js ◄───┘  (Three.js, no build step)
```

* **Data.** `fetch_overture.py` pulls only the row groups that overlap each campus from the public [Overture Maps](https://overturemaps.org) release (buildings, transport, land use, water, trees, places and transit infrastructure, all derived from OpenStreetMap). `build_data.py` projects everything to local metres, simplifies polygons, filters places down to the categories students need, matches residences from the University's *Student Accommodation* map, and picks a clear, walkable spawn point beside every building, residence and stop. `refine_pois.py` then cross-checks every place against Vicmap street-address points and the University's official cafe list, and moves each marker onto the facade of its real building.
* **Directory.** `extract_directory.py` reads the building index on the official *Parkville campus map* PDF (building number, grid reference, schools, libraries and venues inside) so the HUD can tell you what each building is for.
* **Rendering.** [Three.js](https://threejs.org) r170, vendored in `vendor/`. Buildings are extruded into merged, chunked meshes with procedural facade textures per building type (sandstone and brick for University buildings, balconies for residences, curtain walls for towers). Trees and markers are instanced. Characters are built from primitives with a procedural walk cycle. A gradient sky, sun shadows that follow you, and fog give the stylised "sim game" look.
* **Gameplay.** Collision runs on a spatial hash of wall segments and tree trunks; the third-person camera ray-tests the same grid so it never ends up inside a wall. Pedestrians walk the footpath graph near you. Trams run along the merged tram lines.

## Contributing

This is built to be a **student-run community project**, with the code public and free for non-commercial use: new students explore it, current students improve it.

- **No coding needed:** add a cafe, study spot, start point or building note in [`data/community.json`](data/community.json). The guide is [docs/EDITING_DATA.md](docs/EDITING_DATA.md).
- **Code:** plain JavaScript and three.js with no build step. Clone, run a static server, refresh.
- Start with a [good first issue](https://github.com/Git-Ganesh123/UnimelbGuide/labels/good%20first%20issue), then read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Every merged pull request puts you in [CONTRIBUTORS.md](CONTRIBUTORS.md), which updates itself.
- Every pull request is checked automatically by `node tools/validate.mjs`.

## Run it locally

Any static web server works (the page fetches JSON, so opening the file directly won't).

```bash
git clone https://github.com/Git-Ganesh123/UnimelbGuide.git
cd UnimelbGuide
python3 -m http.server 8000
# open http://localhost:8000
```

### Regenerate the map data

```bash
pip install pyarrow shapely numpy
mkdir -p raw
for t in "places place" "buildings building" "transportation segment" \
         "base land_use" "base water" "base land" "base infrastructure" "addresses address"; do
  set -- $t; python tools/fetch_overture.py $1 $2 raw/$2.parquet
done
python tools/build_data.py raw data
python tools/refine_pois.py raw/address.parquet data   # put each place on its real building and shopfront
python tools/add_furniture.py raw/infrastructure.parquet data   # benches, bins, bike racks, planters, crossings
python tools/add_landmarks.py raw/land_use.parquet data   # running track lanes, ovals and field markings
python tools/add_parks.py raw/land_use.parquet raw/places.parquet data   # parks, gardens, playgrounds
python tools/add_traffic.py raw/infrastructure.parquet data   # traffic lights, stop / give-way signs, junction crossings (after add_furniture)
python tools/add_gates.py raw/infrastructure.parquet data   # the university's numbered gates
python tools/drop_tunnels.py raw/segment.parquet data   # keep underground rail (Metro Tunnel, City Loop) off the surface
python tools/fix_metro.py raw/building.parquet data   # station entrances as canopies, tunnel vent kiosks at real height
python tools/extract_directory.py "GENERAL_PARKVILLE_LANDSCAPE.pdf" data/directory.json   # needs poppler-utils
```

Campus bounds, residences and the default start points live at the top of `tools/build_data.py`.

## Deploy

The repo is a plain static site. `.github/workflows/pages.yml` publishes it to **GitHub Pages** on every push to `main`:
in the repo go to **Settings → Pages → Build and deployment → Source: GitHub Actions**, then push or merge to `main`.
It also works as-is on Netlify, Vercel, Cloudflare Pages or any static host.

## Project layout

```
index.html          start screen, HUD, panels
css/style.css       UI styles
js/main.js          renderer, sky, player, camera, input, UI wiring
js/world.js         builds the 3D campus, collision and spatial queries
js/character.js     jointed people (faces, hair, clothes) + walk cycle
js/route.js         A* walking directions and the blue route line
js/street.js        street lamps, furniture, crossings, signs, gates, traffic rules and cars
js/markings.js      road markings and bike lanes
js/timetable.js     "My timetable" panel and room-code lookup
js/info.js          short notes on landmark buildings
js/landmarks.js     Old Arts clock tower, running track, ovals and field markings
js/npcs.js          pedestrians on the footpath network
js/map.js           minimap and full-screen map
js/textures.js      procedural facades, ground, icons, labels
data/               generated campus JSON, building directory, community.json (hand-edited)
tools/              data pipeline (Python)
vendor/             three.js r170 (MIT)
```

## Ideas for next

- Building interiors for key spots (Baillieu Library, Arts West, Union House)
- Day/night cycle and weather
- Guided "first day" tours (enrolment, Stop 1 → Student Pavilion → library)
- Buses on the road network

## Privacy

The site counts visits with [GoatCounter](https://www.goatcounter.com): one image request per visit, with no cookies and no personal data. Your timetable and settings stay in your own browser and are never uploaded.

## Credits & licence

* Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database Licence, via [Overture Maps Foundation](https://overturemaps.org) release `2026-11-18.0`. Places data from Overture (CDLA Permissive 2.0). Business details change, so check opening hours before you go.
* Building directory and residence list from the University of Melbourne's public campus and accommodation maps.
* 3D engine: [three.js](https://threejs.org) (MIT).
* Code and original content: [PolyForm Noncommercial 1.0.0](LICENSE). You can use, copy, change and share it for any non-commercial purpose (personal use, study, research, clubs, charities, schools and universities). Commercial use needs the maintainer's permission. Versions published before 14 December 2026 were MIT licensed and those copies stay MIT.
* The map data keeps its own licences above (ODbL, CDLA Permissive 2.0), and three.js stays MIT.

> This is an independent student project and is **not** an official University of Melbourne product.
