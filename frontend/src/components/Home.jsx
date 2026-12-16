import Icon from './Icons.jsx';

export default function Home({ steps, error, onRetry, onStart }) {
  const ready = steps.filter((s) => s.ready).length;
  return (
    <section className="stack">
      <div className="hero card glass">
        <div className="hero-badge">AI Field Inspection</div>
        <h1>Scan the QR. Snap the parts. Get the verdict.</h1>
        <p className="muted">Scan the product QR to load its details, then capture guided photos for instant object detection.</p>
        <button type="button" className="btn primary xl" onClick={onStart} disabled={!!error}>
          <Icon name="qr" /> Scan product QR
        </button>
      </div>

      {error && (
        <div className="card alert-card">
          <Icon name="alert" /><div className="grow"><b>Server offline</b><p>{error}</p></div>
          <button type="button" className="btn ghost sm" onClick={onRetry}><Icon name="refresh" size={16} /> Retry</button>
        </div>
      )}

      <div className="card glass">
        <div className="row between">
          <h3>Inspection steps</h3>
          <span className="pill">{ready}/{steps.length} models live</span>
        </div>
        <ol className="step-list">
          {steps.map((s, i) => (
            <li key={s.id} style={{ animationDelay: `${i * 80}ms` }}>
              <span className="step-ico"><Icon name={s.icon} /></span>
              <div className="grow"><b>{s.title}</b><small className="muted">{s.hint}</small></div>
              <span className={`tag ${s.ready ? 'good' : 'off'}`}>{s.ready ? 'Live' : 'Pending'}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
