import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import HudPanel from './HudPanel';
import LiveValue, { LiveDot } from './LiveValue';
import TrueEarthControls, { inspectTitle } from './TrueEarthControls';
import { useStore } from '../stores/useStore';
import { useLayout } from '../stores/useLayout';
import { fmt, signed, fmtTemp } from '../lib/format';
import { DEFAULT_LAYERS } from '../lib/true-earth/catalog';
import { SAT_GROUPS, ORBITAL_DATA_GROUPS } from '../lib/true-earth/feeds';
import { DEFAULT_REGIONAL } from '../lib/true-earth/phase3-feeds';
import { DEFAULT_OBSERVER, nextOverheadPass } from '../lib/true-earth/passes';

const Globe = dynamic(() => import('./Globe'), { ssr: false });

export default function EarthResonanceView() {
  const { payload } = useStore();
  const { hudMode, minimized, toggleMinimized, toggleHudMode } = useLayout();
  const refs = payload?.schumann?.referenceHz || [7.83, 14.3, 20.8, 27.3, 33.8];
  const labels = payload?.schumann?.referenceLabels || ['Fund.', '2nd', '3rd', '4th', '5th'];
  const wind = payload?.latest?.solarWind || {};
  const kp = payload?.latest?.kpEstimated?.value ?? payload?.latest?.kpOfficial?.value;
  const aurora = payload?.latest?.aurora;
  const [ready, setReady] = useState(false);
  const live = !!payload;
  const [panelOpen, setPanelOpen] = useState(false);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [exaggeration, setExaggeration] = useState(24);
  const [bathymetry, setBathymetry] = useState(true);
  const [satGroups, setSatGroups] = useState(() => Object.fromEntries(SAT_GROUPS.map((g) => [g.id, g.defaultOn])));
  const [cloudOpacity, setCloudOpacity] = useState(0.52);
  const [regionalCenter, setRegionalCenter] = useState(DEFAULT_REGIONAL);
  const [status, setStatus] = useState(null);
  const [inspect, setInspect] = useState(null);
  const [hover, setHover] = useState(null);
  const [rideNorad, setRideNorad] = useState(null);
  const [inspectCollapsed, setInspectCollapsed] = useState(false);
  const [rideLive, setRideLive] = useState(null);
  const [observer, setObserver] = useState(DEFAULT_OBSERVER);
  const [pass, setPass] = useState(null);
  const [locating, setLocating] = useState(false);
  const globeApi = useRef(null);
  const overlaysHidden = hudMode === 'minimal' || minimized.overlays;
  const riding = !!(rideNorad && inspect?.kind === 'satellite' && inspect.norad === rideNorad);
  const [phoneUi, setPhoneUi] = useState(false);
  const [orbitalDataView, setOrbitalDataView] = useState(false);
  const [umbraOn, setUmbraOn] = useState(true);
  const [magnetosphereOn, setMagnetosphereOn] = useState(false);
  const satGroupsBeforeOrbital = useRef(null);
  const rideAltKm = rideLive?.altKm ?? inspect?.altKm;
  const rideAltLabel = Number.isFinite(rideAltKm) ? `${Math.round(rideAltKm)} km` : 'altitude unavailable';
  const spaceWeather = {
    kp: payload?.latest?.kpEstimated?.value ?? payload?.latest?.kpOfficial?.value ?? null,
    speed: payload?.latest?.solarWind?.speed ?? null,
    bz: payload?.latest?.solarWind?.bz ?? null,
  };

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 700px)');
    const sync = () => setPhoneUi(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('odv-open', orbitalDataView);
    return () => document.body.classList.remove('odv-open');
  }, [orbitalDataView]);

  const stopRide = () => {
    setRideNorad(null);
    setRideLive(null);
    globeApi.current?.stopRide?.();
    setInspectCollapsed(false);
  };

  useEffect(() => {
    const onKey = (ev) => {
      if (ev.key === 'Escape' && rideNorad) stopRide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rideNorad]);

  useEffect(() => {
    if (!riding) {
      setRideLive(null);
      return undefined;
    }
    const tick = () => {
      const live = globeApi.current?.getLiveSat?.(rideNorad);
      if (live?.ok) setRideLive(live);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [riding, rideNorad]);

  useEffect(() => {
    if (inspect?.kind !== 'satellite' || !inspect.norad) return undefined;
    const tick = () => {
      const live = globeApi.current?.getLiveSat?.(inspect.norad);
      if (!live?.ok) return;
      setInspect((prev) => {
        if (!prev || prev.kind !== 'satellite' || prev.norad !== inspect.norad) return prev;
        return {
          ...prev,
          altKm: live.altKm,
          speedKmS: live.speedKmS,
          lat: live.lat,
          lon: live.lon,
          inclinationDeg: live.inclinationDeg ?? prev.inclinationDeg,
          periodMin: live.periodMin ?? prev.periodMin,
          apogeeKm: live.apogeeKm ?? prev.apogeeKm,
          perigeeKm: live.perigeeKm ?? prev.perigeeKm,
          eccentricity: live.eccentricity ?? prev.eccentricity,
          illumination: live.illumination || prev.illumination,
          regime: live.regime || prev.regime,
          epoch: live.epoch || prev.epoch,
        };
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [inspect?.kind, inspect?.norad]);

  useEffect(() => {
    if (inspect?.kind !== 'satellite') {
      setPass(null);
      return undefined;
    }
    let cancelled = false;
    let tries = 0;
    const run = () => {
      const satrec = globeApi.current?.getSatrec?.(inspect.norad);
      if (!satrec) {
        tries += 1;
        if (!cancelled) setPass({ ok: false, found: false, message: 'Waiting for CelesTrak elements…' });
        if (!cancelled && tries < 20) timer = setTimeout(run, 400);
        return;
      }
      const result = nextOverheadPass(satrec, observer);
      if (!cancelled) setPass(result);
    };
    let timer = setTimeout(run, 40);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [inspect, observer]);

  const scanCamera = () => {
    const ll = globeApi.current?.getViewCenter?.();
    if (!ll || !Number.isFinite(ll.lat) || !Number.isFinite(ll.lon)) return;
    setRegionalCenter({ lat: ll.lat, lon: ll.lon, dist: 250 });
    setLayers((prev) => ({ ...prev, regional: true }));
  };

  const toggleRide = () => {
    if (inspect?.kind !== 'satellite') return;
    if (rideNorad === inspect.norad) {
      stopRide();
      return;
    }
    setLayers((prev) => ({ ...prev, satellites: true }));
    setRideNorad(inspect.norad);
    setInspectCollapsed(true);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setPass((prev) => ({ ...(prev || {}), message: 'Geolocation is not available in this browser.' }));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setObserver({
          name: 'My location',
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          heightKm: Number.isFinite(pos.coords.altitude) ? pos.coords.altitude / 1000 : 0.25,
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setPass((prev) => ({ ...(prev || {}), found: false, message: 'Location permission was not granted. Observer stays at Central US.' }));
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  };

  const toggleOrbitalData = () => {
    setOrbitalDataView((on) => {
      const next = !on;
      if (next) {
        satGroupsBeforeOrbital.current = satGroups;
        setSatGroups((prev) => ({ ...prev, ...ORBITAL_DATA_GROUPS }));
        setLayers((prev) => ({ ...prev, satellites: true }));
      } else if (satGroupsBeforeOrbital.current) {
        setSatGroups(satGroupsBeforeOrbital.current);
        satGroupsBeforeOrbital.current = null;
      }
      return next;
    });
  };

  const toolbar = (
    <div className="earth-toolbar">
      <button
        type="button"
        className="earth-tool-btn"
        aria-expanded={panelOpen}
        aria-controls="true-earth-panel"
        onClick={() => setPanelOpen((v) => !v)}
      >
        {panelOpen ? 'Hide layers' : 'True Earth layers'}
      </button>
      <button
        type="button"
        className={`earth-tool-btn ${orbitalDataView ? 'is-on' : ''}`}
        aria-pressed={orbitalDataView}
        aria-label={orbitalDataView ? 'Leave Orbital Data View' : 'Open Orbital Data View'}
        onClick={toggleOrbitalData}
      >
        {orbitalDataView ? 'Earth view' : 'Orbital Data'}
      </button>
      <button
        type="button"
        className={`earth-tool-btn ${layers.clouds ? 'is-on' : ''}`}
        aria-pressed={!!layers.clouds}
        aria-label={layers.clouds ? 'Turn Live Cloud Cover off' : 'Turn Live Cloud Cover on'}
        onClick={() => setLayers((prev) => ({ ...prev, clouds: !prev.clouds }))}
      >
        {layers.clouds ? 'Cloud Cover on' : 'Cloud Cover off'}
      </button>
      {hudMode !== 'minimal' ? (
        <button
          type="button"
          className="earth-tool-btn"
          onClick={() => toggleMinimized('overlays')}
          aria-label={minimized.overlays ? 'Expand globe telemetry' : 'Minimize globe telemetry'}
        >
          {minimized.overlays ? 'Show cards' : 'Hide cards'}
        </button>
      ) : (
        <button type="button" className="earth-tool-btn earth-tool-btn--gold" onClick={toggleHudMode}>
          Full HUD
        </button>
      )}
    </div>
  );

  return (
    <HudPanel
      id="2"
      title="3D EARTH RESONANCE VIEW"
      className="earth-panel"
      aside={(
        <>
          <span className="title-sub">True Earth Live</span>
          {toolbar}
        </>
      )}
    >
      <div className={`space-field ${overlaysHidden ? 'overlays-hidden' : ''} ${orbitalDataView ? 'odv-open' : ''}`}>
        <div className={`globe-wrap ${ready ? 'ready' : ''}`}>
          <Globe
            onReady={() => setReady(true)}
            layers={layers}
            exaggeration={exaggeration}
            bathymetry={bathymetry}
            satGroups={satGroups}
            cloudOpacity={cloudOpacity}
            regionalCenter={regionalCenter}
            rideNorad={rideNorad}
            orbitalDataView={orbitalDataView}
            umbraOn={umbraOn}
            magnetosphereOn={magnetosphereOn}
            spaceWeather={spaceWeather}
            apiRef={globeApi}
            onInspect={(hit) => {
              setInspect(hit);
              setInspectCollapsed(false);
            }}
            onHover={setHover}
            onStatus={setStatus}
            onRideEnded={() => {
              setRideNorad(null);
              setRideLive(null);
              setInspectCollapsed(false);
            }}
          />
        </div>
        {(() => {
          const ridePill = riding && inspectCollapsed ? (
            <div className="te-ride-pill" role="status" aria-live="polite">
              <span className="te-ride-pill__label">
                <span className="te-ride-pill__name">{inspect.name}</span>
                <span className="te-ride-pill__alt">{rideAltLabel}</span>
              </span>
              <button type="button" className="te-ride-pill__btn" onClick={() => setInspectCollapsed(false)}>
                Details
              </button>
              <button type="button" className="te-ride-pill__btn te-ride-pill__btn--exit" onClick={stopRide}>
                Exit Ride
              </button>
            </div>
          ) : null;
          const inspectChip = inspect && inspectCollapsed && !riding ? (
            <div className="te-inspect-chip">
              <button
                type="button"
                className="te-inspect-chip__expand"
                onClick={() => setInspectCollapsed(false)}
              >
                {inspectTitle(inspect)}
              </button>
              <button
                type="button"
                className="te-inspect-chip__close"
                onClick={() => {
                  setInspect(null);
                  setInspectCollapsed(false);
                }}
                aria-label="Close inspector"
              >
                ×
              </button>
            </div>
          ) : null;
          if (!ridePill && !inspectChip) return null;
          const chrome = <>{ridePill}{inspectChip}</>;
          if (phoneUi && typeof document !== 'undefined') return createPortal(chrome, document.body);
          return chrome;
        })()}
        <TrueEarthControls
          open={panelOpen}
          onToggleOpen={() => setPanelOpen((v) => !v)}
          layers={layers}
          onLayer={(id, on) => setLayers((prev) => ({ ...prev, [id]: on }))}
          exaggeration={exaggeration}
          onExaggeration={setExaggeration}
          bathymetry={bathymetry}
          onBathymetry={setBathymetry}
          satGroups={satGroups}
          onSatGroup={(id, on) => setSatGroups((prev) => ({ ...prev, [id]: on }))}
          cloudOpacity={cloudOpacity}
          onCloudOpacity={setCloudOpacity}
          status={status}
          inspect={inspect}
          hover={hover}
          regionalCenter={regionalCenter}
          onScanCamera={scanCamera}
          riding={riding}
          onRideToggle={toggleRide}
          observer={observer}
          pass={pass}
          onUseMyLocation={useMyLocation}
          locating={locating}
          inspectCollapsed={inspectCollapsed}
          onCollapseInspect={() => setInspectCollapsed(true)}
          onClearInspect={() => {
            setInspect(null);
            setInspectCollapsed(false);
            setRideNorad(null);
            setRideLive(null);
            globeApi.current?.stopRide?.();
          }}
        />
        {!overlaysHidden ? (
          <>
            <div className="cavity-label">
              <span>Schumann Cavity</span>
              <b>Reference only · not live</b>
            </div>

            <div className="floating-card lightning off">
              <b>Lightning Activity</b>
              <small>Global rate</small>
              <strong>No live feed</strong>
            </div>
            <div className="floating-card auroral">
              <b>Auroral Activity <LiveDot on={live} /></b>
              <strong><LiveValue value={kp}>Kp {fmt(kp, 2)}</LiveValue></strong>
              {aurora ? <small title={aurora.note || ''}>OVATION peak {fmt(aurora.maxIntensity, 0)}</small> : <small>NOAA Kp nowcast</small>}
              <div className="kp-meter" title="Kp 0–9"><i style={{ width: `${Math.min(100, Math.max(0, ((Number(kp) || 0) / 9) * 100))}%` }} /></div>
              <small className="meter-ends"><span>Kp 0</span><span>9</span></small>
            </div>
            <div className="floating-card solar">
              <b>Solar Wind <LiveDot on={live} /></b>
              <strong><LiveValue value={wind.speed}>{fmt(wind.speed, 0)}<span className="u"> km/s</span></LiveValue></strong>
              <small>Density {fmt(wind.density, 2)} p/cm³</small>
              <small>Temp {fmtTemp(wind.temperature)}</small>
            </div>
            <div className="floating-card geomag">
              <b>Geomagnetic Field <LiveDot on={live} /></b>
              <strong><LiveValue value={wind.bz}>Bz {signed(wind.bz, 1, 'nT')}</LiveValue></strong>
              {wind.bt != null ? <small>|B| {fmt(wind.bt, 1)} nT (IMF)</small> : null}
            </div>
            <div className="resonance-mode">
              <b>Resonance modes, Hz</b>
              <small>Textbook · not live</small>
              {refs.map((hz, i) => (
                <p key={hz} title={labels[i] || ''}><span className={`dot d${i}`}></span>{hz.toFixed(2)}</p>
              ))}
            </div>
          </>
        ) : hudMode !== 'minimal' ? (
          <div className="cavity-label">
            <span>Schumann Cavity</span>
            <b>Reference only · not live</b>
          </div>
        ) : (
          <div className="cavity-label cavity-label--minimal">
            <span>Orbital cover · live sats, flights, launches</span>
            <b>Schumann reference only · not live</b>
          </div>
        )}
        {orbitalDataView ? (
          <div className="odv-legend" role="region" aria-label="Orbital Data View legend">
            <b>Orbital Data View</b>
            <span className="odv-legend__leo">LEO · ISS, NOAA, Starlink</span>
            <span className="odv-legend__meo">MEO · GNSS</span>
            <span className="odv-legend__geo">GEO · geostationary belt</span>
            <small>Live CelesTrak GP + satellite.js SGP4. Altitude labels stay in kilometres. Display radii are spaced so the shells stay readable.</small>
            <div className="odv-legend__toggles">
              <button type="button" className={`earth-tool-btn ${umbraOn ? 'is-on' : ''}`} aria-pressed={umbraOn} onClick={() => setUmbraOn((v) => !v)}>
                {umbraOn ? 'Umbra on' : 'Umbra off'}
              </button>
              <button type="button" className={`earth-tool-btn ${magnetosphereOn ? 'is-on' : ''}`} aria-pressed={magnetosphereOn} onClick={() => setMagnetosphereOn((v) => !v)}>
                {magnetosphereOn ? 'Magnetosphere on' : 'Magnetosphere off'}
              </button>
            </div>
            {magnetosphereOn ? (
              <small>
                Van Allen / magnetosphere shells are NOAA-driven reference geometry
                {Number.isFinite(spaceWeather.kp) ? ` · Kp ${Number(spaceWeather.kp).toFixed(2)}` : ' · Kp unavailable'}
                {Number.isFinite(spaceWeather.speed) ? ` · wind ${Math.round(spaceWeather.speed)} km/s` : ' · solar wind unavailable'}
                {Number.isFinite(spaceWeather.bz) ? ` · Bz ${Number(spaceWeather.bz).toFixed(1)} nT` : ' · Bz unavailable'}
                . Unavailable live values are left blank.
              </small>
            ) : null}
          </div>
        ) : null}
        <p className="globe-credit">NASA Blue Marble + night lights · ETOPO 2022 · USGS / CelesTrak / GOES / RainViewer / OVATION / EONET / adsb.lol / Launch Library when live · Esri World Imagery when enabled · day/night from computed sun position</p>
      </div>
    </HudPanel>
  );
}
