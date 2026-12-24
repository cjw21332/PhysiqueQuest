/** Finds and follows a weight plate in a phone video. Pure; runs on the device. */
export type Point = { x: number; y: number };
export type Gray = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };

export const PLATE_CM = 45;

// ---------- plate tracking ----------
/** Normalised square of pixels; `step` 3 samples every third one for a quick first look. */
function patchAt(image: Gray, cx: number, cy: number, half: number, step = 1): Float32Array | null {
  const x0 = Math.round(cx) - half, y0 = Math.round(cy) - half, reach = half * 2 + 1, side = Math.ceil(reach / step);
  if (x0 < 0 || y0 < 0 || x0 + reach > image.width || y0 + reach > image.height) return null;
  const out = new Float32Array(side * side);
  let mean = 0;
  for (let y = 0, k = 0; y < side; y++) for (let x = 0; x < side; x++, k++) mean += out[k] = image.data[(y0 + y * step) * image.width + x0 + x * step];
  mean /= out.length;
  let norm = 0;
  for (let k = 0; k < out.length; k++) { out[k] -= mean; norm += out[k] * out[k]; }
  norm = Math.sqrt(norm);
  if (norm < 1) return null;
  for (let k = 0; k < out.length; k++) out[k] /= norm;
  return out;
}
const similarity = (a: Float32Array, b: Float32Array) => { let sum = 0; for (let k = 0; k < a.length; k++) sum += a[k] * b[k]; return sum; };

/** Follows the plate the user circled. Returns null while it cannot be found, and picks it up again nearby. */
export function createPlateTracker(first: Gray, centre: Point, radius: number) {
  const half = Math.max(7, Math.min(22, Math.round(radius * 0.5)));
  const original = patchAt(first, centre.x, centre.y, half), rough = patchAt(first, centre.x, centre.y, half, 3);
  let recent = original, recentRough = rough, last = { ...centre }, velocity = { x: 0, y: 0 }, lost = 0;
  // The first look keeps the track from creeping off the plate; the latest one follows its turning and lighting.
  const compare = (image: Gray, x: number, y: number, step: number, a: Float32Array, b: Float32Array) => { const patch = patchAt(image, x, y, half, step); return patch ? 0.5 * similarity(patch, a) + 0.5 * similarity(patch, b) : -1; };
  /** `leash` is where the lifter says the plate must be; anything further off is a lookalike. */
  return (image: Gray, leash?: Point & { slack: number } | null): Point | null => {
    if (!original || !recent || !rough || !recentRough) return null;
    const score = (x: number, y: number) => compare(image, x, y, 1, original, recent!);
    const reach = Math.round(radius * (lost ? 1.6 : 1)), from = lost && leash ? leash : { x: last.x + velocity.x, y: last.y + velocity.y }, px = Math.round(from.x), py = Math.round(from.y);
    const allowed = (x: number, y: number) => !leash || Math.hypot(x - leash.x, y - leash.y) <= leash.slack;
    // Quick look everywhere, careful look around the best few places.
    const spots: { x: number; y: number; value: number }[] = [];
    for (let y = -reach; y <= reach; y += 3) for (let x = -reach; x <= reach; x += 3) {
      if (!allowed(px + x, py + y)) continue;
      const value = compare(image, px + x, py + y, 3, rough, recentRough) - 0.04 * Math.hypot(x, y) / reach;
      if (spots.length < 4 || value > spots[3].value) { spots.push({ x: px + x, y: py + y, value }); spots.sort((a, b) => b.value - a.value); spots.length = Math.min(4, spots.length); }
    }
    let best = -1, bx = px, by = py;
    for (const spot of spots) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const value = score(spot.x + x, spot.y + y); if (value > best) { best = value; bx = spot.x + x; by = spot.y + y; } }
    if (best < 0.45) { lost++; velocity = { x: 0, y: 0 }; return null; }
    const peak = (low: number, mid: number, high: number) => { const bend = low - 2 * mid + high; return bend < 0 ? Math.max(-0.5, Math.min(0.5, (low - high) / (2 * bend))) : 0; };
    const mid = score(bx, by);
    const found = { x: bx + peak(score(bx - 1, by), mid, score(bx + 1, by)), y: by + peak(score(bx, by - 1), mid, score(bx, by + 1)) };
    velocity = lost ? { x: 0, y: 0 } : { x: found.x - last.x, y: found.y - last.y };
    last = found; lost = 0;
    if (best > 0.75) { recent = patchAt(image, bx, by, half) ?? recent; recentRough = patchAt(image, bx, by, half, 3) ?? recentRough; }
    return found;
  };
}

