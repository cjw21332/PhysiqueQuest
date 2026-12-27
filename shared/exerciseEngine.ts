import { LM, SPECS, TRACKING_FRAME_RATES, ENGINE_THRESHOLDS } from './poseConfig';
import { createBodyCounter } from './bodyCount';
import { createMotionMeter } from './bodyMotion';
import { CYCLE_TUNING, createCycleDetector, createGlitchFilter, fullShare, GLITCH, usualRange, type RepCycle } from './repCycle';
export { LM, TRACKING_FRAME_RATES } from './poseConfig';
/**
 * PhysiqueQuest on-device exercise analysis engine.
 *
 * One deterministic, framework-free engine is shared by the live camera path and
 * the uploaded-video path. MediaPipe Pose provides the 33 landmarks; everything
 * in this file is PhysiqueQuest logic (angles, phases, repetition counting,
 * range of motion and landmark-verifiable form screening).
 *
 * This is NOT a trained model. The optional exercise-pattern classifier in
 * ml/models is a separate, unvalidated artefact; nothing here depends on it.
 *
 * All thresholds are measurement heuristics. They have not been validated on
 * real people for any exercise, so every runtime surface must label output as
 * experimental. Form rules are screening signals, never safety assessments.
 */


export type Landmark = {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
  presence?: number;
};

export type PoseFrame = {
  landmarks: readonly Landmark[];
  timestamp: number;
  /** width / height of the frame the landmarks were normalised against. */
  aspect: number;
};

export type PatternId =
  | 'squat'
  | 'squat_hold'
  | 'lunge'
  | 'hinge'
  | 'hip_thrust'
  | 'horizontal_push'
  | 'vertical_push'
  | 'dip'
  | 'curl'
  | 'triceps_extension'
  | 'horizontal_pull'
  | 'chest_fly'
  | 'hip_abduction'
  | 'vertical_pull'
  | 'lateral_raise'
  | 'front_raise'
  | 'calf_raise'
  | 'core_flexion'
  | 'crunch'
  | 'leg_curl'
  | 'leg_extension'
  | 'hip_extension'
  | 'reverse_fly'
  | 'pullover'
  | 'upright_row'
  | 'leg_abduction'
  | 'hip_adduction'
  | 'core_isometric'
  | 'wrist_curl'
  | 'shrug'
  | 'whole_body'
  | 'timed_hold'
  | 'timed_activity'
  | 'jumping_jack'
  | 'mountain_climber'
  | 'high_knees';

export type CameraView = 'front' | 'side';
export type CountingMode = 'bilateral' | 'per_side' | 'hold';

export type FormRuleId =
  | 'knee_valgus'
  | 'body_line'
  | 'spine_neutral'
  | 'torso_swing'
  | 'knee_over_toe'
  | 'uneven_bar';

export type PatternSpec = {
  id: PatternId;
  label: string;
  camera: CameraView;
  /** Landmark triplet [proximal, joint, distal] measured for each side. */
  joints: { left: readonly [number, number, number]; right: readonly [number, number, number] };
  startAngle: number;
  peakAngle: number;
  /** Progress (0..1) the deepest point must reach for a full repetition. */
  peakThreshold: number;
  /** Minimum observed excursion, in degrees, for a rep to count. */
  minRom: number;
  minRepMs: number;
  maxRepMs: number;
  /** Unused since cycles are confirmed by the return swing; kept so stored overrides stay valid. */
  dwellMs: number;
  visibility: number;
  mode: CountingMode;
  /** The end positions depend on the person or setup, so only the range moved is judged. */
  ownRange?: boolean;
  /** No single joint tells this movement; the rhythm of the whole body is counted. */
  wholeBody?: boolean;
  /** The working part is small, so the rest of the body hardly moves during a real rep. */
  smallMotion?: boolean;
  hold?: { minAngle: number; maxAngle: number; minHoldMs: number; maxDriftDeg: number };
  form: readonly FormRuleId[];
  cue: { start: string; working: string; peak: string; lost: string };
};


export const PATTERN_IDS = Object.keys(SPECS) as PatternId[];
/** Holds barely move. Everything else needs 15: on labelled clips, 5 frames a second nearly triples the miscounts. */
export function targetFps(id: PatternId): number {
  return SPECS[id].mode === 'hold' ? TRACKING_FRAME_RATES.normal : TRACKING_FRAME_RATES.fast;
}
export function patternSpec(id: PatternId): PatternSpec {
  return SPECS[id];
}
/** Measured at the shoulder or elbow, so the legs need not be in view. */
export const usesArms = (spec: Pick<PatternSpec, 'joints'>) => (spec.joints.left as readonly number[]).includes(LM.leftElbow);
export function isPatternId(value: unknown): value is PatternId {
  return typeof value === 'string' && value in SPECS;
}

