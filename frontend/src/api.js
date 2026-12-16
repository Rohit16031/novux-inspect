async function json(res) {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.detail || `Server error ${res.status}`);
  return d;
}

export const getSteps = () => fetch('/api/steps').then(json);
export const getProduct = (code) => fetch(`/api/product?code=${encodeURIComponent(code)}`).then(json);

export function decodeQr(blob) {
  const f = new FormData();
  f.append('file', blob, 'qr.jpg');
  return fetch('/api/qr/decode', { method: 'POST', body: f }).then(json);
}

export function inspect(step, code, blob) {
  const f = new FormData();
  f.append('step', step);
  f.append('code', code || '');
  f.append('file', blob, `${step}.jpg`);
  return fetch('/api/inspect', { method: 'POST', body: f }).then(json);
}

// Resize + fix orientation on the phone before upload (fast over the tunnel)
export async function shrink(file, max = 1920) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.9));
  } catch {
    return file;
  }
}

const PALETTE = ['#22d3ee', '#f59e0b', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#facc15', '#fb7185'];
export function colorFor(label) {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const pretty = (s) => (s || '').replace(/_/g, ' ');
