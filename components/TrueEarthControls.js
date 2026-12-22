import React from 'react';
import { createPortal } from 'react-dom';
import { LAYER_CATALOG } from '../lib/true-earth/catalog';
import { SAT_GROUPS } from '../lib/true-earth/feeds';
import { formatElev } from '../lib/true-earth/pick';
import { formatUtc, formatDetroit } from '../lib/time';
import { formatAltBaro, aircraftCallsign, launchSourceLabel, DEFAULT_REGIONAL } from '../lib/true-earth/phase3-feeds';
import { DEFAULT_OBSERVER } from '../lib/true-earth/passes';

function Badge({ mode, unavailable }) {
  const label = unavailable ? 'Unavailable' : (mode || 'observed');
  return <span className={`te-badge te-badge--${unavailable ? 'unavailable' : mode}`}>{label}</span>;
}

const ETOPO_URL = 'https://www.ncei.noaa.gov/products/etopo-global-relief-model';
const OVATION_PAGE = 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast';
const USGS_HOME = 'https://earthquake.usgs.gov/earthquakes/map/';
const EONET_HOME = 'https://eonet.gsfc.nasa.gov/';
const CELESTRAK_HOME = 'https://celestrak.org/NORAD/elements/';

function stampLabel(value) {
  if (!value) return null;
  const utc = formatUtc(value, { seconds: false });
  const detroit = formatDetroit(value, { seconds: false });
  if (utc === '—' || detroit === '—') return String(value);
  return `${utc} · ${detroit}`;
}

function inspectProvenance(inspect) {
  if (!inspect) return null;
  if (inspect.kind === 'earthquake' && inspect.quake) {
    return {
      status: 'Live feed · Connected',
      tone: 'live',
      source: 'USGS Earthquake Hazards',
      href: inspect.quake.url || USGS_HOME,
      fetchedAt: inspect.fetchedAt,
    };
  }
  if (inspect.kind === 'eonet' && inspect.event) {
    const ev = inspect.event;
    return {
      status: 'Live feed · Connected',
      tone: 'live',
      source: ev.sourceId || 'NASA EONET',
      href: ev.sourceUrl || ev.link || EONET_HOME,
      fetchedAt: inspect.fetchedAt,
    };
  }
  if (inspect.kind === 'satellite') {
    const norad = inspect.norad;
    return {
      status: 'Live feed · Connected',
      tone: 'live',
      source: 'CelesTrak GP',
      href: norad
        ? `https://celestrak.org/NORAD/elements/gp.php?CATNR=${encodeURIComponent(norad)}&FORMAT=JSON`
        : CELESTRAK_HOME,
      extraHref: norad ? `https://www.n2yo.com/satellite/?s=${encodeURIComponent(norad)}` : null,
      extraLabel: norad ? 'N2YO NORAD record' : null,
      fetchedAt: inspect.fetchedAt,
      epoch: inspect.epoch || null,
    };
  }
  if (inspect.kind === 'flight' && inspect.aircraft) {
    const hex = inspect.aircraft.hex ? String(inspect.aircraft.hex).toLowerCase() : '';
    return {
      status: 'Live via proxy',
      tone: 'live',
      source: 'adsb.lol (via True Earth proxy)',
      href: hex ? `https://globe.adsb.lol/?icao=${encodeURIComponent(hex)}` : 'https://globe.adsb.lol/',
      fetchedAt: inspect.fetchedAt,
    };
  }
  if (inspect.kind === 'launch' && inspect.launch) {
    const label = inspect.sourceLabel || launchSourceLabel(inspect.source);
    return {
      status: 'Live via proxy',
      tone: 'live',
      source: label,
      href: inspect.launch.url || 'https://ll.thespacedevs.com/2.2.0/launch/upcoming/',
      fetchedAt: inspect.fetchedAt,
    };
  }
  if (inspect.kind === 'aurora') {
    return {
      status: 'Live feed · Connected',
      tone: 'live',
      source: 'NOAA SWPC OVATION',
      href: OVATION_PAGE,
      fetchedAt: inspect.aurora?.observationTime || inspect.fetchedAt,
    };
  }
  if (inspect.kind === 'volcano') {
    return {
      status: 'Observed dataset',
      tone: 'observed',
      source: 'NOAA NCEI Global Volcano Location Database',
      href: 'https://www.ngdc.noaa.gov/hazel/view/hazards/volcano/loc-search',
      fetchedAt: 'snapshot 2026-12-09',
    };
  }
  if (inspect.kind === 'plate') {
    return {
      status: 'Observed dataset',
      tone: 'observed',
      source: 'Bird (2003) PB2002 plate boundaries',
      href: 'https://github.com/fraxen/tectonicplates',
    };
  }
  if (inspect.kind === 'river' || inspect.kind === 'lake') {
    return {
      status: 'Observed dataset',
      tone: 'observed',
      source: 'Natural Earth 1:50m',
      href: 'https://www.naturalearthdata.com/',
    };
  }
  if (inspect.kind === 'oscar') {
    return {
      status: 'Observed dataset',
      tone: 'observed',
      source: 'NOAA OceanWatch OSCAR 2008–2017 mean',
      href: 'https://oceanwatch.pifsc.noaa.gov/',
    };
  }
  if (inspect.kind === 'current') {
    return {
      status: 'Schematic · not live',
      tone: 'schematic',
      source: 'Ocean Dynamics Atlas schematic paths',
      href: null,
    };
  }
  if (inspect.kind === 'wind') {
    return {
      status: 'Schematic · not live',
      tone: 'schematic',
      source: 'Three-cell teaching model',
      href: null,
    };
  }
  return {
    status: inspect.elevationM == null ? 'Observed dataset · unavailable' : 'Observed dataset',
    tone: inspect.elevationM == null ? 'unavailable' : 'observed',
    source: 'NOAA NCEI ETOPO 2022',
    href: ETOPO_URL,
    fetchedAt: 'baked 2026-12-10',
  };
}

