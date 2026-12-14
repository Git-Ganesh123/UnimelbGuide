# Contributing to UniMelb Campus Sim

Thanks for helping new students find their way around. You don't need to be a 3D or graphics expert: lots of useful changes are just editing a JSON file.

This is an **unofficial student project**. It is not affiliated with or endorsed by the University of Melbourne.

## Quick start (5 minutes)

You need [Git](https://git-scm.com/downloads), Python 3 (only to run a local web server) and Node.js 18 or newer (only for the checks).

```bash
# 1. Fork the repo on GitHub (button at the top right), then:
git clone https://github.com/<your-username>/UnimelbGuide.git
cd UnimelbGuide

# 2. Run it
python3 -m http.server 8000
# open http://localhost:8000 in your browser

# 3. Make a branch for your change
git checkout -b add-sushi-place
```

There is **no build step**. Edit a file, refresh the browser, and you'll see the change.

## Ways to contribute

| If you want to… | Look at | Skills |
|---|---|---|
| Add a shop, cafe, study spot or start point | [`data/community.json`](data/community.json), [docs/EDITING_DATA.md](docs/EDITING_DATA.md) | JSON |
| Add a note about what a building is for | `buildingNotes` in `data/community.json` | JSON |
| Fix a bug or tweak the UI | `index.html`, `css/style.css`, `js/main.js` | HTML, CSS, JS |
| Improve the 3D look (buildings, trees, people) | `js/world.js`, `js/textures.js`, `js/character.js` | JavaScript, three.js |
| Improve the map data pipeline | `tools/*.py` | Python, GIS |

New here? Pick an issue labelled [**good first issue**](https://github.com/Git-Ganesh123/UnimelbGuide/labels/good%20first%20issue) and leave a comment saying you're taking it.

## Before you open a pull request

1. Run the checks. They take a second and need no installs:
   ```bash
   node tools/validate.mjs
   ```
   This checks the JavaScript parses and that `community.json` entries have valid categories and sit inside the campus map. The same check runs automatically on every pull request.
2. Open the sim locally and try your change, on both campuses if it affects both.
3. Keep pull requests small and focused, so one PR does one thing.
4. Fill in the pull request template, and add a screenshot if it changes what you see.

## Code style

- Plain ES modules, no frameworks and no build tools. Keep it that way so anyone can jump in.
- Two-space indents, semicolons, `const` by default.
- Text that comes from data goes into the page with `textContent`, never `innerHTML`.
- Name things for what they are (`nearestBuilding`, not `nb2`).

## Data and content rules

- Only add places that really exist and are useful to students. No ads or self-promotion.
- Don't copy data from Google Maps or other sources whose terms forbid it. OpenStreetMap, your own observation, and official public pages are fine.
- Don't add University logos, crests or copyrighted maps to the repo.
- Don't add personal information about anyone.

## Getting help

Open an issue, or ask on your pull request. Everyone was new once. Please follow our [Code of Conduct](CODE_OF_CONDUCT.md).
