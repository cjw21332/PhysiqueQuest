'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { followPlate, PLATE_CM, type Gray } from '../../lib/barPath';
import { bodyScale, reviewMovement, sceneCuts, torsoLine, type Joint, type Rep, type Review, type Sample } from '../../lib/movementReview';
import { resolveTrackingConfig } from '../../../backend/src/pose-tracker/exercise-registry';
import { trackingRow } from '../../lib/exerciseLookup';
import { isPatternId, patternSpec } from '../../../shared/exerciseEngine';
import { titleCase } from '../../lib/titleCase';
import { TrendLine } from '../../components/Charts';
import { Icon } from '../Home/icons';
import ExercisePicker from './ExercisePicker';
import './manual-session.css';
import './video-breakdown.css';

export type ReviewExercise = { exerciseId: string; name: string; equipment: string };
const SHOT_MS = 80, SHOT_SIDE = 640, GRAY_SIDE = 480, MAX_SECONDS = 60, CHUNK = 24;
/** Lines drawn on the footage. Lime needs its dark edge to read on bright gyms. */
const LINE = { path: '#c4e84b', torso: '#ffffff', edge: 'rgba(31,36,33,.75)', guide: 'rgba(255,255,255,.85)' };
const UNREADABLE = 'This video could not be read on your phone. Try an MP4 recording.';
/** Equipment that can carry round plates. Anything else is measured from the body. */
const PLATES = /barbell|smith|trap|ez.?bar|olympic|plate|sled|lever|t.?bar|machine/i;

/** `image` is a promise because stills finish compressing out of order; their place in the list must not depend on that. */
type Shot = { t: number; image: Promise<Blob>; change: number };
type Capture = { shots: Shot[]; samples: Sample[]; width: number; height: number };
type Result = { review: Review; samples: Sample[]; width: number; height: number; /** No form rules of its own: reps, speed and range only. */ general: boolean };
type Row = { label: string; value: (rep: Rep) => string; ok?: (rep: Rep) => boolean };
type PoseReply = { type: string; frame?: { landmarks: Joint[] } };

/** A pose model in its own worker, one frame at a time. `find` gives null when nobody is seen, undefined when the model failed. */
async function openPose() {
  const worker = new Worker(new URL('../../workers/pose.worker.ts', import.meta.url));
  let settle: ((reply: PoseReply) => void) | null = null;
  worker.onmessage = event => settle?.(event.data);
  worker.onerror = () => settle?.({ type: 'error' });
  const ask = (message: unknown, transfer: Transferable[], limit: number) => new Promise<PoseReply>(resolve => {
    const timer = setTimeout(() => resolve({ type: 'error' }), limit);
    settle = reply => { clearTimeout(timer); resolve(reply); };
    worker.postMessage(message, transfer);
  });
  if ((await ask({ type: 'init', baseUrl: location.origin, model: 'full' }, [], 60000)).type !== 'ready') { worker.terminate(); throw new Error('The body tracker could not start on this phone. Close other apps and try again.'); }
  return { close: () => worker.terminate(), find: async (shot: Shot) => { const bitmap = await shot.image.then(image => createImageBitmap(image)).catch(() => null); if (!bitmap) return null; const reply = await ask({ type: 'generic-frame', bitmap, timestamp: Math.round(shot.t) }, [bitmap], 20000); return reply.type === 'error' ? undefined : reply.frame?.landmarks ?? null; } };
}

