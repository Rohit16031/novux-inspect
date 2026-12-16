# Lets /api/inspect read OBB (rotated box) models as well as normal detect models. Safe to run more than once.
from pathlib import Path
p = Path(__file__).with_name("app.py")
s = p.read_text(encoding="utf-8")
old = "    for box, cls, cf in zip(r.boxes.xyxyn.tolist(), r.boxes.cls.tolist(), r.boxes.conf.tolist()):\n"
new = (
    "    res = r.obb if getattr(r, 'obb', None) is not None else r.boxes  # OBB or normal model\n"
    "    ih, iw = r.orig_shape\n"
    "    boxes_n = [[x1 / iw, y1 / ih, x2 / iw, y2 / ih] for x1, y1, x2, y2 in res.xyxy.tolist()]\n"
    "    for box, cls, cf in zip(boxes_n, res.cls.tolist(), res.conf.tolist()):\n"
)
if new in s:
    print("Already patched")
elif old in s:
    p.write_text(s.replace(old, new), encoding="utf-8")
    print("Patched OK")
else:
    print("Could not find the detection loop - send app.py to Copilot")
