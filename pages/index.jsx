import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Header from '../components/Header';
import PlanetStatusSidebar from '../components/PlanetStatusSidebar';
import EarthResonanceView from '../components/EarthResonanceView';
import FrequencyLandscape from '../components/FrequencyLandscape';
import ReadingsHistory from '../components/ReadingsHistory';
import PanelStack from '../components/PanelStack';
import { useLayout } from '../stores/useLayout';
import { desktopGridStyle } from '../lib/layout-grid';
import TimeAxisControl, { PatternDetection, ContextData, PatternSummary, EventTimeline } from '../components/TimeAxisControl';
import { useStore } from '../stores/useStore';
import { formatUtc, formatDetroit } from '../lib/time';

export default function Home() {
  const { payload, fetchedAt, status, error } = useStore();
  const { hudMode, minimized } = useLayout();
  const dataTime = payload?.dataTime || fetchedAt;
  const [desktopGrid, setDesktopGrid] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1200px) and (min-height: 700px)');
    const sync = () => setDesktopGrid(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const gridStyle = desktopGrid && hudMode !== 'minimal' ? desktopGridStyle(minimized) : undefined;
  return (
    <>
      <Head>
        <title>Earth Resonance Observatory</title>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="description" content="Live NOAA space-weather monitor and the SOS-70 Tomsk Schumann spectrogram. Official 3-hour Kp, solar wind, and GOES flux; Schumann values are reference only." />
        <meta property="og:title" content="Earth Resonance Observatory" />
        <meta property="og:description" content="Live NOAA space-weather monitor and the SOS-70 Tomsk Schumann spectrogram." />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://ero.codex-hive.com/" />
        <meta property="og:image" content="https://ero.codex-hive.com/og-image.jpg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Earth Resonance Observatory" />
        <meta name="twitter:image" content="https://ero.codex-hive.com/og-image.jpg" />
        <meta name="twitter:description" content="Earth Resonance Observatory by Codex Hive Labs: live NOAA space-weather data and the SOS-70 Tomsk Schumann spectrogram. Schumann values are reference only." />
        <link rel="canonical" href="https://ero.codex-hive.com/" />
      </Head>
      <main className={`observatory-shell ${hudMode === 'minimal' ? 'is-minimal' : ''}`}>
        <Header />
        {/* Crawlable introduction for search engines and no-JS readers; visually hidden so the dashboard layout is unchanged. */}
        <section
          className="ero-crawl"
          aria-label="About the Earth Resonance Observatory"
          style={{ position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: 0 }}
        >
          <h2>Earth Resonance Observatory</h2>
          <p>The Earth Resonance Observatory by Codex Hive Labs is a live NOAA space-weather monitor with the SOS-70 Tomsk Schumann spectrogram. It shows official 3-hour Kp, solar wind, and GOES X-ray, proton and electron flux, polled every 60 seconds. Schumann values are textbook reference values, not live.</p>
        </section>
        <noscript>
          <p style={{ margin: '12px 16px', padding: '12px 14px', border: '1px solid #F2A900', borderRadius: 10, color: '#fff' }}>
            The Earth Resonance Observatory by Codex Hive Labs is a live NOAA space-weather monitor with the SOS-70 Tomsk Schumann spectrogram. It shows official 3-hour Kp, solar wind, and GOES flux; Schumann values are reference only. Live readings need JavaScript.
          </p>
        </noscript>
        <PanelStack />
        <div className="observatory-grid" style={gridStyle}>
          <PlanetStatusSidebar />
          <EarthResonanceView />
          <TimeAxisControl />
          <FrequencyLandscape />
          <PatternSummary />
          <PatternDetection />
          <ContextData />
          <EventTimeline />
        </div>
        {hudMode === 'minimal' ? null : <ReadingsHistory />}
        <footer className="dashboard-footer">
          <span className="fh">DATA SOURCES</span>
          <b className="src-live">NOAA SWPC: Kp, solar wind, GOES X-ray / protons / electrons, OVATION (live)</b>
          <b className="src-off">Schumann: SOS-70 Tomsk spectrogram (image only)</b>
          <b className="src-off">Lightning: no live feed</b>
          <b className="src-off">Globe: NASA imagery · ETOPO 2022 relief (observed)</b>
          <b className="src-live">USGS earthquakes · CelesTrak satellites · GOES GeoColor · RainViewer radar · OVATION oval · NASA EONET · adsb.lol flights · Launch Library (live when reachable)</b>
          <em>Poll: 60 s</em>
          <em>Last data {formatUtc(dataTime, { seconds: false }).replace(/ \d{4} /, ' ')} · {formatDetroit(dataTime, { seconds: false }).replace(/, \d{4},/, ',')}</em>
          <em className={`feed-pill ${status}`}>{status === 'live' ? 'Feeds OK' : status === 'stale' ? 'Stale' : status === 'loading' ? 'Loading' : 'Error'}{error ? ` — ${error}` : ''}{payload?.feedStatus ? ` (${payload.feedStatus.ok}/${payload.feedStatus.total})` : ''}</em>
        </footer>
      </main>
    </>
  );
}
