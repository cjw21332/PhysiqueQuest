'use client';
import { useEffect, useRef } from 'react';

/** Frames from scripts/bar.py: 21 for each plate, then 21 for the medal. The last one is the fully loaded bar. */
const COUNT = 84, LAST = COUNT - 1, REST = [LAST, 0, 20, 41, 62];
/** Sideways, the bar stands this share of the screen further right than it was rendered, clear of the words. The first picture does the same in site.css. */
const ASIDE = .085;
const file = (set: 'wide' | 'tall', n: number) => `/bar/${set}/${String(n).padStart(3, '0')}.webp`;

const panels = [
  { title: 'It all adds up.', text: 'PhysiqueQuest is a training and food app for Android, with an AI coach inside. It plans your week, logs what you lift and eat, and keeps count of the days you showed up.' },
  { title: 'Everyone starts with an empty bar.', text: 'Tell the app your goal, your equipment and your schedule. It builds from there.' },
  { title: 'Add your training.', text: 'Every session arrives with exercises, sets, reps and suggested weights. Change anything you like.' },
  { title: 'Add your food.', text: 'Take a photo, scan a label or search. Check the estimate, then save it.' },
  { title: 'Add the days you showed up.', text: 'Streaks, quests and a weekly leaderboard keep the count for you.' },
  { title: 'That is the whole quest.', text: 'No shortcut, no secret. The same small work, finally counted.' },
];

/** Which frame belongs to a place in the scroll, where 1 is one panel. The first step unloads the bar; each later one adds a part, then rests. */
function frameAt(place: number) {
  if (place < 1) return LAST * (1 - Math.min(1, Math.max(0, (place - .08) / .8)));
  const step = Math.min(panels.length - 2, Math.floor(place - .2)), part = Math.min(1, Math.max(0, (place - .2 - step) / .7));
  return step < 1 ? 0 : (step - 1) * 21 + part * 20;
}

/** The opening plays by itself once, as soon as enough frames are here: the bar empties, then each part goes on. Scrolling takes over at any moment. */
const OPENING = 5;
function opening(time: number) {
  const ease = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  if (time < 1.1) return LAST * (1 - ease(time / 1));
  const part = Math.min(3, Math.floor((time - 1.1) / .95));
  return part * 21 + 20 * ease((time - 1.1 - part * .95) / .8);
}

