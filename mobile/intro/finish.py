"""Step 3 of the intro: light, colour and the film file. python mobile/intro/finish.py stills <exr> <png> ... | film <folder> <mp4> [quality]"""
import os, sys
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
BACK = np.array([0x0b, 0x0f, 0x15]) / 255
linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
encoded = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
def tone(c):
    """Soft shoulder above .6 that keeps the hue, so bright greens stay green."""
    top = c.max(2, keepdims=True); k = np.where(top > .6, .6 + .4 * (1 - np.exp(-(top - .6) / .4)), top) / np.maximum(top, 1e-6)
    out = c * k; white = np.clip((top - 1.2) / 6, 0, .55); return out * (1 - white) + white
FPS, HOLD, GO, END, SPARE, LOOP, CREAM = 60, 2.60, 2.78, 3.22, 30, 60, linear(np.array([0xfa, 0xf7, 0xf1]) / 255)
GRAIN = np.random.default_rng(5).normal(0, .55 / 255, (1920, 1080, 1))      # the same on every frame: it hides banding and costs the film nothing
def smooth(x, a=0., b=1.): x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)
def read(path): raw = cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32); return raw[..., 2::-1], raw[..., 3:]
def frame(path, number=0, extra=0):
    c, a = read(path); c = c + extra
    h, w = c.shape[:2]; bloom = np.zeros_like(c); hot = np.minimum(np.clip(c - .9, 0, None), 12)
    for size, share in ((.006, .10), (.02, .07), (.06, .05), (.16, .03)):
        step = max(1, int(size * w / 6)); small = cv2.resize(hot, (w // step, h // step), interpolation=cv2.INTER_AREA) if step > 1 else hot      # a wide glow needs no detail
        bloom += share * cv2.resize(cv2.GaussianBlur(small, (0, 0), size * w / step), (w, h), interpolation=cv2.INTER_CUBIC)
    v, u = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]; y = np.abs(v)[..., None]; fade = 1 - np.clip((y - .78) / .22, 0, 1) ** 1.6
    out = (c + bloom) * fade + linear(BACK) * (1 - a * fade)
    leaving = (number / FPS - GO) / (END - GO)
    if leaving > 0:                         # daylight: it opens from the medal and ends as the app's own background
        far = np.hypot(u * w / h, v)[..., None]; reach = 1.9 * np.clip(leaving, 0, 1) ** 1.7
        out = out * (1 + 5 * leaving ** 2) + CREAM * 1.4 * smooth(reach * 1.25 - far, -.25, .35) * leaving ** .5
        day = np.maximum(smooth(reach - far, -.10, .30), smooth(leaving, .72, .92)); return np.clip(encoded(tone(out)) * (1 - day) + encoded(CREAM) * day, 0, 1)
    return np.clip(encoded(tone(out)) + GRAIN[:h, :w], 0, 1)

def film(folder, target, quality):
    """H.264 that budget phones decode in hardware: 1080x1920, 60 frames, level 4.2, no sound. Colours are converted here, not guessed.

    0 to HOLD plays once and stands still until GO, then leaves by END. SPARE frames of plain daylight follow, for a phone that stops
    late. Then comes a loop of LOOP frames in which the ring breathes: IntroOverlay.kt jumps there while the app is still loading.
    Every jump lands on a key frame.
    """
    import glob, subprocess
    still, leave, end = round(HOLD * FPS), round(GO * FPS), round(END * FPS)
    name = lambda n: os.path.join(folder, f'{n:04d}.exr'); h, w = cv2.imread(name(0), cv2.IMREAD_UNCHANGED).shape[:2]
    ring = read(os.path.join(folder, 'ring', f'{still:04d}.exr'))[0]
    shots = [(name(still if still <= n < leave else n), n, 0) for n in range(end)] + [(name(end - 1), end - 1, 0)] * SPARE + [(name(still), still, .55 * (1 - np.cos(2 * np.pi * k / LOOP)) / 2) for k in range(LOOP)]
    run = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', f'{w}x{h}', '-r', str(FPS), '-i', '-', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
        '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.2', '-preset', 'veryslow', '-crf', quality, '-bf', '2', '-x264-params', 'keyint=60:min-keyint=1:aq-mode=3', '-force_key_frames', f'{leave / FPS},{(end + SPARE) / FPS}', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-an', '-movflags', '+faststart', target], stdin=subprocess.PIPE)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(5) as pool:
        for at in range(0, len(shots), 10):
            for picture in pool.map(lambda s: (frame(s[0], s[1], s[2] * ring) * 65535 + .5).astype(np.uint16).tobytes(), shots[at:at + 10]): run.stdin.write(picture)
    run.stdin.close(); assert run.wait() == 0; print(target, len(shots), 'frames', os.path.getsize(target) // 1024, 'KB')
if __name__ == '__main__' and sys.argv[1] == 'film': film(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else '18')
if __name__ == '__main__' and sys.argv[1] == 'stills':
    for src, dst in zip(sys.argv[2::2], sys.argv[3::2]): cv2.imwrite(dst, (frame(src, int(os.path.basename(src)[:4]))[..., ::-1] * 255 + .5).astype(np.uint8))
if __name__ == '__main__' and sys.argv[1] == 'start':
    """The first picture, for the phone's start screen and for the moment before the film's own first frame."""
    folder, res = sys.argv[2], sys.argv[3]; first = os.path.join(folder, '0000.exr'); picture = (frame(first)[..., ::-1] * 255 + .5).astype(np.uint8)
    h, w = picture.shape[:2]; cv2.imwrite(os.path.join(res, 'drawable-nodpi/intro_first.webp'), picture, [cv2.IMWRITE_WEBP_QUALITY, 92])
    half = w * 144 // 360; v, u = np.mgrid[-half:half, -half:half]; edge = np.clip(w * 96 / 360 * 1.012 - np.hypot(u, v), 0, 1)[..., None]     # 288dp square, the medal 192dp wide
    cv2.imwrite(os.path.join(res, 'drawable-xxhdpi/launch_medal.webp'), np.dstack([picture[h // 2 - half:h // 2 + half, w // 2 - half:w // 2 + half], (edge * 255).astype(np.uint8)]), [cv2.IMWRITE_WEBP_QUALITY, 92])
