# Editing places, buildings and start points

There are two layers of data:

1. **Generated map data**: `data/parkville.json` and `data/southbank.json`. These are built from OpenStreetMap (via Overture Maps) by `tools/build_data.py`. Don't hand-edit them, because your change would be lost the next time they're regenerated.
2. **Community additions**: [`data/community.json`](../data/community.json). This file is hand-written and merged in when the sim loads. **This is where most contributions go.**

## Getting coordinates

Every entry uses latitude and longitude:

- **openstreetmap.org:** right-click the spot, choose *Show address*, and copy the numbers at the top (e.g. `-37.79835, 144.95990`).
- Most phone map apps show coordinates when you drop a pin.

Latitude is the negative one (around `-37.8`). Longitude is around `144.96`. The checker warns you if you swap them.

## Add a place (shop, cafe, study spot…)

```json
{
  "name": "Seven Seeds Coffee",
  "category": "cafe",
  "lat": -37.80135,
  "lon": 144.95884,
  "note": "Coffee on Berkeley Street"
}
```

`category` must be one of:

| category | shows as |
|---|---|
| `convenience` | Convenience store / 7-Eleven |
| `supermarket` | Supermarket / groceries |
| `food` | Restaurant |
| `fastfood` | Fast food |
| `cafe` | Cafe / coffee |
| `pharmacy` | Pharmacy |
| `health` | Medical |
| `atm` | Bank / ATM |
| `post` | Post office |
| `library` | Library / study space |
| `books` | Bookshop |
| `gym` | Gym / pool |
| `bar` | Bar / pub |
| `police` | Police |
| `toilets` | Public toilets |
| `park` | Park, garden or playground |

`note` is optional. It shows under the name in the Nearby panel.

## Add a start point

```json
{
  "name": "South Lawn",
  "type": "building",
  "lat": -37.79835,
  "lon": 144.95990,
  "facing": 0,
  "note": "The big lawn in the middle of Parkville campus"
}
```

- `type` is `building`, `residence`, `tram` or `train`. It decides which tab the start point appears under.
- Pick a spot **on a footpath or lawn, not inside a building**, or the player will start stuck in a wall.
- `facing` is the compass direction the player looks when they arrive: 0 = north, 90 = east, 180 = south, 270 = west.

## Add a note to a building

When you walk up to a building, the card at the top left shows its name and details. Add a line to it:

```json
{ "match": "Baillieu Library", "note": "Main library for arts and humanities. Quiet study upstairs." }
```

`match` is the start of the building's name as the sim shows it. Walk up to it in the sim to check the exact name. The checker tells you if nothing matches.

## What gets merged automatically

A pull request that only adds or edits entries in `data/community.json` is merged on its own once both checks pass, as long as every name and note is:

- **plain text**: letters (accents are fine), numbers and everyday punctuation. Other alphabets, emoji and hidden characters go to the maintainer.
- **free of links, emails and HTML**, including short links like `bit.ly/...`.
- **about the place, not a person**: no names of who lives somewhere, phone numbers, addresses or social media handles. Words like these send the pull request to the maintainer to read first.

Small wording fixes to `README.md`, `CONTRIBUTING.md` or the pages in `docs/` (up to 40 changed lines, no new links or images) are merged automatically too.

Everything else still works. It just waits for a person to review it.

## Check your change

```bash
node tools/validate.mjs
python3 -m http.server 8000   # then open http://localhost:8000 and look
```

## Changing the generated data (advanced)

If a building footprint, height or name is wrong for everyone, the best fix is upstream: edit it on [openstreetmap.org](https://www.openstreetmap.org) (free account), and it flows into the next Overture release. Then regenerate with the steps in the README.

Campus bounds, the residence list and default start points are at the top of `tools/build_data.py`.
