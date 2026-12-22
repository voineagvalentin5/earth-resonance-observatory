import React from 'react';
import { LAYER_CATALOG } from '../lib/true-earth/catalog';
import { SAT_GROUPS } from '../lib/true-earth/feeds';

function Badge({ mode, unavailable }) {
  const label = unavailable ? 'Unavailable' : (mode || 'observed');
  return <span className={`te-badge te-badge--${unavailable ? 'unavailable' : mode}`}>{label}</span>;
}

export default function TrueEarthControls({
  open,
  onToggleOpen,
  layers,
  onLayer,
  exaggeration,
  onExaggeration,
  bathymetry,
  onBathymetry,
  satGroups,
  onSatGroup,
  status,
  inspect,
  onClearInspect,
}) {
  const usgsDown = layers.earthquakes && status?.usgs?.status === 'unavailable';
  const satsDown = layers.satellites && status?.celestrak?.status === 'unavailable';
  const etopoDown = layers.relief && status?.etopo?.status === 'unavailable';

  return (
    <div className={`te-shell ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="te-toggle"
        aria-expanded={open}
        aria-controls="true-earth-panel"
        onClick={onToggleOpen}
      >
        {open ? 'Hide layers' : 'True Earth layers'}
      </button>
      {open ? (
        <div className="te-panel" id="true-earth-panel">
          <header className="te-head">
            <b>True Earth Live</b>
            <small>Phase 1 preview · drag to rotate · pinch or wheel to zoom</small>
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
                || (layer.id === 'relief' && etopoDown);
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
                </li>
              );
            })}
          </ul>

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

      {inspect ? (
        <aside className="te-inspect" aria-live="polite">
          <button type="button" className="te-inspect__close" onClick={onClearInspect} aria-label="Close inspector">×</button>
          {inspect.kind === 'satellite' ? (
            <>
              <b>{inspect.name}</b>
              <Badge mode="live" />
              <dl>
                <div><dt>NORAD ID</dt><dd>{inspect.norad}</dd></div>
                <div><dt>Altitude</dt><dd>{Number.isFinite(inspect.altKm) ? `${inspect.altKm.toFixed(1)} km` : '—'}</dd></div>
                <div><dt>Velocity</dt><dd>{Number.isFinite(inspect.speedKmS) ? `${inspect.speedKmS.toFixed(2)} km/s` : '—'}</dd></div>
                <div><dt>Subpoint</dt><dd>{inspect.lat?.toFixed(2)}°, {inspect.lon?.toFixed(2)}°</dd></div>
              </dl>
              <small>{inspect.source}{inspect.fetchedAt ? ` · elements ${inspect.fetchedAt}` : ''}</small>
            </>
          ) : inspect.kind === 'earthquake' && inspect.quake ? (
            <>
              <b>M{inspect.quake.mag.toFixed(1)} · {inspect.quake.place}</b>
              <Badge mode="live" />
              <dl>
                <div><dt>Depth</dt><dd>{inspect.quake.depthKm.toFixed(1)} km</dd></div>
                <div><dt>Time</dt><dd>{inspect.quake.time ? new Date(inspect.quake.time).toISOString() : '—'}</dd></div>
              </dl>
              <small>USGS past-day feed</small>
            </>
          ) : (
            <>
              <b>Surface sample</b>
              <Badge mode="observed" unavailable={inspect.elevationM == null} />
              <dl>
                <div><dt>Lat / lon</dt><dd>{inspect.lat?.toFixed(2)}°, {inspect.lon?.toFixed(2)}°</dd></div>
                <div><dt>ETOPO 2022</dt><dd>{inspect.elevationM == null ? 'Unavailable' : `${Math.round(inspect.elevationM).toLocaleString()} m`}</dd></div>
              </dl>
              <small>0.5° point sample, not a survey-grade elevation.</small>
            </>
          )}
        </aside>
      ) : null}
    </div>
  );
}
