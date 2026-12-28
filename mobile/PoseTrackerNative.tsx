import { createPaceCheck, DRAW_APPEAR, DRAW_VISIBILITY, LEAST_FPS, MIN_DRAW_LANDMARKS, TRACKING_UI_UPDATE_MS } from '../shared/poseConfig';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Camera } from 'expo-camera';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { Accelerometer } from 'expo-sensors';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Heart from 'lucide-react-native/icons/heart';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Square from 'lucide-react-native/icons/square';
import SwitchCamera from 'lucide-react-native/icons/switch-camera';
import Volume2 from 'lucide-react-native/icons/volume-2';
import VolumeX from 'lucide-react-native/icons/volume-x';
import Wrench from 'lucide-react-native/icons/wrench';
import Svg, { Path } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import NativeTrackingCamera, { type NativeTrackingOptions } from './NativeTrackingCamera';
import { createPoseStartGate, framingHint, trackingView } from './poseStartGate';
import { createCameraRecovery, cameraRecoveryMessage, type CameraRecoveryState } from '../shared/cameraRecovery';
import { createPoseSessionClock, POSE_ISSUES, repSlowdown, type NativePoseSummary, type PoseIssueId, type TrackedSetPlan, createRepReport } from '../shared/poseSessionSummary';
import { RANGE_REPS, rangeMemory } from './rangeMemory';
import { createLandmarkFilter } from '../shared/landmarkFilter';
import { createPoseMotion, jointSlot, livePath, POSE_END_MS, poseOpacity, segmentPath, type PoseMotion } from './poseMotion';
import { createStablePoseSegments } from './poseSegments';
import { createLiftTrace } from './liftTrace';
import { createPoseCueController, type PoseCue } from './poseCue';
import { createPoseSafety, type SafetyPhase } from './poseSafety';
import { createRiskMonitor, type RiskAlert } from './poseRisk';
import { exerciseIntensity, SAFETY_PROFILE } from '../shared/exerciseIntensity';
import { startNativeAlarm, stopNativeAlarm } from './inactivity/nativeAlarm';
import { createMovementDetector } from './inactivity/movement.mjs';
import PoseAlarmScreen, { SafetyCheckScreen, type Delivery } from './PoseAlarmScreen';
import {
  createExerciseCounter,
  isPatternId,
  patternSpec,
  targetFps,
  type EngineSnapshot,
  type ExerciseConfigOverride,
  type PatternId,
} from '../shared/exerciseEngine';

type Props = { token?: string; exercise: string; name: string; pattern: string; support?: string; contactName?: string; /** This phone can text the contact by itself. */ willText?: boolean; age?: number; override?: ExerciseConfigOverride; set?: TrackedSetPlan; close: (summary?: NativePoseSummary) => void; /** The "Are you okay?" countdown began. */ onSafetyCheck?: () => void; onSafetyAlarm: () => void; onSafetyStop: () => void; deliveryStatus: Delivery };

const supportLabel = (support?: string) => {
  if (support === 'FULLY_SUPPORTED') return 'Camera tracking available';
  return 'Estimated tracking · review your results';
};
const ICONS = { switch: SwitchCamera, pause: Pause, play: Play, stop: Square, sound: Volume2, mute: VolumeX, wrench: Wrench, heart: Heart };
type IconName = keyof typeof ICONS;
function ActionIcon({ name, color = '#0b0f15' }: { name: IconName; color?: string }) {
  const Lucide = ICONS[name];
  return <Lucide size={20} color={color} strokeWidth={2} accessible={false}/>;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const bones = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
] as const;
const boneSlots = bones.map(([a, b]) => [jointSlot(a), jointSlot(b)]);
const faultJoints: Record<string, readonly number[]> = {
  uneven_bar: [11, 12, 13, 14, 15, 16], body_line: [11, 12, 23, 24, 27, 28], spine_neutral: [11, 12, 23, 24],
  knee_valgus: [23, 24, 25, 26, 27, 28], knee_over_toe: [25, 26, 27, 28], torso_swing: [11, 12, 23, 24],
};

const mapPoint = (landmark: { x: number; y: number } | undefined, width: number, height: number, scale: number, ox: number, oy: number) =>
  landmark ? { x: ox + landmark.x * width * scale, y: oy + landmark.y * height * scale } : null;

// Backward capture-clock jumps larger than this are a camera restart, not a late frame.
const CAPTURE_CLOCK_RESET_MS = 2000;
const STATUS_HOLD_MS = 1200;

