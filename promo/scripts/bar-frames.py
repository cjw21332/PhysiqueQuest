"""Packs the frames from bar.py for the web, and draws the link preview. Run from the repo root: python promo/scripts/bar-frames.py"""
import glob, os
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
IN, OUT = 'output/promo', 'promo/public/bar'

def pack(job):
    path, target, width, quality = job; image = Image.open(path)
    if image.width != width: image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image.save(target, quality=quality, alpha_quality=88, method=4)
jobs = [(f'{IN}/face/083.png', f'{OUT}/plate.webp', 1200, 82)]
for view, width in (('wide', 1600), ('tall', 800)):
    os.makedirs(f'{OUT}/{view}', exist_ok=True)
    jobs += [(p, f'{OUT}/{view}/{os.path.basename(p)[:-4]}.webp', width, 74) for p in sorted(glob.glob(f'{IN}/{view}/*.png'))]
with ThreadPoolExecutor(4) as pool: list(pool.map(pack, jobs))
for view in ('wide', 'tall'): files = glob.glob(f'{OUT}/{view}/*.webp'); print(view, len(files), round(sum(map(os.path.getsize, files)) / 1e6, 2), 'MB')
