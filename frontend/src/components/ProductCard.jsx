import Icon from './Icons.jsx';
import './ProductCard.css';

const LABELS = { latches: 'Latches', trays: 'Trays', snaps: 'Snaps' };

function Row({ label, value, i, children }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="ident-row" style={{ animationDelay: `${i * 60}ms` }}>
      <span>{label}</span>
      {children || (empty ? <b className="na">Not measured</b> : <b>{value}</b>)}
    </div>
  );
}

const pct = (v) => (typeof v === 'number' ? `${v.toFixed(1)}%` : null);

export default function ProductCard({ data, steps, onStart, onRescan }) {
  const p = data.product || {};
  const id = p.identification || {};
  const exp = p.expected || {};
  const extra = Object.entries(p.details || {});
  const status = (id.status || 'UNKNOWN').toUpperCase();

  return (
    <section className="stack">
      <div className="card glass ident">
        <div className="ident-head">
          <h2>Product Identification</h2>
          <span className="success-pop"><Icon name="check" size={18} /></span>
        </div>

        <Row i={0} label="Product family" value={id.family || p.family} />
        <Row i={1} label="Detected variant" value={id.variant || p.name} />
        <Row i={2} label="Fiber capacity" value={id.fiber_capacity ? `${id.fiber_capacity} fibers` : null} />
        <Row i={3} label="Detection confidence" value={pct(id.detection_confidence)} />
        <Row i={4} label="OCR text confidence" value={pct(id.ocr_confidence)} />
        <Row i={5} label="View detected" value={id.view} />
        <Row i={6} label="Identification status">
          <span className={`status-badge ${status.toLowerCase()}`}>{status}</span>
        </Row>
        {id.serial && <Row i={7} label="Serial number" value={id.serial} />}
        {id.type_id && <Row i={8} label="Type ID" value={id.type_id} />}
        {id.part_number && <Row i={9} label="Part number" value={id.part_number} />}
        {extra.map(([k, v], i) => <Row key={k} i={10 + i} label={k} value={String(v)} />)}
      </div>

      {p.description && (
        <div className="card glass">
          <h3>Description</h3>
          <p className="muted">{p.description}</p>
        </div>
      )}

      {id.link && (
        <div className="card glass link-card">
          <h3>Product page</h3>
          <div className="link-url">{id.link}</div>
          <a className="btn ghost" href={id.link} target="_blank" rel="noopener noreferrer">
            Open WebTrak page <Icon name="arrow" size={16} />
          </a>
        </div>
      )}

      <div className="card glass">
        <h3>Expected build (BOM)</h3>
        <div className="tiles">
          {Object.entries(exp).map(([k, v], i) => (
            <div className="tile" key={k} style={{ animationDelay: `${i * 90}ms` }}>
              <b>{v}</b><span>{LABELS[k] || k}</span>
            </div>
          ))}
        </div>
      </div>

      <button type="button" className="btn primary xl" onClick={onStart} disabled={!steps.length}>
        <Icon name="camera" /> Start taking pictures <Icon name="arrow" />
      </button>
      <button type="button" className="btn ghost" onClick={onRescan}><Icon name="qr" /> Scan a different QR</button>
    </section>
  );
}
