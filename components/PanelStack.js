import { PANEL_KEYS, PANEL_META, useLayout } from '../stores/useLayout';
import { useStore } from '../stores/useStore';
import { fmt } from '../lib/format';

function livePill(key, payload) {
  const latest = payload?.latest || {};
  if (key === 'status' || key === 'swx') {
    const kp = latest.kpEstimated?.value ?? latest.kpOfficial?.value;
    return kp == null ? 'NOAA' : `Kp ${fmt(kp, 2)}`;
  }
  if (key === 'overlays') {
    const speed = latest.solarWind?.speed;
    return speed == null ? 'Cards' : `${fmt(speed, 0)} km/s`;
  }
  return PANEL_META[key].pill;
}

export default function PanelStack() {
  const { minimized, hudMode, toggleMinimized, expandAll } = useLayout();
  const payload = useStore((s) => s.payload);
  if (hudMode === 'minimal') return null;
  const stacked = PANEL_KEYS.filter((key) => minimized[key]);
  if (!stacked.length) return null;

  return (
    <div className="panel-stack" role="region" aria-label="Minimized panels">
      {stacked.map((key) => (
        <button
          key={key}
          type="button"
          className="panel-chip"
          onClick={() => toggleMinimized(key)}
          aria-label={`Expand ${PANEL_META[key].title}`}
        >
          <b>{PANEL_META[key].title}</b>
          <em>{livePill(key, payload)}</em>
          <span aria-hidden="true">+</span>
        </button>
      ))}
      <button type="button" className="panel-chip panel-chip--all" onClick={expandAll}>
        Expand all
      </button>
    </div>
  );
}
