# Earth Resonance Observatory

A Next.js dashboard for public NOAA space-weather data and the public SOS-70 (Tomsk) Schumann spectrogram, published at https://ero.codex-hive.com as a static GitHub Pages site. Anything that is not a live measurement is labelled as such on screen.

## What is live

Polled every 60 seconds. On the public static site the browser fetches public NOAA SWPC JSON directly (no API key; NOAA sends `Access-Control-Allow-Origin: *`); the larger files (propagated solar wind, X-ray flux, protons, OVATION) are re-downloaded every 5 minutes. When run as a Next.js server, `/api/live` does the same work server-side with a 30 s cache. Values on screen use the timestamps that arrive with the data, shown in UTC and America/Detroit.

| Quantity | Source (verified 20 Nov 2026) |
| --- | --- |
| Official 3-hour planetary Kp | `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` |
| Estimated 1-minute Kp | `https://services.swpc.noaa.gov/json/planetary_k_index_1m.json` |
| Solar wind speed, density, temperature, IMF B / Bz | `https://services.swpc.noaa.gov/products/geospace/propagated-solar-wind.json` (about 7 days) |
| Solar wind speed / IMF summaries (cross-check) | `https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json` and `solar-wind-mag-field.json` |
| GOES X-ray flux (0.1–0.8 nm, flare channel) | `https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json` |
| GOES integral protons ≥10 MeV | `https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json` |
| GOES integral electrons ≥2 MeV | `https://services.swpc.noaa.gov/json/goes/primary/integral-electrons-1-day.json` |
| GOES X-ray flares, 7 day + latest | `https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json` and `xray-flares-latest.json` |
| OVATION aurora forecast (peak grid value and full oval grid on the globe) | `https://services.swpc.noaa.gov/json/ovation_aurora_latest.json` |
| RainViewer live radar tiles (CORS `*`) | `https://api.rainviewer.com/public/weather-maps.json` |
| NOAA GOES-19 East / GOES-18 West GeoColor | `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/` and `GOES18` |
| NASA EONET open events | `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=100` |

The older paths ` /products/solar-wind/plasma-1-day.json` and `mag-1-day.json` now return HTTP 404, so they are not used. Minute-resolution RTSW files under `/json/rtsw/` exist but are 1.6–2.8 MB each; the dashboard uses the propagated solar-wind product instead so the proxy stays small.

The Tomsk JPEG has no CORS header (and is served as `text/html`), so the browser cannot read its pixels directly. On the static site, the GitHub Actions workflow `.github/workflows/pages.yml` fetches it on a schedule (about every 30 minutes), publishes it same-origin as `/data/shm.jpg`, and writes `/data/shm-meta.json` with the fetch time. The panel shows that fetch time. If the fetch fails, the panel says "Tomsk feed unavailable" and shows the labelled reference model instead.

Classifications shown on the status card:

- **G-scale** from NOAA’s planetary Kp (nowcast when available).
- **S-scale** from GOES ≥10 MeV proton flux, official NOAA thresholds.
- **X-ray class** from the 0.1–0.8 nm flux.
- Solar-wind speed and IMF Bz wording are *descriptive* bands only and are labeled as such. They are not official NOAA named scales.

## What is not live

- **Schumann resonance.** There is no public numeric API. The dashboard shows textbook harmonic frequencies — 7.83, 14.3, 20.8, 27.3, and 33.8 Hz — marked “Reference values, not live,” with no invented dB or power. The latest public spectrogram from the Space Observing System (SOS-70) at Tomsk State University is shown from `https://sos70.ru/provider.php?file=shm.jpg` (a scheduled snapshot on the static site; `/api/schumann-spectrogram` when run as a server). Credit that source. The older `https://sosrff.tsu.ru/new/shm.jpg` file stopped updating on 1 September 2025 and is not used.
- **Global lightning rate.** WWLLN and Blitzortung do not offer a free public numeric API. The lightning panel reads “No live feed.”
- **Events.** The status panel is computed from the live NOAA values above. The event table and timeline show real GOES X-ray flares from the last seven days. There are no Schumann "spike events" or confidence scores.

## Visual layer

