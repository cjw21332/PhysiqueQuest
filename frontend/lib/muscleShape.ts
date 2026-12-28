/** Turns the atlas' lean body into a trained one, and works out which way each muscle's fibres run. All sizes are shares of the body's height. */
type Points = { position: Float32Array; normal: Float32Array };
const BULK: Record<string, number> = {
  chest: .010, deltoids: .008, 'upper-back': .009, trapezius: .007, 'lower-back': .004, biceps: .010, triceps: .010, forearm: .006, abs: .005, obliques: .002,
  quadriceps: .009, hamstring: .008, gluteal: .006, adductors: .004, calves: .008, tibialis: .004, neck: .004,
};
/** Muscles that lie under others: thickening them would push them through. */
const DEEP = new Set(['rhomboids', 'rotator_cuff', 'transverse_abdominis', 'brachialis', 'soleus', 'serratus_anterior']);
/** Rows of the abs, as shares of the muscle's length from the hips up. */
const ROWS = [.44, .61, .78, .93];
const dot = (a: number[], x: number, y: number, z: number) => a[0] * x + a[1] * y + a[2] * z;

/** The strongest direction of a 3 x 3 covariance, leaving out directions already found. */
function direction(c: number[], found: number[][]) {
  let v = [.31, .83, .46], size = 0;
  for (let round = 0; round < 40; round++) {
    let n = [c[0] * v[0] + c[1] * v[1] + c[2] * v[2], c[1] * v[0] + c[3] * v[1] + c[4] * v[2], c[2] * v[0] + c[4] * v[1] + c[5] * v[2]];
    for (const old of found) { const along = dot(old, n[0], n[1], n[2]); n = n.map((value, k) => value - along * old[k]); }
    size = Math.hypot(...n) || 1; v = n.map(value => value / size);
  }
  return { v, size };
}

/** Thickens one muscle and returns, per vertex, the position across its fibres and a darker tone for the grooves between the abs. */
export function shapeMuscle({ position, normal }: Points, slug: string, mesh: string, height: number) {
  const count = position.length / 3, fibre = new Float32Array(count), groove = new Float32Array(count).fill(1);
  for (const sign of [1, -1]) {
    const own: number[] = [];
    for (let k = 0; k < count; k++) if ((position[k * 3] >= 0 ? 1 : -1) === sign) own.push(k);
    if (own.length < 8) continue;
    // The two halves of the abs meet in the middle.
    if (mesh === 'rectus_abdominis') { const gap = Math.min(...own.map(k => Math.abs(position[k * 3]))) - .0008 * height; for (const k of own) position[k * 3] -= sign * (gap + (Math.abs(position[k * 3]) - gap) * .06); }
    const mean = [0, 1, 2].map(axis => own.reduce((sum, k) => sum + position[k * 3 + axis], 0) / own.length);
    const c = [0, 0, 0, 0, 0, 0];
    for (const k of own) { const [x, y, z] = [0, 1, 2].map(axis => position[k * 3 + axis] - mean[axis]); c[0] += x * x; c[1] += x * y; c[2] += x * z; c[3] += y * y; c[4] += y * z; c[5] += z * z; }
    const a = direction(c, []), b = direction(c, [a.v]), d = direction(c, [a.v, b.v]);
    const along = own.map(k => dot(a.v, position[k * 3] - mean[0], position[k * 3 + 1] - mean[1], position[k * 3 + 2] - mean[2]));
    const low = Math.min(...along), length = Math.max(...along) - low || 1;
    const across = own.map(k => dot(b.v, position[k * 3] - mean[0], position[k * 3 + 1] - mean[1], position[k * 3 + 2] - mean[2]));
    // A muscle much narrower at one end fans out from there, as the chest and the lats do.
    const width = (from: number, to: number) => { const part = across.filter((_, k) => along[k] >= low + length * from && along[k] <= low + length * to); return part.length ? Math.max(...part) - Math.min(...part) : 0; };
    const start = width(0, .15), end = width(.85, 1), fans = Math.max(start, end) > 2.2 * Math.min(start, end), apex = start < end ? low - length * .1 : low + length * 1.1;
    const flat = d.size < b.size * .22;
    own.forEach((k, n) => {
      const depth = dot(d.v, position[k * 3] - mean[0], position[k * 3 + 1] - mean[1], position[k * 3 + 2] - mean[2]);
      fibre[k] = (flat ? fans ? Math.atan2(across[n], Math.abs(along[n] - apex)) * length * .6 : across[n] : Math.atan2(across[n], depth) * Math.sqrt(b.size / own.length)) / height;
      const t = (along[n] - low) / length;
      let bulge = Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** .7;
      if (mesh === 'rectus_abdominis') {
        const up = a.v[1] >= 0 ? t : 1 - t, gap = Math.min(...ROWS.map(row => Math.abs(up - row)));
        const block = Math.min(1, gap / .055); bulge *= .15 + .85 * block; groove[k] = .5 + .5 * Math.min(1, gap / .03);
      }
      const push = DEEP.has(mesh) ? 0 : (BULK[slug] ?? 0) * height * bulge;
      // Near the midline a push sideways would open or cross the gap.
      const free = Math.min(1, Math.abs(position[k * 3]) / (.02 * height));
      for (let axis = 0; axis < 3; axis++) position[k * 3 + axis] += normal[k * 3 + axis] * push * (axis ? 1 : free);
    });
  }
  return { fibre, groove };
}

const PROFILE: [at: number, wide: number, deep: number][] = [[-.5, 1, 1], [-.33, 1.06, 1.04], [-.24, 1.0, 1], [-.1, 1.07, 1.06], [.0, 1.0, 1.02], [.1, .98, .99], [.17, 1.03, 1.04], [.29, 1.1, 1.08], [.34, 1.07, 1.03], [.38, 1.0, 1], [.5, .96, .96]];
/** Wider shoulders and thighs, a narrower waist, a slightly smaller head. `y` runs from -.5 at the feet to .5. */
export function buildAt(y: number): [wide: number, deep: number] {
  const next = Math.max(1, PROFILE.findIndex(([at]) => at >= y)), [y0, w0, d0] = PROFILE[next - 1], [y1, w1, d1] = PROFILE[next];
  const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))), s = t * t * (3 - 2 * t);
  return [w0 + (w1 - w0) * s, d0 + (d1 - d0) * s];
}
