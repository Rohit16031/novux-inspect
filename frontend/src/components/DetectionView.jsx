import { colorFor } from '../api';

export default function DetectionView({ src, detections = [], highlight, filter, scanning, showBoxes = true }) {
  const shown = detections.filter((d) => !filter || d.label === filter);
  return (
    <div className={`viewer ${scanning ? 'is-scanning' : ''}`}>
      <img src={src} alt="Inspection" />
      {!scanning && showBoxes && (
        <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
          {shown.map((d, i) => {
            const [x1, y1, x2, y2] = d.box.map((v) => v * 100);
            const c = colorFor(d.label);
            const hi = d.label === highlight;
            return (
              <rect key={i} className="box" x={x1} y={y1} width={x2 - x1} height={y2 - y1}
                rx="0.6" fill={hi ? `${c}26` : 'none'} stroke={c} strokeWidth={hi ? 2.5 : 1.5}
                vectorEffect="non-scaling-stroke" style={{ animationDelay: `${Math.min(i, 30) * 35}ms` }} />
            );
          })}
        </svg>
      )}
      {scanning && <><div className="scanline" /><div className="scan-label">Detecting objects...</div></>}
    </div>
  );
}