// ---------- finding the plate ----------
export type Circle = Point & { r: number; score: number };
const RING = Array.from({ length: 48 }, (_, i) => [Math.cos(i / 24 * Math.PI), Math.sin(i / 24 * Math.PI)]);

/** Round outlines near a point, clearest first. */
export function findCircles(image: Gray, near: Point, reach: number, smallest: number, largest: number): Circle[] {
  const { data, width, height } = image, x0 = Math.max(1, Math.floor(near.x - reach - largest)), x1 = Math.min(width - 1, Math.ceil(near.x + reach + largest)), y0 = Math.max(1, Math.floor(near.y - reach - largest)), y1 = Math.min(height - 1, Math.ceil(near.y + reach + largest));
  const gx = new Float32Array(width * height), gy = new Float32Array(width * height);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * width + x, dx = data[i + 1] - data[i - 1], dy = data[i + width] - data[i - width], size = Math.hypot(dx, dy);
    if (size > 9) { gx[i] = dx / size; gy[i] = dy / size; }
  }
  const score = (cx: number, cy: number, r: number) => {
    let hits = 0; const quarter = [0, 0, 0, 0];
    for (let k = 0; k < 48; k++) for (let e = -1; e <= 1; e++) {
      const x = Math.round(cx + RING[k][0] * (r + e)), y = Math.round(cy + RING[k][1] * (r + e));
      if (x < x0 || y < y0 || x >= x1 || y >= y1) continue;
      if (Math.abs(gx[y * width + x] * RING[k][0] + gy[y * width + x] * RING[k][1]) > 0.85) { hits++; quarter[Math.floor(k / 12)]++; break; }
    }
    return hits / 48 * (Math.min(...quarter) >= 3 ? 1 : 0.7);
  };
  const step = Math.max(3, Math.round(smallest / 8)), rough: Circle[] = [];
  for (let r = smallest; r <= largest; r *= 1.1) for (let y = near.y - reach; y <= near.y + reach; y += step) for (let x = near.x - reach; x <= near.x + reach; x += step) { const value = score(x, y, r); if (value > 0.42) rough.push({ x, y, r, score: value }); }
  const better = (a: Circle, b: Circle) => b.score * (1 + b.r / 1500) - a.score * (1 + a.r / 1500), found: Circle[] = [];
  for (const spot of rough.sort(better).slice(0, 40)) {
    let best = spot;
    for (let r = spot.r - 3; r <= spot.r + 3; r++) for (let y = -step; y <= step; y++) for (let x = -step; x <= step; x++) { const value = score(spot.x + x, spot.y + y, r); if (value > best.score) best = { x: spot.x + x, y: spot.y + y, r, score: value }; }
    if (best.score > 0.7 && !found.some(other => Math.hypot(other.x - best.x, other.y - best.y) < 8 && Math.abs(other.r - best.r) < 6)) found.push(best);
  }
  return found.sort(better).slice(0, 4);
}

/**
 * The plate the lifter is moving, followed through the whole clip, or null. A circle only counts when it rises and
 * falls with the lifter, so clocks, fans and plates on the floor are ignored.
 */
