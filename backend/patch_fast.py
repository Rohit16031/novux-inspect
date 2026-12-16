# Adds a fast mode to /api/qr/decode (used by the live camera). Safe to run more than once.
from pathlib import Path
p = Path(__file__).with_name("app.py")
s = p.read_text(encoding="utf-8")
old = '''async def qr_decode(file: UploadFile = File(...)):
    text = decode_qr(load_image(await file.read()))'''
new = '''async def qr_decode(file: UploadFile = File(...), fast: int = 0):
    text = decode_qr(load_image(await file.read()), budget=0.0 if fast else 8.0)'''
if new in s:
    print("Already patched")
elif old in s:
    p.write_text(s.replace(old, new), encoding="utf-8")
    print("Patched OK")
else:
    print("Could not find the qr_decode function - send app.py to Copilot")