- **Frequency Landscape (2D + 3D).** The SOS-70 JPEG (same-origin snapshot or server proxy) is sampled in the browser (`lib/spectrogram.js`): each pixel is matched to the nearest colour on the image's own colour bar, then median-binned into an 80 × 160 frequency × time grid (0–40 Hz, the image's full time span). Both the flat heatmap (`components/Spectrogram2D.js`) and the 3D surface (`components/Spectrogram3D.js`, three.js) show that **relative intensity, not calibrated dB**, and the panels say so. The 2D view has time on the x axis, frequency in Hz on the y axis, dashed textbook Schumann bands, and a colour legend; hover shows frequency and an approximate place in the ~3-day window, never a clock time. On a wide desktop the 2D panel sits beside the 3D landscape; on narrower screens it stacks above. If the image fails or the colour match is poor, both panels switch to a clearly labelled "Reference model, not live" built only from the textbook harmonics. A "Source image" toggle on the 2D panel shows the original spectrogram. Plot-area and colour-bar positions were measured on the 1540 × 460 image of 20 Nov 2026; if SOS-70 changes the layout, re-measure them.
- **Globe / True Earth Live.** `components/Globe.js` keeps the NASA Blue Marble and night-lights base (`public/textures/`, see `SOURCES.md`) and the computed sun terminator (`lib/sun.js`). The mesh is displaced with NOAA ETOPO 2022 0.5° heights and depths (`public/true-earth/ocean/`), with a vertical-exaggeration control and a bathymetry toggle. Toggleable Earth Atlas layers (plates, volcanoes, rivers/lakes, schematic winds and currents, OSCAR mean currents) are bundled under `public/true-earth/`. Earthquakes use the live USGS M2.5+ past-day feed; satellites use CelesTrak GP JSON propagated in the browser with `satellite.js`. Phase 2 adds a live Cloud Cover shell (NOAA GOES-19 East and GOES-18 West GeoColor plus RainViewer radar tiles). GOES coverage feathers out near each satellite limb so the overlay does not end on a hard seam, and the shell can be switched off independently of the real-sun twilight terminator, the NOAA SWPC OVATION aurora oval from the full forecast grid (wispy volumetric curtains driven by the live probability map), and NASA EONET open events. Phase 3 adds live military and regional flights plus upcoming launches from the True Earth feeds Worker (`adsb.lol` and Launch Library 2), satellite Orbital View ride-along with geometric horizon swath and a 24 h overhead-pass predictor, a toggleable real-sun night-lights mode with directional sunlight and a crisp terminator, and optional Esri World Imagery LOD. RainViewer’s public JSON currently lists no satellite infrared frames, so infrared tiles are not drawn and the layer says so. If a live feed fails, the layer reports unavailable and draws nothing invented. Day/night imagery is still not a live photograph of the whole Earth. Orbital View (Ride) collapses the satellite inspector so the 3D ride-along stays visible; a slim pill shows the satellite name, live altitude, Details, and Exit Ride. Minimize (−) collapses a pinned inspector to a chip without dropping the selection. **Orbital Data View** is off on first load. The toolbar toggle pulls the camera out to LEO, MEO (CelesTrak `gps-ops`), and GEO shells drawn from live SGP4 positions, with truthful kilometre labels. Clicking a satellite shows altitude, velocity, inclination, period, apogee, perigee, eccentricity, sunlit or Earth-eclipse state, a regime badge, the GP epoch, and a nadir footprint cone. Earth's umbra cone follows the computed sun vector. The optional magnetosphere / Van Allen overlay is NOAA-driven reference geometry from live Kp, solar wind, and IMF Bz; missing values stay labelled unavailable.
- **Readings history.** A scrollable, zoomable histogram below the main grid (wheel or pinch to zoom, drag to pan, hover for the exact value in UTC and America/Detroit). Metrics you can toggle: official 3-hour Kp, solar wind speed, density, Bz, GOES X-ray, protons ≥10 MeV, and electrons ≥2 MeV. At first load the chart uses the longest public NOAA SWPC windows (about 7 days for Kp, solar wind, and the GOES 7-day flux files; about 6 hours for 1-minute estimated Kp, drawn as a white line on the Kp lane). A scheduled GitHub Action (the same Pages workflow as the Tomsk snapshot) merges those windows into `public/data/history/*.json`, deduplicated by timestamp and capped at 90 days. Points older than 8 days may be thinned to at most one *real* sample per 15 minutes; empty bins stay empty — nothing is interpolated or back-filled. The caption states how far back the history actually goes. GitHub disables scheduled workflows after 60 days of repository inactivity; a gap from that is left as a gap.
- Live values pulse briefly when a new poll changes them; non-live items stay grey and labelled.
- **Emblem.** A modest wordmark sits in the header at 66px on a desktop and 50px on phones (`public/brand/ero-wordmark.webp`), with the NOAA subtitle beside it when there is room. The hex emblem is the favicon and apple-touch icon; the lockup is `public/og-image.jpg`.

## Fractal Time

The Fractal Time toggle is a **display transform only**. In that mode, sparkline x-positions are remapped with `u = t^(1/e)`, where `t` is seconds from the start of the selected window. The dashboard does not claim that this reveals hidden structure or any scientific finding.

## Run locally

```bash
npm install
npm run build
npx next start -p 3000
```

## Static build (GitHub Pages)

```bash
rm -rf pages/api          # API routes are not part of a static export
STATIC_EXPORT=1 npm run build   # writes ./out
```

The Pages workflow does this on every push to `main`, on demand, and every 30 minutes (to refresh the Tomsk snapshot). The custom domain is set by `public/CNAME`.

## Project layout

- `lib/true-earth/` — ETOPO grids, CelesTrak/USGS/RainViewer/GOES/OVATION/EONET/Worker flight and launch fetch, SGP4 helpers, orbital telemetry, pass prediction, cloud/aurora/Esri compositing
- `public/true-earth/` — bundled Earth Atlas snapshots (see `SOURCES.md` there)
- `lib/swpc.js` — NOAA fetch, parse, downsample, and classification
- `lib/classify.js` — G-scale, S-scale, X-ray class, descriptive wind/Bz labels
- `lib/time.js` — UTC / America/Detroit stamps and the fractal display transform
- `pages/api/live.js` — cached live payload when run as a server (30 s cache)
- `pages/api/schumann-spectrogram.js` — Tomsk JPEG proxy when run as a server
- `.github/workflows/pages.yml` — static build, Tomsk snapshot, NOAA history archive, and Pages deploy
- `scripts/append-history.mjs` — merge latest NOAA windows into `public/data/history/`
- `lib/history.js` — history fetch, merge, and cap (real samples only)
- `stores/useStore.js` — Zustand store; no synthetic series
