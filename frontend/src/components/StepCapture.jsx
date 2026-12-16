import { useRef, useState } from 'react';
import { inspect, shrink, colorFor, pretty } from '../api';
import Icon from './Icons.jsx';
import CountRing from './CountRing.jsx';
import DetectionView from './DetectionView.jsx';

export default function StepCapture({ step, index, total, code, result, onResult, onNext, onBack }) {
  const [preview, setPreview] = useState(result?.preview || null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const camRef = useRef(null);
  const galRef = useRef(null);

  const handle = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr(''); setBusy(true); setFilter(null);
    try {
      const blob = await shrink(f);
      const url = URL.createObjectURL(blob);
      setPreview(url);
      const r = await inspect(step.id, code, blob);
      navigator.vibrate?.(r.status === 'GOOD' ? 40 : [40, 60, 40]);
      onResult(step.id, { ...r, preview: url });
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const r = !busy ? result : null;
  const last = index === total - 1;

  return (
    <section className="stack">
      <div className="card glass">
        <small className="muted">Step {index + 1} of {total}</small>
        <h2 className="row gap"><span className="step-ico"><Icon name={step.icon} /></span>{step.title}</h2>
        <p className="muted">{step.hint}</p>
        {!step.ready && <div className="tag warn block">Model not loaded yet - you can skip this step</div>}
      </div>

      {preview ? (
        <DetectionView src={preview} detections={r?.detections} highlight={step.count_label}
          filter={filter} scanning={busy} showBoxes={showBoxes} />
      ) : (
        <button type="button" className="capture-zone" onClick={() => camRef.current.click()}>
          <span className="capture-ico"><Icon name="camera" size={34} /></span>
          <b>Tap to take picture</b>
          <small className="muted">Fill the frame, avoid glare, hold steady</small>
        </button>
      )}

      {err && <div className="card alert-card" role="alert"><Icon name="alert" /><p>{err}</p></div>}

      {r && (
        <div className="card glass result" aria-live="polite">
          <div className="row gap">
            <CountRing count={r.count} expected={r.expected} status={r.status} />
            <div className="grow">
              <div className={`status ${r.status.toLowerCase()}`}>
                <Icon name={r.status === 'GOOD' ? 'check' : 'alert'} size={18} />
                {r.status === 'GOOD' ? 'Good' : r.status === 'CHECK' ? 'Check required' : 'Not ready'}
              </div>
              <small className="muted">{pretty(r.count_label)} counted{r.ms ? ` · ${r.ms} ms` : ''}</small>
            </div>
          </div>

          {r.reasons?.length > 0 && <ul className="reasons">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
          {r.quality?.issues?.length > 0 && (
            <ul className="reasons warn">{r.quality.issues.map((x) => <li key={x}>{x}</li>)}</ul>
          )}

          {Object.keys(r.counts || {}).length > 0 && (
            <>
              <div className="row between"><small className="muted">Detected parts (tap to filter)</small>
                <button type="button" className="btn ghost xs" onClick={() => setShowBoxes((v) => !v)}>
                  <Icon name="eye" size={14} /> {showBoxes ? 'Hide' : 'Show'} boxes
                </button>
              </div>
              <div className="legend">
                {Object.entries(r.counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                  <button type="button" key={k} className={`legend-chip ${filter === k ? 'on' : ''}`}
                    style={{ '--c': colorFor(k) }} onClick={() => setFilter(filter === k ? null : k)}>
                    <i />{pretty(k)} <b>{v}</b>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={handle} />
      <input ref={galRef} type="file" accept="image/*" hidden onChange={handle} />

      <div className="grid2">
        <button type="button" className="btn ghost" onClick={() => camRef.current.click()} disabled={busy}>
          <Icon name="camera" /> {preview ? 'Retake' : 'Camera'}
        </button>
        <button type="button" className="btn ghost" onClick={() => galRef.current.click()} disabled={busy}>
          <Icon name="image" /> Gallery
        </button>
      </div>
      <div className="grid2">
        <button type="button" className="btn ghost" onClick={onBack} disabled={busy}><Icon name="back" /> Back</button>
        <button type="button" className="btn primary" onClick={onNext} disabled={busy}>
          {r ? (last ? 'Finish' : 'Next') : 'Skip'} <Icon name="arrow" />
        </button>
      </div>
    </section>
  );
}
