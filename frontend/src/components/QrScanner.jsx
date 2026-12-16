import { useEffect, useRef, useState } from 'react';
import { getProduct, decodeQr, shrink } from '../api';
import Icon from './Icons.jsx';
import './QrScanner.css';

const VERSION = 'scanner v3';
const CAM_KEY = 'novux_cam_id';

// Samsung S-series: Chrome often opens the ultra-wide rear lens (no close-up focus = blurry).
// Pick the MAIN rear camera: on Samsung it is labelled "camera2 0, facing back".
function pickMainBack(cams) {
  const back = cams.filter((c) => /back|rear|environment/i.test(c.label));
  const list = back.length ? back : cams;
  const main = list.find((c) => /camera2 0\b/.test(c.label))
    || list.find((c) => !/ultra|wide|tele|depth|macro/i.test(c.label));
  return (main || list[0])?.deviceId;
}

export default function QrScanner({ onDone, onCancel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const trackRef = useRef(null);
  const canvasRef = useRef(document.createElement('canvas'));
  const done = useRef(false);
  const fileRef = useRef(null);
  const [cams, setCams] = useState([]);
  const [camId, setCamId] = useState(null);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [zoomCap, setZoomCap] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [torchCap, setTorchCap] = useState(false);
  const [torch, setTorch] = useState(false);
  const [hint, setHint] = useState('Hold 10-15 cm away, QR inside the frame. Tap the view to focus.');
  const [manual, setManual] = useState('');
  const [showManual, setShowManual] = useState(false);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const finish = async (text, viaServer) => {
    if (done.current) return;
    done.current = true;
    navigator.vibrate?.(80);
    stopCam();
    setBusy(true);
    try { onDone(viaServer || (await getProduct(text))); }
    catch (e) { setErr(e.message); done.current = false; setBusy(false); }
  };

  // 1) first open: get permission, list cameras, choose main back camera
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const tmp = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        tmp.getTracks().forEach((t) => t.stop());
        const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        if (cancelled) return;
        setCams(all);
        const saved = localStorage.getItem(CAM_KEY);
        setCamId(all.some((c) => c.deviceId === saved) ? saved : pickMainBack(all) || 'default');
      } catch {
        setErr('Live camera unavailable. Allow camera access, or use "Photo of QR" below.');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 2) (re)start stream whenever the chosen camera changes
  useEffect(() => {
    if (!camId) return undefined;
    let cancelled = false;
    let timer = null;
    let serverBusy = false;
    let lastServer = 0;
    let frames = 0;
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

    async function start() {
      stopCam();
      setLive(false);
      try {
        const video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
        if (camId !== 'default') video.deviceId = { exact: camId };
        else video.facingMode = { ideal: 'environment' };
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const caps = track.getCapabilities?.() || {};
        if (caps.focusMode?.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        setZoomCap(caps.zoom || null);
        if (caps.zoom) {
          const z = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 2));
          track.applyConstraints({ advanced: [{ zoom: z }] }).then(() => setZoom(z)).catch(() => {});
        }
        setTorchCap(!!caps.torch);
        setTorch(false);
        const v = videoRef.current;
        v.srcObject = stream;
        await v.play();
        setLive(true);
        timer = setInterval(scan, 250);
      } catch {
        setErr('Could not open this camera. Pick another one in the Camera list, or use "Photo of QR".');
      }
    }

    async function scan() {
      const v = videoRef.current;
      if (done.current || !v || v.readyState < 2 || !v.videoWidth) return;
      frames++;
      const vw = v.videoWidth, vh = v.videoHeight;
      const side = Math.floor(Math.min(vw, vh) * 0.8);
      const sx = Math.floor((vw - side) / 2), sy = Math.floor((vh - side) / 2);
      const c = canvasRef.current;
      c.width = side; c.height = side;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.filter = 'none';
      ctx.drawImage(v, sx, sy, side, side, 0, 0, side, side);

      if (detector) {
        try {
          let codes = await detector.detect(c);
          if (!codes.length) { // white-on-black label -> try inverted
            ctx.filter = 'invert(1) grayscale(1) contrast(1.4)';
            ctx.drawImage(v, sx, sy, side, side, 0, 0, side, side);
            ctx.filter = 'none';
            codes = await detector.detect(c);
          }
          if (codes.length && codes[0].rawValue) { finish(codes[0].rawValue); return; }
        } catch { /* fall back to server */ }
      }

      const now = Date.now();
      if (!serverBusy && now - lastServer > 500) {
        serverBusy = true; lastServer = now;
        ctx.filter = 'none';
        ctx.drawImage(v, sx, sy, side, side, 0, 0, side, side);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
        try {
          const f = new FormData();
          f.append('file', blob, 'frame.jpg');
          const d = await (await fetch('/api/qr/decode?fast=1', { method: 'POST', body: f })).json();
          if (d.ok) { finish(d.code, d); return; }
        } catch { /* keep scanning */ }
        finally { serverBusy = false; }
      }
      if (frames === 40) setHint('Blurry? Change the Camera below, tap to focus, or move a bit further away.');
      if (frames === 120) setHint('Still nothing? Tap "Photo of QR" - it works on any label.');
    }

    start();
    return () => { cancelled = true; clearInterval(timer); stopCam(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camId]);

  const chooseCam = (id) => { localStorage.setItem(CAM_KEY, id); setErr(''); setCamId(id); };
  const applyZoom = (z) => { setZoom(z); trackRef.current?.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => {}); };
  const toggleTorch = () => {
    const t = !torch;
    setTorch(t);
    trackRef.current?.applyConstraints({ advanced: [{ torch: t }] }).catch(() => setTorch(false));
  };
  const refocus = () => {
    const tr = trackRef.current;
    const caps = tr?.getCapabilities?.() || {};
    if (caps.focusMode?.includes('single-shot')) {
      tr.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] })
        .then(() => setTimeout(() => tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}), 800))
        .catch(() => {});
    }
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true); setErr('');
    try {
      const d = await decodeQr(await shrink(f, 2200));
      if (d.ok) { done.current = true; stopCam(); onDone(d); }
      else setErr(d.message);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const camName = (c, i) => {
    const l = c.label || `Camera ${i + 1}`;
    if (c.deviceId === pickMainBack(cams)) return `${l} (main)`;
    return l;
  };

  return (
    <section className="stack">
      <div className="row between">
        <button type="button" className="btn ghost sm" onClick={() => { stopCam(); onCancel(); }}>
          <Icon name="back" size={16} /> Back
        </button>
        <span className="pill">{live ? <><i className="dot live" />Scanning</> : 'Starting camera...'}</span>
      </div>

      <div className="scanner card" onClick={refocus}>
        <video ref={videoRef} className="scan-video" playsInline muted autoPlay />
        <div className="scan-frame"><i /><i /><i /><i /><div className="scan-beam" /></div>
        {busy && <div className="scanner-busy"><div className="spinner" />Reading QR and loading product...</div>}
        {torchCap && (
          <button type="button" className={`torch-btn ${torch ? 'on' : ''}`}
            onClick={(e) => { e.stopPropagation(); toggleTorch(); }} aria-label="Toggle light">
            {torch ? 'Light on' : 'Light'}
          </button>
        )}
      </div>

      {cams.length > 1 && (
        <label className="cam-row">
          <span>Camera</span>
          <select value={camId || ''} onChange={(e) => chooseCam(e.target.value)} aria-label="Camera">
            {cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{camName(c, i)}</option>)}
          </select>
        </label>
      )}
      {zoomCap && (
        <label className="zoom-row">
          <span>Zoom</span>
          <input type="range" min={zoomCap.min} max={Math.min(zoomCap.max, 8)} step={zoomCap.step || 0.1}
            value={zoom} onChange={(e) => applyZoom(Number(e.target.value))} aria-label="Zoom" />
          <b>{Number(zoom).toFixed(1)}x</b>
        </label>
      )}
      <p className="center muted" aria-live="polite">{hint}</p>

      {err && <div className="card alert-card" role="alert"><Icon name="alert" /><p>{err}</p></div>}

      <div className="grid2">
        <button type="button" className="btn ghost" onClick={() => fileRef.current.click()}>
          <Icon name="camera" /> Photo of QR
        </button>
        <button type="button" className="btn ghost" onClick={() => setShowManual((v) => !v)}>
          <Icon name="keyboard" /> Enter code
        </button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />

      {showManual && (
        <form className="card glass row gap" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) finish(manual.trim()); }}>
          <input className="input grow" value={manual} onChange={(e) => setManual(e.target.value)}
            placeholder="Paste QR link or serial" aria-label="QR text" />
          <button className="btn primary" type="submit">Go</button>
        </form>
      )}
      <p className="ver">{VERSION}</p>
    </section>
  );
}
