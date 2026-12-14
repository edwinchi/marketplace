"""Downloads the Fluent 3D emoji used as department/subcategory icons (lib/departments.ts) and
saves them as 72px PNGs in public/icons/cat/. Fluent Emoji is MIT licensed by Microsoft
(https://github.com/microsoft/fluentui-emoji); the licence is copied next to the icons.

Run from apps/web:  python scripts/fetch-category-icons.py
"""
import io, re, sys, urllib.request, urllib.parse
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons" / "cat"
BASE = "https://raw.githubusercontent.com/microsoft/fluentui-emoji/main"
SIZE = 72

src = (ROOT / "lib" / "departments.ts").read_text(encoding="utf-8")
icons = sorted(set(re.findall(r'icon: "([a-z0-9_-]+)"', src)))
OUT.mkdir(parents=True, exist_ok=True)
missing = []
for icon in icons:
    target = OUT / f"{icon}.png"
    if target.exists():
        continue
    folder = icon.replace("_", " ").capitalize()
    url = f"{BASE}/assets/{urllib.parse.quote(folder)}/3D/{icon}_3d.png"
    try:
        data = urllib.request.urlopen(url, timeout=30).read()
    except Exception:
        missing.append(icon)
        continue
    img = Image.open(io.BytesIO(data)).convert("RGBA")
    img.thumbnail((SIZE, SIZE), Image.LANCZOS)
    img.save(target, optimize=True)
lic = OUT / "LICENSE-fluentui-emoji.txt"
if not lic.exists():
    lic.write_bytes(urllib.request.urlopen(f"{BASE}/LICENSE", timeout=30).read())
print(f"{len(icons)} icons, missing: {missing}")
sys.exit(1 if missing else 0)
