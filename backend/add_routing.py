"""Adds the Tray Routing step to config.json (safe to run more than once; other steps are not changed)."""
import json
from pathlib import Path

base = Path(__file__).resolve().parent
cfg_path = base / "config.json"
model_file = "routingbest.pt"

cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
if any(s.get("id") == "tray_routing" for s in cfg["steps"]):
    print("Tray routing step already exists - nothing changed")
    raise SystemExit

classes = []
try:
    from ultralytics import YOLO
    classes = list(YOLO(str(base / "models" / model_file)).names.values())
except Exception as e:
    print("Could not read the model classes:", e)

label = classes[0] if classes else "tray_routing"
step = {
    "id": "tray_routing",
    "title": "Tray Routing",
    "icon": "layers",
    "hint": "Closure open. Clear top view of the fibre routing on the tray.",
    "model": model_file,
    "count_label": label,
    "expected_key": "tray_routing",
    "required_labels": [label],
}
cfg["steps"].append(step)
cfg_path.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
print("Added Tray Routing step. Model classes:", classes or "unknown", "| using label:", label)
