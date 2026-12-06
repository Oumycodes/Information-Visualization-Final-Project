# Where Meteorites Fall vs. Where We Find Them

Information Visualization final project · Oumaima Bouanani Idrissi (ob2193) & Laila Zhangirkhanova (lz3111)

An interactive D3 dashboard asking whether meteorites are found where they fall, or where people search.
In NASA's *Meteorite Landings* catalogue, 69% of meteorites with known coordinates are recorded in Antarctica,
yet none of the 1,096 witnessed falls happened there.

## Views

**Opening replay (`js/globe.js`).** A rotating 3D globe replays every dated record from 1800 to 2013. Each record streaks in and lands in the year it was recorded: witnessed falls in orange, finds as an additive blue glow, so dense collection sites burn white. Captions mark the key moments (Adelie Land 1912, Yamato 1969, ANSMET from 1976, Sahara in the 1990s, Oman in the 2000s), and the camera tilts south as Antarctic collecting begins. Controls: play/pause, speed, year scrubber, and drag to rotate.


| View | Task | Encoding | Interaction |
|---|---|---|---|
| A. World map (geomap) | Where are falls vs. finds? | Filled dot = fell, ring = found, size = log mass; optional hexbin density | Box-select a region, hover for details, toggle Dots / Density |
| B. Timeline | When did records surge? | Bars per year in two aligned strips (finds above, falls below), each on its own linear scale | Brush years |
| C. Treemap | Which types appear? | Type → Group → Class; area = count; shade = share of witnessed falls | Click a class or group header |
| D. Mass histogram | Which sizes appear? | Log-mass bins, % of falls vs. % of finds, medians marked | Brush a mass range |

All four views are linked through one shared `state` object in `js/main.js`. Each view applies every filter
except its own, so the brushed view keeps its full context and greys out what falls outside the selection.
The Fell / Found / Both toggle, the guided presets, the filter chips and the summary numbers drive the same state.

## Files

```
prepare_data.py        raw/Meteorite_Landings.csv -> data/meteorites.csv, data/class_tree.json
index.html, style.css  page layout and theme (light and dark)
js/globe.js            opening globe replay
js/background.js       starfield and meteor background
js/main.js             loads data, shared state, filtering, KPIs, presets
js/map.js  js/timeline.js  js/treemap.js  js/mass.js   one file per view
lib/                   d3 v7, d3-hexbin, topojson-client (vendored, no CDN needed)
data/countries-110m.json  world-atlas basemap
```

## Run locally

```bash
python3 prepare_data.py          # only needed if you change the cleaning
python3 -m http.server 8000      # then open http://localhost:8000
```

Opening `index.html` directly from disk won't load the CSV, so it has to be served.

## Deploy to GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Data preparation

Source: NASA *Meteorite Landings* (data.nasa.gov, from the Meteoritical Society), 45,716 rows.

- Keep `nametype == Valid`, then drop missing and (0, 0) coordinates, leaving **32,116** meteorites.
- Treat years after 2013 or before 800 as unknown.
- Group the 466 `recclass` values into Type (Chondrite, Achondrite, Iron, Stony-iron, Unclassified, Other) → Group → Class.
- Define "Antarctica" as latitude south of 60°S.

The checks printed by `prepare_data.py` reproduce the proposal's numbers: 69% Antarctic, 1,096 falls, median
find 27 g vs. median fall 2.9 kg, and 384 records in the 1960s vs. 9,062 in the 1990s. One correction to the
proposal: the catalogue has **0** witnessed falls south of 60°S, not 1.

## Limitations

Counts reflect search effort, not true fall rates. The catalogue ends in 2013, and for finds the year is when
the meteorite was found, not when it fell.