const finite = (value: unknown, fallback: number, low: number, high: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;

/**
 * Merge a catalog-derived override into the family spec. Numeric values are
 * clamped to conservative bounds so malformed data cannot produce a counter
 * that fires on every frame. Holds keep their hold mode and joint triplets.
 */
export function resolvePatternSpec(id: PatternId, override?: ExerciseConfigOverride | null): PatternSpec {
  const base = patternSpec(id);
  if (!override) return base;
  const maxRepMs = finite(override.maxRepMs, base.maxRepMs, 1000, 30000);
  const minRepMs = finite(override.minRepMs, base.minRepMs, 200, Math.max(200, maxRepMs - 100));
  const spec: PatternSpec = {
    ...base,
    mode: base.mode === 'hold' || base.wholeBody ? base.mode : override.mode === 'per_side' || override.mode === 'bilateral' ? override.mode : base.mode,
    camera: override.view === 'front' || override.view === 'side' ? override.view : base.camera,
    visibility: finite(override.visibility, base.visibility, 0.2, 0.9),
    minRom: finite(override.minRom, base.minRom, 5, 120),
    minRepMs,
    maxRepMs,
    dwellMs: finite(override.dwellMs, base.dwellMs, 0, 500),
  };
  if (spec.camera !== base.camera && id === 'vertical_push' && spec.camera === 'side') {
    spec.cue = {
      ...spec.cue,
      start: 'Turn sideways and keep a working shoulder, elbow and wrist visible.',
      lost: 'Keep a working shoulder, elbow and wrist visible from the side.',
    };
  }
  if (base.hold) {
    spec.hold = {
      ...base.hold,
      minHoldMs: finite(override.hold?.minHoldMs, base.hold.minHoldMs, 1000, 600000),
      maxDriftDeg: finite(override.hold?.maxDriftDeg, base.hold.maxDriftDeg, 2, 45),
    };
  }
  return spec;
}

export type FormFault = { rule: FormRuleId; message: string };
export type Phase = 'waiting' | 'start' | 'working' | 'peak' | 'returning' | 'lost' | 'holding';

export type EngineSnapshot = {
  patternId: PatternId;
  reps: number;
  leftReps: number;
  rightReps: number;
  partials: number;
  phase: Phase;
  /** Progress of the current repetition, 0..1. */
  progress: number;
  /** Smoothed angle of the measured side, degrees. */
  angle: number | null;
  /** Observed excursion of the current/last repetition, degrees. */
  rom: number;
  /** Longest continuous hold observed, milliseconds (hold patterns). */
  holdMs: number;
  /** Completed holds that met the minimum duration (hold patterns). */
  holds: number;
  visible: boolean;
  cue: string;
  faults: FormFault[];
  /** True only on the update that counted a repetition/hold. */
  counted: boolean;
  feedback?: 'depth' | 'tempo';
  /** False when the camera angle hides true depth; range is then compared with the person's own reps. */
  rangeVerified: boolean;
  /** A completed candidate rejected on this frame; never a counted rep. */
  rejection?: 'timing_failed';
};

/**
 * Per-exercise adjustments generated from catalog metadata (name, equipment,
 * body position). These change thresholds within safe bounds; they are not
 * validation evidence and cannot change the measured joints or invent a pattern.
 */
export type ExerciseConfigOverride = {
  /** Independent side counting for unilateral/alternating catalog entries. */
  mode?: 'bilateral' | 'per_side';
  view?: CameraView;
  visibility?: number;
  minRom?: number;
  minRepMs?: number;
  maxRepMs?: number;
  dwellMs?: number;
  hold?: { minHoldMs?: number; maxDriftDeg?: number };
};

export type CounterOptions = {
  exerciseName?: string;
  /** Camera view actually in use; form rules that need another view are skipped. */
  view?: CameraView;
  /** Override the visibility threshold (e.g. uploaded video with small subjects). */
  visibility?: number;
  /** Per-exercise catalog-derived adjustments. */
  override?: ExerciseConfigOverride;
  /** This person's full range, from two slow reps before the set. Without it a set of equally short reps looks full. */
  range?: PersonalRange;
};
export type PersonalRange = { left?: number; right?: number };

type SideName = 'left' | 'right';
type SideState = {
  phase: Phase;
  detector: ReturnType<typeof createCycleDetector>;
  filter: ReturnType<typeof createGlitchFilter>;
  lastAngle: number | null;
  lastRom: number;
  lastVisibleAt: number | null;
  /** Recent visibility of the whole joint triplet, 0..1. */
  trust: number;
};

const freshSide = (spec: PatternSpec): SideState => ({
  phase: 'waiting', lastAngle: null, lastRom: 0, lastVisibleAt: null, trust: 0,
  filter: createGlitchFilter(spec.minRepMs <= 250 ? GLITCH.fastDegreesPerSecond : GLITCH.degreesPerSecond),
  detector: createCycleDetector(spec.peakAngle < spec.startAngle ? -1 : 1, spec.minRom * ENGINE_THRESHOLDS.partialRomShare),
});

function visibilityOf(landmark: Landmark | undefined, floor: number) {
  if (!landmark || !Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) return false;
  const visibility = landmark.visibility ?? 1;
  const presence = landmark.presence ?? 1;
  return visibility >= floor && presence >= floor;
}

/**
 * Joint angle in degrees. x is multiplied by the frame aspect so the angle is
 * measured in square pixels; without this, portrait video biases every angle.
 */
export function jointAngle(frame: Pick<PoseFrame, 'landmarks' | 'aspect'>, indices: readonly [number, number, number], minimumVisibility = 0.5): number | null {
  const [ia, ib, ic] = indices;
  const a = frame.landmarks[ia], b = frame.landmarks[ib], c = frame.landmarks[ic];
  if (!visibilityOf(a, minimumVisibility) || !visibilityOf(b, minimumVisibility) || !visibilityOf(c, minimumVisibility)) return null;
  if (!(frame.aspect > 0) || !Number.isFinite(frame.aspect)) return null;
  const ax = (a.x - b.x) * frame.aspect, ay = a.y - b.y;
  const cx = (c.x - b.x) * frame.aspect, cy = c.y - b.y;
  const lengths = Math.hypot(ax, ay) * Math.hypot(cx, cy);
  if (!(lengths > 1e-6)) return null;
  const cosine = Math.max(-1, Math.min(1, (ax * cx + ay * cy) / lengths));
  return (Math.acos(cosine) * 180) / Math.PI;
}

/** Mean visibility of the triplet, or 0 when any of its joints is not usable. */
function sideScore(frame: PoseFrame, spec: PatternSpec, side: SideName, floor: number) {
  const joints = spec.joints[side].map(index => frame.landmarks[index]);
  return joints.every(joint => visibilityOf(joint, floor))
    ? joints.reduce((total, joint) => total + (joint.visibility ?? 1), 0) / joints.length : 0;
}

/** Shoulder (or hip) width against torso (or thigh) length: about 0.1 side-on, 0.6 facing the camera. */
function facingRatio(frame: PoseFrame, floor: number): number | null {
  const gap = (a: number, b: number) => visibilityOf(frame.landmarks[a], floor) && visibilityOf(frame.landmarks[b], floor)
    ? Math.hypot((frame.landmarks[a].x - frame.landmarks[b].x) * frame.aspect, frame.landmarks[a].y - frame.landmarks[b].y) : 0;
  const torso = Math.max(gap(LM.leftShoulder, LM.leftHip), gap(LM.rightShoulder, LM.rightHip));
  if (torso > 0 && gap(LM.leftShoulder, LM.rightShoulder) > 0) return gap(LM.leftShoulder, LM.rightShoulder) / torso;
  const thigh = Math.max(gap(LM.leftHip, LM.leftKnee), gap(LM.rightHip, LM.rightKnee));
  // Hips are roughly 0.6 of shoulder width and a thigh is close to a torso length.
  return thigh > 0 && gap(LM.leftHip, LM.rightHip) > 0 ? gap(LM.leftHip, LM.rightHip) / thigh / 0.6 : null;
}

const HIPS: readonly number[] = [LM.leftHip, LM.rightHip], SHOULDERS: readonly number[] = [LM.leftShoulder, LM.rightShoulder];
/** Raises are measured against the torso. With the hips out of the picture, straight down from the shoulder stands in for it. */
export const hipOptional = ([hip, shoulder]: readonly number[]) => HIPS.includes(hip) && SHOULDERS.includes(shoulder);
export function workingAngle(frame: Pick<PoseFrame, 'landmarks' | 'aspect'>, joints: readonly [number, number, number], visibility: number): number | null {
  const angle = jointAngle(frame, joints, visibility), shoulder = frame.landmarks[joints[1]];
  if (angle !== null || !hipOptional(joints) || !shoulder) return angle;
  const landmarks = [...frame.landmarks];
  landmarks[joints[0]] = { ...shoulder, y: shoulder.y + 0.3 };
  return jointAngle({ landmarks, aspect: frame.aspect }, joints, visibility);
}

function progressOf(spec: PatternSpec, angle: number) {
  const span = spec.peakAngle - spec.startAngle;
  if (span === 0) return 0;
  return Math.max(0, Math.min(1, (angle - spec.startAngle) / span));
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Landmark-verifiable form screening. Never a safety assessment. */
export function screenForm(
  spec: PatternSpec,
  frame: PoseFrame,
  view: CameraView,
  minimumVisibility: number,
): FormFault[] {
  const faults: FormFault[] = [];
  const lm = frame.landmarks;
  const has = (...indices: number[]) => indices.every(index => visibilityOf(lm[index], minimumVisibility));
  const torsoLength = (side: 'left' | 'right') => {
    const shoulder = side === 'left' ? LM.leftShoulder : LM.rightShoulder;
    const hip = side === 'left' ? LM.leftHip : LM.rightHip;
    if (!has(shoulder, hip)) return 0;
    return Math.hypot((lm[shoulder].x - lm[hip].x) * frame.aspect, lm[shoulder].y - lm[hip].y);
  };

  if (spec.form.includes('body_line') && view === 'side') {
    for (const [s, h, a] of [[LM.leftShoulder, LM.leftHip, LM.leftAnkle], [LM.rightShoulder, LM.rightHip, LM.rightAnkle]] as const) {
      if (!has(s, h, a)) continue;
      const line = jointAngle(frame, [s, h, a], minimumVisibility);
      if (line !== null && line < ENGINE_THRESHOLDS.bodyLineDegrees) {
        faults.push({ rule: 'body_line', message: 'Hips are not in line with the shoulders and ankles.' });
        break;
      }
    }
  }

  if (spec.form.includes('spine_neutral') && view === 'side') {
    for (const [e, s, h] of [[LM.leftEar, LM.leftShoulder, LM.leftHip], [LM.rightEar, LM.rightShoulder, LM.rightHip]] as const) {
      if (!has(e, s, h)) continue;
      const line = jointAngle(frame, [e, s, h], minimumVisibility);
      if (line !== null && line < ENGINE_THRESHOLDS.spineDegrees) {
        faults.push({ rule: 'spine_neutral', message: 'Head and shoulders are drifting ahead of the hips; keep the spine long.' });
        break;
      }
    }
  }

  if (spec.form.includes('knee_valgus') && view === 'front') {
    for (const side of ['left', 'right'] as const) {
      const hip = side === 'left' ? LM.leftHip : LM.rightHip;
      const knee = side === 'left' ? LM.leftKnee : LM.rightKnee;
      const ankle = side === 'left' ? LM.leftAnkle : LM.rightAnkle;
      if (!has(hip, knee, ankle)) continue;
      const inward = (side === 'left' ? lm[knee].x - lm[ankle].x : lm[ankle].x - lm[knee].x) * frame.aspect;
      const torso = torsoLength(side);
      if (torso > 1e-6 && inward / torso > ENGINE_THRESHOLDS.kneeValgusTorso) {
        faults.push({ rule: 'knee_valgus', message: `The ${side} knee is tracking inward; push it out over the foot.` });
        break;
      }
    }
  }

  if (spec.form.includes('knee_over_toe') && view === 'side') {
    for (const side of ['left', 'right'] as const) {
      const knee = side === 'left' ? LM.leftKnee : LM.rightKnee;
      const toe = side === 'left' ? LM.leftFootIndex : LM.rightFootIndex;
      if (!has(knee, toe)) continue;
      const torso = torsoLength(side);
      if (torso > 1e-6 && (lm[knee].x - lm[toe].x) * frame.aspect / torso > ENGINE_THRESHOLDS.kneeToeTorso) {
        faults.push({ rule: 'knee_over_toe', message: 'The front knee is travelling well past the toes.' });
        break;
      }
    }
  }

  if (spec.form.includes('uneven_bar') && view === 'front' && has(LM.leftShoulder, LM.rightShoulder, LM.leftWrist, LM.rightWrist)) {
    // Measured against the shoulders, so a tilted phone does not look like a tilted bar.
    const slope = (a: number, b: number) => Math.atan2(lm[b].y - lm[a].y, Math.abs(lm[b].x - lm[a].x) * frame.aspect) * 180 / Math.PI;
    if (Math.abs(slope(LM.leftWrist, LM.rightWrist) - slope(LM.leftShoulder, LM.rightShoulder)) > ENGINE_THRESHOLDS.barTiltDegrees) {
      faults.push({ rule: 'uneven_bar', message: 'The bar is tilting. Rack it and check both sides match.' });
    }
  }

  if (spec.form.includes('torso_swing') && (view === 'front' || view === 'side')) {
    for (const [s, h] of [[LM.leftShoulder, LM.leftHip], [LM.rightShoulder, LM.rightHip]] as const) {
      if (!has(s, h)) continue;
      const lean = Math.abs(lm[s].x - lm[h].x) * frame.aspect;
      const height = Math.abs(lm[s].y - lm[h].y);
      if (height > 1e-6 && lean / height > ENGINE_THRESHOLDS.torsoLeanRatio) {
        faults.push({ rule: 'torso_swing', message: 'The torso is swinging; brace the trunk and move the working joint only.' });
        break;
      }
    }
  }

  return faults;
}

class PatternCounter {
  private readonly spec: PatternSpec;
  private readonly view: CameraView;
  private readonly visibility: number;
  private readonly sides: Record<SideName, SideState>;
  private lead: SideName = 'left';
  /** Smoothed facingRatio; null until the body has been seen well enough to tell. */
  private facing: number | null = null;
  /** Every repetition of the set with its range per side. `readable` is false when the camera angle hides depth. */
  private record: { peakAt: number; rom: Partial<Record<SideName, number>>; readable: boolean }[] = [];
  private lastFull = true;
  private readonly range?: PersonalRange;
  /** Whether each counted rep was full, or null when the rest of the body corrected the count and reps cannot be told apart. */
  private judged: boolean[] | null = [];
  private meter: ReturnType<typeof createMotionMeter>;
  private movedAt = -Infinity;
  private body: ReturnType<typeof createBodyCounter>;
  /** Share of recent frames in which the working joint could be measured. */
  private seen = { frames: 0, joint: 0 };
  private reps = 0;
  private leftReps = 0;
  private rightReps = 0;
  private partials = 0;
  /** The numbers on screen and in the log. A set is judged again after every rep, but a shown number never goes down. */
  private shown = { total: 0, full: 0, left: 0, right: 0, behindSince: -1 };
  private holdMs = 0;
  private lastHoldMs = 0;
  private longestHoldMs = 0;
  private holds = 0;
  private holdingSince = -1;
  private holdStartAngle = 0;
  private holdSeenAt = -Infinity;
  private lastTimestamp = -Infinity;
  private faults: FormFault[] = [];
  private feedback: 'depth' | 'tempo' | undefined;
  private rejection: 'timing_failed' | undefined;
  private faultSince = new Map<FormRuleId, number>();

  constructor(spec: PatternSpec, options: CounterOptions = {}) {
    const resolved = resolvePatternSpec(spec.id, options.override);
    const name = options.exerciseName?.toLowerCase() ?? '';
    // A bench/machine press does not have a push-up's shoulder-to-ankle line.
    // Likewise a supported or bent-over row can have an intentionally inclined torso.
    const barbell = /barbell|ez[ -]?bar/.test(name) && !/single|one arm|alternat/.test(name) && ['horizontal_push', 'vertical_push', 'curl', 'upright_row', 'horizontal_pull'].includes(resolved.id);
    this.spec = name ? { ...resolved, form: [...resolved.form, ...(barbell ? ['uneven_bar' as const] : [])].filter(rule =>
      !(rule === 'body_line' && resolved.id === 'horizontal_push' && !/push[ -]?up/.test(name)) &&
      !(rule === 'torso_swing' && /seated|preacher|supported|t[ -]?bar|bent.over|incline|lying/.test(name))) } : resolved;
    this.view = options.view ?? resolved.camera;
    const { left, right } = options.range ?? {};
    if (left || right) this.range = { left: left || right, right: right || left };
    this.visibility = options.visibility ?? resolved.visibility;
    this.sides = { left: freshSide(this.spec), right: freshSide(this.spec) };
    this.body = createBodyCounter(usesArms(this.spec));
    this.meter = createMotionMeter(this.spec.smallMotion ? 0.015 : 0.05, 60);
  }

  reset() {
    this.faultSince.clear();
    this.record = [];
    this.body = createBodyCounter(usesArms(this.spec));
    this.seen = { frames: 0, joint: 0 };
    this.sides.left = freshSide(this.spec);
    this.sides.right = freshSide(this.spec);
    this.reps = 0;
    this.leftReps = 0;
    this.rightReps = 0;
    this.partials = 0;
    this.shown = { total: 0, full: 0, left: 0, right: 0, behindSince: -1 };
    this.holdMs = 0;
    this.lastHoldMs = 0;
    this.longestHoldMs = 0;
    this.holds = 0;
    this.holdingSince = -1;
    this.lastTimestamp = -Infinity;
    this.faults = [];
  }

  suspend() {
    this.faultSince.clear();
    this.body.restart();
    for (const side of [this.sides.left, this.sides.right]) {
      side.detector.restart();
      side.filter.reset();
      Object.assign(side, { phase: 'waiting', lastAngle: null, lastVisibleAt: null });
    }
    this.holdingSince = -1;
    this.holdMs = 0;
    this.lastTimestamp = -Infinity;
    this.faults = [];
  }

  private sideSnapshot(side: SideState, angle: number | null): EngineSnapshot {
    const span = Math.abs(this.spec.peakAngle - this.spec.startAngle) || 1;
    const rom = Math.round((side.detector.swing() || side.lastRom) * 10) / 10;
    const progress = angle === null ? 0 : progressOf(this.spec, angle);
    const visible = side.phase !== 'lost' && angle !== null;
    const cue = !visible ? this.spec.cue.lost
      : side.phase === 'peak' ? this.spec.cue.peak
        : side.phase === 'start' ? this.spec.cue.start
          : this.spec.cue.working;
    return {
      patternId: this.spec.id, reps: this.shown.full, leftReps: this.shown.left, rightReps: this.shown.right,
      partials: this.shown.total - this.shown.full, phase: side.phase, progress, angle: angle === null ? null : Math.round(angle * 10) / 10,
      rom: clamp(rom, 0, span * 2), holdMs: this.holdingSince >= 0 ? this.holdMs : this.lastHoldMs, holds: this.holds, visible, cue,
      faults: this.faults, counted: false, rangeVerified: this.rangeVerified(),
    };
  }

  update(frame: PoseFrame): EngineSnapshot {
    this.feedback = undefined;
    this.rejection = undefined;
    const ts = frame.timestamp;
    if (!Number.isFinite(ts) || ts <= this.lastTimestamp) {
      return this.primarySnapshot(frame);
    }
    const ratio = facingRatio(frame, 0.5);
    if (ratio !== null) this.facing = this.facing === null ? ratio : this.facing + (ratio - this.facing) * 0.1;
    // Require sustained, high-confidence evidence. Occlusion is not bad form.
    const measurable = workingAngle(frame, this.spec.joints.left, this.visibility) !== null || workingAngle(frame, this.spec.joints.right, this.visibility) !== null;
    const candidates = measurable ? screenForm(this.spec, frame, this.actualView(), Math.max(.8, this.visibility)) : [];
    const present = new Set(candidates.map(fault => fault.rule));
    for (const rule of this.faultSince.keys()) if (!present.has(rule)) this.faultSince.delete(rule);
    const faults = candidates.filter(fault => {
      const since = this.faultSince.get(fault.rule);
      if (since === undefined || ts - this.lastTimestamp > 500) { this.faultSince.set(fault.rule, ts); return false; }
      return ts - since >= 600;
    });
    this.faults = faults;
    if (this.spec.mode === 'hold') return { ...this.updateHold(frame, ts), faults };

    const shownBefore = this.shown.total;
    let ownJoint = false;
    const leftAngle = workingAngle(frame, this.spec.joints.left, this.visibility);
    const rightAngle = workingAngle(frame, this.spec.joints.right, this.visibility);

    if (this.meter.moved(frame.landmarks, ts, frame.aspect) !== false) this.movedAt = ts;
    this.seen.frames += 1;
    if (leftAngle !== null || rightAngle !== null) this.seen.joint += 1;
    const moved = this.spec.mode === 'bilateral' && this.body.update(frame, this.movedAt);
    for (const name of ['left', 'right'] as const) {
      const side = this.sides[name];
      side.trust += (sideScore(frame, this.spec, name, this.visibility) - side.trust) * 0.2;
    }
    // Follow the clearer side; the margin stops the lead flickering between equals.
    const other: SideName = this.lead === 'left' ? 'right' : 'left';
    if (this.sides[other].trust > this.sides[this.lead].trust + 0.1) this.lead = other;
    for (const [name, angle] of [['left', leftAngle], ['right', rightAngle]] as const) {
      const cycle = this.stepSide(name, angle, ts);
      if (cycle && !this.spec.wholeBody && (this.spec.mode === 'per_side' || name === this.lead)) { this.judge(name, cycle); ownJoint = true; }
    }
    if (moved) this.tally();
    this.settle(ts, ownJoint);
    this.lastTimestamp = ts;
    const snapshot = this.primarySnapshot(frame);
    return { ...snapshot, faults, counted: this.shown.total > shownBefore, feedback: this.feedback, rejection: this.rejection };
  }

  private primarySnapshot(frame: PoseFrame): EngineSnapshot {
    const left = this.sides.left, right = this.sides.right;
    if (this.spec.mode === 'per_side') {
      // Report the side that is actually working, not whichever triplet is
      // first in the array.
      const rank = (side: SideState) => side.phase === 'peak' ? 4 : side.phase === 'working' ? 3 : side.phase === 'returning' ? 2 : side.phase === 'start' ? 1 : 0;
      const side = rank(right) > rank(left) ? right : left;
      const angle = side.lastAngle ?? workingAngle(frame, this.spec.joints[side === left ? 'left' : 'right'], this.visibility);
      return this.sideSnapshot(side, angle);
    }
    const angle = workingAngle(frame, this.spec.joints[this.lead], this.visibility);
    return this.sideSnapshot(this.sides[this.lead], angle);
  }

  private stepSide(name: SideName, angle: number | null, ts: number): RepCycle | null {
    const state = this.sides[name];
    if (state.lastVisibleAt !== null && ts - state.lastVisibleAt > ENGINE_THRESHOLDS.lostMs) { state.detector.restart(); state.filter.reset(); }
    if (angle === null) {
      state.phase = 'lost';
      return null;
    }
    state.lastVisibleAt = ts;
    const steady = state.filter.update(angle, ts);
    if (steady === null) {
      // A limb whose landmarks keep jumping should not lead, however confident the model is.
      state.trust *= ENGINE_THRESHOLDS.glitchTrust;
      return null;
    }
    state.lastAngle = angle;
    const cycle = state.detector.update(angle, ts);
    if (cycle) state.lastRom = cycle.rom;
    else if (state.detector.elapsed(ts) > this.spec.maxRepMs * ENGINE_THRESHOLDS.slowestShare) state.detector.restart();
    state.phase = !state.detector.swing() ? 'start'
      : progressOf(this.spec, angle) >= this.spec.peakThreshold ? 'peak'
        : state.detector.returning(angle) ? 'returning' : 'working';
    return cycle;
  }

  /** The view the camera really has; a rule for one view must never judge the other. */
  private actualView(): CameraView {
    return this.facing === null ? this.view : this.facing > ENGINE_THRESHOLDS.frontRatio ? 'front' : 'side';
  }

  /** Side-view bends are foreshortened from the front, so their depth cannot be read there. */
  private rangeVerified() {
    return this.spec.ownRange === true || this.spec.camera !== 'side' || this.actualView() === 'side';
  }

  /** Record a movement cycle, then judge the whole set again with what is now known about this person. */
  private judge(name: SideName, cycle: RepCycle) {
    const duration = cycle.endedAt - cycle.startedAt;
    // Someone resting or lying still must not collect reps from a jittery picture.
    if (this.movedAt < cycle.startedAt) return;
    if (duration < this.spec.minRepMs * ENGINE_THRESHOLDS.fastestShare) {
      this.feedback = 'tempo';
      this.rejection = 'timing_failed';
      return;
    }
    const last = this.record[this.record.length - 1];
    const together = last && last.rom[name] === undefined
      && Math.abs(cycle.peakAt - last.peakAt) <= Math.max(ENGINE_THRESHOLDS.sameRepMs, duration * ENGINE_THRESHOLDS.sameRepShare);
    // Both limbs moving together are one repetition, as good as its clearer side.
    if (together) last.rom[name] = cycle.rom;
    else this.record.push({ peakAt: cycle.peakAt, rom: { [name]: cycle.rom }, readable: this.rangeVerified() });
    this.tally();
    if (!together && this.partials > 0 && !this.lastFull) this.feedback = 'depth';
    else if (duration < this.spec.minRepMs) this.feedback = 'tempo';
  }

  /**
   * People differ in build, mobility and camera angle, so range is compared with this person's own
   * repetitions, never with a textbook angle. Early reps are judged again as more of the set is seen.
   */
  private tally() {
    const usual = (name: SideName) => {
      return usualRange(this.record.flatMap(rep => rep.rom[name] ?? []));
    };
    const own = { left: usual('left'), right: usual('right') };
    const kept = (name: SideName) => this.record.flatMap(rep => rep.rom[name] ?? []).filter(rom => rom >= own[name] * CYCLE_TUNING.recentRangeShare);
    const needed = { left: fullShare(kept('left')), right: fullShare(kept('right')) };
    const floor = this.spec.ownRange === true ? 0 : this.spec.minRom * ENGINE_THRESHOLDS.leastRomShare;
    this.reps = this.partials = this.leftReps = this.rightReps = 0;
    const judged: boolean[] = this.judged = [];
    const goal = { left: Math.max(own.left, this.range?.left ?? 0), right: Math.max(own.right, this.range?.right ?? 0) };
    for (const rep of this.record) {
      const share = (name: SideName) => (rep.rom[name] === undefined ? 0 : rep.rom[name] / own[name]);
      // Shifting into position before the first real rep.
      if (Math.max(share('left'), share('right')) < CYCLE_TUNING.recentRangeShare) continue;
      const deep = (name: SideName) => !rep.readable || (rep.rom[name] ?? 0) >= floor;
      const full = (name: SideName) => rep.rom[name] !== undefined && rep.rom[name]! >= needed[name] * goal[name] && deep(name);
      const left = full('left'), right = full('right');
      if (left) this.leftReps += 1;
      if (right) this.rightReps += 1;
      // One joint can look short because of the camera angle or a hidden hand. It is short only if the rest of the body agrees.
      this.lastFull = left || right || (!this.range && this.spec.mode === 'bilateral' && (deep('left') || deep('right')) && this.body.reached(rep.peakAt) === true);
      if (this.lastFull) this.reps += 1; else this.partials += 1;
      judged.push(this.lastFull);
    }
    // One side at a time is not a whole-body rhythm, so those exercises stay with their own joint.
    if (this.spec.mode !== 'bilateral') return;
    const lead = this.reps + this.partials, clear = !this.spec.wholeBody && this.seen.joint >= this.seen.frames * ENGINE_THRESHOLDS.jointSeenShare;
    const body = this.body.count(clear ? lead : undefined);
    // The working joint is the better judge of range; the rest of the body only overrules it on a real miscount.
    if (body && (clear ? Math.abs(body.total - lead) > 1 : body.total > lead)) {
      // The body's own rhythm cannot see that a whole set is short, so with a known range the short reps stay short.
      this.partials = this.range ? Math.min(this.partials, body.total) : body.total - body.full;
      this.reps = body.total - this.partials;
      this.judged = null;
    }
  }

  /** Bring the shown numbers up to the judged ones, one rep at a time. The rest of the body must stay ahead of the working joint for a while before it adds a rep. */
  private settle(ts: number, ownJoint: boolean) {
    const total = this.reps + this.partials, shown = this.shown;
    if (total <= shown.total) shown.behindSince = -1;
    else if (shown.behindSince < 0) shown.behindSince = ts;
    if (total > shown.total && (ownJoint || ts - shown.behindSince >= ENGINE_THRESHOLDS.catchUpMs)) { shown.total += 1; shown.behindSince = ts; }
    shown.full = Math.min(shown.total, Math.max(shown.full, this.reps));
    shown.left = Math.max(shown.left, this.leftReps);
    shown.right = Math.max(shown.right, this.rightReps);
  }

  private updateHold(frame: PoseFrame, ts: number): EngineSnapshot {
    const spec = this.spec, hold = spec.hold!;
    const left = jointAngle(frame, spec.joints.left, this.visibility);
    const right = jointAngle(frame, spec.joints.right, this.visibility);
    this.lastTimestamp = ts;
    const angle = left ?? right;
    if (angle === null) {
      // One unreadable frame is not the end of a hold.
      if (this.holdingSince >= 0 && ts - this.holdSeenAt <= ENGINE_THRESHOLDS.holdGapMs) return this.holdSnapshot(this.sides.left.lastAngle);
      if (this.holdingSince >= 0) this.finishHold();
      this.sides.left.phase = 'lost';
      return this.holdSnapshot(null);
    }
    this.holdSeenAt = ts;
    this.sides.left.lastAngle = angle;
    const inZone = angle >= hold.minAngle && angle <= hold.maxAngle;
    if (!inZone) {
      if (this.holdingSince >= 0) this.finishHold();
      this.sides.left.phase = 'start';
      this.holdStartAngle = angle;
      return this.holdSnapshot(angle);
    }
    if (this.holdingSince < 0) {
      this.holdingSince = ts;
      this.holdStartAngle = angle;
    } else if (Math.abs(angle - this.holdStartAngle) > hold.maxDriftDeg) {
      // Drift beyond tolerance breaks the hold; restart the count from here.
      this.finishHold();
      this.holdingSince = ts;
      this.holdMs = 0;
      this.holdStartAngle = angle;
    }
    this.holdMs = ts - this.holdingSince;
    this.lastHoldMs = 0;
    this.longestHoldMs = Math.max(this.longestHoldMs, this.holdMs);
    this.sides.left.phase = 'holding';
    return this.holdSnapshot(angle);
  }

  private finishHold() {
    const spec = this.spec, hold = spec.hold!;
    if (this.holdMs >= hold.minHoldMs) {
      this.holds += 1;
      this.reps += 1;
    }
    this.lastHoldMs = this.holdMs;
    this.holdMs = 0;
    this.holdingSince = -1;
    this.sides.left.phase = 'start';
  }

  /** Numbers of the short reps, counted from 1; null when they cannot be placed. */
  shortReps(): number[] | null {
    const short = this.judged?.flatMap((full, index) => (full ? [] : [index + 1]));
    return short && this.judged!.length === this.shown.total && short.length === this.shown.total - this.shown.full ? short : null;
  }

  /** Average range of the reps so far, for `range` in the set that follows. */
  measuredRange(): PersonalRange | null {
    const average = (name: SideName) => { const roms = this.record.flatMap(rep => rep.rom[name] ?? []); return roms.length ? roms.reduce((sum, rom) => sum + rom, 0) / roms.length : undefined; };
    const left = average('left'), right = average('right');
    return left || right ? { left, right } : null;
  }

  /** Close an open hold at the end of a recording. Live sessions never need this. */
  finish() {
    if (this.spec.mode === 'hold' && this.holdingSince >= 0) this.finishHold();
  }

  private holdSnapshot(angle: number | null): EngineSnapshot {
    const hold = this.spec.hold!;
    const holding = this.sides.left.phase === 'holding';
    return {
      patternId: this.spec.id, reps: this.reps, leftReps: 0, rightReps: 0, partials: this.partials,
      phase: holding ? 'holding' : this.sides.left.phase, progress: angle === null ? 0 : clamp(angle / Math.max(hold.maxAngle, 1), 0, 1),
      angle: angle === null ? null : Math.round(angle * 10) / 10, rom: 0,
      holdMs: this.holdingSince >= 0 ? this.holdMs : this.lastHoldMs, holds: this.holds, visible: angle !== null,
      cue: angle === null ? this.spec.cue.lost : holding ? this.spec.cue.peak : this.spec.cue.start,
      faults: this.faults, counted: false, rangeVerified: true,
    };
  }

  /** Snapshot without a new frame (used after finish() and by the public API). */
  summary(): EngineSnapshot {
    if (this.spec.mode === 'hold') return this.holdSnapshot(this.sides.left.lastAngle);
    const rank = (side: SideState) => side.phase === 'peak' ? 4 : side.phase === 'working' ? 3 : side.phase === 'returning' ? 2 : side.phase === 'start' ? 1 : 0;
    const side = this.spec.mode === 'bilateral' ? this.sides[this.lead] : rank(this.sides.right) > rank(this.sides.left) ? this.sides.right : this.sides.left;
    return this.sideSnapshot(side, side.lastAngle);
  }
}

export type ExerciseCounter = {
  readonly patternId: PatternId;
  update(frame: PoseFrame): EngineSnapshot;
  snapshot(): EngineSnapshot;
  shortReps(): number[] | null;
  measuredRange(): PersonalRange | null;
  /** Finalise an unfinished hold (video recordings only; safe to call once). */
  finish(): void;
  suspend(): void;
  reset(): void;
};

export function createExerciseCounter(patternId: PatternId, options: CounterOptions = {}): ExerciseCounter {
  const spec = patternSpec(patternId);
  const counter = new PatternCounter(spec, options);
  let last: EngineSnapshot = {
    patternId, reps: 0, leftReps: 0, rightReps: 0, partials: 0, phase: 'waiting', progress: 0,
    angle: null, rom: 0, holdMs: 0, holds: 0, visible: false, cue: spec.cue.start, faults: [], counted: false, rangeVerified: true,
  };
  return {
    patternId,
    update(frame) { last = counter.update(frame); return last; },
    snapshot() { return counter.summary(); },
    shortReps() { return counter.shortReps(); },
    measuredRange() { return counter.measuredRange(); },
    finish() { counter.finish(); },
    suspend() { counter.suspend(); last = { ...last, phase: 'waiting', progress: 0, angle: null, rom: 0, visible: false, faults: [], counted: false }; },
    reset() { counter.reset(); last = { ...last, reps: 0, leftReps: 0, rightReps: 0, partials: 0, phase: 'waiting', progress: 0, rom: 0, holdMs: 0, holds: 0, counted: false }; },
  };
}

/**
 * Compare live and uploaded processing on the same landmark sequence.
 * Differences must come only from sampling, not from divergent logic.
 */
export function analyzeSequence(
  patternId: PatternId,
  frames: readonly PoseFrame[],
  options: CounterOptions = {},
) {
  const counter = createExerciseCounter(patternId, options);
  let counted = 0, peakAngle = -Infinity, minAngle = Infinity, lastPhase: Phase = 'waiting';
  const transitions: Array<{ timestamp: number; from: Phase; to: Phase }> = [];
  const faults = new Set<FormRuleId>();
  for (const frame of frames) {
    const result = counter.update(frame);
    for (const fault of result.faults) faults.add(fault.rule);
    if (result.counted) counted += 1;
    if (result.angle !== null) {
      peakAngle = Math.max(peakAngle, result.angle);
      minAngle = Math.min(minAngle, result.angle);
    }
    if (result.phase !== lastPhase) {
      transitions.push({ timestamp: frame.timestamp, from: lastPhase, to: result.phase });
      lastPhase = result.phase;
    }
  }
  counter.finish();
  const final = counter.snapshot();
  return {
    ...final,
    reps: final.reps,
    counted,
    angleRange: Number.isFinite(minAngle) ? { min: minAngle, max: peakAngle } : null,
    transitions,
    faults: [...faults],
  };
}