export function followPlate(frames: Gray[], hands: (Point | null)[], torso: number, bodyCmPerPx: number): { points: (Point | null)[]; radius: number } | null {
  const known = hands.flatMap((hand, index) => (hand ? [index] : []));
  if (known.length < 8) return null;
  const heights = known.map(index => hands[index]!.y), range = Math.max(...heights) - Math.min(...heights);
  if (range < torso * 0.25) return null;
  const lowest = known[heights.indexOf(Math.max(...heights))], tries = [...new Set([known[0], known[Math.floor(known.length / 8)], lowest])];
  const follow = (at: number, circle: Circle, reach: number, held?: Point) => {
    const points: (Point | null)[] = frames.map(() => null);
    points[at] = { x: circle.x, y: circle.y };
    for (const way of [1, -1]) { const track = createPlateTracker(frames[at], circle, circle.r); let alone = 0, had = true; for (let i = at + way; i >= 0 && i < frames.length && Math.abs(i - at) <= reach; i += way) {
      const hand = hands[i];
      // With nobody in the picture (a title card, a cut), only a plate already being followed counts, and not for long.
      alone = hand ? 0 : alone + 1;
      if (held && !hand && (!had || alone > 8)) { had = false; continue; }
      points[i] = track(frames[i], held && hand ? { x: hand.x + held.x, y: hand.y + held.y, slack: torso * 0.65 } : null);
      had = points[i] !== null;
    } }
    return points;
  };
  /** How closely a circle rises and falls with the lifter, 0 when it does not. */
  const agreement = (points: (Point | null)[], span: number[]) => {
    const both = span.filter(index => points[index]);
    if (both.length < span.length * 0.6 || both.length < 6) return 0;
    const mean = (pick: (index: number) => number) => both.reduce((sum, index) => sum + pick(index), 0) / both.length, mh = mean(i => hands[i]!.y), mp = mean(i => points[i]!.y);
    let c = 0, a = 0, b = 0;
    for (const i of both) { const u = hands[i]!.y - mh, v = points[i]!.y - mp; c += u * v; a += u * u; b += v * v; }
    return a && b && Math.sqrt(b / a) > 0.4 ? c / Math.sqrt(a * b) : 0;
  };
  const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  const spread = (values: number[]) => { values.sort((a, b) => a - b); return values[Math.floor((values.length - 1) * 0.95)] - values[Math.floor((values.length - 1) * 0.05)]; };
  for (const at of tries) {
    // A short look rules most circles out; only the winner is followed through the whole clip.
    let winner: { circle: Circle; value: number } | null = null, reach = 0;
    while (reach < frames.length) { reach += 12; const near = known.filter(index => Math.abs(index - at) <= reach).map(index => hands[index]!.y); if (Math.max(...near) - Math.min(...near) > range * 0.6) break; }
    for (const circle of findCircles(frames[at], hands[at]!, torso * 1.1, torso * 0.3, torso * 0.95)) {
      // A plate is never bigger in real life than a full-size one, and never far behind the lifter.
      const ratio = PLATE_CM / (2 * circle.r) / bodyCmPerPx;
      if (ratio < 0.45 || ratio > 1.2) continue;
      const match = agreement(follow(at, circle, reach), known.filter(index => Math.abs(index - at) <= reach)), value = match + circle.score + circle.r / torso * 0.5;
      if (match >= 0.8 && (!winner || value > winner.value)) winner = { circle, value };
    }
    if (!winner) continue;
    // The lifter holds the bar, so it stays about where it was in the short look, measured from the hands.
    const near = follow(at, winner.circle, reach), pairs = known.filter(index => near[index]);
    const held = { x: middle(pairs.map(i => near[i]!.x - hands[i]!.x)), y: middle(pairs.map(i => near[i]!.y - hands[i]!.y)) };
    const points = follow(at, winner.circle, frames.length, held);
    if (agreement(points, known) < 0.75) continue;
    // A bar cannot travel much further than the hands on it. If it seems to, this is a small plate or an
    // inner ring, its size is unknown, and the body is the better thing to follow.
    const both = known.filter(index => points[index]), ratio = spread(both.map(i => points[i]!.y)) / spread(both.map(i => hands[i]!.y));
    if (PLATE_CM / 2 / winner.circle.r * ratio <= bodyCmPerPx * 1.2) return { points, radius: winner.circle.r };
  }
  return null;
}
