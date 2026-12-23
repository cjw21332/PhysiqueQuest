"""Turns the flat badge layers into hard-enamel medals: raised metal, sunken glossy enamel, one studio light for the whole set.

python scripts/badges/enamel.py <raster dir> <out dir> [px] [ids]
Writes <id>.webp and <id>-s.webp (earned, large and small) and <id>-locked.webp (blank, pressed into paper).
"""
import json, os, sys
from functools import lru_cache
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as blur, zoom

SRC, OUT = sys.argv[1], sys.argv[2]
PX = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None
METAL = {'common': (.93, .50, .33), 'rare': (.90, .93, .97), 'epic': (1.0, .72, .27), 'legendary': (1.0, .75, .32)}  # copper, silver, gold, gold

lerp = lambda a, b, t: a + (b - a) * t
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
box = lambda x, y, cx, cy, w, h, s: step(-s, s, w - np.abs(x - cx)) * step(-s, s, h - np.abs(y - cy))


def studio(rx, ry):
    """Light coming back along a reflected ray: sky from above, a big window at upper left, a strip on the right, a dark floor."""
    sky = .10 + .66 * step(.80, -.90, ry)
    return sky + 1.25 * box(rx, ry, -.38, -.52, .30, .20, .16) + .75 * box(rx, ry, .62, -.10, .07, .52, .10) + .30 * box(rx, ry, .10, .72, .55, .10, .14) - .10 * box(rx, ry, .22, .22, .30, .16, .22)