export default function PoseTrackerNative({ name, pattern, support, contactName, willText, age, override, set, close, onSafetyCheck, onSafetyAlarm, onSafetyStop, deliveryStatus }: Props) {
  const intensity = exerciseIntensity(name, pattern, isPatternId(pattern) && patternSpec(pattern).mode === 'hold');
  const safetyProfile = SAFETY_PROFILE[intensity];
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const alive = useRef(true);
  const [permission, setPermission] = useState<boolean | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [paused, setPaused] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraGeneration, setCameraGeneration] = useState(0);
  const [recoveryState, setRecoveryState] = useState<CameraRecoveryState>({phase:'idle',attempt:0});
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [status, setStatus] = useState('Getting your camera ready…');
  // The skeleton moves between results: the UI thread reads where each joint is, poseAge ms after the last one.
  const pose = useSharedValue<(PoseMotion & { bones: number[][]; faults: number[][] }) | null>(null);
  const poseAge = useSharedValue(POSE_END_MS);
  const lift = useSharedValue<{ path: string; crane: string; live: number[]; torso: number[] } | null>(null);
  const poseMotion = useRef(createPoseMotion());
  const screenPoints = useRef<({ x: number; y: number; visibility?: number } | undefined)[]>([]);
  const [torsoAngle, setTorsoAngle] = useState<number | null>(null);
  const recentRepTimes = useRef<number[]>([]);
  // Whole set, for the fatigue reading. Pausing or losing the camera starts a new run.
  const setRepTimes = useRef<number[]>([]);
  const slowdown = useRef<number | undefined>(undefined);
  const targetReached = useRef(false);
  const [cadence, setCadence] = useState<number | null>(null);
  const lastCaptureTime = useRef<number | null>(null);
  const lastTaken = useRef(-Infinity);
  const paceCheck = useRef(createPaceCheck(LEAST_FPS.other));
  // Stays on once shown: reps already missed do not come back when the phone speeds up.
  const [slowPhone, setSlowPhone] = useState(false);
  const stableSegments = useRef(createStablePoseSegments(bones, DRAW_VISIBILITY, 300, DRAW_APPEAR));
  const animatedSkeleton = useAnimatedProps(() => ({ d: segmentPath(pose.value, pose.value?.bones, poseAge.value), opacity: poseOpacity(poseAge.value) }));
  const animatedFault = useAnimatedProps(() => ({ d: segmentPath(pose.value, pose.value?.faults, poseAge.value), opacity: poseOpacity(poseAge.value) }));
  const animatedTrace = useAnimatedProps(() => ({ d: lift.value ? lift.value.path + livePath(pose.value, lift.value.live, poseAge.value) : '' }));
  const animatedCrane = useAnimatedProps(() => ({ d: lift.value?.crane ?? '' }));
  const animatedTorso = useAnimatedProps(() => ({ d: lift.value?.torso.length ? segmentPath(pose.value, [lift.value.torso], poseAge.value) : '', opacity: poseOpacity(poseAge.value) }));
  const cueController = useRef(createPoseCueController());
  const activeCue = useRef<PoseCue | null>(null);
  const [cue, setCue] = useState<PoseCue | null>(null);
  const [muted, setMuted] = useState(false);
  const safety = useRef(createPoseSafety({ stillMs: safetyProfile.stillMs, countdownMs: safetyProfile.countdownMs }));
  const risk = useRef(createRiskMonitor(intensity, age));
  const riskAlertRef = useRef<RiskAlert | null>(null);
  const [riskAlert, setRiskAlert] = useState<RiskAlert | null>(null);
  const [equipmentStop, setEquipmentStop] = useState(false);
  const safetyEnabled = useRef(false);
  const safetyPhaseRef = useRef<SafetyPhase>('unavailable');
  const [safetyPhase, setSafetyPhase] = useState<SafetyPhase>('unavailable');
  const [safetySeconds, setSafetySeconds] = useState(Math.round(safetyProfile.countdownMs / 1000));
  const [alarmSound, setAlarmSound] = useState(true);
  const [motionSensorAvailable, setMotionSensorAvailable] = useState<boolean | null>(null);
  const issueCounts = useRef<Partial<Record<PoseIssueId, number>>>({});
  const repReport = useRef(createRepReport());
  /** Setup reps done so far while the person's range is being measured; null once the set itself is running. */
  const learningRef = useRef<number | null>(null);
  const [learning, setLearning] = useState<number | null>(null);
  const previousIssues = useRef(new Set<string>());
  const [viewSize, setViewSize] = useState({ width: 0, height: 0 });
  const speechGeneration = useRef(0);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const counter = useRef<ReturnType<typeof createExerciseCounter> | null>(null);
  const clock = useRef(createPoseSessionClock(() => performance.now()));
  const hasTracked = useRef(false);
  const lastUi = useRef(0);
  const visibilityGate = useRef(createPoseStartGate());
  const counting = useRef(false);
  const lostSince = useRef<number | null>(null);
  const said = useRef(-Infinity);
  const systemPromptPending = useRef(false);
  const patternId: PatternId = isPatternId(pattern) ? pattern : 'squat';
  const landmarkFilter = useMemo(() => createLandmarkFilter(['horizontal_push', 'jumping_jack', 'high_knees', 'mountain_climber'].includes(patternId)), [patternId]);
  const liftTrace = useMemo(() => createLiftTrace(patternId), [patternId]);
  const lifecycle = useRef({paused,permission,blurred:false});
  lifecycle.current.paused=paused; lifecycle.current.permission=permission;
  const nativeTicket = useRef(0);
  const recovery = useRef<ReturnType<typeof createCameraRecovery> | null>(null);
  if (!recovery.current) recovery.current=createCameraRecovery({
    setTimer:setTimeout,clearTimer:clearTimeout,
    eligible:()=>alive.current && AppState.currentState==='active' && !lifecycle.current.blurred && !lifecycle.current.paused && lifecycle.current.permission===true,
    start:ticket=>{nativeTicket.current=ticket;setCameraReady(false);setCameraGeneration(value=>value+1);},
    release:()=>{clock.current.pause();counter.current?.suspend();counting.current=false;visibilityGate.current.reset();if(alive.current)setCameraReady(false);},
    changed:state=>{if(alive.current)setRecoveryState(state);},
  });
  const cameraTicket=nativeTicket.current;
  const finishSession = () => {
    // A camera frame can still arrive before this screen closes. It must not switch the safety watch, or a stopped alarm, back on.
    alive.current = false;
    safetyEnabled.current = false;
    deactivateKeepAwake('pose-safety');
    stopNativeAlarm();
    clock.current.pause();
    // Setup reps are not a set.
    const result = hasTracked.current && learningRef.current === null ? counter.current?.snapshot() : null;
    const form = result && patternSpec(patternId).mode !== 'hold' ? repReport.current.finish(result.reps, result.partials, counter.current?.shortReps() ?? null) : undefined;
    // Every rep short points at a wrong range, for example after moving the phone. The next set measures it again.
    if (form && form.short >= 3 && form.full === 0) rangeMemory.forget(name);
    const issues = Object.entries(issueCounts.current).map(([id, count]) => ({ id: id as PoseIssueId, count: count! }));
    close(result ? { completeReps: result.reps, partialReps: result.partials, durationSeconds: clock.current.seconds(), holdMs: patternSpec(patternId).mode === 'hold' ? Math.round(result.holdMs) : null, ...(slowdown.current === undefined ? {} : { slowdownPct: slowdown.current }), issues, ...(form ? { form } : {}) } : undefined);
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (!safetyEnabled.current) return;
      const next = safety.current.tick(performance.now());
      if (next.phase !== safetyPhaseRef.current) {
        if (next.phase === 'countdown') onSafetyCheck?.();
        if (next.phase === 'alarm') { speechGeneration.current++; void Speech.stop(); setAlarmSound(startNativeAlarm()); onSafetyAlarm(); }
        if (safetyPhaseRef.current === 'countdown' && next.phase === 'monitoring') void Speech.stop();
        safetyPhaseRef.current = next.phase;
        setSafetyPhase(next.phase);
      }
      if (next.phase === 'countdown') {
        setSafetySeconds(next.seconds);
        // Never a vibration: the motion sensor could take it for the person moving and cancel a real alert.
        if (next.ask) {
          void Speech.stop();
          Speech.speak(`Are you okay? Move, or tap I’m okay. Alarm in ${next.seconds} seconds.`);
        }
      }
    }, 250);
    return () => { clearInterval(timer); stopNativeAlarm(); deactivateKeepAwake('pose-safety'); };
  }, [onSafetyAlarm, onSafetyCheck]);

  useEffect(() => {
    let active = true;
    let subscription: { remove: () => void } | null = null;
    const detector = createMovementDetector();
    void Accelerometer.isAvailableAsync().then(available => {
      if (!active) return;
      setMotionSensorAvailable(available);
      if (!available) return;
      Accelerometer.setUpdateInterval(100);
      subscription = Accelerometer.addListener(sample => {
        if (safetyEnabled.current && detector.sample(sample)) safety.current.movement(performance.now());
      });
    }).catch(() => { if (active) setMotionSensorAvailable(false); });
    return () => { active = false; subscription?.remove(); };
  }, []);

  const options = useMemo<NativeTrackingOptions>(() => ({
    mode: 'tracking', requestId: 'posetracker-native', kind: 'squat', side: 'left', active: true, fullLandmarks: true, targetFps: targetFps(patternId),
  }), [patternId]);

  useEffect(() => {
    alive.current = true;
    systemPromptPending.current = true;
    void Camera.requestCameraPermissionsAsync().then(result => {
      if (alive.current) {setPermission(result.granted);if(!result.granted)setRecoveryState({phase:'failed',attempt:0,reason:'permission_denied'});}
    }).catch(() => { if (alive.current) {setPermission(false);setRecoveryState({phase:'failed',attempt:0,reason:'permission_denied'});} }).finally(() => {
      systemPromptPending.current = false;
    });
    const listener = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if(state==='active')lifecycle.current.blurred=false;
      recovery.current?.activity(state==='active' && !lifecycle.current.blurred);
      if (state === 'background' && !systemPromptPending.current) {
        clock.current.pause();
        counter.current?.suspend();
        counting.current = false;
        visibilityGate.current.reset();
        setCameraReady(false);
      }
    });
    const blur = AppState.addEventListener('blur',()=>{lifecycle.current.blurred=true;recovery.current?.activity(false);setAppActive(false);});
    const focus = AppState.addEventListener('focus',()=>{lifecycle.current.blurred=false;setAppActive(AppState.currentState==='active');recovery.current?.activity(AppState.currentState==='active');});
    return () => {
      alive.current = false;
      recovery.current?.stop();
      void Speech.stop();
      listener.remove();
      blur.remove(); focus.remove();
    };
  }, []);

  useEffect(() => {
    const spec = patternSpec(patternId), range = rangeMemory.get(name);
    counter.current = createExerciseCounter(patternId, { override, exerciseName: name, range });
    repReport.current = createRepReport();
    paceCheck.current = createPaceCheck(spec.minRepMs <= 250 ? LEAST_FPS.quick : LEAST_FPS.other);
    setSlowPhone(false);
    learningRef.current = range || spec.mode === 'hold' || spec.wholeBody ? null : 0;
    setLearning(learningRef.current);
    setSnapshot(null);
    setStatus('Show the joints used for this movement in the camera view.');
    }, [patternId, override, name]);

  useEffect(()=>{
    if(permission && !paused){recovery.current?.activity(AppState.currentState==='active' && !lifecycle.current.blurred);recovery.current?.start();}
    else {recovery.current?.stop();if(permission===false)setRecoveryState({phase:'failed',attempt:0,reason:'permission_denied'});}
    return ()=>recovery.current?.stop();
  },[permission,paused,patternId,override,name]);

  const suspendCounting = (preserveSafety = false) => {
    if (!preserveSafety && safetyPhaseRef.current !== 'alarm') {
      safetyEnabled.current = false;
      deactivateKeepAwake('pose-safety');
      safety.current.reset();
      safetyPhaseRef.current = 'unavailable';
      setSafetyPhase('unavailable');
    }
    previousIssues.current.clear();
    speechGeneration.current++;
    void Speech.stop();
    cueController.current = createPoseCueController();
    activeCue.current = null;
    setCue(null);
    landmarkFilter.reset();
    recentRepTimes.current = [];
    setRepTimes.current = [];
    setCadence(null);
    lastCaptureTime.current = null;
    stableSegments.current.reset();
    poseMotion.current.reset();
    cancelAnimation(poseAge);
    poseAge.value = POSE_END_MS;
    pose.value = null;
    liftTrace.reset();
    lift.value = null;
    setTorsoAngle(null);
    if (counting.current) counter.current?.suspend();
    counting.current = false;
    visibilityGate.current.reset();
    setCountdown(null);
  };
  const switchCamera = () => {
    suspendCounting(true);
    setCameraReady(false);
    setStatus('Switching camera…');
    setFacing(value => value === 'front' ? 'back' : 'front');
    recovery.current?.start();
  };
  const togglePause = () => {
    if (!paused) clock.current.pause();
    suspendCounting();
    setCameraReady(false);
    setPaused(value => !value);
    setStatus(paused ? 'Getting your camera ready…' : 'Tracking paused');
  };

  // Android Back must not navigate the page hidden behind the camera; it pauses, like the Pause button.
  const backPress = useRef(() => {});
  backPress.current = () => { if (!paused && safetyPhaseRef.current !== 'alarm') togglePause(); };
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { backPress.current(); return true; }); return () => back.remove(); }, []);

  /** Frame-by-frame text stays up long enough to read instead of flipping with every reading. */
  const say = (message: string, ts: number) => { if (Math.abs(ts - said.current) < STATUS_HOLD_MS) return; said.current = ts; setStatus(message); };
  /** A frame without the working joints. Short gaps are normal, so nothing on screen changes until one lasts. */
  const missed = (ts: number, message: string) => {
    lostSince.current ??= ts;
    const gate = visibilityGate.current.update(ts, false);
    if (counting.current && !gate.active) { console.log('Pose tracking: lost the working joints, waiting'); counter.current?.suspend(); counting.current = false; }
    setCountdown(gate.countdown);
    if (!gate.active || ts - lostSince.current > STATUS_HOLD_MS) say(message, ts);
  };

  /** Start the real set, with this person's range when it was measured. */
  const startSet = (range: ReturnType<typeof rangeMemory.get> | null) => {
    if (range) rangeMemory.set(name, range);
    counter.current = createExerciseCounter(patternId, { override, exerciseName: name, range: range ?? undefined });
    learningRef.current = null;
    setLearning(null);
    if (!muted && safetyPhaseRef.current !== 'alarm') { void Speech.stop(); Speech.speak(range ? 'Got your range. Start your set.' : 'Start your set.'); }
  };
  const learnRep = (done: number) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (done >= RANGE_REPS) { startSet(counter.current?.measuredRange() ?? null); return; }
    learningRef.current = done;
    setLearning(done);
    if (!muted && safetyPhaseRef.current !== 'alarm') Speech.speak('One more, slow and full.');
  };

  const onFrame = (detail: Record<string, unknown>) => {
    if (!alive.current) return;
    if (detail.type === 'geometry-changed') { console.log('Pose tracking: camera picture changed size'); suspendCounting(true); setStatus('Camera view changed. Reposition to continue.'); return; }
    if (detail.type === 'subject-changed') {
      // Someone else, or a moved phone. Drop the rep in progress, keep the count and carry on without a new countdown.
      console.log('Pose tracking: person moved or changed');
      landmarkFilter.reset(); stableSegments.current.reset(); poseMotion.current.reset(); liftTrace.reset();
      if (counting.current) counter.current?.suspend();
      return;
    }
    if (detail.type === 'error') {
      suspendCounting(true);
      setCameraReady(false);
      const message = typeof detail.message === 'string' ? detail.message : 'Camera tracking unavailable.';
      setStatus(message);
      recovery.current?.error(cameraTicket,detail.code==='timeout'?'timeout':message.includes('too warm')?'thermal':detail.reason==='unsupported'?'no_camera':'interrupted_too_often');
      return;
    }
    if (detail.type !== 'frame') return;
    const frame = detail.frame as {
      joints?: readonly { x: number; y: number; visibility?: number }[];
      aspect?: number; width?: number; height?: number; timestamp?: number; latencyMs?: number;
    } | undefined;
    const captureTime = frame?.timestamp;
    if (typeof captureTime === 'number' && Number.isFinite(captureTime)) {
      const last = lastCaptureTime.current;
      if (last !== null && captureTime <= last) {
        // A small step back is a late or duplicate frame: drop it. A large jump
        // back means the camera restarted its clock (for example a stale frame
        // from the previous camera arrived first); start a fresh timeline
        // instead of discarding every frame from now on.
        if (last - captureTime < CAPTURE_CLOCK_RESET_MS) return;
        landmarkFilter.reset();
        recentRepTimes.current = [];
      }
      lastCaptureTime.current = captureTime;
    }
    const ts = typeof captureTime === 'number' && Number.isFinite(captureTime) ? captureTime : performance.now();
    if (paceCheck.current(ts) && counting.current && patternSpec(patternId).mode !== 'hold') setSlowPhone(true);
    // The model takes longer on some pictures than on others. Reps are timed by when the picture was taken, not by when its result arrived.
    // A phone that misreports one picture's age must not make the counter ignore the next ones as out of order.
    const takenAt = lastTaken.current = Math.min(ts, Math.max(lastTaken.current + 1, ts - (Number.isFinite(frame?.latencyMs) ? frame!.latencyMs! : 0)));
    if (!frame || !counter.current || !Array.isArray(frame.joints) || frame.joints.length < MIN_DRAW_LANDMARKS) {
      missed(ts, framingHint(patternId, 'NOT_VISIBLE', override?.mode));
      return;
    }
    // Smooth only the framing guidance and stillness check. Filtering joint positions
    // before measuring angles can flatten the bottom of continuous reps, and it makes the drawing lag.
    const measurementJoints = frame.joints;
    frame.joints = landmarkFilter.update(measurementJoints, ts);
    if (frame.width && frame.height && viewSize.width && viewSize.height) {
      const scale = Math.max(viewSize.width / frame.width, viewSize.height / frame.height);
      const ox = (viewSize.width - frame.width * scale) / 2, oy = (viewSize.height - frame.height * scale) / 2;
      const mapped = measurementJoints.map(point => { const mappedPoint = mapPoint(point, frame.width!, frame.height!, scale, ox, oy); return mappedPoint && point ? { ...mappedPoint, visibility: point.visibility } : undefined; });
      screenPoints.current = mapped;
      const paths = stableSegments.current.update(mapped, ts);
      const motion = poseMotion.current.update(mapped, ts, frame.latencyMs);
      if (paths.some(Boolean)) {
        const highlighted = faultJoints[activeCue.current?.id ?? ''] ?? [];
        pose.value = { ...motion, bones: boneSlots.filter((_, index) => paths[index]), faults: boneSlots.filter((_, index) => paths[index] && bones[index].every(joint => highlighted.includes(joint))) };
        // Runs only until the held skeleton has faded, so nothing is redrawn while nobody is in view.
        poseAge.value = 0;
        poseAge.value = withTiming(POSE_END_MS, { duration: POSE_END_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
      }
    }
    const aspect = typeof frame.aspect === 'number' && frame.aspect > 0 ? frame.aspect : 1;
    const view = trackingView(patternId, frame.joints, override?.mode);
    if (view !== 'OK') {
      missed(ts, framingHint(patternId, view, override?.mode));
      // Feed missing evidence into the counter too, so stale cycles expire.
      if (counting.current) counter.current.update({ landmarks: measurementJoints, timestamp: takenAt, aspect });
      return;
    }
    lostSince.current = null;
    const gate = visibilityGate.current.update(ts, true);
    if (!gate.active) {
      if (counting.current) { counter.current.suspend(); counting.current = false; }
      setCountdown(gate.countdown);
      say(gate.countdown === null ? 'Found you. Carry on.' : 'Get into position. Counting starts soon.', ts);
      return;
    }
    setCountdown(null);
    counting.current = true;
    hasTracked.current = true;
    if (!safetyEnabled.current) { safety.current.start(ts); if (safetyPhaseRef.current === 'unavailable') { safetyPhaseRef.current = 'monitoring'; setSafetyPhase('monitoring'); } void activateKeepAwakeAsync('pose-safety').catch(() => {}); }
    safetyEnabled.current = true;
    safety.current.observe(frame.joints, ts);
    clock.current.start();
    const next = counter.current.update({ landmarks: measurementJoints, timestamp: takenAt, aspect });
    if (learningRef.current !== null) {
      if (next.counted) { safety.current.rep(ts); learnRep(next.reps + next.partials); }
      return;
    }
    const trace = liftTrace.update(screenPoints.current, next.phase, next.counted);
    lift.value = { path: trace.path, crane: trace.crane, live: trace.live.map(jointSlot), torso: trace.torso.map(jointSlot) };
    if (next.counted) {
      repReport.current.counted(next.reps + next.partials);
      safety.current.rep(ts);
      recentRepTimes.current = [...recentRepTimes.current.filter(time => ts - time <= 20000), ts].slice(-4);
      setRepTimes.current.push(ts);
      slowdown.current = repSlowdown(setRepTimes.current) ?? slowdown.current;
    }
    if (set && !targetReached.current && (set.targetSeconds ? next.holdMs >= set.targetSeconds * 1000 : set.targetReps > 0 && next.reps + next.partials >= set.targetReps)) {
      targetReached.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (!muted && !riskAlertRef.current && safetyPhaseRef.current !== 'alarm') Speech.speak(set.targetSeconds ? 'Target time reached.' : `${set.targetReps} reps. Target reached.`);
    }
    const candidateCues: PoseCue[] = next.faults.map(fault => ({ id: fault.rule, message: fault.message, priority: 'alignment' }));
    if (next.feedback === 'depth') candidateCues.push({ id: 'depth', message: 'Reach a comfortable full range.', priority: 'depth' });
    if (next.feedback === 'tempo') candidateCues.push({ id: 'tempo', message: 'Move at a steady pace.', priority: 'tempo' });
    const seen = new Set(candidateCues.map(item => item.id));
    repReport.current.observe([...seen]);
    const fresh = candidateCues.filter(item => !previousIssues.current.has(item.id));
    for (const item of fresh) if (Object.prototype.hasOwnProperty.call(POSE_ISSUES, item.id)) {
      const id = item.id as PoseIssueId;
      issueCounts.current[id] = (issueCounts.current[id] ?? 0) + 1;
    }
    previousIssues.current = seen;
    const formAlert = risk.current.observe(fresh.map(item => item.id), ts);
    const repAlert = next.counted ? risk.current.rep(ts) : null;
    const alert = formAlert ?? repAlert;
    if (alert && !riskAlertRef.current) {
      riskAlertRef.current = alert;
      setRiskAlert(alert);
      const id: PoseIssueId = alert.kind === 'form' ? 'injury_risk' : 'fatigue';
      issueCounts.current[id] = (issueCounts.current[id] ?? 0) + 1;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      // Safety stops are spoken even when form cues are muted.
      if (safetyPhaseRef.current !== 'alarm') { speechGeneration.current++; void Speech.stop(); Speech.speak(`${alert.title}. ${alert.fix}`); }
    }
    const cueResult = cueController.current.update(ts, candidateCues, muted);
    if (cueResult.cue?.id !== activeCue.current?.id) {
      speechGeneration.current++;
      activeCue.current = cueResult.cue;
      setCue(cueResult.cue);
    }
    if (cueResult.speak && cueResult.cue && safetyPhaseRef.current === 'monitoring') {
      const message = cueResult.cue.message;
      speechGeneration.current++;
      void Speech.stop();
      Speech.speak(message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
    const now = Date.now();
    if (now - lastUi.current < TRACKING_UI_UPDATE_MS && !next.counted) return;
    lastUi.current = now;
    const times = recentRepTimes.current;
    const lastRep = times[times.length - 1];
    setCadence(times.length >= 3 && ts - lastRep < 10000 ? Math.round(60000 * (times.length - 1) / (lastRep - times[0])) : null);
    setSnapshot(next);
    setTorsoAngle(trace.torsoAngle);
    say(!next.visible || next.phase === 'lost' ? 'Counting from the parts of you I can see.'
      : next.rangeVerified ? next.cue : 'Counting. Turn side-on to the camera so depth can be checked.', ts);
  };

  const repTimes = setRepTimes.current;
  const lastRepSeconds = repTimes.length > 1 ? (repTimes[repTimes.length - 1] - repTimes[repTimes.length - 2]) / 1000 : null;
  const spec = patternSpec(patternId);
  const hold = spec.mode === 'hold';
  const primary = hold ? (snapshot?.holdMs ?? 0) : ((snapshot?.reps ?? 0) + (snapshot?.partials ?? 0));
  const primaryValue = hold ? `${(primary / 1000).toFixed(1)}s` : String(primary);
  const monitoring = safetyPhase === 'monitoring' || safetyPhase === 'countdown';
  const stillSeconds = Math.round(safetyProfile.stillMs / 1000);
  const pauseFor = (message: string) => { risk.current.reset(); if (!paused) togglePause(); setStatus(message); };
  const dismissAlert = (rest: boolean) => {
    riskAlertRef.current = null;
    setRiskAlert(null);
    if (rest) pauseFor('Paused. Rest, reset your position and resume when you are ready.');
  };
  const reportEquipment = () => {
    issueCounts.current.equipment = (issueCounts.current.equipment ?? 0) + 1;
    pauseFor('Paused for an equipment problem.');
    setEquipmentStop(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };
  const tools: { icon: IconName; label: string; hint: string; onPress: () => void; checked?: boolean }[] = [
    { icon: 'switch', label: 'Flip', hint: 'Switches between the front and back camera', onPress: switchCamera },
    { icon: muted ? 'mute' : 'sound', label: muted ? 'Unmute' : 'Mute', hint: 'Turns spoken form cues on or off. Safety stops are always spoken.', checked: muted, onPress: () => { if (!muted) { speechGeneration.current++; void Speech.stop(); } setMuted(value => !value); } },
    { icon: 'heart', label: 'Too hard', hint: 'Pauses tracking so you can recover', onPress: () => pauseFor('Paused for recovery. Breathe, rest and resume only when you feel ready.') },
    { icon: 'wrench', label: 'Equipment', hint: 'Reports broken or unstable equipment and pauses tracking', onPress: reportEquipment },
  ];
  const notice = permission === false ? 'Allow camera access in your phone settings to start tracking.'
    : motionSensorAvailable === false ? 'Phone movement sensor unavailable; safety uses visible body movement only.'
    : hasTracked.current && safetyPhase === 'unavailable' && !paused ? 'Safety monitoring is paused.' : null;

  return (
    <View style={[styles.root, { paddingTop: Math.max(10, insets.top + 6), paddingBottom: Math.max(10, insets.bottom + 6), paddingLeft: Math.max(14, insets.left + 14), paddingRight: Math.max(14, insets.right + 14) }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={2} accessibilityRole="header">{name}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{set ? [set.label, set.load].filter(Boolean).join(' · ') : supportLabel(support)}</Text>
        </View>
        <View style={[styles.chip, intensity === 'high' ? styles.chipHigh : intensity === 'low' ? styles.chipLow : styles.chipModerate]} accessibilityLabel={`${safetyProfile.label}. Safety checks adjust to this level.`}>
          <Text style={styles.chipText}>{safetyProfile.label}</Text>
        </View>
      </View>

      <View style={[styles.camera, { minHeight: landscape ? 160 : 260 }]} onLayout={event => { poseMotion.current.reset(); stableSegments.current.reset(); setViewSize(event.nativeEvent.layout); }}>
        {permission && appActive && !paused && recovery.current?.current(cameraTicket) && (recoveryState.phase==='acquiring' || recoveryState.phase==='recovering' || recoveryState.phase==='ready') && <NativeTrackingCamera
          key={`${facing}:${cameraGeneration}`}
          options={options}
          facing={facing}
          style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }]}
          emit={detail=>{if(recovery.current?.current(cameraTicket))onFrame(detail);}}
          ready={() => { if(!recovery.current?.current(cameraTicket))return;recovery.current.ready(cameraTicket);setCameraReady(true);setStatus('Camera ready. Frame your working joints clearly to begin.'); }}
        />}
        {(!cameraReady || paused) && <View style={styles.cameraPlaceholder}>
          {!paused && permission !== false && ['acquiring','recovering'].includes(recoveryState.phase) && <ActivityIndicator color={C.green} />}
          <Text style={styles.placeholderText}>{paused ? 'Tracking paused' : permission === null ? 'Waiting for camera permission.' : permission === false ? 'Camera permission denied. Allow access in settings, then try again.' : cameraRecoveryMessage(recoveryState)}</Text>
          {(recoveryState.phase==='failed' || permission===false) && <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => {if(permission===false){void Camera.requestCameraPermissionsAsync().then(result=>{if(alive.current)setPermission(result.granted);});}else recovery.current?.start();}}><Text style={styles.primaryText}>Try again</Text></Pressable>}
        </View>}
        <Svg pointerEvents="none" width={viewSize.width} height={viewSize.height} style={StyleSheet.absoluteFill}>
          <AnimatedPath animatedProps={animatedSkeleton} fill="none" stroke="#22e9c0" strokeWidth={3} />
          <AnimatedPath animatedProps={animatedCrane} fill="none" stroke="#ffffffcc" strokeWidth={1.5} strokeDasharray="7 6" />
          <AnimatedPath animatedProps={animatedTorso} fill="none" stroke="#ff9a3d" strokeWidth={4} strokeLinecap="round" />
          <AnimatedPath animatedProps={animatedTrace} fill="none" stroke="#ffd23f" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
          <AnimatedPath animatedProps={animatedFault} fill="none" stroke={C.red} strokeWidth={6} />
        </Svg>

        <View style={styles.counter} accessible accessibilityRole="summary" accessibilityLiveRegion="polite"
          accessibilityLabel={`${hold ? 'Longest hold' : 'Total repetitions'}: ${primaryValue}.${hold ? '' : ` Full: ${snapshot?.reps ?? 0}.`} ${snapshot?.faults[0]?.message ?? snapshot?.cue ?? 'Waiting for tracking'}`}>
          <View style={styles.counterColumn}>
            <Text style={styles.counterValue} adjustsFontSizeToFit numberOfLines={1}>{primaryValue}</Text>
            <Text style={styles.counterLabel}>{hold ? set?.targetSeconds ? `of ${set.targetSeconds} sec` : 'Longest hold' : set?.targetReps ? `of ${set.targetReps} reps` : 'Total reps'}</Text>
          </View>
          <View style={styles.counterDivider} />
          <View style={styles.counterColumn}>
            <Text style={styles.counterMinor} adjustsFontSizeToFit numberOfLines={1}>{(hold ? snapshot?.holds : snapshot?.reps) ?? 0}</Text>
            <Text style={styles.counterLabel}>{hold ? 'Holds ≥ min' : 'Full'}</Text>
          </View>
        </View>

        {cue && !riskAlert && <View style={[styles.cueBanner, landscape && styles.cueBeside]} accessibilityLiveRegion="assertive"><Text style={styles.cueText}>{cue.message}</Text></View>}
        {learning !== null && countdown === null && !riskAlert && <View style={styles.rangeBanner} accessibilityLiveRegion="polite">
          <View style={styles.headerText}><Text style={styles.cueText}>Do {RANGE_REPS - learning} slow, full {RANGE_REPS - learning === 1 ? 'rep' : 'reps'}</Text><Text style={styles.rangeText}>This sets your range. Not counted in your set.</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Skip range setup" style={({ pressed }) => [styles.rangeSkip, pressed && styles.pressed]} onPress={() => startSet(null)}><Text style={styles.endText}>Skip</Text></Pressable>
        </View>}
        {countdown !== null && <View style={styles.countdown} accessibilityLiveRegion="polite"><Text style={styles.countdownText}>{countdown}</Text></View>}

        {/* Inside the camera on purpose: a line appearing below it would resize the camera, and Android restarts it on every resize. */}
        <View style={[styles.hudBottom, landscape && styles.hudBeside]} pointerEvents="none">
          {notice && <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>}
          {slowPhone && <Text style={styles.notice} accessibilityLiveRegion="polite">This phone is running slowly, so the count may be off. {set ? 'You can type your reps after the set.' : 'Count your reps yourself too.'}</Text>}
          <View style={styles.hudRow}>
            <View style={styles.safetyPill} accessibilityLiveRegion="polite">
              <View style={[styles.dot, { backgroundColor: monitoring ? C.green : C.muted }]} />
              <Text style={styles.safetyPillText}>{monitoring ? `Safety on · check after ${stillSeconds}s still` : paused ? 'Safety paused' : 'Safety starts with tracking'}</Text>
            </View>
            {!paused && torsoAngle !== null && <Text style={[styles.pace, { color: '#ff9a3d' }]}>Torso {torsoAngle}°</Text>}
          </View>
          <View style={styles.hudRow}>
            {!hold && !paused && lastRepSeconds !== null && <Text style={styles.pace}>Last rep {lastRepSeconds.toFixed(1)} s</Text>}
            {!hold && !paused && cadence !== null && <Text style={styles.pace}>{cadence} reps/min{(slowdown.current ?? 0) >= 20 ? ` · ${slowdown.current}% slower` : ''}</Text>}
          </View>
          <Text style={[styles.status, snapshot?.faults.length ? styles.statusFault : null]} numberOfLines={2}>{snapshot?.faults[0]?.message ?? status}</Text>
        </View>
      </View>

      <View style={styles.tools}>
        {tools.map(tool => <Pressable key={tool.icon + tool.label} accessibilityRole="button" accessibilityLabel={tool.label} accessibilityHint={tool.hint} accessibilityState={tool.checked === undefined ? undefined : { checked: tool.checked }} style={({ pressed }) => [styles.tool, pressed && styles.pressed]} onPress={tool.onPress}>
          <ActionIcon name={tool.icon} color={tool.icon === 'wrench' ? C.amber : C.text}/>
          <Text style={styles.toolText} numberOfLines={1}>{tool.label}</Text>
        </Pressable>)}
      </View>
      <View style={styles.primaryRow}>
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.primaryButton, styles.grow, pressed && styles.pressed]} onPress={togglePause}><ActionIcon name={paused ? 'play' : 'pause'}/><Text style={styles.primaryText}>{paused ? 'Resume' : 'Pause'}</Text></Pressable>
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.endButton, styles.grow, pressed && styles.pressed]} onPress={finishSession}><ActionIcon name="stop" color={C.text}/><Text style={styles.endText}>{set ? 'Finish set' : 'End session'}</Text></Pressable>
      </View>
      {!landscape && <Text style={styles.disclaimer}>Counts and form alerts are camera estimates. Stop if you feel pain, dizziness or sharp discomfort.</Text>}

      {riskAlert && <View style={styles.sheetBackdrop} accessibilityViewIsModal>
        <View style={[styles.sheet, { borderTopColor: riskAlert.kind === 'form' ? C.red : C.amber }]}>
          <Text style={[styles.sheetKicker, { color: riskAlert.kind === 'form' ? C.red : C.amber }]}>{riskAlert.kind === 'form' ? 'Injury risk · stop and fix' : 'Fatigue warning'}</Text>
          <Text style={styles.sheetTitle} accessibilityRole="header">{riskAlert.title}</Text>
          <Text style={styles.sheetCopy}>{riskAlert.reason}</Text>
          <View style={styles.fixBox}><Text style={styles.fixLabel}>How to fix it</Text><Text style={styles.fixText}>{riskAlert.fix}</Text></View>
          <View style={styles.primaryRow}>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.endButton, styles.grow, pressed && styles.pressed]} onPress={() => dismissAlert(false)}><Text style={styles.endText}>I’ve fixed it</Text></Pressable>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.primaryButton, styles.grow, pressed && styles.pressed]} onPress={() => dismissAlert(true)}><Text style={styles.primaryText}>Pause and rest</Text></Pressable>
          </View>
        </View>
      </View>}

      {equipmentStop && <View style={styles.sheetBackdrop} accessibilityViewIsModal>
        <View style={[styles.sheet, { borderTopColor: C.amber }]}>
          <Text style={[styles.sheetKicker, { color: C.amber }]}>Equipment problem</Text>
          <Text style={styles.sheetTitle} accessibilityRole="header">Stop using this equipment</Text>
          <Text style={styles.sheetCopy}>Lower or rack the weight safely and step away. Do not use a bench, barbell, plate, dumbbell or cable that is bent, cracked, wobbling, loose or frayed.</Text>
          <View style={styles.fixBox}><Text style={styles.fixLabel}>What to do</Text><Text style={styles.fixText}>Tell gym staff so it can be inspected. Continue only with equipment that is secure, or switch to a bodyweight exercise.</Text></View>
          <View style={styles.primaryRow}>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.endButton, styles.grow, pressed && styles.pressed]} onPress={() => setEquipmentStop(false)}><Text style={styles.endText}>Use other equipment</Text></Pressable>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.primaryButton, styles.grow, pressed && styles.pressed]} onPress={finishSession}><Text style={styles.primaryText}>End session</Text></Pressable>
          </View>
        </View>
      </View>}

      {safetyPhase === 'countdown' && <SafetyCheckScreen exercise={name} contactName={contactName} willText={willText} stillSeconds={stillSeconds} seconds={safetySeconds} total={safetyProfile.countdownMs / 1000} onOkay={() => { speechGeneration.current++; void Speech.stop(); safety.current.okay(performance.now()); safetyPhaseRef.current = 'monitoring'; setSafetyPhase('monitoring'); }}/>}
      {safetyPhase === 'alarm' && <PoseAlarmScreen exercise={name} contactName={contactName} deliveryStatus={deliveryStatus} alarmSound={alarmSound} onStop={() => { onSafetyStop(); finishSession(); }}/>}
    </View>
  );
}