/* eslint-disable @next/next/no-img-element */
export default function Stage() {
  const track = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const section = track.current!, view = canvas.current!, pen = view.getContext('2d')!;
    const upright = matchMedia('(max-aspect-ratio: 4/5)');
    let files: (Blob | undefined)[] = [], now = LAST, drawn = -1, tick = 0, drop = 0, sunk = 0, lower = 0, set: 'wide' | 'tall' = 'wide', round = 0, busy = 0;
    let show = -1, seen = 0, played = false; // seconds into the opening, or -1 when the scroll is in charge
    const ready = new Map<number, ImageBitmap>(), asked = new Set<number>();

    /** The nearest frame that is ready, so the bar moves before everything is loaded. */
    const nearest = (n: number) => [...ready.keys()].reduce((a, b) => a < 0 || Math.abs(b - n) < Math.abs(a - n) ? b : a, -1);
    /** Unpacks the frames around this one off the main thread, nearest first, and lets go of the ones far away. */
    function unpack() {
      const n = Math.round(now), mine = round;
      for (const [i, image] of ready) if (Math.abs(i - n) > 12 && i !== drawn) { image.close(); ready.delete(i); }
      const next = files.reduce<number>((a, file, i) => file && !ready.has(i) && !asked.has(i) && Math.abs(i - n) <= 9 && (a < 0 || Math.abs(i - n) < Math.abs(a - n)) ? i : a, -1);
      if (next < 0 || busy > 3) return;
      busy++; asked.add(next);
      createImageBitmap(files[next]!).then(image => { if (mine === round) { ready.set(next, image); draw(); } else image.close(); }, () => { files[next] = undefined; }).finally(() => { busy--; asked.delete(next); unpack(); });
      unpack();
    }
    function draw(force = false) {
      const n = nearest(Math.round(now)); const low = Math.round(sunk * view.height / view.clientHeight);
      if (n < 0 || (n === drawn && low === lower && !force)) return;
      const image = ready.get(n)!, w = view.width, h = view.height; drawn = n; lower = low;
      // Upright, the bar stands at the bottom, as wide as the screen. Sideways, it is as large as fits and leaves the screen on the right.
      const scale = set === 'tall' ? w / image.width : Math.min(w / image.width, h / image.height), iw = image.width * scale, ih = image.height * scale;
      pen.clearRect(0, 0, w, h); pen.drawImage(image, set === 'tall' ? 0 : w + iw * ASIDE - iw, h - ih + low, iw, ih);
      section.dataset.live = '';
    }
    function step(time: number) {
      tick = 0;
      const box = section.getBoundingClientRect(), pace = (box.height - innerHeight) / (panels.length - 1), place = Math.min(panels.length - 1, Math.max(0, -box.top / pace));
      section.dataset.at = String(Math.round(place));
      if (show >= 0) { show += Math.min(.05, Math.max(0, time - seen) / 1000); seen = time; if (place > .02 || show > OPENING) show = -1; }
      const goal = show >= 0 ? opening(show) : frameAt(place); sunk = drop * Math.min(1, Math.max(0, (.85 - place) / .35)); // it rises once the first words are gone
      now += (goal - now) * (show >= 0 ? .5 : .22); if (Math.abs(goal - now) < .3) now = goal;
      unpack(); draw(); section.toggleAttribute('data-moving', Math.abs(now - REST.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a)) > 1); if (now !== goal || show >= 0) wake();
    }
    const wake = () => { if (!tick) tick = requestAnimationFrame(step); };
    function size() {
      const ratio = Math.min(devicePixelRatio, 1.5); view.width = Math.round(view.clientWidth * ratio); view.height = Math.round(view.clientHeight * ratio);
      // Upright, the full bar's top edge is 39% down its picture. If the first words reach further, the bar starts lower and rises as they leave.
      const words = section.querySelector('.panel > div')!.getBoundingClientRect(), tall = view.clientWidth * 1300 / 800;
      drop = set === 'tall' ? Math.max(0, words.bottom - section.querySelector('.stage-view')!.getBoundingClientRect().top + 20 - (section.querySelector<HTMLElement>('.stage-view')!.clientHeight - tall * .61)) : 0;
      sunk = section.dataset.at === '0' ? drop : 0; section.style.setProperty('--drop', `${drop}px`); draw(true); wake();
    }
    /** First the bar at rest, then every fourth frame, which is enough to start moving, then the rest in the order they play. */
    async function load() {
      const mine = ++round; set = upright.matches ? 'tall' : 'wide'; files = []; drawn = -1; ready.forEach(image => image.close()); ready.clear();
      const order = [...new Set([...REST, ...[...Array(COUNT).keys()].filter(n => n % 4 === 2), ...Array(COUNT).keys()])];
      let coming = order.filter((n, i) => i < REST.length || n % 4 === 2).length;
      const fetchNext = async () => {
        for (let n = order.shift(); n !== undefined && mine === round; n = order.shift()) {
          try { const answer = await fetch(file(set, n)); if (answer.ok && mine === round) { files[n] = await answer.blob(); unpack(); } } catch { /* a missing frame is skipped: the nearest one stands in */ }
          if (--coming === 0 && mine === round && !played) { played = true; show = 0; seen = performance.now(); wake(); }
        }
      };
      size(); await Promise.all(Array.from({ length: 12 }, fetchNext));
    }
    const start = () => void load();
    start(); addEventListener('scroll', wake, { passive: true }); addEventListener('resize', size); upright.addEventListener('change', start);
    return () => { round++; cancelAnimationFrame(tick); removeEventListener('scroll', wake); removeEventListener('resize', size); upright.removeEventListener('change', start); };
  }, []);

  return (
    <section className="stage" ref={track} data-at="0" aria-label="What PhysiqueQuest does">
      <div className="stage-view">
        <picture className="stage-first">
          <source media="(max-aspect-ratio: 4/5)" srcSet={file('tall', LAST)} />
          <img src={file('wide', LAST)} alt="" fetchPriority="high" />
        </picture>
        <canvas ref={canvas} aria-hidden="true" />
        {panels.map(({ title, text }, i) => {
          const Title = i ? 'h2' : 'h1';
          return (
            <div className="panel" data-panel={i} key={title}>
              <div>
                <Title>{title}</Title>
                <p>{text}</p>
                {i === 0 && <div className="ask"><a className="button" href="#early-access">Request early access</a><span>Free, and by invitation while we test.</span></div>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
