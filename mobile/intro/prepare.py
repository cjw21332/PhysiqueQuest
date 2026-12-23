"""Step 1 of the intro. Turns the logo into a relief map and makes the plate font: python mobile/intro/prepare.py
Writes output/intro/relief.npz (height, green, steel and disc masks over the medal's face) and output/intro/plate.ttf.
Unit: the logo's grey disc has radius 1. The medal's centre is the centre of the round app icon, a little lower.
"""
import os
import cv2, numpy as np
from fontTools import ttLib
from fontTools.varLib import instancer
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as blur, map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); OUT = os.path.join(ROOT, 'output/intro')
os.makedirs(OUT, exist_ok=True)
N, HALF, DROP = 1500, 1.38, .165            # samples across, half width in units, how far the medal's centre sits below the disc's

img = cv2.imread(os.path.join(ROOT, 'frontend/media/logo.jpg')).astype(np.float32)
grey = (np.abs(img - np.array([209, 210, 206], np.float32)).max(2) < 14).astype(np.uint8)
ys, xs = np.nonzero(cv2.morphologyEx(grey, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)))
cx, r = (xs.min() + xs.max()) / 2, (xs.max() - xs.min()) / 2
cy = ys.min() + r
ink = np.clip((200 - img[..., 2]) / 170, 0, 1)

SS = 2                                      # work at twice the final resolution, so edges stay smooth
a = np.linspace(-HALF, HALF, N * SS); X, Y = np.meshgrid(a, a[::-1])
U, V = X, Y - DROP                          # medal to logo coordinates
green = map_coordinates(blur(ink, 1.0), [cy - V * r, cx + U * r], order=3, mode='nearest')
green = blur(green, 1.6)
mask = green > .5
step = 2 * HALF / (N * SS)
inside, outside = edt(mask) * step, edt(~mask) * step
from_disc = np.hypot(U, V)
count, part = cv2.connectedComponents(mask.astype(np.uint8), connectivity=4)
nearest = np.full(count, 9.); np.minimum.at(nearest, part.ravel(), from_disc.ravel())
letters = mask & (nearest[part] > 1.02)
figure = mask & ~letters

# The light areas inside the body (face, chest, shoulders, arms, abs, hands) rise as polished metal. The two gaps between arm and torso stay flat.
def disc_kernel(radius): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(radius / step) + 1,) * 2)
body = cv2.morphologyEx(figure.astype(np.uint8), cv2.MORPH_CLOSE, disc_kernel(.05))
head = cv2.morphologyEx((figure & (V > .36) & (np.abs(U) < .24)).astype(np.uint8), cv2.MORPH_CLOSE, disc_kernel(.16))
body |= head & (V > .36)
filled = body.copy(); cv2.floodFill(filled, None, (0, 0), 1); body = body | (1 - filled)
skin = (body > 0) & ~mask
_, area = cv2.connectedComponents((~mask).astype(np.uint8), connectivity=4)
row = lambda y: int((HALF - y) / (2 * HALF) * N * SS); col = lambda x: int((x + HALF) / (2 * HALF) * N * SS)
skin &= area != area[row(-.177), col(-.377)]
seed = skin.astype(np.uint8); cv2.floodFill(seed, None, (col(.44), row(-.184)), 2); skin &= seed != 2

def pillow(d, width): return np.sqrt(np.clip(1 - (1 - np.clip(d / width, 0, 1)) ** 2, 0, 1))
def ramp(x, lo, hi): return np.clip((x - lo) / (hi - lo), 0, 1)
def soft(f, where, size):                   # blur that does not bleed over an edge
    w = where.astype(np.float32); return blur(f * w, size / step) / np.maximum(blur(w, size / step), 1e-3) * w
disc = ramp(1.0 - from_disc, -.004, .004)
border = np.clip(1 - np.abs(from_disc - 1.0) / .014, 0, 1) * ~cv2.dilate(mask.astype(np.uint8), disc_kernel(.004)).astype(bool)
ground = .012 * disc * ~mask + .022 * pillow(border * .014, .014)
wall = ramp(inside, 0, .007)
bulk = blur(figure.astype(np.float32), .05 / step)      # large masses rise a little more than thin lines
height = ground + np.where(figure, .034 * wall, 0) + soft(.042 * pillow(inside, .085) + .034 * bulk, figure, .007) * wall
height += np.where(letters, .022 * wall, 0) + soft(.020 * pillow(inside, .035), letters, .003)
to_green, to_open = edt(~mask) * step, edt(body > 0) * step
face = skin & (V > .40) & (np.abs(U) < .235)            # the logo has no face: one calm dome, whatever its edges do
egg = np.sqrt(np.clip(1 - (U / .27) ** 2 - ((V - .63) / .33) ** 2, 0, 1))
height += soft(.058 * pillow(np.minimum(to_green, to_open), .15), skin & ~face, .012) * ramp(to_open, 0, .03) + np.where(face, .060 * egg * ramp(to_open, 0, .02), 0)
steel = np.where(mask, 1 - ramp(inside, .0055, .0085), 0) + border
half = lambda f: cv2.resize(f.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA)
np.savez_compressed(os.path.join(OUT, 'relief.npz'), half_width=HALF, height=half(blur(height, 1.2)), green=half(ramp(green, .42, .58)), steel=half(np.clip(steel, 0, 1)), disc=half(disc), skin=half(blur(skin.astype(np.float32), 1.5)))

font = ttLib.TTFont(os.path.join(ROOT, 'frontend/public/fonts/Inter-Variable.ttf'))
axes = {axis.axisTag: axis for axis in font['fvar'].axes}
instancer.instantiateVariableFont(font, {tag: 800 if tag == 'wght' else axis.maxValue for tag, axis in axes.items()}).save(os.path.join(OUT, 'plate.ttf'))
light = np.array([-.5, .6, .62]); light /= np.linalg.norm(light); h = half(blur(height, 1.2)); gy, gx = np.gradient(h, 2 * HALF / N)
n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
cv2.imwrite(os.path.join(OUT, 'relief.png'), np.clip((n @ light) * 200, 0, 255).astype(np.uint8))
print('disc', cx, cy, r, 'height', float(h.max()), 'axes', list(axes))
