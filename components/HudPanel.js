import { useLayout } from '../stores/useLayout';

export default function HudPanel({
  id,
  title,
  children,
  className = '',
  aside = null,
  panelKey = null,
}) {
  const minimized = useLayout((s) => (panelKey ? !!s.minimized[panelKey] : false));
  const hudMode = useLayout((s) => s.hudMode);
  const toggleMinimized = useLayout((s) => s.toggleMinimized);
  const minimizable = !!panelKey;

  if (hudMode === 'minimal' && panelKey) return null;
  if (minimizable && minimized) return null;

  return (
    <section className={`hud-panel ${className}`} data-panel={panelKey || undefined}>
      <header className="hud-title">
        {id ? <span className="hud-num">{id}</span> : null}
        <h2>{title}</h2>
        {aside}
        {minimizable ? (
          <button
            type="button"
            className="panel-min-btn"
            onClick={() => toggleMinimized(panelKey)}
            aria-label={`Minimize ${title}`}
            title={`Minimize ${title}`}
          >
            <span aria-hidden="true">–</span>
          </button>
        ) : null}
      </header>
      <div className="hud-body">{children}</div>
    </section>
  );
}
