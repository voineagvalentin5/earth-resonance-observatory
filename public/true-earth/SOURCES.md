# True Earth Live — bundled Earth Atlas data

These files are copied from Hive Academy Earth Atlas (`voineagvalentin5/hive-academy`, commit `82aaa2182020140d63c80f083dc3134115aa5af4`, path `science/earth/data/`). They are served same-origin from this site. Runtime fetches of CelesTrak and USGS are separate live feeds and are labelled Live.

| File | What | Source | Licence |
| --- | --- | --- | --- |
| `ocean/etopo2022_30m.i16` + `.json` | Land height and seafloor depth, Int16 metres, 720×360, 0.5° point samples | NOAA NCEI ETOPO 2022 60″ ice-surface relief, doi:10.25921/fd45-gt74, baked 2026-12-10 | Public domain (U.S. Government) |
| `ocean/oscar_2008_2017_mean_1deg.i16` + `.json` | Mean surface currents 2008–2017, Int16 cm/s, 1° | ESR/NASA OSCAR via NOAA OceanWatch ERDDAP, baked 2026-12-10 | Free use and redistribution (OSCAR/ERDDAP terms) |
| `plates.json` | PB2002 plate boundaries | Bird (2003); GeoJSON by Hugo Ahlenius / Nordpil | ODC-BY 1.0 |
| `volcanoes.json` | Global volcano locations, snapshot 2026-12-09 | NOAA NCEI / WDS Global Volcano Location Database | Public domain |
| `water.json` | Rivers and lakes | Natural Earth 1:50m v5 | Public domain |
| `earthquakes.json` | Significant earthquakes 1990 → snapshot 2026-12-09 | USGS ANSS ComCat, significance ≥ 600 | Public domain |

The live earthquake layer prefers the USGS M2.5+ past-day GeoJSON feed. If that feed cannot be reached, the layer reports unavailable and does not invent events. The bundled snapshot is not shown as live.

Phase 2 live layers (browser-fetched, CORS `*`):

| Layer | Source | Notes |
| --- | --- | --- |
| Clouds / weather | NOAA STAR GOES-19 East and GOES-18 West GeoColor; RainViewer radar tiles from `https://api.rainviewer.com/public/weather-maps.json` | RainViewer satellite infrared is discontinued on the free API (`satellite.infrared` is empty as of the 22 Dec 2026 check). Credit RainViewer with a link. |
| Aurora oval | NOAA SWPC `ovation_aurora_latest.json` full grid | Observation and forecast timestamps come from the file. The globe draws the live probabilities as volumetric curtains; coverage and intensity still come from that grid. |
| Earth events | NASA EONET v3 `api/v3/events?status=open` | JSON body; default Content-Type may be `application/rss+xml`. Filter: wildfires, severe storms, volcanoes, dust/haze, sea/lake ice. |

Phase 3 live layers (browser-fetched, CORS `*`):

| Layer | Source | Notes |
| --- | --- | --- |
| Military / regional flights | `https://true-earth-feeds.voineagvalentin5.workers.dev/flights/military` and `/flights/area` | Worker caches 15 s; the globe refreshes no faster than 25 s. Payload source is `adsb.lol`. `alt_baro` may be feet or `"ground"`. |
| Rocket launches | `https://true-earth-feeds.voineagvalentin5.workers.dev/launches/upcoming` | Show the Worker `source` string. If it contains `lldev`, label **Launch Library 2 (dev mirror)**. Hide NET times more than 2 h in the past. |
| Esri World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | Keyless, CORS `*`. Credit Esri, Maxar, Earthstar Geographics, and the GIS User Community. |

ETOPO 0.5° point samples can miss narrow trenches and seamounts. The grid’s deepest value is 10,511 m; Challenger Deep is about 10,935 m.