const C = { bg: '#0b0f15', surface: '#141b24', raised: '#1c2532', line: '#2a3647', text: '#f3f6f9', muted: '#9fb0c3', green: '#22c55e', amber: '#f5a524', red: '#ef4444' };
const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 50, elevation: 50, backgroundColor: C.bg, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: C.text, fontSize: 19, lineHeight: 23, letterSpacing: -0.4, fontWeight: '700' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 2 },
  chip: { borderTopWidth: 2, paddingTop: 4 },
  chipLow: { borderColor: C.green },
  chipModerate: { borderColor: C.amber },
  chipHigh: { borderColor: '#f87171' },
  chipText: { color: C.text, fontSize: 13, fontWeight: '600' },
  camera: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: '#05080c' },
  cameraPlaceholder: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  placeholderText: { color: C.muted, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  counter: { position: 'absolute', top: 12, left: 12, maxWidth: '90%', flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#0b0f15cc', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, zIndex: 3 },
  counterColumn: { alignItems: 'center', minWidth: 56, flexShrink: 1 },
  counterDivider: { width: 1, height: 36, marginBottom: 4, backgroundColor: '#ffffff26', marginHorizontal: 12 },
  counterValue: { color: C.text, fontSize: 72, lineHeight: 76, letterSpacing: -3, fontWeight: '800', fontVariant: ['tabular-nums'] },
  counterMinor: { color: C.muted, fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  counterLabel: { color: C.muted, fontSize: 13, fontWeight: '500' },
  cueBanner: { position: 'absolute', top: 128, left: 12, right: 12, zIndex: 4, backgroundColor: '#b42318f0', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center' },
  rangeBanner: { position: 'absolute', top: 128, left: 12, right: 12, zIndex: 4, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#141b24f0', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10 },
  rangeText: { color: C.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  rangeSkip: { minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: C.raised },
  cueText: { color: '#fff', fontSize: 24, lineHeight: 30, fontWeight: '800', textAlign: 'center' },
  countdown: { position: 'absolute', alignSelf: 'center', top: '36%', borderRadius: 72, width: 144, height: 144, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b0f15dd' },
  countdownText: { color: C.text, fontSize: 96, lineHeight: 104, letterSpacing: -4, fontWeight: '800' },
  hudBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, gap: 6, backgroundColor: '#0b0f15b3' },
  cueBeside: { top: 12, left: '42%' },
  hudBeside: { left: '42%', borderTopLeftRadius: 10 },
  hudRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  safetyPill: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  safetyPillText: { color: C.text, fontSize: 14, fontWeight: '600' },
  pace: { color: C.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  status: { color: C.text, fontSize: 16, lineHeight: 22 },
  statusFault: { color: '#ffb4a8', fontWeight: '700' },
  notice: { color: C.amber, fontSize: 13 },
  tools: { flexDirection: 'row', gap: 8 },
  tool: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  toolText: { color: C.text, fontSize: 13, fontWeight: '500' },
  primaryRow: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
  primaryButton: { backgroundColor: C.green, minHeight: 52, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 10 },
  primaryText: { color: C.bg, fontSize: 16, fontWeight: '700' },
  endButton: { minHeight: 52, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: C.muted },
  endText: { color: C.text, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.75 },
  disclaimer: { color: C.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  sheetBackdrop: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 90, elevation: 90, backgroundColor: '#000000a6', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 2, padding: 20, paddingBottom: 34, gap: 12 },
  sheetKicker: { fontSize: 14, fontWeight: '600' },
  sheetTitle: { color: C.text, fontSize: 26, letterSpacing: -0.8, fontWeight: '800' },
  sheetCopy: { color: C.muted, fontSize: 16, lineHeight: 24 },
  fixBox: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.muted, paddingTop: 14, gap: 4 },
  fixLabel: { color: C.green, fontSize: 14, fontWeight: '600' },
  fixText: { color: C.text, fontSize: 16, lineHeight: 23, fontWeight: '600' },
});
