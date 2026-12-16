export default function CountRing({ count, expected, status }) {
  const r = 42;
  const C = 2 * Math.PI * r;
  const pct = expected ? Math.min(count / expected, 1) : count > 0 ? 1 : 0;
  return (
    <div className={`ring ${(status || '').toLowerCase()}`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="ring-bg" />
        <circle cx="50" cy="50" r={r} className="ring-fg"
          style={{ strokeDasharray: C, strokeDashoffset: C * (1 - pct), '--c': C }} />
      </svg>
      <div className="ring-text">
        <b>{count}</b>
        <span>{expected != null ? `of ${expected}` : 'found'}</span>
      </div>
    </div>
  );
}