def wide(a, r):
    """A wide blur done at a smaller size: nothing sharp survives it anyway."""
    k = max(1, int(r / 3)); m = a.shape[0] // k * k
    small = blur(a[:m, :m].reshape(m // k, k, m // k, k).mean((1, 3)), r / k)
    return np.pad(zoom(small, k, order=1), (0, a.shape[0] - m), mode='edge')


def normals(h, k):
    gy, gx = np.gradient(h); nx, ny = -gx * k, -gy * k; l = 1 / np.sqrt(nx * nx + ny * ny + 1)
    return nx * l, ny * l


@lru_cache(1)
def pearl_field(n):
    """Mother-of-pearl: slow drifting pastel bands."""
    q = 192; y, x = np.mgrid[0:q, 0:q] / q; r = np.random.default_rng(7)
    f = sum(blur(r.standard_normal((q, q)), q / k) * q / k for k in (7, 14)); f /= np.abs(f).max()
    t = (x * 1.1 + y * 1.5 + f * .55) * 2.1; i = np.floor(t).astype(int); w = step(0, 1, t - i)[..., None]
    stops = np.array([[.97, .78, .85], [.99, .92, .76], [.72, .93, .86], [.70, .85, .98], [.90, .80, .97]])
    return (np.clip(zoom(lerp(stops[i % 5], stops[(i + 1) % 5], w), (n / q, n / q, 1), order=1), 0, 1) ** 2).astype(np.float32)


@lru_cache(1)
def board(n):
    """The same for every badge: a slight dome and the brushed grain of the metal."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32); cx, cy = (x / n - .5) * 2, (y / n - .5) * 2; u = n / 400
    dx, dy = normals(np.sqrt(np.clip(2.05 - cx * cx - cy * cy, 0, None)) * n * .5, 1)
    grain = blur(np.random.default_rng(3).standard_normal((n, n)).astype(np.float32), (.35 * u, 3.2 * u))
    return dx, dy, grain / grain.std()


def layer(name, kind):
    return np.asarray(Image.open(f'{SRC}/{name}.{kind}.png').convert('RGBA'), np.float32) / 255


def save(rgb, alpha, path, px, quality):
    art = (np.clip(np.dstack([rgb, alpha]), 0, 1) * 255 + .5).astype(np.uint8)
    Image.fromarray(art, 'RGBA').resize((px, px), Image.LANCZOS).save(path, 'WEBP', quality=quality, method=6, alpha_quality=90)


def medal(name, tier):
    flat, mask = layer(name, 'albedo'), layer(name, 'metal'); n = flat.shape[0]; u = n / 400
    shape = flat[..., 3]; metal = mask[..., 0] * shape; dx, dy, grain = board(n)
    # Enamel under a metal edge takes the colour of its nearest cell, so no grey fringe shows.
    pearl = blur((np.abs(flat[..., :3] - np.array([1, 0, 1], np.float32)).sum(-1) < .12).astype(np.float32), .6) > .5
    near = tuple(edt(~((metal < .04) & (shape > .96)), return_distances=False, return_indices=True))
    colour = np.where(pearl[near][..., None], pearl_field(n), flat[..., :3][near] ** 2.2)
    # Relief: a rounded rim, rounded wires, and enamel that climbs slightly where it meets metal.
    inside, on_metal, on_enamel = (edt(m) / u for m in (shape > .5, metal > .5, metal <= .5))
    dome = lambda d, r: np.sqrt(np.clip(1 - (1 - np.clip(d / r, 0, 1)) ** 2, 0, 1))
    rim = dome(inside, 9) * 7
    relief = blur(rim + np.where(metal > .5, dome(on_metal, 4.2) * 3.4, .9 * np.exp(-on_enamel / 3.2)), .8 * u) * u
    nx, ny = normals(relief, .72)
    mx, my = nx + dx * .30 + grain * .006, ny + dy * .30; mz = np.sqrt(np.clip(1 - mx * mx - my * my, .05, 1)); env = studio(2 * mz * mx, 2 * mz * my)[..., None]
    gold = np.array(METAL[tier], np.float32) * (.045 + env) + np.clip(env - .9, 0, 1) * .62
    ex, ey = nx * .8 + dx * .42, ny * .8 + dy * .42; ez = np.sqrt(np.clip(1 - ex * ex - ey * ey, .05, 1)); gloss = studio(2 * ez * ex, 2 * ez * ey)[..., None]
    walls = np.roll(blur(metal, 1.1 * u), (round(2.6 * u), round(1.9 * u)), (0, 1))
    light = (1.0 - .15 * nx - .21 * ny) * (1 - .42 * np.clip(walls - metal, 0, 1)) * (1 - .13 * np.exp(-on_enamel / 5))
    enamel = colour * light[..., None] + gloss * .020 + np.clip(gloss - .80, 0, 1) * .22
    out = np.clip(lerp(enamel, gold, step(.25, .75, metal)[..., None]), 0, None)
    rgb = np.clip(out / (1 + np.clip(out - .82, 0, None) * .55), 0, 1) ** (1 / 2.2)
    # Room around the medal for a soft shadow.
    pad = int(n * .055); a = np.pad(shape, pad); rgb = np.pad(rgb, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    drop = np.clip(np.roll(wide(a, 11 * u), int(9 * u), 0) * .34 + np.roll(blur(a, 3 * u), int(3 * u), 0) * .30, 0, .6) * (1 - a); alpha = a + drop
    rgb = (rgb * a[..., None] + np.array([.16, .11, .05]) * drop[..., None]) / np.maximum(alpha, 1e-4)[..., None]
    save(rgb, alpha, f'{OUT}/{name}.webp', PX, 84); save(rgb, alpha, f'{OUT}/{name}-s.webp', 288, 86)
    # Locked: the same relief pressed blank into the page. Only light and shade are stored, so it sits on any pale surface.
    bx, by = normals(blur(np.pad(blur(np.where(metal > .5, 2.6, 0) - rim * .55, .8 * u) * u, pad), .3 * u), .6)
    dark = np.clip(np.clip(bx * .55 + by * .83, 0, 1) * .44 + a * .06, 0, .5); pale = np.clip(np.clip(-bx * .55 - by * .83, 0, 1) * .95, 0, .95)
    alpha = dark * (1 - pale) + pale
    rgb = (np.array([.29, .25, .18]) * (dark * (1 - pale))[..., None] + pale[..., None]) / np.maximum(alpha, 1e-4)[..., None]
    save(rgb, alpha, f'{OUT}/{name}-locked.webp', 400, 64)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = [job for job in json.load(open(f'{SRC}/list.json')) if not ONLY or job[0] in ONLY]
    with Pool(min(4, len(jobs))) as pool: pool.starmap(medal, jobs, 1)
    print(len(jobs), 'medals')