/** Plays the clip once and keeps small stills. Jumping to each frame instead takes several times longer on a phone. */
function takeShots(video: HTMLVideoElement, onShot: (shot: Shot) => void, signal: AbortSignal) {
  const scale = Math.min(1, SHOT_SIDE / Math.max(video.videoWidth, video.videoHeight)), sheet = document.createElement('canvas');
  sheet.width = Math.round(video.videoWidth * scale); sheet.height = Math.round(video.videoHeight * scale);
  const ctx = sheet.getContext('2d')!, tiny = document.createElement('canvas'); tiny.width = tiny.height = 16;
  const small = tiny.getContext('2d', { willReadFrequently: true })!; small.imageSmoothingQuality = 'high';
  let before: Uint8ClampedArray | null = null;
  /** How much the picture differs from the last one, to spot cuts. */
  const change = () => { small.drawImage(sheet, 0, 0, 16, 16); const now = small.getImageData(0, 0, 16, 16).data; let sum = 0; if (before) for (let i = 0; i < now.length; i++) sum += Math.abs(now[i] - before[i]); before = now; return sum / 768; };
  return new Promise<void>((resolve, reject) => {
    let last = -Infinity, over = false, idle: ReturnType<typeof setTimeout>;
    const finish = () => { over = true; if (!signal.aborted) video.pause(); clear(); resolve(); };
    const fail = () => { clear(); reject(new Error(UNREADABLE)); };
    const alive = () => { clearTimeout(idle); idle = setTimeout(() => (last > 0 ? finish() : fail()), 8000); };
    const clear = () => { clearTimeout(idle); video.removeEventListener('ended', finish); video.removeEventListener('error', fail); };
    const frame = (_: number, info: { mediaTime: number }) => {
      if (over || signal.aborted) { finish(); return; }
      alive();
      const t = info.mediaTime * 1000;
      if (t - last >= SHOT_MS - 8) {
        last = t; ctx.drawImage(video, 0, 0, sheet.width, sheet.height);
        onShot({ t, change: change(), image: new Promise((done, lost) => { sheet.toBlob(image => (image ? done(image) : lost(new Error('Still lost'))), 'image/jpeg', 0.85); }) });
      }
      if (info.mediaTime >= MAX_SECONDS) finish(); else video.requestVideoFrameCallback(frame);
    };
    video.addEventListener('ended', finish); video.addEventListener('error', fail);
    video.currentTime = 0; alive(); video.requestVideoFrameCallback(frame);
    // A pause arriving from elsewhere rejects the first request; that is not a broken video.
    void video.play().catch(() => { if (!over && !signal.aborted) video.play().catch(fail); });
  });
}

async function toGray(shots: Shot[], width: number, height: number): Promise<Gray[]> {
  const sheet = document.createElement('canvas'); sheet.width = width; sheet.height = height;
  const ctx = sheet.getContext('2d', { willReadFrequently: true })!, out: Gray[] = [];
  for (const shot of shots) {
    const bitmap = await shot.image.then(image => createImageBitmap(image)).catch(() => null);
    // A lost still repeats the previous picture, so the frames keep matching the readings.
    if (bitmap) { ctx.drawImage(bitmap, 0, 0, width, height); bitmap.close(); }
    const rgba = ctx.getImageData(0, 0, width, height).data, data = new Uint8Array(width * height);
    for (let i = 0, p = 0; p < data.length; i += 4, p++) data[p] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    out.push({ data, width, height });
  }
  return out;
}

/** One word or two per failed rep; colour never carries it alone. */
const CALL: Partial<Record<Rep['faults'][number], string>> = { hitch: 'Weight dropped', depth: 'Too high', range: 'Cut short', lockout: 'Not finished', swing: 'Body swing', body_line: 'Hips out of line' };
const callOf = (rep: Rep) => (rep.good ? 'Good' : CALL[rep.faults.find(id => CALL[id]) ?? 'range'] ?? 'Check');
const sampleAt = (samples: Sample[], time: number) => { const after = samples.findIndex(sample => sample.t > time); return after < 0 ? samples.length - 1 : Math.max(0, after - 1); };
const repAt = (reps: Rep[], now: number) => Math.max(0, reps.filter(rep => rep.start <= now).length - 1);

