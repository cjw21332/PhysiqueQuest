type Point = { x: number; y: number; visibility?: number } | undefined;
const LANDMARKS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
/** `sure`: the model guesses hidden joints, and those guesses wander even in a frozen picture. `freshMs`: after a longer gap the old position means nothing. */
const SURE = 0.75, MIN_JOINTS = 3, FRESH_MS = 1500;

/**
 * Notices when a person really moves, ignoring camera shake, hidden joints and single jumpy readings.
 * `motion` is the average joint travel in body lengths; `lastingMs` is how long it has to hold.
 */
export function createMotionMeter(motion: number, lastingMs: number) {
  let size = 0, since = -1, lastFrame = -Infinity, baseline: Map<number, { x: number; y: number }> | null = null;
  return {
    reset() { baseline = null; lastFrame = -Infinity; size = 0; since = -1; },
    /** True on the frame that confirms a movement, null when too little of the person is clear to tell. */
    moved(points: readonly Point[], now: number, aspect = 1): boolean | null {
      const current = new Map(LANDMARKS.flatMap(i => { const p = points[i]; return p && (p.visibility ?? 1) >= SURE && Number.isFinite(p.x) && Number.isFinite(p.y) ? [[i, { x: p.x * aspect, y: p.y }] as const] : []; }));
      if (current.size < MIN_JOINTS) return null;
      const span = (a: number, b: number) => { const p = current.get(a), q = current.get(b); return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0; };
      // Body size from whatever is in view, so a set filmed from the waist up works too.
      size = Math.max(size * 0.98, span(11, 23), span(12, 24), span(11, 12) * 1.2, span(11, 13) * 1.5, span(12, 14) * 1.5, span(23, 25) * 1.2, span(24, 26) * 1.2);
      if (size < 0.025) return null;
      const old = now - lastFrame > FRESH_MS ? null : baseline;
      lastFrame = now;
      const shifts = old ? [...current].flatMap(([i, p]) => { const q = old.get(i); return q ? [{ x: p.x - q.x, y: p.y - q.y }] : []; }) : [];
      if (shifts.length < MIN_JOINTS) { baseline = current; since = -1; return null; }
      // The shared shift is the camera moving, not the person.
      const cx = shifts.reduce((sum, d) => sum + d.x, 0) / shifts.length, cy = shifts.reduce((sum, d) => sum + d.y, 0) / shifts.length;
      if (shifts.reduce((sum, d) => sum + Math.hypot(d.x - cx, d.y - cy), 0) / shifts.length / size < motion) { since = -1; return false; }
      if (since < 0) since = now;
      if (now - since < lastingMs) return false;
      baseline = current; since = -1;
      return true;
    },
  };
}
