"""Step 4 of the intro: its sound. python mobile/intro/sound.py <res/raw folder>

Everything is made here from numbers, like the picture; nothing is sampled or downloaded. The moments are read from intro.py, so
sound and film cannot drift apart. Two files, because the film stands still in between for as long as the app needs to load:
intro_open.wav (from 0, the steel rings on while the shot stands still) and intro_leave.wav (from GO, into daylight).
"""
import os, re, sys, wave
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 48000
scene = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'intro.py'), encoding='utf8').read()
HITS = [float(n) for n in re.search(r'FPS, HITS, .*? = \d+, \(([^)]+)\)', scene)[1].split(',')]
LOCK, HOLD, GO, END = map(float, re.search(r'FPS, HITS, .*?\), ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)', scene).groups())
TOSS, BACK, THREAD = .15, 1.26, 1.60      # medal_at() in intro.py: it leaves, it returns, it touches the thread
rng = np.random.default_rng(7)

def clock(seconds): return np.arange(int(seconds * RATE)) / RATE
def band(x, low, high, order=2): return sosfilt(butter(order, [low, min(high, RATE * .49)], 'band', fs=RATE, output='sos'), x)
def noise(seconds): return rng.normal(0, 1, int(seconds * RATE))
def attack(t, seconds): return 1 - np.exp(-t / seconds)
class Mix:
    def __init__(self, seconds): self.dry = np.zeros((int(seconds * RATE), 2)); self.room = np.zeros_like(self.dry)
    def add(self, at, sound, level=1., pan=0., room=.2):
        """pan -1 left to 1 right. `room` is how much of it the walls hear."""
        first = int(round(at * RATE)); sound = sound[:len(self.dry) - first] * level; sides = np.sqrt([(1 - pan) / 2, (1 + pan) / 2]) * np.sqrt(2)
        self.dry[first:first + len(sound)] += sound[:, None] * sides; self.room[first:first + len(sound)] += sound[:, None] * sides * room

def struck(partials, seconds, soft=.0006):
    """A struck piece of metal: each (frequency, level, decay) rings on its own."""
    t = clock(seconds); return attack(t, soft) * sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) for f, a, d in partials)
def rush(seconds, low, high, peak=.85, power=2.2):
    """Air moved by something passing: louder and brighter until `peak`, then gone."""
    x = np.linspace(0, 1, int(seconds * RATE)); swell = np.where(x < peak, (x / peak) ** power, np.clip((1 - x) / (1 - peak), 0, 1) ** 1.5); air = noise(seconds)
    return swell * (band(air, low, (low * high) ** .5) * (1 - x) + band(air, (low * high) ** .5, high) * x * 1.2)

def plate(weight):
    """A rubber-coated iron plate landing on the stack. A phone speaker has no real bass, so the weight is also there at 150 to 700 Hz."""
    t = clock(1.1); fall = 46 + 70 * np.exp(-t / .028)
    thud = np.sin(2 * np.pi * np.cumsum(fall) / RATE) * np.exp(-t / (.13 + .06 * weight)) * attack(t, .0015)
    knock = struck([(168, .8, .10), (243, 1, .095), (371, 1, .08), (548, .8, .065), (702, .55, .05), (934, .35, .04)], 1.1, .0008)
    slap = band(noise(1.1), 220, 2600) * np.exp(-t / .016)
    iron = struck([(f * (1.06 - .06 * weight), a, d) for f, a, d in [(523, .5, .16), (811, .42, .20), (1227, .34, .17), (1742, .26, .13), (2519, .17, .10), (3630, .10, .07)]], 1.1)
    grit = band(noise(1.1), 1800, 7000) * np.exp(-t / .05) * .10
    body = thud * .72 + knock * .52 + slap * 1.15 + iron * .36 + grit
    for n, share in ((1, .22), (2, .09)):       # plate_at(): it bounces every pi/38 of a second
        late = int(n * np.pi / 38 * RATE); body[late:] += share * (knock * .5 + iron * .5 + slap * .5)[:-late]
    return body

def opening():
    """A real gym and no music: iron, rubber, steel and the room they are in."""
    mix = Mix(HOLD + 2)
    mix.add(TOSS, struck([(1420, 1, .20), (2310, .8, .15), (3890, .4, .09)], .6, .0004), .15, room=.6)      # flicked like a coin
    for i, hit in enumerate(HITS):
        mix.add(hit - .22, rush(.235, 120, 900, .95, 4), .16, room=.1); body = plate(i / 2 + .3)
        clang = struck([(f, a, d) for f, a, d in [(412, .9, .10), (655, 1, .115), (1038, .8, .10), (1571, .6, .085), (2204, .4, .07), (3105, .25, .05)]], 1.1, .0005)
        rattle = np.zeros_like(body)
        for k, late in enumerate((.055, .098, .131, .157)): j = int(late * RATE); rattle[j:] += clang[:-j] * .30 * .62 ** k
        mix.add(hit, body + clang * .42 + rattle, (.66, .84, 1.08)[i], pan=(-.15, .15, 0)[i], room=.17)
    # The medal threads on: 3.2 turns left, slowing (medal_at). One tick for every eighth of a turn.
    left = lambda s: 3.2 * (1 - np.clip((s - BACK) / (LOCK - BACK), 0, 1)) ** 1.55
    steps = np.linspace(THREAD - .10, LOCK - .035, 20000)
    for at in steps[1:][np.diff(np.floor(left(steps) * 8)) != 0]: mix.add(at, struck([(1650, 1, .012), (1650 * 1.58, .6, .009), (1650 * 2.3, .3, .006)], .08, .0002), .13, room=.3)
    # It locks: a hard click, the weight of the whole stack, and the steel ringing on while the ring lights.
    mix.add(LOCK, band(noise(.06), 900, 7000) * np.exp(-clock(.06) / .006), .5)
    mix.add(LOCK, plate(1)[:int(.8 * RATE)] * np.exp(-clock(.8) / .16), .95, room=.5)
    mix.add(LOCK, struck([(655, 1, .5), (1038, .7, .42), (1571, .5, .3), (2204, .3, .2)], 1.4), .22, room=.8)
    return mix

def leaving():
    """The air of the room as the doors open into daylight."""
    mix = Mix(END - GO + 1.1); mix.add(0, rush(.74, 160, 3800, .6, 1.7), .4, room=.6); return mix

def finish(mix, peak):
    """A concrete room, then level. The curve keeps the slams loud without letting them break up."""
    t = clock(.9); walls = np.stack([band(noise(.9), 180, 4200) * np.exp(-t / .17) * attack(t, .004) for _ in range(2)], 1); walls /= np.sqrt((walls ** 2).sum(0))
    out = mix.dry + np.stack([fftconvolve(mix.room[:, i], walls[:, i])[:len(mix.dry)] for i in (0, 1)], 1)
    out = sosfilt(butter(2, 32, 'high', fs=RATE, output='sos'), out, axis=0); out = np.tanh(out / np.abs(out).max() * 1.7); out *= peak / np.abs(out).max()
    end = int(.25 * RATE); out[-end:] *= (np.cos(np.linspace(0, np.pi, end))[:, None] + 1) / 2; return out
def save(path, sound):
    with wave.open(path, 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(RATE); f.writeframes((sound * 32767).round().astype('<i2').tobytes())
    print(path, f'{len(sound) / RATE:.2f} s', os.path.getsize(path) // 1024, 'KB')
if __name__ == '__main__':
    save(os.path.join(sys.argv[1], 'intro_open.wav'), finish(opening(), .72)); save(os.path.join(sys.argv[1], 'intro_leave.wav'), finish(leaving(), .30))
