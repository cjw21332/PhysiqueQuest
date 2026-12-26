import type { PatternId, Phase } from '../shared/exerciseEngine';

type Point = { x: number; y: number; visibility?: number } | undefined;
/** Landmarks that move with the weight: the hands, or the shoulders when the bar sits on the back. */
const HANDS: ReadonlySet<PatternId> = new Set<PatternId>(['hinge', 'horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'curl', 'triceps_extension', 'dip', 'upright_row', 'lateral_raise', 'front_raise', 'pullover']);
const SHOULDERS: ReadonlySet<PatternId> = new Set<PatternId>(['squat', 'lunge']);
const MAX_POINTS = 150;
const seen = (point: Point): point is { x: number; y: number; visibility?: number } => !!point && (point.visibility ?? 1) >= 0.5;

/** Path of the weight through the current rep, a vertical line from where it started, and which joints the moving end of the path (`live`) and the torso line follow. Screen coordinates in and out. */
export function createLiftTrace(pattern: PatternId) {
  const joints = HANDS.has(pattern) ? [15, 16] : SHOULDERS.has(pattern) ? [11, 12] : null;
  let trail: { x: number; y: number }[] = [], finished = false;
  const f = (value: number) => value.toFixed(1);
  return {
    reset() { trail = []; finished = false; },
    update(points: readonly Point[], phase: Phase, counted: boolean) {
      const side = (points[11]?.visibility ?? 0) + (points[23]?.visibility ?? 0) >= (points[12]?.visibility ?? 0) + (points[24]?.visibility ?? 0) ? [11, 23] : [12, 24];
      const shoulder = points[side[0]], hip = points[side[1]], body = seen(shoulder) && seen(hip);
      const torso = body ? side : [];
      const torsoAngle = body ? Math.round(Math.atan2(hip.y - shoulder.y, Math.abs(hip.x - shoulder.x)) * 180 / Math.PI) : null;
      const live = joints?.filter(index => seen(points[index])) ?? [];
      const held = live.map(index => points[index]!);
      // The finished rep stays on screen until the next one leaves the start.
      if (finished && phase !== 'start') { trail = trail.slice(-1); finished = false; }
      if (counted) finished = true;
      if (held.length) {
        const x = held.reduce((sum, point) => sum + point.x, 0) / held.length, y = held.reduce((sum, point) => sum + point.y, 0) / held.length, last = trail[trail.length - 1];
        // One hand dropping out of view would jump the midpoint sideways; start again rather than draw that.
        if (last && Math.hypot(x - last.x, y - last.y) > 90) trail = [];
        if (!finished || counted) trail.push({ x, y });
        if (trail.length > MAX_POINTS) trail.shift();
      }
      const start = trail[0];
      return { path: trail.length > 1 ? trail.map((point, index) => `${index ? 'L' : 'M'}${f(point.x)} ${f(point.y)}`).join('') : '',
        crane: start && trail.length > 1 ? `M${f(start.x)} ${f(Math.min(...trail.map(point => point.y)) - 40)}V${f(Math.max(...trail.map(point => point.y)) + 40)}` : '', live: finished || trail.length < 2 ? [] : live, torso, torsoAngle };
    },
  };
}
