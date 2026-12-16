import { useEffect, useState } from 'react';
import { getSteps } from './api';
import Home from './components/Home.jsx';
import QrScanner from './components/QrScanner.jsx';
import ProductCard from './components/ProductCard.jsx';
import StepCapture from './components/StepCapture.jsx';
import Summary from './components/Summary.jsx';

// Flow: home -> scan QR -> product details -> guided photo steps -> summary
export default function App() {
  const [screen, setScreen] = useState('home');
  const [steps, setSteps] = useState([]);
  const [device, setDevice] = useState('');
  const [error, setError] = useState('');
  const [product, setProduct] = useState(null);
  const [idx, setIdx] = useState(0);
  const [results, setResults] = useState({});
  const [startedAt, setStartedAt] = useState(null);

  const loadSteps = () =>
    getSteps()
      .then((d) => { setSteps(d.steps); setDevice(d.device); setError(''); })
      .catch((e) => setError('Backend not reachable - ' + e.message));

  useEffect(() => { loadSteps(); }, []);

  const reset = () => { setProduct(null); setResults({}); setIdx(0); setScreen('home'); loadSteps(); };
  const onQr = (p) => { setProduct(p); setResults({}); setStartedAt(new Date()); setScreen('product'); };
  const onResult = (id, r) => setResults((prev) => ({ ...prev, [id]: r }));
  const next = () => (idx < steps.length - 1 ? setIdx(idx + 1) : setScreen('summary'));

  const done = Object.keys(results).length;
  const progress = screen === 'summary' ? 100 : steps.length ? (done / steps.length) * 100 : 0;

  return (
    <div className="app">
      <div className="bg-orb a" /><div className="bg-orb b" />
      <header className="topbar">
        <button type="button" className="brand" onClick={reset}>
          <span className="logo">N</span>
          <span><b>NOVUX</b> Inspect</span>
        </button>
        {device && <span className="pill"><i className="dot" />{device}</span>}
      </header>
      {product && <div className="progress"><div style={{ width: `${progress}%` }} /></div>}

      <main className="screen" key={screen + (screen === 'steps' ? idx : '')}>
        {screen === 'home' && (
          <Home steps={steps} error={error} onRetry={loadSteps} onStart={() => setScreen('scan')} />
        )}
        {screen === 'scan' && <QrScanner onDone={onQr} onCancel={() => setScreen('home')} />}
        {screen === 'product' && product && (
          <ProductCard data={product} steps={steps}
            onStart={() => { setIdx(0); setScreen('steps'); }}
            onRescan={() => setScreen('scan')} />
        )}
        {screen === 'steps' && steps[idx] && (
          <>
            <nav className="stepper">
              {steps.map((s, i) => (
                <button type="button" key={s.id}
                  className={`chip ${i === idx ? 'active' : ''} ${results[s.id] ? results[s.id].status.toLowerCase() : ''}`}
                  onClick={() => setIdx(i)}>
                  <span>{i + 1}</span>{s.title}
                </button>
              ))}
            </nav>
            <StepCapture step={steps[idx]} index={idx} total={steps.length}
              code={product?.code} result={results[steps[idx].id]}
              onResult={onResult} onNext={next}
              onBack={() => (idx > 0 ? setIdx(idx - 1) : setScreen('product'))} />
          </>
        )}
        {screen === 'summary' && (
          <Summary product={product} steps={steps} results={results} startedAt={startedAt}
            onRestart={reset} onOpen={(i) => { setIdx(i); setScreen('steps'); }} />
        )}
      </main>
    </div>
  );
}