/** Draws the path, the start line and the torso for one moment. `u` is one screen pixel. */
function drawLines(ctx: CanvasRenderingContext2D, stage: { width: number; height: number }, u: number, { review, samples, width, height }: Result, time: number) {
  const { reps, path, torso, guide } = review, k = stage.width / width;
  ctx.clearRect(0, 0, stage.width, stage.height);
  ctx.lineCap = ctx.lineJoin = 'round';
  const now = sampleAt(samples, time), index = repAt(reps, now), rep = reps[index], next = reps[index + 1]?.start ?? samples.length;
  if (!rep || rep.start > now) return;
  // Readings are 80 ms apart; blend towards the next one so the markers sit on the moving video.
  const ahead = Math.min(samples.length - 1, now + 1), share = ahead > now ? Math.max(0, Math.min(1, (time - samples[now].t) / (samples[ahead].t - samples[now].t))) : 0;
  const blend = (a: { x: number; y: number }, b?: { x: number; y: number } | null) => (b ? { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share } : a);
  const dot = (x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r * u, 0, 7); ctx.fill(); };
  const line = (color: string, size: number, trace: () => void) => { for (const [ink, wide] of [[LINE.edge, size + 2.5], [color, size]] as const) { ctx.strokeStyle = ink; ctx.lineWidth = wide * u; ctx.beginPath(); trace(); ctx.stroke(); } };

  const origin = path[rep.start], here = path[now], load = here && blend(here, path[ahead]);
  if (origin && guide !== 'anchor') {
    const stretch = path.slice(rep.start, rep.top + 1).flatMap(point => (point ? [guide === 'horizontal' ? point.x : point.y] : [])), low = Math.min(...stretch) * k - 24 * u, high = Math.max(...stretch) * k + 24 * u;
    ctx.setLineDash([6 * u, 6 * u]); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = LINE.guide; ctx.beginPath();
    if (guide === 'horizontal') { ctx.moveTo(low, origin.y * k); ctx.lineTo(high, origin.y * k); } else { ctx.moveTo(origin.x * k, low); ctx.lineTo(origin.x * k, high); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  // The body is not read on every sample, so show the latest reading.
  let at = now;
  while (at > now - 4 && at > 0 && torso[at] === null) at--;
  const ends = torso[at] === null || now > rep.top ? null : torsoLine(samples[at].body), later = ends && at === now ? torsoLine(samples[ahead].body) : null;
  if (ends) {
    const [a, b] = ends.map((end, i) => { const point = blend(end, later?.[i]); return { x: point.x * k, y: point.y * k }; });
    line(LINE.torso, 3, () => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); });
    for (const end of [a, b]) { dot(end.x, end.y, 5.5, LINE.edge); dot(end.x, end.y, 4, LINE.torso); }
  }
  line(LINE.path, 3.5, () => {
    let pen = false;
    for (let i = rep.start; i <= Math.min(now, next - 1); i++) { const point = path[i]; if (point) { if (pen) ctx.lineTo(point.x * k, point.y * k); else ctx.moveTo(point.x * k, point.y * k); } pen = Boolean(point); }
    if (load && pen) ctx.lineTo(load.x * k, load.y * k);
  });
  if (load) { dot(load.x * k, load.y * k, 8, LINE.edge); dot(load.x * k, load.y * k, 6, LINE.path); }
}

