import React from 'react';
import { createPortal } from 'react-dom';
import { LAYER_CATALOG } from '../lib/true-earth/catalog';
import { SAT_GROUPS } from '../lib/true-earth/feeds';
import { formatElev } from '../lib/true-earth/pick';
import { formatUtc, formatDetroit } from '../lib/time';

function Badge({ mode, unavailable }) {
  const label = unavailable ? 'Unavailable' : (mode || 'observed');
  return <span className={`te-badge te-badge--${unavailable ? 'unavailable' : mode}`}>{label}</span>;
}

function InspectBody({ inspect }) {
  if (!inspect) return null;
  if (inspect.kind === 'satellite') {
    return (
      <>
        <b>{inspect.name}</b>
        <Badge mode="live" />
        <dl>
          <div><dt>Group</dt><dd>{inspect.group}</dd></div>
          <div><dt>NORAD ID</dt><dd>{inspect.norad}</dd></div>
          <div><dt>Altitude</dt><dd>{Number.isFinite(inspect.altKm) ? `${inspect.altKm.toFixed(1)} km` : '—'}</dd></div>
          <div><dt>Velocity</dt><dd>{Number.isFinite(inspect.speedKmS) ? `${inspect.speedKmS.toFixed(2)} km/s` : '—'}</dd></div>
          <div><dt>Subpoint</dt><dd>{inspect.lat?.toFixed(2)}°, {inspect.lon?.toFixed(2)}°</dd></div>
        </dl>
        <small>{inspect.source}{inspect.fetchedAt ? ` · elements ${inspect.fetchedAt}` : ''}</small>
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
        <small>
          Live · NASA EONET
          {ev.link ? <> · <a href={ev.link} target="_blank" rel="noreferrer">EONET event</a></> : null}
          {ev.sourceUrl ? <> · <a href={ev.sourceUrl} target="_blank" rel="noreferrer">{ev.sourceId || 'Source'}</a></> : null}
        </small>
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
        <small>Live · NOAA SWPC OVATION · observation and forecast times from the grid file</small>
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
        <small>
          USGS past-day feed
          {inspect.quake.url ? <> · <a href={inspect.quake.url} target="_blank" rel="noreferrer">USGS event</a></> : null}
        </small>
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
        <small>{inspect.source}</small>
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
        <small>{inspect.source}</small>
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
        <small>{inspect.source}</small>
      </>
    );
  }
  if (inspect.kind === 'lake' && inspect.lake) {
    return (
      <>
        <b>{inspect.lake.name}</b>
        <Badge mode="observed" />
        <small>{inspect.source}</small>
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
        <small>{inspect.source}</small>
      </>
    );
  }
  if (inspect.kind === 'current' && inspect.current) {
    return (
      <>
        <b>{inspect.current.name}</b>
        <Badge mode="schematic" />
        <small>{inspect.source}</small>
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
        <small>{inspect.source}</small>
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
      <small>Observed · ETOPO 2022 · 0.5° point sample, not a survey-grade elevation.</small>
    </>
  );
}

export function hoverSummary(hit) {
  if (!hit) return null;
  if (hit.kind === 'satellite') {
    return { title: hit.name, lines: [`${hit.group} · NORAD ${hit.norad}`, Number.isFinite(hit.altKm) ? `${hit.altKm.toFixed(0)} km` : 'Altitude unavailable'] };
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
}) {
  const usgsDown = layers.earthquakes && status?.usgs?.status === 'unavailable';
  const satsDown = layers.satellites && status?.celestrak?.status === 'unavailable';
  const etopoDown = layers.relief && status?.etopo?.status === 'unavailable';
  const cloudsDown = layers.clouds && status?.clouds?.status === 'unavailable';
  const auroraDown = layers.aurora && status?.aurora?.status === 'unavailable';
  const eonetDown = layers.eonet && status?.eonet?.status === 'unavailable';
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
            <small>Phase 2 preview · drag to rotate · pinch or wheel to zoom</small>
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
                || (layer.id === 'eonet' && eonetDown);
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
                    <p className="te-meta te-meta--bad">Live clouds / radar unavailable. No cloud shell is drawn.</p>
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
                </li>
              );
            })}
          </ul>

          {layers.clouds ? (
            <label className="te-slider">
              <span>Cloud / weather opacity <em>{Math.round((Number(cloudOpacity) || 0) * 100)}%</em></span>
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
              <p className="te-meta">Starlink is capped so phones stay smooth. Positions come from CelesTrak GP elements propagated with satellite.js.</p>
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

      {inspect && typeof document !== 'undefined' ? createPortal(
        <aside className="te-inspect" aria-live="polite">
          <button type="button" className="te-inspect__close" onClick={onClearInspect} aria-label="Close inspector">×</button>
          <InspectBody inspect={inspect} />
        </aside>,
        document.body,
      ) : null}
    </div>
  );
}
