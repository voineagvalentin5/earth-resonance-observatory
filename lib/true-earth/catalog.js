/** Layer catalogue for True Earth Live Phase 1. Badges follow Earth Atlas modes, plus Live for current feeds. */

export const DATA_BADGES = {
  live: { id: 'live', label: 'Live' },
  observed: { id: 'observed', label: 'Observed' },
  analytical: { id: 'analytical', label: 'Analytical' },
  numerical: { id: 'numerical', label: 'Numerical' },
  schematic: { id: 'schematic', label: 'Schematic' },
};

export const LAYER_CATALOG = [
  {
    id: 'imagery',
    title: 'Day / night imagery',
    badge: 'observed',
    defaultOn: true,
    summary: 'NASA Blue Marble day map and night lights. The terminator is computed from the current sun position, not a live photograph.',
  },
  {
    id: 'atmosphere',
    title: 'Atmosphere glow',
    badge: 'analytical',
    defaultOn: true,
    summary: 'Limb glow from a simple scattering look. Not measured air quality or clouds.',
  },
  {
    id: 'relief',
    title: '3D topography & bathymetry',
    badge: 'observed',
    defaultOn: true,
    summary: 'NOAA ETOPO 2022 heights and depths, 0.5° point samples, displaced on the mesh.',
  },
  {
    id: 'plates',
    title: 'Plate boundaries',
    badge: 'observed',
    defaultOn: false,
    summary: 'Bird (2003) PB2002 boundaries, coloured by type.',
  },
  {
    id: 'earthquakes',
    title: 'Earthquakes',
    badge: 'live',
    defaultOn: true,
    summary: 'USGS M2.5+ earthquakes from the past day. If the feed fails, the layer stays empty and says unavailable.',
  },
  {
    id: 'volcanoes',
    title: 'Volcanoes',
    badge: 'observed',
    defaultOn: false,
    summary: 'NOAA NCEI volcano locations, snapshot 2026-12-09.',
  },
  {
    id: 'water',
    title: 'Rivers & lakes',
    badge: 'observed',
    defaultOn: false,
    summary: 'Natural Earth 1:50m rivers and lakes.',
  },
  {
    id: 'winds',
    title: 'Global winds',
    badge: 'schematic',
    defaultOn: false,
    summary: 'Three-cell teaching sketch. Not today’s weather.',
  },
  {
    id: 'currents',
    title: 'Ocean currents (schematic)',
    badge: 'schematic',
    defaultOn: false,
    summary: 'Hand-drawn major surface currents from the Ocean Dynamics Atlas.',
  },
  {
    id: 'oscar',
    title: 'Observed currents (OSCAR)',
    badge: 'observed',
    defaultOn: false,
    summary: '2008–2017 mean OSCAR surface currents, 1° grid. A climatology, not live flow.',
  },
  {
    id: 'satellites',
    title: 'Satellites',
    badge: 'live',
    defaultOn: true,
    summary: 'CelesTrak GP elements propagated in the browser with satellite.js.',
  },
];

export const DEFAULT_LAYERS = Object.fromEntries(LAYER_CATALOG.map((l) => [l.id, l.defaultOn]));
