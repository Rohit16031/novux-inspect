"""NOVUX Inspect - FastAPI backend (QR product identification + YOLO inspection + serves the React app)."""
import io
import json
import re
import time
from pathlib import Path
from urllib.parse import urlparse, parse_qsl

import cv2
import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from ultralytics import YOLO

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

BASE = Path(__file__).resolve().parent
MODELS_DIR = BASE / "models"
DIST = BASE.parent / "frontend" / "dist"
DEVICE = 0 if torch.cuda.is_available() else "cpu"

app = FastAPI(title="NOVUX Inspect API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
_models = {}


def read_json(name):
    # Read on every request so edits to config/products apply without restart
    return json.loads((BASE / name).read_text(encoding="utf-8"))


def get_model(fname):
    p = MODELS_DIR / fname
    if not p.exists():
        return None
    key = (fname, p.stat().st_mtime)  # replacing the .pt file reloads it automatically
    if key not in _models:
        _models[key] = YOLO(str(p))
    return _models[key]


def load_image(data: bytes):
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception:
        raise HTTPException(400, "Could not read the image")
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


def photo_quality(bgr):
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    s = 1000 / max(gray.shape)
    if s < 1:
        gray = cv2.resize(gray, None, fx=s, fy=s)
    sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    bright = float(gray.mean())
    issues = []
    if sharp < 60:
        issues.append("Photo looks blurry - hold steady and retake")
    if bright < 50:
        issues.append("Photo is too dark - add light or use flash")
    if bright > 225:
        issues.append("Photo is overexposed - avoid direct glare")
    return {"sharpness": round(sharp, 1), "brightness": round(bright, 1), "issues": issues}


# ---------------------------------------------------------------- QR text -> product
SERIAL_RE = re.compile(r"^[A-Z]{2}\d{6,10}$")  # e.g. CZ01018417


def parse_commscope(text):
    """CommScope WebTrak QR: https://www.commscope.com/webtrak/Default.aspx?sn=CZ01018417&TypeID:04"""
    text = (text or "").strip()
    m = re.search(r"https?://\S+", text)
    link = m.group(0) if m else None
    sn = re.search(r"[?&]sn=([A-Za-z0-9]+)", text, re.I)
    tid = re.search(r"TypeID\s*[:=]\s*(\d+)", text, re.I)
    return link, (sn.group(1).upper() if sn else None), (tid.group(1) if tid else None)


def parse_payload(text):
    """Generic QR text -> {field: value}. Supports JSON and 'key: value' / 'key=value' lines."""
    text = (text or "").strip()
    try:
        d = json.loads(text)
        if isinstance(d, dict):
            return {str(k): v for k, v in d.items() if not isinstance(v, (dict, list))}
    except ValueError:
        pass
    out = {}
    if text.lower().startswith(("http://", "https://")):
        return out
    for line in re.split(r"[\r\n;|]+", text):
        m = re.match(r"\s*([\w .-]{1,30}?)\s*[:=]\s*(.+)$", line)
        if m:
            out[m.group(1).strip()] = m.group(2).strip()
    return out


def find_product(code):
    db = read_json("products.json")
    items, types = db.get("items", {}), db.get("types", {})
    code = (code or "").strip()
    link, serial, type_id = parse_commscope(code)
    payload = parse_payload(code)
    pl = {k.lower().replace(" ", "_"): v for k, v in payload.items()}

    prod, matched = None, False
    ident = {"family": None, "variant": None, "fiber_capacity": None, "serial": serial, "type_id": type_id,
             "part_number": None, "link": link, "status": "UNKNOWN",
             # need an image model / OCR; shown as 'not measured' until those exist
             "detection_confidence": None, "ocr_confidence": None, "view": None}

    t = types.get(type_id) if type_id else None
    if t:
        prod = {"name": f"NOVUX {t['variant']}", "sku": t.get("part_number", ""), "family": t["family"],
                "description": t.get("description", ""), "details": {}, "expected": dict(t.get("expected", {}))}
        ident.update(family=t["family"], variant=t["variant"], fiber_capacity=t.get("fiber_capacity"),
                     part_number=t.get("part_number"))
        matched = True
        ident["status"] = "MATCHED" if serial and SERIAL_RE.match(serial) else "PARTIAL"
    else:
        if code in items:
            prod = dict(items[code]); matched = True
        else:
            for c in [pl.get(n) for n in ("sku", "id", "product", "model", "part", "part_number")]:
                if c and str(c) in items:
                    prod = dict(items[str(c)]); matched = True
                    break
        if link or serial:
            ident["status"] = "PARTIAL"  # a link/serial was read but the product type is not in products.json
            ident["family"] = f"Unknown type{' ' + type_id if type_id else ''}"
        elif matched:
            ident["status"] = "MATCHED"

    prod = json.loads(json.dumps(prod or db["default"]))
    details = dict(prod.get("details", {}))
    for k, v in payload.items():
        details[k.replace("_", " ").title()] = v
    prod["details"] = details
    exp = prod.setdefault("expected", {})  # QR/JSON can carry expected counts directly
    for n in ("latches", "trays", "snaps"):
        try:
            if n in pl:
                exp[n] = int(pl[n])
        except (TypeError, ValueError):
            pass
    for n in ("name", "sku", "family", "description"):
        if pl.get(n):
            prod[n] = str(pl[n])
    if payload and not matched:
        matched = True
        ident["status"] = "MATCHED"
    prod["identification"] = ident
    return (serial or type_id or code), prod, matched


# ---------------------------------------------------------------- QR image -> text
_aruco = cv2.QRCodeDetectorAruco()
_classic = cv2.QRCodeDetector()


def _try(det, img):
    try:
        text, _, _ = det.detectAndDecode(img)
    except cv2.error:
        return None
    return text or None


def decode_qr(bgr, budget=8.0):
    """Reads normal AND inverted (light-on-dark, like the NOVUX label) QR codes, incl. scratched/small ones."""
    t0 = time.time()
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    if max(gray.shape) > 2200:
        s = 2200 / max(gray.shape)
        gray = cv2.resize(gray, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    inv = 255 - gray
    clahe_inv = cv2.createCLAHE(2.0, (4, 4)).apply(inv)

    for scale in (1.0, 0.6):  # 1) whole image, Aruco-based detector first
        for v in (inv, clahe_inv, gray):
            im = v if scale == 1.0 else cv2.resize(v, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
            t = _try(_aruco, im)
            if t:
                return t

    h, w = gray.shape  # 2) classic detector on overlapping tiles
    win = int(0.5 * w)
    for y in range(0, max(h - win, 0) + 1, max(win // 2, 1)):
        for x in range(0, max(w - win, 0) + 1, max(win // 2, 1)):
            if time.time() - t0 > budget:
                return None
            for v in (clahe_inv, inv, gray):
                tile = v[y:y + win, x:x + win]
                tile = cv2.copyMakeBorder(tile, 80, 80, 80, 80, cv2.BORDER_CONSTANT, value=255)
                t = _try(_classic, tile) or _try(_aruco, tile)
                if t:
                    return t
    return None


# ---------------------------------------------------------------- tray count: one side only
def split_sides(dets, min_gap=0.2):
    if len(dets) < 2:
        return None
    cx = sorted((d["box"][0] + d["box"][2]) / 2 for d in dets)
    gap, i = max((cx[k + 1] - cx[k], k) for k in range(len(cx) - 1))
    if gap < min_gap:
        return None
    cut = (cx[i] + cx[i + 1]) / 2
    left = [d for d in dets if (d["box"][0] + d["box"][2]) / 2 < cut]
    right = [d for d in dets if (d["box"][0] + d["box"][2]) / 2 >= cut]
    return left, right


def keep_one_side(dets, label, mode="best", min_gap=0.2):
    """Front view shows tray edges on BOTH sides: keep one side for the count, relabel the other side."""
    target = [d for d in dets if d["label"] == label]
    sides = split_sides(target, min_gap)
    if sides is None:
        return
    left, right = sides
    if mode == "left":
        drop = right
    elif mode == "right":
        drop = left
    else:
        drop = right if len(left) >= len(right) else left
    for d in drop:
        d["label"] = f"{label} (other side)"


# ---------------------------------------------------------------- API
@app.get("/api/health")
def health():
    return {"ok": True, "device": "GPU" if DEVICE == 0 else "CPU"}


@app.get("/api/steps")
def steps():
    cfg = read_json("config.json")
    out = []
    for s in cfg["steps"]:
        m = get_model(s["model"])
        out.append({**s, "ready": m is not None, "classes": list(m.names.values()) if m else []})
    return {"steps": out, "device": "GPU" if DEVICE == 0 else "CPU"}


@app.get("/api/product")
def product(code: str):
    key, prod, matched = find_product(code)
    return {"ok": True, "code": code, "key": key, "matched": matched, "product": prod}


@app.post("/api/qr/decode")
async def qr_decode(file: UploadFile = File(...), fast: int = 0):
    text = decode_qr(load_image(await file.read()), budget=0.0 if fast else 8.0)
    if not text:
        return {"ok": False, "message": "No QR code found. Move closer, fill the frame with the QR and hold steady."}
    key, prod, matched = find_product(text)
    return {"ok": True, "code": text, "key": key, "matched": matched, "product": prod}


@app.post("/api/inspect")
async def inspect(step: str = Form(...), code: str = Form(""), file: UploadFile = File(...)):
    cfg = read_json("config.json")
    s = next((x for x in cfg["steps"] if x["id"] == step), None)
    if s is None:
        raise HTTPException(404, f"Unknown step: {step}")

    bgr = load_image(await file.read())
    q = photo_quality(bgr)
    _, prod, _ = find_product(code)
    expected = prod.get("expected", {}).get(s["expected_key"])
    base = {"step": step, "quality": q, "expected": expected, "count_label": s["count_label"]}

    model = get_model(s["model"])
    if model is None:
        return {**base, "status": "NOT_READY", "count": 0, "counts": {}, "detections": [],
                "reasons": [f"Model '{s['model']}' is not in backend/models yet"], "ms": 0}

    t0 = time.time()
    r = model.predict(bgr, conf=s.get("conf", cfg.get("conf", 0.35)),
                      imgsz=s.get("imgsz", cfg.get("imgsz", 1280)), device=DEVICE, verbose=False)[0]
    ms = int((time.time() - t0) * 1000)

    dets, counts = [], {}
    res = r.obb if getattr(r, 'obb', None) is not None else r.boxes  # OBB or normal model
    ih, iw = r.orig_shape
    boxes_n = [[x1 / iw, y1 / ih, x2 / iw, y2 / ih] for x1, y1, x2, y2 in res.xyxy.tolist()]
    for box, cls, cf in zip(boxes_n, res.cls.tolist(), res.conf.tolist()):
        name = r.names[int(cls)]
        counts[name] = counts.get(name, 0) + 1
        dets.append({"label": name, "conf": round(float(cf), 3), "box": [round(v, 4) for v in box]})

    if s["id"] == "trays":  # tray step only - snap_gel and latches never run this
        keep_one_side(dets, s["count_label"], s.get("side_mode", "best"), s.get("side_gap", 0.2))
        counts = {}
        for d in dets:
            counts[d["label"]] = counts.get(d["label"], 0) + 1

    count = counts.get(s["count_label"], 0)
    missing = [l for l in s.get("required_labels", []) if counts.get(l, 0) == 0]
    count_ok = expected is None or count == expected
    status = "GOOD" if count_ok and not missing else "CHECK"

    reasons = []
    if not count_ok:
        reasons.append(f"Found {count} {s['count_label'].replace('_', ' ')} - expected {expected}")
    reasons += [f"{l.replace('_', ' ')} not detected" for l in missing]
    if status == "CHECK" and q["issues"]:
        reasons.append("Photo quality may affect this result - retake recommended")

    return {**base, "status": status, "count": count, "counts": counts,
            "detections": dets, "reasons": reasons, "ms": ms}


# Serve the built React app (frontend/dist) on the same port -> one Cloudflare link
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="app")
