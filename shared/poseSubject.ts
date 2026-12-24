import type { Landmark } from './exerciseEngine';

const TORSO = [11, 12, 23, 24] as const;
/** Further than anyone moves between two frames, as a share of the picture, also on a phone that manages only five a second. */
const JUMP = 0.35;
/** Frames a jump has to last before it is believed. A detector slip is over sooner. */
export const SUBJECT_HOLD_FRAMES = 2;

/** Select a clear central torso, retaining the subject through small score changes and single bad detections. */
export function createPoseSubjectSelector() {
  let previous: Map<number, { x: number; y: number }> | null = null, away = 0;
  return {
    reset() { previous = null; away = 0; },
    select(poses: readonly (readonly Landmark[])[]) {
      const candidates = poses.map(landmarks => {
        const torso = new Map(TORSO.flatMap(i => { const p = landmarks[i]; return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.min(p.visibility ?? 1, p.presence ?? 1) >= .5 ? [[i, { x: p.x, y: p.y }] as const] : []; }));
        if (!torso.size) return null;
        const x = [...torso.values()].reduce((sum, p) => sum + p.x, 0) / torso.size;
        const y = [...torso.values()].reduce((sum, p) => sum + p.y, 0) / torso.size;
        // Only points seen both times: hips dropping out of a close view must not look like the person moving.
        const common = previous ? [...torso].filter(([i]) => previous!.has(i)) : [];
        const moved = common.reduce((sum, [i, p]) => sum + Math.hypot(p.x - previous!.get(i)!.x, p.y - previous!.get(i)!.y), 0) / (common.length || 1);
        return { landmarks, torso, moved, score: Math.hypot(x - .5, (y - .5) * .5) + moved * .6 - torso.size * .02 };
      }).filter(candidate => candidate !== null).sort((a, b) => a.score - b.score);
      const chosen = candidates[0];
      if (!chosen) return { landmarks: [] as readonly Landmark[], changed: false };
      const changed = chosen.moved > JUMP;
      if (changed && ++away < SUBJECT_HOLD_FRAMES) return { landmarks: [] as readonly Landmark[], changed: false };
      away = 0;
      previous = chosen.torso;
      return { landmarks: chosen.landmarks, changed };
    },
  };
}
