import { FRAME_GUIDANCE, GATE_TIMING } from '../shared/poseConfig';
import { hipOptional, isPatternId, patternSpec, usesArms } from '../shared/exerciseEngine';
export { FRAME_GUIDANCE } from '../shared/poseConfig';
export type FrameStatus = 'OK' | 'TOO_CLOSE' | 'TOO_FAR' | 'NOT_VISIBLE';
export function requiredLandmarks(pattern: string): number[] {
  if (isPatternId(pattern)) {
    const spec = patternSpec(pattern);
    return [...new Set([...spec.joints.left, ...spec.joints.right])];
  }
  if (['curl', 'lateral_raise', 'front_raise', 'vertical_push', 'vertical_pull', 'horizontal_pull', 'triceps_extension', 'dip'].includes(pattern)) return [11, 12, 13, 14, 15, 16, 23, 24];
  if (['horizontal_push', 'core_isometric', 'core_flexion'].includes(pattern)) return [11, 12, 23, 24, 25, 26];
  return [11, 12, 23, 24, 25, 26, 27, 28];
}
export function frameStatus(pattern: string, points: readonly { x: number; y: number; visibility?: number; presence?: number }[]): FrameStatus {
  const spec = isPatternId(pattern) ? patternSpec(pattern) : null;
  // One complete working limb is sufficient; unrelated cropped joints do not
  // prevent a bench press, seated curl, leg press or calf raise from starting.
  const credible = (index: number) => {
    const p = points[index];
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= FRAME_GUIDANCE.visibility && (p.presence ?? 1) >= FRAME_GUIDANCE.visibility;
  };
  const groups = spec ? [spec.joints.left, spec.joints.right].map(joints => (hipOptional(joints) && !credible(joints[0]) ? joints.slice(1) : joints)) : [requiredLandmarks(pattern)];
  const visible = groups.filter(group => group.every(credible));
  const selected = visible.find(group => group.every(index => points[index].x > 0 && points[index].x < 1 && points[index].y > 0 && points[index].y < 1)) ?? visible[0];
  if (!selected) return 'NOT_VISIBLE';
  const required = selected.map(index => points[index]);
  if (required.some(point => !point || (point.visibility ?? 1) < FRAME_GUIDANCE.visibility)) return 'NOT_VISIBLE';
  if (required.some(point => point.x <= 0 || point.x >= 1 || point.y <= 0 || point.y >= 1)) return 'TOO_CLOSE';
  const height = Math.max(Math.max(...required.map(p => p.y)) - Math.min(...required.map(p => p.y)), Math.max(...required.map(p => p.x)) - Math.min(...required.map(p => p.x)));
  if (height > FRAME_GUIDANCE.maxHeight) return 'TOO_CLOSE';
  if (height < Math.min(FRAME_GUIDANCE.minHeight, .08)) return 'TOO_FAR';
  return 'OK';
}

const BODY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
/** Enough of the person in the picture to count a two-sided movement, even with its working joint cut off. */
export function bodyInView(pattern: string, points: readonly { x: number; y: number; visibility?: number }[], mode?: string): boolean {
  if (!isPatternId(pattern) || (mode ?? patternSpec(pattern).mode) !== 'bilateral') return false;
  return BODY.filter(index => { const p = points[index]; return p && (p.visibility ?? 1) >= FRAME_GUIDANCE.bodyVisibility && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1; }).length >= FRAME_GUIDANCE.bodyPoints;
}

type Points = Parameters<typeof frameStatus>[1];
/** What this exercise really needs in the picture. Arm work counts from one shoulder and elbow: legs, hips and even the hands may be out of frame. */
export function trackingView(pattern: string, points: Points, mode?: string): FrameStatus {
  const framing = frameStatus(pattern, points);
  if (framing === 'OK' || bodyInView(pattern, points, mode)) return 'OK';
  if (!isPatternId(pattern) || !usesArms(patternSpec(pattern)) || (mode ?? patternSpec(pattern).mode) !== 'bilateral') return framing;
  const seen = (index: number) => { const p = points[index]; return !!p && Math.min(p.visibility ?? 1, p.presence ?? 1) >= FRAME_GUIDANCE.bodyVisibility && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1; };
  if (!(seen(11) && seen(13)) && !(seen(12) && seen(14))) return framing;
  const body = BODY.filter(seen).map(index => points[index]), span = (axis: 'x' | 'y') => Math.max(...body.map(p => p[axis])) - Math.min(...body.map(p => p[axis]));
  return Math.max(span('x'), span('y')) < FRAME_GUIDANCE.armSpan ? 'TOO_FAR' : 'OK';
}

/** Where to stand, in terms of the body parts this exercise uses. */
export function framingHint(pattern: string, status: FrameStatus, mode?: string): string {
  if (status === 'TOO_FAR') return 'Move closer';
  const spec = isPatternId(pattern) ? patternSpec(pattern) : null;
  if (pattern === 'shrug') return 'Keep your head and shoulders in view';
  if (spec && hipOptional(spec.joints.left)) return 'Keep your shoulders and elbows in view';
  if (spec && usesArms(spec)) return (mode ?? spec.mode) === 'bilateral' ? 'Keep your shoulders and elbows in view' : 'Keep the working shoulder, elbow and hand in view';
  // The pose model finds people by head and shoulders; framing only the legs loses them (17% vs 80% of sets within one rep).
  if (spec?.joints.left.some(index => index >= 27)) return 'Step back so your shoulders and feet are both in view';
  return status === 'TOO_CLOSE' ? 'Step back a little' : 'Keep your shoulders, hips and knees in view';
}

/** Accumulate three seconds of visible frames, tolerating brief detector flicker. Once a set is running, a longer loss resumes without a new countdown. */
export function createPoseStartGate() {
  let visibleMs = 0;
  let lastVisible: number | null = null;
  let consecutive = false;
  let active = false;
  let started = false;
  const lose = () => { visibleMs = 0; lastVisible = null; consecutive = false; active = false; };
  const reset = () => { lose(); started = false; };
  const countdown = () => active || started || !visibleMs ? null : Math.min(GATE_TIMING.countdownSteps, Math.ceil((GATE_TIMING.startMs - visibleMs) / GATE_TIMING.stepMs));
  return {
    reset,
    update(timestamp: number, visible: boolean): { active: boolean; countdown: number | null } {
      if (!Number.isFinite(timestamp)) { reset(); return { active: false, countdown: null }; }
      if (!visible) {
        if (lastVisible !== null && (timestamp < lastVisible || timestamp - lastVisible > (active ? GATE_TIMING.lostMs : GATE_TIMING.flickerMs))) lose();
        else consecutive = false;
        return { active, countdown: countdown() };
      }
      if (lastVisible !== null && (timestamp < lastVisible || timestamp - lastVisible > (active ? GATE_TIMING.lostMs : GATE_TIMING.flickerMs))) lose();
      if (lastVisible !== null && consecutive) visibleMs += timestamp - lastVisible;
      lastVisible = timestamp;
      consecutive = true;
      if (visibleMs >= (started ? GATE_TIMING.resumeMs : GATE_TIMING.startMs)) active = started = true;
      return { active, countdown: active || started ? null : countdown() ?? GATE_TIMING.countdownSteps };
    },
  };
}
