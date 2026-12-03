"""Adds the frames drawn by scripts/make-covers.cjs to the cover sheets in public/ (3 columns of 584x196 frames).
usage: python3 scripts/merge-covers.py <framesDir>"""
import glob, os, sys
from PIL import Image

W, H = 584, 196
SHEETS = {"learn": "public/covers/learn.webp", "puzzles": "public/covers/puzzles.webp", "board": "public/covers/board.webp", "arena": "public/arena/covers.webp"}
frames = sys.argv[1]
for name, path in SHEETS.items():
    new = sorted(glob.glob(os.path.join(frames, f"{name}-*.png")), key=lambda f: int(f.rsplit("-", 1)[1][:-4]))
    if not new:
        continue
    sheet = Image.open(path).convert("RGBA")
    last = max(int(f.rsplit("-", 1)[1][:-4]) for f in new)
    rows = max(sheet.height // H, last // 3 + 1)
    out = Image.new("RGBA", (W * 3, H * rows), (0, 0, 0, 0))
    out.paste(sheet, (0, 0))
    for f in new:
        i = int(f.rsplit("-", 1)[1][:-4])
        x, y = (i % 3) * W, (i // 3) * H
        out.paste(Image.new("RGBA", (W, H), (0, 0, 0, 0)), (x, y))
        out.alpha_composite(Image.open(f).convert("RGBA"), (x, y))
    out.save(path, "WEBP", quality=88)
    print(path, out.size, f"{os.path.getsize(path) // 1024} KB")
