import Icon from './Icons.jsx';

export default function Summary({ product, steps, results, startedAt, onRestart, onOpen }) {
  const list = steps.map((s) => ({ s, r: results[s.id] }));
  const checked = list.filter((x) => x.r && x.r.status !== 'NOT_READY');
  const issues = checked.filter((x) => x.r.status === 'CHECK').length;
  const skipped = list.length - checked.length;
  const verdict = !checked.length ? 'INCOMPLETE' : issues ? 'ATTENTION' : skipped ? 'PARTIAL PASS' : 'PASS';
  const tone = verdict === 'PASS' ? 'good' : verdict === 'ATTENTION' ? 'check' : 'warn';
  const secs = startedAt ? Math.round((Date.now() - startedAt.getTime()) / 1000) : 0;

  return (
    <section className="stack">
      <div className={`card verdict ${tone}`}>
        <span className="verdict-ico"><Icon name={tone === 'good' ? 'check' : 'alert'} size={34} /></span>
        <h1>{verdict}</h1>
        <p>{product?.product?.name} · <span className="mono">{product?.product?.sku}</span></p>
        <div className="tiles">
          <div className="tile"><b>{checked.length - issues}</b><span>Good</span></div>
          <div className="tile"><b>{issues}</b><span>Check</span></div>
          <div className="tile"><b>{skipped}</b><span>Skipped</span></div>
        </div>
        <small>Completed in {Math.floor(secs / 60)}m {secs % 60}s</small>
      </div>

      <div className="card glass">
        <h3>Step results</h3>
        <ul className="summary-list">
          {list.map(({ s, r }, i) => (
            <li key={s.id}>
              <button type="button" onClick={() => onOpen(i)}>
                {r?.preview ? <img src={r.preview} alt="" /> : <span className="thumb-empty"><Icon name={s.icon} /></span>}
                <div className="grow">
                  <b>{s.title}</b>
                  <small className="muted">
                    {r ? (r.expected != null ? `${r.count} / ${r.expected}` : `${r.count} found`) : 'Not captured'}
                    {r?.reasons?.[0] ? ` · ${r.reasons[0]}` : ''}
                  </small>
                </div>
                <span className={`tag ${r ? (r.status === 'GOOD' ? 'good' : r.status === 'CHECK' ? 'check' : 'off') : 'off'}`}>
                  {r ? r.status : 'SKIPPED'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid2">
        <button type="button" className="btn ghost" onClick={() => window.print()}>Save as PDF</button>
        <button type="button" className="btn primary" onClick={onRestart}><Icon name="qr" /> New inspection</button>
      </div>
    </section>
  );
}
