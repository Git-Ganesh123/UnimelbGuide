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
   This checks the JavaScript parses, that `community.json` entries have valid categories and sit inside the campus map, and that no code loads anything from other websites. Then run the language check:
   ```bash
   node tools/content_check.mjs
   ```
   Both run automatically on every pull request.
2. Open the sim locally and try your change, on both campuses if it affects both.
3. Keep pull requests small and focused, so one PR does one thing.
4. Fill in the pull request template, and add a screenshot if it changes what you see.

## What happens after you open a pull request

1. **First time here?** GitHub waits for the maintainer to press "Approve and run" before the checks start. That's a normal safety step, not a problem with your PR.
2. **Two checks run:** *Code and data* and *Friendly language*. A green tick means they passed.
3. **A red cross?** Click **Details** next to it. The summary at the top says exactly which line to change. Fix it on the same branch and push again: the checks rerun by themselves, and you don't need a new pull request.
4. **Review:** pull requests that only add or edit places, start points or building notes in `data/community.json` are **approved and merged automatically** once both checks pass (they're labelled `auto-merge`). Anything else is labelled `needs-owner` and the maintainer reviews it personally.
5. **Merge:** once it's merged, the live site updates by itself within a couple of minutes, and you appear in [CONTRIBUTORS.md](CONTRIBUTORS.md). Hard refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac) to see it.

## Troubleshooting

| You see | What it means | What to do |
|---|---|---|
| `is not valid JSON` | A missing or extra comma, bracket or quote | Paste the file into [jsonlint.com](https://jsonlint.com). The most common cause is a comma after the last item in a list. |
| `is outside the parkville map area (did you swap lat and lon?)` | The point isn't on campus | In Melbourne `lat` is about **-37.8** and `lon` about **144.96**. Right-click the spot on [openstreetmap.org](https://www.openstreetmap.org) and choose "Show address" to copy the numbers. |
| `category must be one of …` | The category name is misspelt | Copy one of the listed words exactly, in lower case. |
| `no building name starts with …` | A `buildingNotes` match doesn't fit any building | Search `data/parkville.json` for the building's name and copy its start exactly. |
| `has a syntax error` | The JavaScript doesn't parse | The message gives the line. Check for a missing bracket or quote. |
| `loads or sends data to another website`, `uses eval()` | Safety check | The sim only runs its own code. Copy a library into `vendor/` instead, and explain why in your PR. |
| `isn't allowed here` (Friendly language) | A blocked word was found | Reword it. If it's a false alarm, like a real place name, add it to `ALLOW` in `tools/content_check.mjs` and say why. |
| Checks show "Waiting for approval" | First-time contributor safety step | Nothing to do; the maintainer will start them. |
| Your change doesn't show locally | The browser cached the old file | Hard refresh (Ctrl+Shift+R or Cmd+Shift+R). |
| Merge conflict | Someone else changed the same lines | On GitHub press **Resolve conflicts**, keep both entries, and make sure commas sit between items. |

Still stuck? Comment on your pull request and describe what you tried. No question is too basic.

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
- Keep it clean: no swearing, slurs, or sexual or suggestive content, in code, data, commit messages or PR text. An automatic check enforces this.
- No code from other websites, trackers or analytics. Everything the sim runs lives in this repo.
- Never commit passwords, API keys or tokens. The project doesn't need any.

## Licence of your contribution

The project is licensed under [PolyForm Noncommercial 1.0.0](LICENSE): free for any non-commercial use. By opening a pull request you agree that your contribution is released under the same licence. Map data you add from OpenStreetMap stays under the Open Database Licence, so say where it came from in your PR.

## Getting help

Open an issue, or ask on your pull request. Everyone was new once. Please follow our [Code of Conduct](CODE_OF_CONDUCT.md).