export default function VideoBreakdown({ src, exercises, heightCm, onError }: { src: string; exercises: ReviewExercise[]; heightCm?: number; onError: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null), frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number; seconds: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [exercise, setExercise] = useState<ReviewExercise | null>(exercises.length === 1 ? exercises[0] : null);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [problem, setProblem] = useState('');
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  /** The rep on screen: it follows the video, or the one the person picked. */
  const [picked, setPicked] = useState(0);
  /** Tenths of a second, so the labels redraw ten times a second and not sixty. */
  const [tenth, setTenth] = useState(0);
  const stopAt = useRef(Infinity), chips = useRef<HTMLDivElement>(null);
  const fail = useRef(onError);
  fail.current = onError;

  // Reading the video starts at once; naming the exercise happens meanwhile.
  useEffect(() => {
    const source = video.current;
    if (!source) return;
    const stop = new AbortController(), readers: Awaited<ReturnType<typeof openPose>>[] = [];
    const run = async () => {
      if (source.readyState < 1) await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(UNREADABLE)), 15000);
        source.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, { once: true }); source.addEventListener('error', () => { clearTimeout(timer); reject(new Error(UNREADABLE)); }, { once: true });
        // Android loads nothing until playback is asked for, whatever `preload` says.
        void source.play().catch(() => undefined);
      });
      if (!source.videoWidth || !Number.isFinite(source.duration)) throw new Error(UNREADABLE);
      const seconds = Math.min(MAX_SECONDS, source.duration), scale = GRAY_SIDE / Math.max(source.videoWidth, source.videoHeight), width = Math.round(source.videoWidth * scale), height = Math.round(source.videoHeight * scale);
      setSize({ width: source.videoWidth, height: source.videoHeight, seconds });
      const shots: Shot[] = [], bodies: (Joint[] | null)[] = [], expected = Math.max(1, seconds * 1000 / SHOT_MS);
      let read = 0, next = 0, filming = true, wake: (() => void)[] = [];
      const stir = () => { const all = wake; wake = []; all.forEach(resolve => resolve()); };
      const film = takeShots(source, shot => { shots.push(shot); stir(); }, stop.signal).finally(() => { filming = false; stir(); });
      const missed: number[] = [];
      const see = async (reader: (typeof readers)[number], i: number) => {
        const body = await reader.find(shots[i]);
        bodies[i] = body?.length ? body.map(joint => ({ x: joint.x * width, y: joint.y * height, visibility: joint.visibility })) : null;
        return body !== undefined;
      };
      // Two readers take turns with short stretches, so each still sees continuous movement.
      const work = async () => {
        const reader = await openPose(); readers.push(reader);
        while (!stop.signal.aborted) {
          const start = next; next += CHUNK;
          for (let i = start; i < start + CHUNK && !stop.signal.aborted; i++) {
            while (i >= shots.length && filming && !stop.signal.aborted) await new Promise<void>(resolve => { wake.push(resolve); });
            if (i >= shots.length) return;
            if (!await see(reader, i)) missed.push(i);
            if (++read % 5 === 0) setProgress(Math.min(99, Math.round(read / Math.max(shots.length, filming ? expected : 0) * 100)));
          }
        }
      };
      await Promise.all([film, ...Array.from({ length: (navigator.hardwareConcurrency ?? 4) >= 6 ? 2 : 1 }, work)]);
      // A phone short on memory can lose one reader; a fresh one picks up what it dropped.
      if (missed.length && !stop.signal.aborted) { readers.splice(0).forEach(reader => reader.close()); const reader = await openPose(); readers.push(reader); for (const i of missed.sort((a, b) => a - b)) if (!stop.signal.aborted) await see(reader, i); }
      if (stop.signal.aborted) return;
      const cuts = sceneCuts(shots.map(shot => shot.change));
      setCapture({ shots, samples: shots.map((shot, index) => ({ t: shot.t, body: bodies[index] ?? null, cut: cuts[index] })), width, height });
    };
    run().catch(error => { if (!stop.signal.aborted) fail.current(error instanceof Error ? error.message : UNREADABLE); }).finally(() => readers.forEach(reader => reader.close()));
    return () => { stop.abort(); source.pause(); readers.forEach(reader => reader.close()); };
  }, [src]);

  useEffect(() => {
    if (!capture || !exercise) return;
    let active = true;
    const measure = async () => {
      const native = resolveTrackingConfig(await trackingRow(exercise).catch(() => exercise)).nativePattern, pattern = isPatternId(native) ? native : null, { width, height, shots } = capture;
      if (pattern && patternSpec(pattern).mode === 'hold') throw new Error(`${titleCase(exercise.name)} is a hold, so there are no reps to measure. Pick another exercise if this is not the one.`);
      if (capture.samples.filter(sample => sample.body).length < capture.samples.length * 0.4) throw new Error('Your body is hard to see in this video. Film in good light with your whole body in view.');
      const scale = bodyScale(capture.samples, heightCm ?? 170);
      if (!scale) throw new Error('Your body is hard to see in this video. Film in good light with your whole body in view.');
      const carriers = pattern === 'squat' || pattern === 'lunge' ? [11, 12] : [15, 16];
      const load = capture.samples.map(({ body }) => { const pair = body ? carriers.map(index => body[index]).filter(joint => (joint.visibility ?? 0) > 0.3) : []; return pair.length ? { x: pair.reduce((sum, p) => sum + p.x, 0) / pair.length, y: pair.reduce((sum, p) => sum + p.y, 0) / pair.length } : null; });
      const plate = PLATES.test(exercise.equipment) ? followPlate(await toGray(shots, width, height), load, 0.288 * (heightCm ?? 170) / scale, scale) : null;
      if (!active) return;
      const samples = capture.samples.map((sample, index) => ({ ...sample, bar: plate?.points[index] ?? null }));
      const review = reviewMovement(samples, pattern, plate ? { cmPerPx: PLATE_CM / 2 / plate.radius, plateRadius: plate.radius } : { cmPerPx: scale });
      if (!review.reps.length) throw new Error(`No full reps of ${titleCase(exercise.name)} were found. Check the exercise, or film from another angle.`);
      if (video.current) video.current.currentTime = samples[review.reps[0].start].t / 1000;
      setPicked(0);
      setResult({ review, samples, width, height, general: !pattern });
    };
    setProblem(''); setResult(null);
    // Let the screen show the choice before the heavy work starts.
    const timer = setTimeout(() => { measure().catch(error => { if (active) { setExercise(null); setProblem(error instanceof Error ? error.message : UNREADABLE); } }); }, 50);
    return () => { active = false; clearTimeout(timer); };
  }, [capture, exercise, heightCm]);

  const title = exercise ? titleCase(exercise.name) : '';
  const paint = useCallback(() => {
    const board = canvas.current, source = video.current, box = frame.current;
    if (!board || !source || !box || !result) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1), width = Math.round(box.clientWidth * ratio), height = Math.round(box.clientHeight * ratio);
    if (board.width !== width || board.height !== height) { board.width = width; board.height = height; }
    drawLines(board.getContext('2d')!, { width, height }, ratio, result, source.currentTime * 1000);
    setTenth(Math.round(source.currentTime * 10));
  }, [result]);
  useEffect(() => {
    if (!result) return;
    let id = 0;
    const loop = () => {
      const at = video.current?.currentTime ?? 0;
      if (at >= stopAt.current) { stopAt.current = Infinity; video.current?.pause(); }
      setPicked(repAt(result.review.reps, sampleAt(result.samples, at * 1000)));
      paint(); id = requestAnimationFrame(loop);
    };
    if (playing) loop(); else paint();
    const source = video.current, resize = new ResizeObserver(paint);
    source?.addEventListener('seeked', paint); if (frame.current) resize.observe(frame.current);
    return () => { cancelAnimationFrame(id); source?.removeEventListener('seeked', paint); resize.disconnect(); };
  }, [result, playing, paint]);
  // The exercise is often picked far down the list; the video, then the result, start at the top.
  useEffect(() => { frame.current?.closest('.k-scroll')?.scrollTo({ top: 0 }); }, [exercise, result]);
  // Sideways only: moving the page would take the video off screen.
  useEffect(() => { const row = chips.current, chip = row?.children[picked] as HTMLElement | undefined; if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2; }, [picked, result]);
  useEffect(() => { if (video.current && result) video.current.playbackRate = slow ? 0.5 : 1; }, [slow, result]);

  const review = result?.review, reps = review?.reps ?? [], fix = review?.fixFirst, samples = result?.samples ?? [], good = reps.filter(rep => rep.good).length;
  const seconds = size?.seconds ?? 0, now = tenth / 10, at = samples.length ? sampleAt(samples, now * 1000) : 0;
  const play = () => { void video.current?.play().catch(() => undefined); };
  const toggle = () => { const source = video.current; if (!source) return; stopAt.current = Infinity; if (!source.paused) { source.pause(); return; } if (source.currentTime >= source.duration - 0.05) source.currentTime = 0; play(); };
  const seek = (time: number) => { const source = video.current; if (!source) return; stopAt.current = Infinity; source.currentTime = time; setPicked(repAt(reps, sampleAt(samples, time * 1000))); };
  const from = (index: number) => Math.max(0, samples[reps[index].start].t / 1000);
  const pick = (index: number) => { video.current?.pause(); seek(from(index)); setPicked(index); };
  /** Plays one rep, up to the next one or two seconds past its top. */
  const watch = (index: number) => {
    seek(Math.max(0, from(index) - 0.3)); stopAt.current = Math.min(index + 1 < reps.length ? from(index + 1) : Infinity, samples[reps[index].top].t / 1000 + 2);
    frame.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); play();
  };
  const change = () => { video.current?.pause(); setExercise(null); setResult(null); };

  const show = (value: number | null, digits: number, unit = '') => (value === null ? 'Hidden' : `${value.toFixed(digits)}${unit}`);
  const rows: Row[] = review ? [
    { label: 'Average speed', value: rep => show(rep.meanSpeed, 2, ' m/s') }, { label: 'Top speed', value: rep => show(rep.peakSpeed, 2, ' m/s') },
    { label: 'Lifting time', value: rep => show(rep.seconds, 1, ' sec') }, { label: 'Lowering time', value: rep => (rep.lowerSeconds === null ? 'Not seen' : show(rep.lowerSeconds, 1, ' sec')), ok: rep => !rep.faults.includes('dropped') },
    { label: 'Distance moved', value: rep => show(rep.travelCm, 0, ' cm'), ...(reps.some(rep => rep.rangeDeg !== null) ? {} : { ok: (rep: Rep) => !rep.faults.includes('range') }) },
    ...(reps.some(rep => rep.rangeDeg !== null) ? [{ label: 'Range of motion', value: (rep: Rep) => show(rep.rangeDeg, 0, '°'), ok: (rep: Rep) => !rep.faults.includes('range') }] : []),
    ...(review.anchor ? [{ label: `${review.anchor} movement`, value: (rep: Rep) => show(rep.driftCm, 0, ' cm'), ok: (rep: Rep) => !rep.faults.includes('pivot') }]
      : review.guide === 'vertical' && review.facing ? [{ label: 'Drift toward you', value: (rep: Rep) => show(rep.towardCm, 0, ' cm') }, { label: 'Drift away from you', value: (rep: Rep) => show(rep.forwardCm, 0, ' cm'), ok: (rep: Rep) => !rep.faults.includes('forward') }]
        : [{ label: 'Drift off line', value: (rep: Rep) => show(rep.driftCm, 0, ' cm') }]),
    ...(reps.some(rep => rep.depthCm !== null) ? [{ label: 'Hip compared with knee', value: (rep: Rep) => (rep.depthCm === null ? 'Hidden' : `${Math.abs(rep.depthCm).toFixed(0)} cm ${rep.depthCm < 0 ? 'above' : 'below'}`), ok: (rep: Rep) => !rep.faults.includes('depth') }] : []),
    ...(review.sideOn ? [{ label: 'Torso at the start', value: (rep: Rep) => show(rep.startTorso, 0, '°') }, { label: 'Torso at the end', value: (rep: Rep) => show(rep.endTorso, 0, '°'), ok: (rep: Rep) => !rep.faults.includes('lockout') }] : []),
    ...(reps.some(rep => rep.faults.includes('hitch')) ? [{ label: 'Dropped partway', value: (rep: Rep) => (rep.faults.includes('hitch') ? show(rep.backCm, 0, ' cm') : 'No'), ok: (rep: Rep) => !rep.faults.includes('hitch') }] : []),
  ] : [];
  const rep = reps[Math.min(picked, reps.length - 1)], lifting = rep && at >= rep.start && at <= rep.top, finished = rep && at >= rep.top && samples[at].t - samples[rep.top].t < 1800;
  const worst = fix ? reps.findIndex(row => row.faults.includes(fix.id)) : -1;
  const curve = review && rep ? samples.slice(rep.start, rep.top + 1).map((sample, i) => { const time = `${((sample.t - samples[rep.start].t) / 1000).toFixed(1)} sec`; return { tick: time, tip: time, value: Math.max(0, review.speed[rep.start + i]) }; }) : [];

  return <div className={`vb${result ? ' is-done' : ''}`}>
    <div className="vb-media">
      <div ref={frame} className="vb-stage" style={size ? { '--vb-ratio': size.width / size.height } as CSSProperties : undefined}>
        <video ref={video} src={src} playsInline muted preload="auto" aria-label={title ? `Your ${title}` : 'Your video'} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}/>
        {review && rep && <>
          <canvas ref={canvas} aria-hidden="true"/>
          <button type="button" className="vb-tap" tabIndex={-1} aria-hidden="true" onClick={toggle}>{!playing && <span><Icon name="play" size={28}/></span>}</button>
          <div className="vb-hud" aria-hidden="true">
            <b>Rep {picked + 1} of {reps.length}</b>
            {lifting ? <b>{Math.max(0, review.speed[at]).toFixed(2)} m/s</b> : finished && <b className={rep.good ? 'is-good' : 'is-bad'}><Icon name={rep.good ? 'check' : 'alert'} size={16}/>{callOf(rep)}</b>}
          </div>
        </>}
      </div>

      {!result && <div className="vb-reading">
        <h2>{!capture ? 'Reading your video' : exercise ? 'Measuring every rep' : 'Your video is ready'}</h2>
        <div className="k-track" role="progressbar" aria-label="Reading your video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={capture ? 100 : progress} style={{ '--value': `${capture ? 100 : progress}%` } as CSSProperties}><span/></div>
        <p className="k-note" role="status">{!capture ? `${progress}%. Keep this screen open.` : exercise ? 'Almost done.' : 'Choose the exercise to see your reps.'}</p>
      </div>}

      {review && <div className="vb-controls">
        <button type="button" className="k-icon" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} size={26}/></button>
        <div className="vb-scrub">
          <span aria-hidden="true">{reps.map((row, i) => <i key={i} className={row.good ? '' : 'is-bad'} style={{ left: `${from(i) / seconds * 100}%`, width: `${(samples[row.top].t / 1000 - from(i)) / seconds * 100}%` }}/>)}</span>
          <input type="range" min={0} max={seconds} step={0.1} value={Math.min(now, seconds)} aria-label="Position in the video" aria-valuetext={`${now.toFixed(1)} seconds, rep ${picked + 1}`} onChange={event => { video.current?.pause(); seek(Number(event.target.value)); }}/>
        </div>
        <button type="button" className="k-chip" aria-pressed={slow} onClick={() => setSlow(value => !value)}>Half speed</button>
      </div>}
      {review && <ul className="vb-key" aria-label="Lines on the video"><li><i className="is-path"/>Path</li>{review.sideOn && <li><i className="is-torso"/>Torso</li>}{review.guide !== 'anchor' && <li><i className="is-start"/>Straight line</li>}</ul>}
    </div>

    {!result && <>
      {problem && <p className="k-notice is-danger" role="alert">{problem}</p>}
      {!exercise ? <section className="vb-pick" aria-labelledby="vb-pick-title">
        <div className="k-head"><h2 id="vb-pick-title">Which exercise is this?</h2></div>
        <div className="k-group"><button type="button" className="k-row" onClick={() => setSearching(true)}><Icon name="search" size={20}/><span className="k-grow"><strong>Search all exercises</strong></span><Icon name="arrow" size={18}/></button>
          {exercises.map(item => <button type="button" key={item.exerciseId} className="k-row" onClick={() => setExercise(item)}><span className="k-grow"><strong>{titleCase(item.name)}</strong><small>{item.equipment || 'No equipment'}</small></span><Icon name="arrow" size={18}/></button>)}</div>
      </section> : <>
        <div className="k-group"><div className="k-row vb-chosen"><Icon name="check-circle" size={22}/><span className="k-grow"><strong>{title}</strong><small>{exercise.equipment || 'No equipment'}</small></span><button type="button" className="k-text" onClick={() => setExercise(null)}>Change</button></div></div>
        {capture && <div className="vb-wait" aria-hidden="true"><span className="k-skel"/><span className="k-skel"/></div>}
      </>}
    </>}
    {/* The picker's styles are scoped to this class. */}
    {searching && <div className="routine-session"><ExercisePicker identify busy={false} error="" excluded={[]} onClose={() => setSearching(false)} onPick={item => { setSearching(false); setExercise({ exerciseId: item._id, name: item.name, equipment: item.equipment }); }}/></div>}

    {review && rep && <div className="vb-detail">
      <section aria-labelledby="vb-title">
        <div className="k-head"><h2 id="vb-title">{title}</h2><button type="button" className="k-text" aria-label="Change exercise" onClick={change}>Change</button></div>
        <dl className="vb-figures">
          <div><dt>Good reps</dt><dd>{good}<small>of {reps.length}</small></dd></div>
          <div><dt>Speed</dt><dd>{(reps.reduce((sum, row) => sum + row.meanSpeed, 0) / reps.length).toFixed(2)}<small>m/s</small></dd></div>
          <div><dt>Distance</dt><dd>{Math.round(reps.reduce((sum, row) => sum + row.travelCm, 0) / reps.length)}<small>cm</small></dd></div>
        </dl>
      </section>

      <section className={`vb-fix${fix || result.general ? '' : ' is-clear'}`} aria-labelledby="vb-fix-title">
        <h3 id="vb-fix-title"><Icon name={fix ? 'flag' : result.general ? 'alert' : 'check-circle'} size={20}/>{fix ? 'Fix this first' : result.general ? 'Form not checked' : 'Nothing big to fix'}</h3>
        {fix ? <><strong>{fix.title}</strong><p>{fix.cue}</p>{worst >= 0 && <button type="button" className="k-text" onClick={() => watch(worst)}><Icon name="play" size={16}/>Watch rep {worst + 1}</button>}</> : <p>{result.general ? 'This exercise has no form checks yet. You get speed and range, and the rep count may be off.' : 'The camera saw no faults it can measure.'}</p>}
      </section>

      <section aria-labelledby="vb-reps-title">
        <div className="k-head"><h3 id="vb-reps-title">Rep by rep</h3></div>
        {reps.length > 1 && <div ref={chips} className="k-chips is-scroll" role="group" aria-label="Choose a rep">{reps.map((row, i) => <button type="button" key={i} className={`k-chip${row.good ? '' : ' is-bad'}`} aria-pressed={i === picked} aria-label={`Rep ${i + 1}, ${callOf(row)}`} onClick={() => pick(i)}><Icon name={row.good ? 'check' : 'alert'} size={16}/>Rep {i + 1}</button>)}</div>}
        <div className="k-group vb-rep">
          <div className="k-row"><span className="k-grow"><strong>Rep {picked + 1}</strong><small className={rep.good ? '' : 'is-bad'}>{callOf(rep)}</small></span><button type="button" className="k-text" onClick={() => watch(picked)}><Icon name="play" size={16}/>Watch</button></div>
          {rows.map(row => { const bad = row.ok && !row.ok(rep); return <div className="k-row" key={row.label}><span className="k-grow">{row.label}</span><span className={`k-end${bad ? ' is-bad' : ''}`}><strong>{bad && <Icon name="alert" size={16}/>}{row.value(rep)}</strong></span></div>; })}
        </div>
      </section>

      <section aria-labelledby="vb-speed-title">
        <div className="k-head"><h3 id="vb-speed-title">Speed in rep {picked + 1}</h3><span>m/s</span></div>
        <TrendLine points={curve} dots={false} unit="m/s" height={132} label={`Speed while lifting in rep ${picked + 1}: average ${rep.meanSpeed.toFixed(2)}, top ${rep.peakSpeed.toFixed(2)} metres a second over ${rep.seconds.toFixed(1)} seconds.`}/>
      </section>

      {review.notes.length > 0 && <section aria-labelledby="vb-notes-title">
        <div className="k-head"><h3 id="vb-notes-title">Coach notes</h3></div>
        <ul className="k-group">{review.notes.map(note => <li className="k-row" key={note}>{note}</li>)}</ul>
      </section>}

      {reps.length > 1 && <details className="vb-compare"><summary>Compare all reps<Icon name="chevron-down" size={20}/></summary>
        <div className="vb-table" tabIndex={0} role="region" aria-label="Numbers for each rep"><table><thead><tr><td/>{reps.map((_, i) => <th scope="col" key={i}>Rep {i + 1}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th>{reps.map((item, i) => <td key={i} className={row.ok && !row.ok(item) ? 'is-bad' : undefined}>{row.value(item)}</td>)}</tr>)}
            <tr><th scope="row">Result</th>{reps.map((item, i) => <td key={i} className={item.good ? undefined : 'is-bad'}>{callOf(item)}</td>)}</tr></tbody></table></div></details>}

      <p className="k-note">Estimates, from following {review.tracked}{review.tracked === 'the plate' ? `, taken as a full-size ${PLATE_CM} cm plate` : `, scaled to ${heightCm ? 'your height' : 'an average height. Add yours in Profile for better numbers'}`}. They can be a few centimetres off.</p>
    </div>}
  </div>;
}