function SourceConnection({ inspect }) {
  const info = inspectProvenance(inspect);
  if (!info) return null;
  const stamp = stampLabel(info.fetchedAt);
  return (
    <section className="te-source">
      <b>Source & Connection</b>
      <span className={`te-source__pill te-source__pill--${info.tone}`}>{info.status}</span>
      {info.epoch ? <p className="te-source__stamp">GP epoch {stampLabel(info.epoch) || info.epoch}</p> : null}
      {stamp ? <p className="te-source__stamp">{stamp}</p> : null}
      <p className="te-source__name">
        {info.href ? (
          <a href={info.href} target="_blank" rel="noopener noreferrer">{info.source}</a>
        ) : info.source}
      </p>
      {info.extraHref ? (
        <p className="te-source__name">
          <a href={info.extraHref} target="_blank" rel="noopener noreferrer">{info.extraLabel}</a>
        </p>
      ) : null}
    </section>
  );
}

function InspectBody({
  inspect,
  riding,
  onRideToggle,
  observer,
  pass,
  onUseMyLocation,
  locating,
}) {
  if (!inspect) return null;
  if (inspect.kind === 'satellite') {
    const fp = inspect.footprint;
    return (
      <>
        <b>{inspect.name}</b>
        <div className="te-inspect__badges">
          <Badge mode="live" />
          {inspect.regime ? <span className={`te-regime te-regime--${String(inspect.regime).toLowerCase()}`}>{inspect.regime}</span> : null}
        </div>
        <dl>
          <div><dt>Group</dt><dd>{inspect.group}</dd></div>
          <div><dt>NORAD ID</dt><dd>{inspect.norad}</dd></div>
          <div><dt>Altitude</dt><dd>{Number.isFinite(inspect.altKm) ? `${inspect.altKm.toFixed(1)} km` : '—'}</dd></div>
          <div><dt>Velocity</dt><dd>{Number.isFinite(inspect.speedKmS) ? `${inspect.speedKmS.toFixed(2)} km/s` : '—'}</dd></div>
          <div><dt>Inclination</dt><dd>{Number.isFinite(inspect.inclinationDeg) ? `${inspect.inclinationDeg.toFixed(2)}°` : '—'}</dd></div>
          <div><dt>Period</dt><dd>{Number.isFinite(inspect.periodMin) ? `${inspect.periodMin.toFixed(2)} min` : '—'}</dd></div>
          <div><dt>Apogee</dt><dd>{Number.isFinite(inspect.apogeeKm) ? `${inspect.apogeeKm.toFixed(1)} km` : '—'}</dd></div>
          <div><dt>Perigee</dt><dd>{Number.isFinite(inspect.perigeeKm) ? `${inspect.perigeeKm.toFixed(1)} km` : '—'}</dd></div>
          <div><dt>Eccentricity</dt><dd>{Number.isFinite(inspect.eccentricity) ? inspect.eccentricity.toFixed(6) : '—'}</dd></div>
          <div><dt>Illumination</dt><dd>{inspect.illumination && inspect.illumination !== 'unavailable' ? inspect.illumination : '—'}</dd></div>
          <div><dt>Subpoint</dt><dd>{inspect.lat?.toFixed(2)}°, {inspect.lon?.toFixed(2)}°</dd></div>
          {fp ? <div><dt>Nadir footprint</dt><dd>{fp.radiusKm.toFixed(0)} km horizon swath</dd></div> : null}
        </dl>
        <div className="te-inspect__actions">
          <button type="button" className="te-btn" onClick={onRideToggle}>
            {riding ? 'Exit Ride' : 'Orbital View (Ride)'}
          </button>
        </div>
        <section className="te-pass">
          <b>Next overhead pass</b>
          <p>
            Observer: {observer?.name || DEFAULT_OBSERVER.name}
            {' '}
            {Number(observer?.lat ?? DEFAULT_OBSERVER.lat).toFixed(2)}°, {Number(observer?.lon ?? DEFAULT_OBSERVER.lon).toFixed(2)}°
          </p>
          <button type="button" className="te-btn te-btn--ghost" onClick={onUseMyLocation} disabled={locating}>
            {locating ? 'Locating…' : 'Use my location'}
          </button>
          {pass?.found ? (
            <dl>
              <div><dt>Rise UTC</dt><dd>{formatUtc(pass.rise, { seconds: false })}</dd></div>
              <div><dt>Rise Detroit</dt><dd>{formatDetroit(pass.rise, { seconds: false })}</dd></div>
              <div><dt>Peak</dt><dd>{pass.peakElevationDeg.toFixed(1)}° · {formatUtc(pass.peak, { seconds: false })}</dd></div>
              <div><dt>Peak Detroit</dt><dd>{formatDetroit(pass.peak, { seconds: false })}</dd></div>
              <div><dt>Set UTC</dt><dd>{formatUtc(pass.set, { seconds: false })}</dd></div>
              <div><dt>Set Detroit</dt><dd>{formatDetroit(pass.set, { seconds: false })}</dd></div>
            </dl>
          ) : (
            <p>{pass?.message || 'Computing pass with satellite.js SGP4…'}</p>
          )}
          <small>SGP4 over the next 24 h · passes above 10° elevation. Geometric horizon swath uses live altitude.</small>
        </section>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'flight' && inspect.aircraft) {
    const ac = inspect.aircraft;
    return (
      <>
        <b>{aircraftCallsign(ac)}</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Type</dt><dd>{ac.t || ac.desc || '—'}</dd></div>
          <div><dt>Registration</dt><dd>{ac.r || '—'}</dd></div>
          <div><dt>Hex</dt><dd>{ac.hex || '—'}</dd></div>
          <div><dt>Altitude</dt><dd>{formatAltBaro(ac.alt_baro)}</dd></div>
          <div><dt>Speed</dt><dd>{ac.gs != null ? `${Number(ac.gs).toFixed(0)} kt` : '—'}</dd></div>
          <div><dt>Heading</dt><dd>{ac.track != null ? `${Number(ac.track).toFixed(0)}°` : '—'}</dd></div>
          <div><dt>Squawk</dt><dd>{ac.squawk || '—'}</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'launch' && inspect.launch) {
    const ln = inspect.launch;
    const net = ln.net ? new Date(ln.net) : null;
    return (
      <>
        <b>{ln.name}</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Rocket</dt><dd>{ln.rocket || '—'}</dd></div>
          <div><dt>Provider</dt><dd>{ln.provider || '—'}</dd></div>
          <div><dt>Pad</dt><dd>{ln.padName || '—'}</dd></div>
          <div><dt>Location</dt><dd>{ln.locationName || '—'}</dd></div>
          <div><dt>NET UTC</dt><dd>{net ? formatUtc(net, { seconds: false }) : '—'}</dd></div>
          <div><dt>NET Detroit</dt><dd>{net ? formatDetroit(net, { seconds: false }) : '—'}</dd></div>
          <div><dt>Status</dt><dd>{ln.status || '—'}</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'eonet' && inspect.event) {
    const ev = inspect.event;
    const t = ev.date ? new Date(ev.date) : null;
    return (
      <>
        <b>{ev.title}</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Category</dt><dd>{ev.category}</dd></div>
          <div><dt>Latest</dt><dd>{t ? formatUtc(t, { seconds: false }) : '—'}</dd></div>
          <div><dt>Detroit</dt><dd>{t ? formatDetroit(t, { seconds: false }) : '—'}</dd></div>
          <div><dt>Lat / lon</dt><dd>{ev.lat.toFixed(2)}°, {ev.lon.toFixed(2)}°</dd></div>
          {ev.magnitudeValue != null ? (
            <div><dt>Magnitude</dt><dd>{ev.magnitudeValue}{ev.magnitudeUnit ? ` ${ev.magnitudeUnit}` : ''}</dd></div>
          ) : null}
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'aurora' && inspect.aurora) {
    return (
      <>
        <b>OVATION aurora oval</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Probability</dt><dd>{inspect.aurora.probability.toFixed(1)}%</dd></div>
          <div><dt>Observation</dt><dd>{inspect.aurora.observationTime ? formatUtc(inspect.aurora.observationTime, { seconds: false }) : '—'}</dd></div>
          <div><dt>Forecast</dt><dd>{inspect.aurora.forecastTime ? formatUtc(inspect.aurora.forecastTime, { seconds: false }) : '—'}</dd></div>
          <div><dt>Lat / lon</dt><dd>{inspect.lat.toFixed(2)}°, {inspect.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'earthquake' && inspect.quake) {
    const t = inspect.quake.time ? new Date(inspect.quake.time) : null;
    return (
      <>
        <b>M{inspect.quake.mag.toFixed(1)} · {inspect.quake.place}</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Depth</dt><dd>{inspect.quake.depthKm.toFixed(1)} km</dd></div>
          <div><dt>UTC</dt><dd>{t ? formatUtc(t, { seconds: false }) : '—'}</dd></div>
          <div><dt>Detroit</dt><dd>{t ? formatDetroit(t, { seconds: false }) : '—'}</dd></div>
          <div><dt>Lat / lon</dt><dd>{inspect.quake.lat.toFixed(2)}°, {inspect.quake.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'volcano' && inspect.volcano) {
    const v = inspect.volcano;
    return (
      <>
        <b>{v.name || 'Volcano'}</b>
        <Badge mode="observed" />
        <dl>
          <div><dt>Type</dt><dd>{v.type || '—'}</dd></div>
          <div><dt>Region</dt><dd>{v.country || '—'}</dd></div>
          <div><dt>Elevation</dt><dd>{v.elevationM != null ? `${Number(v.elevationM).toLocaleString('en-US')} m` : '—'}</dd></div>
          <div><dt>Lat / lon</dt><dd>{v.lat.toFixed(2)}°, {v.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'plate' && inspect.plate) {
    return (
      <>
        <b>{inspect.plate.className}</b>
        <Badge mode="observed" />
        <dl>
          <div><dt>Plates</dt><dd>{inspect.plate.pair}</dd></div>
          <div><dt>Model speed</dt><dd>{inspect.plate.speed} mm/yr</dd></div>
          <div><dt>Lat / lon</dt><dd>{inspect.lat.toFixed(2)}°, {inspect.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'river' && inspect.river) {
    return (
      <>
        <b>{inspect.river.name}</b>
        <Badge mode="observed" />
        <dl>
          <div><dt>Feature</dt><dd>{inspect.river.kind || 'River'}</dd></div>
          <div><dt>Lat / lon</dt><dd>{inspect.lat.toFixed(2)}°, {inspect.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'lake' && inspect.lake) {
    return (
      <>
        <b>{inspect.lake.name}</b>
        <Badge mode="observed" />
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'oscar' && inspect.flow) {
    return (
      <>
        <b>OSCAR surface current</b>
        <Badge mode="observed" />
        <dl>
          <div><dt>Speed</dt><dd>{inspect.flow.speed.toFixed(2)} m/s</dd></div>
          <div><dt>Bearing</dt><dd>{inspect.flow.bearing.toFixed(0)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'current' && inspect.current) {
    return (
      <>
        <b>{inspect.current.name}</b>
        <Badge mode="schematic" />
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  if (inspect.kind === 'wind' && inspect.zone) {
    return (
      <>
        <b>{inspect.zone.name}</b>
        <Badge mode="schematic" />
        <dl>
          <div><dt>Cell</dt><dd>{inspect.zone.cell}</dd></div>
          <div><dt>Lat / lon</dt><dd>{inspect.lat.toFixed(2)}°, {inspect.lon.toFixed(2)}°</dd></div>
        </dl>
        <SourceConnection inspect={inspect} />
      </>
    );
  }
  return (
    <>
      <b>{inspect.elevationM != null && inspect.elevationM < 0 ? 'Ocean depth' : 'Land elevation'}</b>
      <Badge mode="observed" unavailable={inspect.elevationM == null} />
      <dl>
        <div><dt>Lat / lon</dt><dd>{inspect.lat?.toFixed(2)}°, {inspect.lon?.toFixed(2)}°</dd></div>
        <div><dt>ETOPO 2022</dt><dd>{formatElev(inspect.elevationM)}</dd></div>
        {inspect.aurora ? <div><dt>Aurora</dt><dd>{inspect.aurora.probability.toFixed(1)}%</dd></div> : null}
      </dl>
      <small>0.5° point sample, not a survey-grade elevation.</small>
      <SourceConnection inspect={inspect} />
    </>
  );
}

export function inspectTitle(inspect) {
  if (!inspect) return '';
  if (inspect.kind === 'satellite') return inspect.name || 'Satellite';
  if (inspect.kind === 'flight' && inspect.aircraft) return aircraftCallsign(inspect.aircraft);
  if (inspect.kind === 'launch' && inspect.launch) return inspect.launch.name || 'Launch';
  if (inspect.kind === 'eonet' && inspect.event) return inspect.event.title || 'EONET event';
  if (inspect.kind === 'earthquake' && inspect.quake) {
    return `M${inspect.quake.mag.toFixed(1)} · ${inspect.quake.place}`;
  }
  if (inspect.kind === 'aurora') return 'OVATION aurora oval';
  if (inspect.kind === 'volcano' && inspect.volcano) return inspect.volcano.name || 'Volcano';
  if (inspect.kind === 'plate' && inspect.plate) return inspect.plate.className || 'Plate';
  if (inspect.kind === 'river' && inspect.river) return inspect.river.name || 'River';
  if (inspect.kind === 'lake' && inspect.lake) return inspect.lake.name || 'Lake';
  if (inspect.kind === 'oscar') return 'OSCAR surface current';
  if (inspect.kind === 'current' && inspect.current) return inspect.current.name || 'Current';
  if (inspect.kind === 'wind' && inspect.zone) return inspect.zone.name || 'Wind';
  return inspect.elevationM != null && inspect.elevationM < 0 ? 'Ocean depth' : 'Land elevation';
}

export function hoverSummary(hit) {
  if (!hit) return null;
  if (hit.kind === 'satellite') {
    return { title: hit.name, lines: [`${hit.regime || hit.group} · NORAD ${hit.norad}`, Number.isFinite(hit.altKm) ? `${hit.altKm.toFixed(0)} km` : 'Altitude unavailable'] };
  }
  if (hit.kind === 'flight' && hit.aircraft) {
    const ac = hit.aircraft;
    return {
      title: aircraftCallsign(ac),
      lines: [
        `${ac.t || 'Type unavailable'} · ${formatAltBaro(ac.alt_baro)}`,
        ac.gs != null ? `${Number(ac.gs).toFixed(0)} kt · ${ac.track != null ? `${Number(ac.track).toFixed(0)}°` : 'heading —'}` : 'Speed unavailable',
        'Live · adsb.lol',
      ],
    };
  }
  if (hit.kind === 'launch' && hit.launch) {
    return {
      title: hit.launch.name,
      lines: [
        `${hit.launch.rocket || 'Rocket unavailable'} · ${hit.launch.status || 'Status unavailable'}`,
        hit.launch.net ? formatUtc(hit.launch.net, { seconds: false }) : 'NET unavailable',
        hit.sourceLabel || launchSourceLabel(hit.source),
      ],
    };
  }
  if (hit.kind === 'eonet' && hit.event) {
    const when = hit.event.date ? formatUtc(hit.event.date, { seconds: false }) : 'Date unavailable';
    return { title: hit.event.title, lines: [hit.event.category, when, 'Live · NASA EONET'] };
  }
  if (hit.kind === 'aurora' && hit.aurora) {
    return {
      title: 'OVATION aurora',
      lines: [`${hit.aurora.probability.toFixed(1)}% probability`, hit.aurora.observationTime ? formatUtc(hit.aurora.observationTime, { seconds: false }) : 'Observation time unavailable', 'Live · NOAA SWPC'],
    };
  }
  if (hit.kind === 'earthquake' && hit.quake) {
    return { title: `M${hit.quake.mag.toFixed(1)} · ${hit.quake.place}`, lines: [`Depth ${hit.quake.depthKm.toFixed(1)} km`, 'Live USGS'] };
  }
  if (hit.kind === 'volcano' && hit.volcano) {
    return { title: hit.volcano.name, lines: [hit.volcano.country || 'Region unavailable', 'Observed volcano'] };
  }
  if (hit.kind === 'plate' && hit.plate) return { title: hit.plate.className, lines: [hit.plate.pair, 'Observed · PB2002'] };
  if (hit.kind === 'river' && hit.river) return { title: hit.river.name, lines: ['River', 'Observed · Natural Earth'] };
  if (hit.kind === 'lake' && hit.lake) return { title: hit.lake.name, lines: ['Lake', 'Observed · Natural Earth'] };
  if (hit.kind === 'oscar' && hit.flow) return { title: 'OSCAR current', lines: [`${hit.flow.speed.toFixed(2)} m/s`, 'Observed · 2008–2017 mean'] };
  if (hit.kind === 'current' && hit.current) return { title: hit.current.name, lines: ['Schematic current'] };
  if (hit.kind === 'wind' && hit.zone) return { title: hit.zone.name, lines: [hit.zone.cell, 'Schematic'] };
  const lines = [`${hit.lat?.toFixed(2)}°, ${hit.lon?.toFixed(2)}°`, formatElev(hit.elevationM), 'Observed · ETOPO 2022'];
  if (hit.aurora) lines.splice(2, 0, `Aurora ${hit.aurora.probability.toFixed(1)}% · Live OVATION`);
  return {
    title: hit.elevationM != null && hit.elevationM < 0 ? 'Ocean depth' : 'Land elevation',
    lines,
  };
}

export default function TrueEarthControls({
  open,
  layers,
  onLayer,
  exaggeration,
  onExaggeration,
  bathymetry,
  onBathymetry,
  satGroups,
  onSatGroup,
  cloudOpacity,
  onCloudOpacity,
  status,
  inspect,
  onClearInspect,
  hover,
  regionalCenter,
  onScanCamera,
  riding,
  onRideToggle,
  observer,
  pass,
  onUseMyLocation,
  locating,
  inspectCollapsed,
  onCollapseInspect,
}) {
  const usgsDown = layers.earthquakes && status?.usgs?.status === 'unavailable';
  const satsDown = layers.satellites && status?.celestrak?.status === 'unavailable';
  const etopoDown = layers.relief && status?.etopo?.status === 'unavailable';
  const cloudsDown = layers.clouds && status?.clouds?.status === 'unavailable';
  const auroraDown = layers.aurora && status?.aurora?.status === 'unavailable';
  const eonetDown = layers.eonet && status?.eonet?.status === 'unavailable';
  const militaryDown = layers.military && status?.military?.status === 'unavailable';
  const regionalDown = layers.regional && status?.regional?.status === 'unavailable';
  const launchesDown = layers.launches && status?.launches?.status === 'unavailable';
  const esriDown = layers.esri && status?.esri?.status === 'unavailable';
  const tip = hoverSummary(hover);
  const clouds = status?.clouds;
  const aurora = status?.aurora;
  const eonet = status?.eonet;

  return (
    <div className={`te-shell ${open ? 'is-open' : ''}`}>
      {open ? (
        <div className="te-panel" id="true-earth-panel">
          <header className="te-head">
            <b>True Earth Live</b>
            <small>Drag to rotate · pinch or wheel to zoom</small>
          </header>

          <label className="te-slider">
            <span>Vertical exaggeration <em>{Number(exaggeration).toFixed(0)}×</em></span>
            <input
              type="range"
              min="0"
              max="40"
              step="1"
              value={exaggeration}
              onChange={(e) => onExaggeration(Number(e.target.value))}
              aria-valuemin={0}
              aria-valuemax={40}
              aria-valuenow={exaggeration}
              aria-label="Vertical exaggeration from smooth globe to exaggerated relief"
            />
            <small>0× is a smooth sphere. Relief uses NOAA ETOPO 2022 metres, scaled for visibility.</small>
          </label>

          <label className="te-check">
            <input type="checkbox" checked={bathymetry} onChange={(e) => onBathymetry(e.target.checked)} />
            <span>Ocean depth / bathymetry</span>
            <Badge mode="observed" unavailable={etopoDown} />
          </label>

          <ul className="te-layers">
            {LAYER_CATALOG.map((layer) => {
              const unavailable = (layer.id === 'earthquakes' && usgsDown)
                || (layer.id === 'satellites' && satsDown)
                || (layer.id === 'relief' && etopoDown)
                || (layer.id === 'clouds' && cloudsDown)
                || (layer.id === 'aurora' && auroraDown)
                || (layer.id === 'eonet' && eonetDown)
                || (layer.id === 'military' && militaryDown)
                || (layer.id === 'regional' && regionalDown)
                || (layer.id === 'launches' && launchesDown)
                || (layer.id === 'esri' && esriDown);
              return (
                <li key={layer.id}>
                  <label className="te-check">
                    <input
                      type="checkbox"
                      checked={!!layers[layer.id]}
                      onChange={(e) => onLayer(layer.id, e.target.checked)}
                    />
                    <span>{layer.title}</span>
                    <Badge mode={layer.badge} unavailable={unavailable} />
                  </label>
                  <p>{layer.summary}</p>
                  {layer.id === 'earthquakes' && status?.usgs?.status === 'live' ? (
                    <p className="te-meta">USGS · {status.usgs.count} events · fetched {status.usgs.fetchedAt}</p>
                  ) : null}
                  {layer.id === 'earthquakes' && usgsDown ? (
                    <p className="te-meta te-meta--bad">USGS feed unavailable. No earthquake markers are drawn.</p>
                  ) : null}
                  {layer.id === 'satellites' && status?.celestrak?.fetchedAt ? (
                    <p className="te-meta">CelesTrak · {status.satCount || 0} shown · {status.celestrak.fetchedAt}</p>
                  ) : null}
                  {layer.id === 'satellites' && satsDown ? (
                    <p className="te-meta te-meta--bad">CelesTrak unreachable. No satellite positions are invented.</p>
                  ) : null}
                  {layer.id === 'clouds' && clouds?.status && clouds.status !== 'unavailable' && clouds.status !== 'loading' ? (
                    <>
                      <p className="te-meta">
                        {clouds.radarTime ? `RainViewer radar ${formatUtc(clouds.radarTime, { seconds: false })} · ${formatDetroit(clouds.radarTime, { seconds: false })}` : 'RainViewer radar unavailable'}
                      </p>
                      <p className="te-meta">
                        {clouds.goesTime ? `GOES GeoColor ${formatUtc(clouds.goesTime, { seconds: false })} · ${formatDetroit(clouds.goesTime, { seconds: false })}` : 'GOES GeoColor unavailable'}
                      </p>
                      {!clouds.infraredAvailable ? (
                        <p className="te-meta">RainViewer satellite infrared frames are empty in the live JSON, so infrared tiles are not drawn.</p>
                      ) : null}
                      <p className="te-meta">
                        Weather data by <a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">RainViewer</a>
                        {' · '}
                        GOES imagery NOAA STAR
                      </p>
                    </>
                  ) : null}
                  {layer.id === 'clouds' && cloudsDown ? (
                    <p className="te-meta te-meta--bad">Live Cloud Cover unavailable. No cloud shell is drawn.</p>
                  ) : null}
                  {layer.id === 'aurora' && aurora?.status === 'live' ? (
                    <p className="te-meta">
                      OVATION peak {Number(aurora.maxIntensity).toFixed(0)}
                      {aurora.observationTime ? ` · obs ${formatUtc(aurora.observationTime, { seconds: false })}` : ''}
                      {aurora.forecastTime ? ` · forecast ${formatUtc(aurora.forecastTime, { seconds: false })}` : ''}
                    </p>
                  ) : null}
                  {layer.id === 'aurora' && auroraDown ? (
                    <p className="te-meta te-meta--bad">OVATION grid unavailable. No aurora oval is drawn.</p>
                  ) : null}
                  {layer.id === 'eonet' && eonet?.status === 'live' ? (
                    <p className="te-meta">NASA EONET · {eonet.count} open events · fetched {eonet.fetchedAt}</p>
                  ) : null}
                  {layer.id === 'eonet' && eonetDown ? (
                    <p className="te-meta te-meta--bad">NASA EONET unavailable. No event markers are drawn.</p>
                  ) : null}
                  {layer.id === 'military' && status?.military?.status === 'live' ? (
                    <p className="te-meta">adsb.lol · {status.military.shown} shown / {status.military.count} reported · fetched {status.military.fetchedAt}</p>
                  ) : null}
                  {layer.id === 'military' && militaryDown ? (
                    <p className="te-meta te-meta--bad">Military flights unavailable. No aircraft are drawn.</p>
                  ) : null}
                  {layer.id === 'regional' && status?.regional?.status === 'live' ? (
                    <p className="te-meta">
                      adsb.lol · {status.regional.shown} shown / {status.regional.count} reported
                      {status.regional.center ? ` · ${Number(status.regional.center.lat).toFixed(2)}°, ${Number(status.regional.center.lon).toFixed(2)}°` : ''}
                      {' · '}fetched {status.regional.fetchedAt}
                    </p>
                  ) : null}
                  {layer.id === 'regional' && regionalDown ? (
                    <p className="te-meta te-meta--bad">Regional flights unavailable. No aircraft are drawn.</p>
                  ) : null}
                  {layer.id === 'launches' && status?.launches?.status === 'live' ? (
                    <p className="te-meta">
                      {status.launches.sourceLabel || launchSourceLabel(status.launches.source)}
                      {' · '}{status.launches.count} upcoming · fetched {status.launches.fetchedAt}
                    </p>
                  ) : null}
                  {layer.id === 'launches' && launchesDown ? (
                    <p className="te-meta te-meta--bad">Launch Library feed unavailable. No pads are drawn.</p>
                  ) : null}
                  {layer.id === 'esri' && status?.esri?.status && status.esri.status !== 'unavailable' && status.esri.status !== 'off' && status.esri.status !== 'loading' ? (
                    <p className="te-meta">Esri World Imagery · LOD z{status.esri.z} · {status.esri.loaded}/{status.esri.total} tiles</p>
                  ) : null}
                  {layer.id === 'esri' && esriDown ? (
                    <p className="te-meta te-meta--bad">Esri imagery unavailable. NASA Blue Marble remains.</p>
                  ) : null}
                  {layer.id === 'realSun' && status?.sun ? (
                    <p className="te-meta">Solar subpoint {status.sun.lat.toFixed(2)}°, {status.sun.lon.toFixed(2)}° · computed from current UTC</p>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {layers.clouds ? (
            <label className="te-slider">
              <span>Cloud Cover opacity <em>{Math.round((Number(cloudOpacity) || 0) * 100)}%</em></span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.02"
                value={cloudOpacity}
                onChange={(e) => onCloudOpacity(Number(e.target.value))}
                aria-label="Live cloud and weather opacity"
              />
            </label>
          ) : null}

          {layers.clouds && clouds?.goes?.length ? (
            <div className="te-goes">
              <b>GOES GeoColor quick view</b>
              <div className="te-goes__row">
                {clouds.goes.map((sat) => (
                  <figure key={sat.id}>
                    {sat.ok ? (
                      <img src={sat.preview} alt={`${sat.title} latest`} width="120" height="120" />
                    ) : (
                      <span className="te-goes__off">Unavailable</span>
                    )}
                    <figcaption>{sat.title}{sat.observedAt ? ` · ${formatUtc(sat.observedAt, { seconds: false })}` : ''}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ) : null}

          {layers.regional ? (
            <div className="te-scan">
              <p className="te-meta">
                Regional scan centre {Number(regionalCenter?.lat ?? DEFAULT_REGIONAL.lat).toFixed(2)}°, {Number(regionalCenter?.lon ?? DEFAULT_REGIONAL.lon).toFixed(2)}° · 250 nm
              </p>
              <button type="button" className="te-btn" onClick={onScanCamera}>Scan camera center</button>
            </div>
          ) : null}

          {layers.satellites ? (
            <fieldset className="te-sats">
              <legend>Satellite groups</legend>
              {SAT_GROUPS.map((g) => (
                <label key={g.id} className="te-check">
                  <input
                    type="checkbox"
                    checked={!!satGroups[g.id]}
                    onChange={(e) => onSatGroup(g.id, e.target.checked)}
                  />
                  <span>{g.title}</span>
                  <Badge mode="live" unavailable={satsDown} />
                </label>
              ))}
              <p className="te-meta">Starlink, GNSS, and GEO are capped so phones stay smooth. Positions come from CelesTrak GP elements propagated with satellite.js. Orbital Data View turns on the MEO and GEO groups.</p>
            </fieldset>
          ) : null}
        </div>
      ) : null}

      {tip && !inspect && typeof document !== 'undefined' ? createPortal(
        <div
          className="te-tooltip"
          style={{
            left: Math.max(8, Math.min((hover.clientX || 0) + 14, window.innerWidth - 248)),
            top: Math.max(8, Math.min((hover.clientY || 0) + 14, window.innerHeight - 96)),
          }}
          role="tooltip"
        >
          <b>{tip.title}</b>
          {tip.lines.map((line) => <span key={line}>{line}</span>)}
        </div>,
        document.body,
      ) : null}

      {inspect && !inspectCollapsed && typeof document !== 'undefined' ? createPortal(
        <aside className="te-inspect" aria-live="polite">
          <div className="te-inspect__chrome">
            <button
              type="button"
              className="te-inspect__min"
              onClick={onCollapseInspect}
              aria-label="Minimize inspector"
            >
              −
            </button>
            <button
              type="button"
              className="te-inspect__close"
              onClick={riding ? onCollapseInspect : onClearInspect}
              aria-label={riding ? 'Minimize inspector' : 'Close inspector'}
            >
              ×
            </button>
          </div>
          <InspectBody
            inspect={inspect}
            riding={riding}
            onRideToggle={onRideToggle}
            observer={observer}
            pass={pass}
            onUseMyLocation={onUseMyLocation}
            locating={locating}
          />
        </aside>,
        document.body,
      ) : null}
    </div>
  );
}
