'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { api, ApiRequestError, getApiBaseUrl, type WorkoutSessionRecord, type WorkoutSetResult } from '../../lib/api';
import { getCurrentUser } from '../../lib/auth';
import LiveSession, { postToHost } from './LiveSession';
import './workout.css';
import { SkipForward } from 'lucide-react';
import { Icon } from '../Home/icons';
import { DEFAULT_REST_SECONDS, defaultBarWeight, exerciseProgress, prescribedWork, plannedLoadKg, plannedLoadUnit, plannedOnBar, routineSnapshot } from './workoutRoutine';
import { titleCase } from '../../lib/titleCase';
import WorkoutKeypad, { effortLabel, readEffortScale, type EffortScale } from './WorkoutKeypad';
import WorkoutEditor from './WorkoutEditor';
import SetTypeSheet, { SET_TYPES } from './SetTypeSheet';
import ExercisePicker from './ExercisePicker';
import ExerciseGuide from './ExerciseGuide';
import Sheet from '../../components/Sheet';
import { useDarkTop } from '../../components/useDarkTop';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { exerciseAnalytics, progressedWorkingSet, suggestedWorkingSet } from '../../lib/trainingProgress';
import { TRACKER_VERSION, easeLoad, ENERGY_KEYS, extraRest, fatigueOf, readResults, totalReps, type Energy, type TrackedResult } from '../../lib/trackedSet';
import TrackedSetPanel from './TrackedSetPanel';
import PainSheet, { fineLabel, soreText } from './PainSheet';
import { soreReportFor } from '../../lib/soreAreas';
import { useSoreReports } from '../../hooks/useSoreReports';
import { rampWeight, warmupRest, warmupRoutine, warmupSetPlan } from '../../lib/warmup';

type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
type SetValues = { reps: string; weight: string; rpe?: string; seconds?: string };
/** One set on screen; `name` is how it is read out. */
type SetRow = { setId: string; name: string; saved?: WorkoutSetResult; input?: SetValues; setType: SetType; done: boolean; values: SetValues };
type Draft = { selected: number; values: Record<string, SetValues>; checkpoint?: string; unit?: 'kg' | 'lbs'; units?: Record<string, 'kg' | 'lbs'>; setTypes?: Record<string, SetType>; warmedUp?: boolean; warmups?: Record<string, boolean>; restUntil?: number; /** Reps come from the camera in this workout. */ camera?: boolean; energy?: Energy; results?: Record<string, TrackedResult> };
export function workoutDraftKey(id: string) { return `physiquequest-workout-draft:${getApiBaseUrl()}:${getCurrentUser()?.id ?? 'signed-out'}:${id}`; }
export function readWorkoutDraft(id: string): Draft {
  try {
    const value = JSON.parse(localStorage.getItem(workoutDraftKey(id)) ?? 'null');
    if (value && Number.isInteger(value.selected) && value.selected >= 0 && value.values && typeof value.values === 'object' && !Array.isArray(value.values)) {
      const values: Draft['values'] = {};
      for (const [key, row] of Object.entries(value.values).slice(0, 500)) {
        const item = row as { reps?: unknown; weight?: unknown; rpe?: unknown; seconds?: unknown };
        if (item && typeof item.reps === 'string' && item.reps.length <= 8 && typeof item.weight === 'string' && item.weight.length <= 8) values[key] = { reps: item.reps, weight: item.weight, ...(typeof item.rpe === 'string' && /^([5-9](\.5)?|10)$/.test(item.rpe) && { rpe: item.rpe }), ...(typeof item.seconds === 'string' && /^\d{1,4}$/.test(item.seconds) && { seconds: item.seconds }) };
      }
      const units = Object.fromEntries(Object.entries(value.units ?? {}).filter(([, unit]) => unit === 'kg' || unit === 'lbs')) as Draft['units'];
      const setTypes = Object.fromEntries(Object.entries(value.setTypes ?? {}).filter(([, type]) => ['normal','warmup','drop','failure'].includes(String(type)))) as Draft['setTypes'];
      // Ticked warm-up moves ("move:2"), done warm-up sets ("<exerciseId>:w0") and skipped ones ("<exerciseId>:skip"); booleans only.
      const warmups = Object.fromEntries(Object.entries(value.warmups ?? {}).slice(0, 200).filter(([key, done]) => key.length <= 140 && done === true)) as Draft['warmups'];
      return { ...(value.camera === true && { camera: true, results: readResults(value.results), energy: ENERGY_KEYS.find(key => key === value.energy) }), selected: value.selected, values, units, setTypes, warmups, warmedUp: value.warmedUp === true, ...(Number.isFinite(value.restUntil) && value.restUntil > Date.now() && value.restUntil < Date.now() + 3_600_000 && { restUntil: value.restUntil }), unit: value.unit === 'kg' ? 'kg' : 'lbs', checkpoint: typeof value.checkpoint === 'string' && Number.isFinite(Date.parse(value.checkpoint)) ? value.checkpoint : undefined };
    }
  } catch { /* A damaged or unavailable device draft never replaces server records. */ }
  return { selected: 0, values: {} };
}

const STOP_LINE = 'Stop if you feel chest pain, dizziness or sharp joint pain.';
const safetyLine = (name: string, how = 'done') => `${titleCase(name)} ${how}. ${STOP_LINE}`;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
/** Above this the progress bar has one segment per exercise instead of one per set. */
const MAX_SEGMENTS = 24;

/** Rest is over: buzz through the native host, or the browser when available. */
function restEndCue() {
  postToHost({ type: 'haptic', pattern: 'rest-end' });
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* Unsupported devices stay silent. */ }
}

export default function RoutineSession({ workout, thresholdSeconds, contactName, contactPhone, onSaved, onComplete, mode = 'manual', tracked = false, title = 'Workout session', onCancel }: {
  workout: WorkoutSessionRecord; thresholdSeconds: number; contactName: string; contactPhone: string;
  mode?: 'live' | 'manual'; /** Start a new workout with camera-counted sets; a resumed one remembers its own choice. */ tracked?: boolean; title?: string; onCancel?: () => void;
  onSaved: (record: WorkoutSessionRecord) => void; onComplete: (record: WorkoutSessionRecord) => void;
}) {
  const [record, setRecord] = useState(workout);
  const [barWeights, setBarWeights] = useState<Record<string, string>>({});
  const { workouts: history, workoutLoading: historyLoading, workoutError: historyError } = useWorkoutHistory();
  const recordRef = useRef(workout);
  const [draft, setDraft] = useState<Draft>(() => { const saved = readWorkoutDraft(workout._id); return tracked ? { ...saved, camera: true } : saved; });
  const draftRef = useRef(draft);
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [notice, setNotice] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const restRef = useRef<HTMLElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  /** The set opened from its chip; otherwise the next open one shows. Ignored when it belongs to another exercise. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The exercise to return to after correcting a set from the rest screen. */
  const [back, setBack] = useState<string | null>(null);
  const [lastLogged, setLastLogged] = useState<{ setId: string; exerciseId: string } | null>(null);
  /** Rest keeps counting while the person looks at a set or the list. */
  const [restAside, setRestAside] = useState(false);
  /** For a moment after a set is logged the same spot on the screen does nothing, so a double tap cannot skip the rest or log the next set. */
  const [settling, setSettling] = useState(false);
  useEffect(() => { if (!settling) return; const timer = window.setTimeout(() => setSettling(false), 500); return () => window.clearTimeout(timer); }, [settling]);
  const [guide, setGuide] = useState(false);
  const [sessionMenu, setSessionMenu] = useState(false);
  const [menu, setMenu] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const sore = useSoreReports();
  const [hurting, setHurting] = useState(false);
  const [restUntil, setRestUntilState] = useState(() => draft.restUntil ?? 0);
  const [restNow, setRestNow] = useState(Date.now());
  // Saved with the draft so a reload or app kill keeps the rest countdown.
  const setRestUntil = (until: number) => { setRestUntilState(until); persist({ ...draftRef.current, restUntil: until || undefined }); };
  useEffect(() => { if (!restUntil) return; const timer = window.setInterval(() => { const now = Date.now(); setRestNow(now); if (now >= restUntil) { setRestUntil(0); restEndCue(); } }, 1000); return () => window.clearInterval(timer); }, [restUntil]);
  // Exercise just finished: the rest screen carries one safety line about it.
  const [finished, setFinished] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [editor, setEditor] = useState<{ kind: 'routine' | 'rename' | 'replace' | 'add'; id?: string } | null>(null);
  const [keypad, setKeypad] = useState<{ setId: string; field: 'weight' | 'reps' | 'rpe' | 'seconds'; values: SetValues } | null>(null);
  const [setTypeFor, setSetTypeFor] = useState<{ setId: string; index: number; value: SetType } | null>(null);
  const [effortScale, setEffortScale] = useState<EffortScale>('rpe');
  useEffect(() => { if (!keypad) setEffortScale(readEffortScale()); }, [keypad]);
  const [ending, setEnding] = useState(false);
  const completionRequest = useRef<{ endedAt: string; exerciseResults: []; expectedRevision: number } | null>(null);
  const showCompleted = (saved: WorkoutSessionRecord) => {
    try { localStorage.removeItem(workoutDraftKey(workout._id)); } catch { /* Server completion remains authoritative. */ }
    onComplete(saved);
  };
  const exercises = record.exercises ?? [];
  const selected = Math.min(draft.selected, Math.max(0, exercises.length - 1));
  const exercise = exercises[selected];
  const barDescription = `${exercise?.name ?? ''} ${exercise?.equipment ?? ''}`;
  const usesEstimatedBar = defaultBarWeight(barDescription) !== undefined;
  const suggestion = exercise && !historyLoading && !historyError && !prescribedWork(exercise.prescription).durationSeconds
    ? suggestedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar) : null;
  const hasExerciseDraft = exercise && Object.keys(draft.values).some(key => key.startsWith(`${exercise.exerciseId}:`));
  const plannedUnit = plannedLoadUnit(exercise?.prescription);
  const unit = (exercise && draft.units?.[exercise.exerciseId]) || record.sets?.find(set => set.exerciseId === exercise?.exerciseId && set.loadUnit)?.loadUnit || (hasExerciseDraft ? draft.unit : suggestion?.preferredUnit ?? plannedUnit) || draft.unit || 'lbs';
  const defaultBarKg = defaultBarWeight(barDescription) ?? 20;
  const barInput = exercise ? (barWeights[exercise.exerciseId] ?? String(record.sets?.find(set => set.exerciseId === exercise.exerciseId && set.barWeightKg !== undefined)?.barWeightKg ?? defaultBarKg)) : String(defaultBarKg);
  const estimatedBarKg = Number(barInput);
  const displayedLoad = (set: WorkoutSetResult) => set.barWeightKg !== undefined && set.loadKg !== undefined ? Math.max(0, set.loadKg - set.barWeightKg) * (unit === 'lbs' ? 2.2046226218 : 1) : set.loadUnit === unit && set.loadValue !== undefined ? set.loadValue : (set.loadKg ?? 0) * (unit === 'lbs' ? 2.2046226218 : 1);
  /** A set saved with a weight but no bar stays a whole load when it is corrected: the bar is never added afterwards. */
  const hasBar = (saved?: WorkoutSetResult) => usesEstimatedBar && !(saved?.loadKg !== undefined && saved.barWeightKg === undefined);
  const savedType = (index: number) => draft.setTypes?.[`${exercise.exerciseId}:${index}`] ?? record.sets?.find(set => set.setId === `${exercise.exerciseId}:${index}`)?.setType ?? 'normal';
  const fatigueBefore = (index: number) => fatigueOf(draft.results?.[`${exercise.exerciseId}:${index - 1}`]);
  /** What history or the program says for a working set, before anything done today. */
  const plannedSet = (index: number) => {
    const workingIndex = Array.from({ length: index }, (_, i) => savedType(i)).filter(type => type === 'normal').length;
    const suggest = !suggestion ? null
      : draft.camera ? progressedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, { reps: prescribedWork(exercise.prescription).reps, sets: exercise.sets }, unit, workingIndex)
        : suggestedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, workingIndex);
    // Without history, fall back to the program's planned load (bar excluded where the field logs plates only).
    const planned = suggest ? undefined : plannedLoadKg(exercise?.prescription);
    // "Bar + 25 kg" is already the added plates; only a plain total has the bar taken off.
    const plainKg = suggest?.weightKg ?? (planned === undefined ? undefined : Math.max(0, planned - (usesEstimatedBar && !plannedOnBar(exercise?.prescription) ? estimatedBarKg || 0 : 0)));
    return { reps: suggest?.reps, kg: plainKg === undefined || !draft.camera ? plainKg : easeLoad(plainKg, draft.energy, fatigueBefore(index)) };
  };
  const shown = (kg: number, exact: boolean, inUnit = unit) => Number((kg * (inUnit === 'lbs' ? 2.2046226218 : 1)).toFixed(exact ? 2 : inUnit === 'lbs' ? 0 : 1));
  /** The weight the person switched to in an earlier working set today; undefined while they follow the suggestion. */
  const chosenKg = (index: number) => {
    let chosen: number | undefined;
    for (let i = 0; i < index; i++) {
      const set = record.sets?.find(row => row.setId === `${exercise.exerciseId}:${i}`);
      if (set?.status !== 'completed' || set.loadKg === undefined || (set.setType ?? 'normal') !== 'normal') continue;
      const kg = Math.max(0, set.loadKg - (usesEstimatedBar ? set.barWeightKg ?? (estimatedBarKg || 0) : 0));
      const offered = chosen === undefined ? plannedSet(i).kg : draft.camera ? easeLoad(chosen, undefined, fatigueBefore(i)) : chosen;
      if (offered === undefined || Math.abs(shown(offered, chosen !== undefined, set.loadUnit) - shown(kg, true, set.loadUnit)) > .02) chosen = kg;
    }
    return chosen;
  };
  const defaultSetValues = (saved: WorkoutSetResult | undefined, input: SetValues | undefined, setType: SetType, index: number): SetValues => {
    const prescribed = prescribedWork(exercise?.prescription);
    const plan = saved?.status !== 'completed' && setType === 'normal' ? plannedSet(index) : undefined, chosen = plan && chosenKg(index);
    const eased = chosen !== undefined && draft.camera ? easeLoad(chosen, undefined, fatigueBefore(index)) : chosen;
    const suggestedWeight = eased !== undefined ? String(shown(eased, true)) : plan?.kg === undefined ? '' : String(shown(plan.kg, false));
    return {
      reps: input?.reps ?? String(saved?.status === 'completed' ? saved.reps : plan?.reps ?? (prescribed.reps || '')),
      weight: input?.weight ?? (saved?.loadKg === undefined ? suggestedWeight : String(Number(displayedLoad(saved).toFixed(2)))),
      rpe: input?.rpe ?? (saved?.rpe !== undefined ? String(saved.rpe) : ''),
      ...(prescribed.durationSeconds && { seconds: input?.seconds ?? String(draft.results?.[`${exercise.exerciseId}:${index}`]?.holdSeconds || saved?.durationSeconds || prescribed.durationSeconds) }),
    };
  };
  useEffect(() => { setKeypad(null); setSetTypeFor(null); setMenu(false); setGuide(false); }, [exercise?.exerciseId]);
  // A safety countdown or alarm must never sit under an open sheet.
  useEffect(() => {
    const clear = (event: Event) => {
      if (!['countdown-started', 'alarm-started', 'alarm'].includes((event as CustomEvent<{ type?: string }>).detail?.type ?? '')) return;
      setKeypad(null); setSetTypeFor(null); setMenu(false); setGuide(false); setSessionMenu(false); setListOpen(false); setHurting(false); setEditor(null); setCancelling(false); setRemoving(null); setEnding(false);
    };
    window.addEventListener('physiquequest-inactivity', clear);
    return () => window.removeEventListener('physiquequest-inactivity', clear);
  }, []);
  const sets = record.sets ?? [];
  const total = exercises.reduce((sum, row) => sum + row.sets, 0);
  const completed = sets.filter(set => set.status === 'completed').length;
  const warmupMoves = warmupRoutine(exercises);
  const ramps = warmupSetPlan(exercises);
  // The warm-up step shows once, before anything is logged, in manual and camera sessions; the camera starts after it.
  const warmingUp = !draft.warmedUp && sets.length === 0 && exercises.length > 0;
  const toggleWarmup = (key: string) => changeDraft({ ...draftRef.current, warmups: { ...draftRef.current.warmups, [key]: !draftRef.current.warmups?.[key] } });
  // A changed workout needs a new completion request; an unchanged one is retried as it was sent.
  const updateRecord = (next: WorkoutSessionRecord) => { completionRequest.current = null; recordRef.current = next; setRecord(next); onSaved(next); };
  const persist = useCallback((next: Draft) => {
    draftRef.current = next;
    try { localStorage.setItem(workoutDraftKey(workout._id), JSON.stringify(next)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [workout._id]);
  const changeDraft = (next: Draft) => { persist(next); setDraft(next); };
  const setUnit = (next: 'kg' | 'lbs') => { if (!exercise || next === unit) return; const factor = next === 'lbs' ? 2.2046226218 : 1 / 2.2046226218; const values = Object.fromEntries(Object.entries(draftRef.current.values).map(([key, value]) => [key, key.startsWith(`${exercise.exerciseId}:`) ? { ...value, weight: value.weight === '' ? '' : String(Math.round(Number(value.weight) * factor * 100) / 100) } : value])); changeDraft({ ...draftRef.current, units: { ...draftRef.current.units, [exercise.exerciseId]: next }, values }); };
  const checkpoint = useCallback(() => persist({ ...draftRef.current, checkpoint: new Date().toISOString() }), [persist]);
  useEffect(() => { persist(draftRef.current); }, [persist]);

  const attempt = async (action: () => Promise<void>) => {
    if (locked.current) return false;
    locked.current = true; setSaving(true); setError('');
    try { await action(); return true; }
    catch (err) {
      let message = err instanceof Error ? err.message : 'Could not save. Your inputs are still here; try again.';
      if (err instanceof ApiRequestError && err.statusCode === 409) {
        completionRequest.current = null;
        try { const latest = await api.getWorkout(workout._id); if (latest.status === 'completed') { showCompleted(latest); return true; } updateRecord(latest); message = 'Workout changed on another screen. Latest saved sets loaded; review your inputs and retry.'; }
        catch { message += ' Could not reload the workout. Reopen Coach before retrying.'; }
      }
      setError(message);
      return false;
    } finally { locked.current = false; setSaving(false); }
  };
  const changeRoutine = async (rows: typeof exercises, routineName?: string) => {
    const currentId = exercise?.exerciseId;
    return attempt(async () => {
      const next = await api.updateWorkoutRoutine(workout._id, recordRef.current.revision ?? 0, rows.map(row => ({ exerciseId: row.exerciseId, name: row.name, equipment: row.equipment, prescription: row.prescription, sets: row.sets, restBetweenSets: row.restBetweenSets ?? DEFAULT_REST_SECONDS, restAfterExercise: row.restAfterExercise ?? DEFAULT_REST_SECONDS })), routineName);
      updateRecord(next);
      const newIndex = (next.exercises ?? []).findIndex(row => row.exerciseId === currentId);
      changeDraft({ ...draftRef.current, values: Object.fromEntries(Object.entries(draftRef.current.values).filter(([key]) => next.exercises?.some(row => key.startsWith(`${row.exerciseId}:`)))), selected: newIndex < 0 ? Math.min(selected, Math.max(0, (next.exercises?.length ?? 1) - 1)) : newIndex });
    });
  };
  const moveExercise = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= exercises.length) return;
    const rows = [...exercises];
    [rows[index], rows[target]] = [rows[target], rows[index]];
    void changeRoutine(rows);
  };
  const writeSet = async (result: WorkoutSetResult) => {
    const next = await api.saveWorkoutSet(workout._id, recordRef.current.revision ?? 0, result);
    updateRecord(next);
  };
  const advance = () => {
    const next = exercises.findIndex((row, index) => index > selected && ['upcoming', 'in progress'].includes(exerciseProgress(row, recordRef.current.sets ?? [])));
    if (next >= 0) select(next);
  };
  /** Every set of the workout is done or skipped, so there is nothing left to rest for. */
  const allSettled = () => exercises.every(row => ['completed', 'skipped'].includes(exerciseProgress(row, recordRef.current.sets ?? [])));
  const save = (index: number) => attempt(async () => {
    const setId = `${exercise.exerciseId}:${index}`;
    const prescribed = prescribedWork(exercise.prescription);
    const existing = sets.find(set => set.setId === setId);
    const input = draftRef.current.values[setId];
    const values = defaultSetValues(existing, input, draftRef.current.setTypes?.[setId] ?? existing?.setType ?? 'normal', index);
    const reps = prescribed.durationSeconds ? 0 : Number(values.reps);
    const seconds = prescribed.durationSeconds && Number(values.seconds), bar = hasBar(existing);
    if (seconds !== undefined && (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600)) throw new Error('Enter 1 to 3600 whole seconds.');
    const weight = values.weight;
    const addedKg = weight === '' ? undefined : Number(weight) / (unit === 'lbs' ? 2.2046226218 : 1);
    if (bar && (!barInput.trim() || !Number.isFinite(estimatedBarKg) || estimatedBarKg < 0 || estimatedBarKg > 100)) throw new Error('Enter a bar weight between 0 and 100 kg in the exercise options.');
    const loadKg = addedKg === undefined ? undefined : addedKg + (bar ? estimatedBarKg : 0);
    if ((!prescribed.durationSeconds && (input?.reps === '' || !Number.isInteger(reps) || reps < 1 || reps > 1000)) || (loadKg !== undefined && (!Number.isFinite(loadKg) || loadKg < 0 || loadKg > 1000))) throw new Error('Enter 1 to 1000 whole reps and a valid weight, or leave weight blank.');
    const setType = draftRef.current.setTypes?.[setId] ?? existing?.setType ?? 'normal';
    // The camera's count and form stay beside the reps the user confirms or corrects, also when the set is edited later.
    const seen = draftRef.current.results?.[setId];
    const camera = seen && !prescribed.durationSeconds && totalReps(seen) > 0 ? { detectedReps: totalReps(seen), algorithmVersion: TRACKER_VERSION, ...(seen.form ? { form: seen.form } : {}) }
      : existing?.detectedReps !== undefined ? { detectedReps: existing.detectedReps, algorithmVersion: existing.algorithmVersion, form: existing.form } : {};
    await writeSet({ setId, exerciseId: exercise.exerciseId, setIndex: index, reps, setType, ...camera, ...(setType !== 'warmup' && values.rpe ? { rpe: Number(values.rpe) } : {}), ...(seconds ? { durationSeconds: seconds } : {}), ...(loadKg !== undefined ? { loadKg, loadValue: loadKg * (unit === 'lbs' ? 2.2046226218 : 1), loadUnit: unit, ...(bar ? { barWeightKg: estimatedBarKg } : {}) } : {}), status: 'completed', source: 'manual' });
    if (existing?.status !== 'completed') { const done = exerciseProgress(exercise, recordRef.current.sets ?? []) === 'completed'; const rest = allSettled() ? 0 : (done ? exercise.restAfterExercise ?? DEFAULT_REST_SECONDS : setType === 'warmup' ? warmupRest(savedType(index + 1) !== 'warmup', exercise.restBetweenSets ?? DEFAULT_REST_SECONDS) : exercise.restBetweenSets ?? DEFAULT_REST_SECONDS) + extraRest(draftRef.current.results?.[setId]); const now = Date.now(); setRestNow(now); setRestUntil(rest > 0 ? now + rest * 1000 : 0); setFinished(done ? exercise.name : ''); setNotice(done && rest <= 0 ? safetyLine(exercise.name) : ''); }
    const remainingValues = { ...draftRef.current.values }; delete remainingValues[setId];
    const setTypes = { ...draftRef.current.setTypes }; delete setTypes[setId];
    changeDraft({ ...draftRef.current, values: remainingValues, setTypes });
    if (exerciseProgress(exercise, recordRef.current.sets ?? []) === 'completed' && existing?.status !== 'completed') advance();
  });
  const skip = (row: typeof exercises[number]) => attempt(async () => {
    for (let index = 0; index < row.sets; index++) {
      const setId = `${row.exerciseId}:${index}`;
      if (recordRef.current.sets?.some(set => set.setId === setId)) continue;
      await writeSet({ setId, exerciseId: row.exerciseId, setIndex: index, reps: 0, status: 'skipped', source: 'manual' });
    }
    if (allSettled()) setRestUntil(0);
    setNotice(allSettled() ? safetyLine(row.name, 'skipped') : 'Unfinished sets skipped. You can revisit them before ending.');
    if (row.exerciseId === exercise?.exerciseId) advance();
  });
  const finish = () => attempt(async () => {
    for (const row of exercises) for (let index = 0; index < row.sets; index++) {
      const setId = `${row.exerciseId}:${index}`;
      if (recordRef.current.sets?.some(set => set.setId === setId)) continue;
      await writeSet({ setId, exerciseId: row.exerciseId, setIndex: index, reps: 0, status: 'skipped', source: 'manual' });
    }
    completionRequest.current ??= { endedAt: new Date().toISOString(), exerciseResults: [], expectedRevision: recordRef.current.revision ?? 0 };
    try { showCompleted(await api.completeWorkout(workout._id, completionRequest.current)); }
    catch (error) {
      const latest = await api.getWorkout(workout._id).catch(() => null);
      if (latest?.status === 'completed') { showCompleted(latest); return; }
      throw error;
    }
  });
  // Ends at once when nothing would be lost; otherwise the sheet says what is not logged.
  const end = async () => {
    if (unlogged > 0 || typedNotLogged > 0) { setError(''); setEnding(true); return; }
    await finish();
  };
  const keepTraining = () => { completionRequest.current = null; setEnding(false); setError(''); };
  const timeEndpoint = record.pausedAt ? Date.parse(record.pausedAt) : Date.now();
  const initialSeconds = Math.max(0, Math.floor((timeEndpoint - Date.parse(record.startedAt)) / 1000) - (record.pausedSeconds ?? 0));
  const restLeft = Math.max(0, Math.ceil((restUntil - restNow) / 1000));
  const skipped = sets.filter(set => set.status === 'skipped').length;
  const unlogged = total - completed - skipped;
  // Saving a set clears its typed values, so any that are left were never ticked: new ones and edits to saved sets.
  const typedNotLogged = exercises.reduce((sum, row) => sum + Array.from({ length: row.sets }, (_, index) => `${row.exerciseId}:${index}`).filter(id => draft.values[id]).length, 0);
  const lastTime = exercise && !historyLoading && !historyError ? exerciseAnalytics(history, exercise.exerciseId).filter(row => Date.parse(row.date) < Date.parse(record.startedAt)).at(-1) : undefined;
  const optionsLogged = sets.some(set => set.exerciseId === exercise?.exerciseId);
  const soreReport = exercise && soreReportFor({ name: exercise.name }, sore.reports);
  // Saved sets stay with the exercise that hurt, so its replacement goes in after it.
  const swapSore = () => { setHurting(false); setError(''); setEditor({ kind: sets.some(set => set.exerciseId === exercise.exerciseId) ? 'add' : 'replace', id: exercise.exerciseId }); };
  const addAfter = async (id: string, added: typeof exercises[number]) => {
    const row = exercises.find(item => item.exerciseId === id), at = exercises.findIndex(item => item.exerciseId === id) + 1;
    if (row && exerciseProgress(row, sets) !== 'completed' && !await skip(row)) return false;
    if (!await changeRoutine([...exercises.slice(0, at), added, ...exercises.slice(at)])) return false;
    changeDraft({ ...draftRef.current, selected: at });
    return true;
  };
  const closeOptions = () => { setMenu(false); setError(''); };
  const toTop = () => window.requestAnimationFrame(() => headingRef.current?.closest('.manual-session')?.scrollTo(0, 0));
  const select = (index: number) => { changeDraft({ ...draftRef.current, selected: index }); toTop(); };
  /** Opened by the person: a skipped exercise shows its first skipped set, and a running rest steps aside. */
  const open = (index: number) => {
    const row = exercises[index];
    setListOpen(false); setBack(null); setRestAside(true);
    setPicked(exerciseProgress(row, sets) === 'skipped' ? sets.filter(set => set.exerciseId === row.exerciseId && set.status === 'skipped').sort((a, b) => a.setIndex - b.setIndex)[0].setId : null);
    select(index);
  };
  const nextOpenSet = exercise ? Array.from({ length: exercise.sets }, (_, index) => index).find(index => !sets.some(set => set.setId === `${exercise.exerciseId}:${index}`)) : undefined;
  const settled = total > 0 && unlogged <= 0;
  // The set that comes next here: the next open one, or the first skipped one when revisiting.
  const nextSet = nextOpenSet ?? (settled ? undefined : exercise && Array.from({ length: exercise.sets }, (_, index) => index).find(index => sets.some(set => set.setId === `${exercise.exerciseId}:${index}` && set.status === 'skipped')));
  const pickedKey = exercise && picked?.startsWith(`${exercise.exerciseId}:`) ? picked.slice(exercise.exerciseId.length + 1) : '';
  const pickedIndex = /^\d+$/.test(pickedKey) ? Number(pickedKey) : undefined;
  const activeSet = pickedIndex !== undefined && pickedIndex < exercise.sets ? pickedIndex : nextSet;
  // Warm-up sets lead the set list and live on this phone: they never count as volume or records. The ones not done leave
  // once a working set is saved or they are skipped.
  const warmId = (index: number) => `${exercise.exerciseId}:w${index}`;
  const warmDone = (index: number) => Boolean(draft.warmups?.[warmId(index)]);
  const pastWarmup = !exercise || Boolean(draft.warmups?.[`${exercise.exerciseId}:skip`]) || sets.some(set => set.exerciseId === exercise.exerciseId && set.setType !== 'warmup');
  const warmSets = (exercise && ramps[exercise.exerciseId] || []).map((_, index) => index).filter(index => warmDone(index) || !pastWarmup);
  const nextWarm = warmSets.find(index => !warmDone(index));
  const pickedWarm = warmSets.find(index => pickedKey === `w${index}`);
  /** The warm-up set on screen; it goes before the working set in `activeSet`. */
  const activeWarm = pickedWarm ?? (pickedIndex === undefined ? nextWarm : undefined);
  /** A hoisted function: the rest screen's "next" line needs it before the set list is built. */
  function readWarm(index: number): SetRow {
    const ramp = ramps[exercise.exerciseId][index], setId = warmId(index), input = draft.values[setId];
    const first = defaultSetValues(sets.find(set => set.setId === `${exercise.exerciseId}:0`), draft.values[`${exercise.exerciseId}:0`], 'normal', 0);
    // With a bar, the field holds added plates: ramp from the total, then take the bar off again.
    const bar = usesEstimatedBar ? (estimatedBarKg || 0) * (unit === 'lbs' ? 2.2046226218 : 1) : 0, weight = Number(first.weight) > 0 ? rampWeight(Number(first.weight) + bar, ramp.percent, unit) : undefined;
    return { setId, name: `warm-up set ${index + 1}`, input, setType: 'warmup', done: warmDone(index), values: input ?? { reps: String(ramp.reps), weight: weight === undefined ? '' : String(Math.max(0, Math.round((weight - bar) * 10) / 10)) } };
  }
  // "25 lbs: 10, 9 · 20 lbs: 8", on the same basis as the numbers (plates when the bar is counted apart).
  const lastSets = lastTime?.sets.reduce<{ load: string; reps: number[] }[]>((groups, set) => {
    const load = set.loadKg ? `${Number(displayedLoad(set).toFixed(1))} ${unit}${set.barWeightKg !== undefined ? ' + bar' : ''}` : '';
    if (groups.at(-1)?.load === load) groups.at(-1)!.reps.push(set.reps); else groups.push({ load, reps: [set.reps] });
    return groups;
  }, []).map(group => group.load ? `${group.load}: ${group.reps.join(', ')}` : `${group.reps.join(', ')} reps`).join(' · ');
  const bodyweight = /body\s*weight|bodyweight|none/i.test(exercise?.equipment ?? '');
  const timed = Boolean(prescribedWork(exercise?.prescription).durationSeconds);
  const progressNote = suggestion && draft.camera && nextOpenSet !== undefined ? progressedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, { reps: prescribedWork(exercise.prescription).reps, sets: exercise.sets }, unit)?.note : undefined;
  const suggestionNote = progressNote || suggestion?.note || '';
  // Said only when it asks for something other than repeating last time; the boxes already hold the numbers.
  const tip = timed || soreReport || historyLoading ? '' : historyError ? 'History is unavailable. Enter your own values.' : suggestion?.unknownBar ? 'Check the bar weight in the exercise options, then enter your added plates.' : /^(Based on|Same weight)/.test(suggestionNote) ? '' : suggestionNote;
  const following = [...exercises.slice(selected + 1), ...exercises.slice(0, selected)].find(row => ['upcoming', 'in progress'].includes(exerciseProgress(row, sets)));
  const lastSet = activeSet === undefined ? undefined : lastTime?.sets.find(set => set.setIndex === activeSet) ?? lastTime?.sets.at(-1);
  const lastLoad = lastSet?.loadKg ? `${Number(displayedLoad(lastSet).toFixed(1))} ${unit}${lastSet.barWeightKg !== undefined ? ' + bar' : ''} for ` : '';
  const restingNext = nextWarm !== undefined || nextSet !== undefined ? exercise : following;
  const upNext = (() => {
    if (nextWarm !== undefined) { const { values } = readWarm(nextWarm); return `Warm-up set ${nextWarm + 1}, ${values.weight ? `${values.weight} ${unit}${usesEstimatedBar ? ' + bar' : ''} for ` : ''}${values.reps} reps`; }
    if (nextSet === undefined) return following && `Set ${Array.from({ length: following.sets }, (_, index) => index).findIndex(index => !sets.some(set => set.setId === `${following.exerciseId}:${index}`)) + 1}`;
    const values = defaultSetValues(undefined, draft.values[`${exercise.exerciseId}:${nextSet}`], draft.setTypes?.[`${exercise.exerciseId}:${nextSet}`] ?? 'normal', nextSet);
    const load = values.weight && !bodyweight && `${values.weight} ${unit}${usesEstimatedBar ? ' + bar' : ''}`;
    const work = timed ? `${values.seconds} sec` : values.reps && `${values.reps} reps`;
    return [`Set ${nextSet + 1}`, [load, work].filter(Boolean).join(' for ')].filter(Boolean).join(', ');
  })();
  const resting = restUntil > 0 && !restAside && !warmingUp;
  useDarkTop(resting ? true : undefined);
  // The button that had focus is gone when the screen changes, so focus follows the screen.
  const wasResting = useRef(false);
  useEffect(() => {
    if (resting) restRef.current?.focus({ preventScroll: true }); else if (wasResting.current) headingRef.current?.focus({ preventScroll: true });
    wasResting.current = resting;
  }, [resting]);
  // Centres the open set in its row. scrollIntoView would also move the page.
  useEffect(() => {
    const chip = chipRef.current, row = chip?.parentElement;
    if (chip && row) row.scrollLeft += chip.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chip.offsetWidth) / 2;
  }, [activeSet, activeWarm, exercise?.exerciseId, resting]);

  const leaveSet = () => {
    setPicked(null); setRestAside(false);
    const index = exercises.findIndex(row => row.exerciseId === back);
    setBack(null);
    if (index >= 0) select(index);
  };
  const log = async (index: number) => {
    const setId = `${exercise.exerciseId}:${index}`, correcting = sets.some(set => set.setId === setId && set.status === 'completed');
    if (!await save(index)) return;
    setSettling(true); toTop();
    if (correcting) { leaveSet(); return; }
    setPicked(null); setBack(null); setRestAside(false); setLastLogged({ setId, exerciseId: exercise.exerciseId });
  };
  /** A warm-up set is ticked on this phone, then its own shorter rest starts. */
  const logWarm = (index: number) => {
    const { values } = readWarm(index), reps = Number(values.reps), weight = Number(values.weight || 0);
    if (!Number.isInteger(reps) || reps < 1 || reps > 1000 || !Number.isFinite(weight) || weight < 0 || weight > 2204) { setError('Enter 1 to 1000 whole reps and a valid weight, or leave weight blank.'); return; }
    const last = !warmSets.some(other => other !== index && !warmDone(other)), rest = warmupRest(last, exercise.restBetweenSets ?? DEFAULT_REST_SECONDS), now = Date.now();
    changeDraft({ ...draftRef.current, units: { ...draftRef.current.units, [exercise.exerciseId]: unit }, values: { ...draftRef.current.values, [warmId(index)]: values }, warmups: { ...draftRef.current.warmups, [warmId(index)]: true } });
    setRestNow(now); setRestUntil(rest > 0 ? now + rest * 1000 : 0);
    setError(''); setFinished(''); setNotice(''); setSettling(true); setPicked(null); setBack(null); setRestAside(false); setLastLogged({ setId: warmId(index), exerciseId: exercise.exerciseId }); toTop();
  };
  /** Back from the rest screen to the exercise just logged, which may no longer be the open one. */
  const openLast = (set: boolean) => {
    const index = exercises.findIndex(row => row.exerciseId === lastLogged?.exerciseId);
    if (index < 0) return;
    setRestAside(true); setPicked(set ? lastLogged!.setId : null); setBack(set && index !== selected ? exercise.exerciseId : null);
    if (index !== selected) select(index);
  };

  const finishWarmup = () => { changeDraft({ ...draftRef.current, warmedUp: true }); toTop(); };
  const warmupStep = (paused: boolean) => <section className="wo-warmup" aria-labelledby="wo-warmup-title">
    <h2 id="wo-warmup-title" className="k-big">Warm up first</h2>
    <p className="k-lead">About {Math.max(5, Math.round(warmupMoves.length * 0.9 + 2))} minutes. Tick each move as you finish it.</p>
    <ol>{warmupMoves.map((move, index) => { const key = `move:${index}`, done = Boolean(draft.warmups?.[key]); return <li key={move.name}><button type="button" aria-pressed={done} disabled={paused} onClick={() => toggleWarmup(key)}>
      <span><strong>{move.name}</strong> <em>{move.dose}</em><small>{move.cue}</small></span>
      <span className={`k-tick${done ? ' is-on' : ''}`} aria-hidden="true"><Icon name="check" size={16}/></span>
    </button></li>; })}</ol>
    <div className="k-dock wo-dock"><button type="button" className="pq-button is-primary" disabled={paused} onClick={finishWarmup}>{warmupMoves.every((_, index) => draft.warmups?.[`move:${index}`]) ? 'Start workout' : 'Done, start workout'}</button>
      <button type="button" className="k-text" disabled={paused} onClick={finishWarmup}>Skip warm-up</button></div>
  </section>;

  const trackPanel = (paused: boolean) => {
    if (!draft.camera) return null;
    const index = nextOpenSet, warm = activeWarm === nextWarm ? nextWarm : undefined, setId = warm !== undefined ? warmId(warm) : `${exercise.exerciseId}:${index}`, prescribed = prescribedWork(exercise.prescription);
    const setType = draft.setTypes?.[setId] ?? 'normal';
    const values = warm !== undefined ? readWarm(warm).values : index === undefined ? { reps: '', weight: '' } : defaultSetValues(undefined, draft.values[setId], setType, index);
    return <TrackedSetPanel key={exercise.exerciseId} exercise={exercise} workoutId={workout._id} setNumber={index === undefined ? undefined : index + 1} warmup={warm === undefined ? undefined : { number: warm + 1, of: warmSets.length }}
      load={bodyweight ? 'Bodyweight' : values.weight === '' ? '' : `${values.weight} ${unit}${usesEstimatedBar ? ' + bar' : ''}`} needsLoad={!bodyweight && values.weight === ''}
      target={{ reps: warm === undefined ? prescribed.reps : ramps[exercise.exerciseId][warm].reps, seconds: prescribed.durationSeconds }} result={draft.results?.[setId]} energy={draft.energy} disabled={paused || saving || historyLoading}
      onEnergy={energy => changeDraft({ ...draftRef.current, energy })} onEditLoad={() => setKeypad({ setId, field: 'weight', values })}
      onResult={result => changeDraft({ ...draftRef.current, results: { ...draftRef.current.results, [setId]: result }, ...(totalReps(result) > 0 ? { units: { ...draftRef.current.units, [exercise.exerciseId]: unit }, values: { ...draftRef.current.values, [setId]: { ...(draftRef.current.values[setId] ?? values), reps: String(totalReps(result)) } } } : result.holdSeconds ? { values: { ...draftRef.current.values, [setId]: { ...(draftRef.current.values[setId] ?? values), seconds: String(result.holdSeconds) } } } : {}) })}
      onSave={() => { if (warm !== undefined) logWarm(warm); else if (index !== undefined) void log(index); }}/>;
  };

  // A dumbbell goes up in smaller steps than a plate on each side of a bar.
  const small = /dumbbell|kettlebell/i.test(barDescription);
  const weightStep = unit === 'lbs' ? (small ? 2.5 : 5) : small ? 1 : 2.5;
  const readSet = (index: number): SetRow => {
    const setId = `${exercise.exerciseId}:${index}`, saved = sets.find(set => set.setId === setId), input = draft.values[setId];
    const setType = draft.setTypes?.[setId] ?? saved?.setType ?? 'normal';
    return { setId, name: `set ${index + 1}`, saved, input, setType, done: saved?.status === 'completed', values: defaultSetValues(saved, input, setType, index) };
  };

  const setNumbers = (row: SetRow, paused: boolean, index?: number) => {
    const { setId, name, saved, input, setType, values } = row, prescribed = prescribedWork(exercise.prescription), off = paused || saving;
    // The unit is stored with the first edit: without it a typed set falls back to the workout's own unit.
    const change = (key: 'reps' | 'weight' | 'seconds', value: string) => changeDraft({ ...draftRef.current, units: { ...draftRef.current.units, [exercise.exerciseId]: unit }, values: { ...draftRef.current.values, [setId]: { ...values, [key]: value } } });
    const numberRow = (field: 'weight' | 'reps' | 'seconds', label: string, step: number, allowed: RegExp, longest: number) => {
      const value = values[field] ?? '', amount = Number(value) || 0, lowest = field === 'weight' ? 0 : 1, highest = field === 'weight' ? 2204 : field === 'reps' ? 1000 : 3600, suggested = !saved && !input && value !== '';
      const nudge = (delta: number) => change(field, String(Math.max(lowest, Math.round((amount + delta) * 100) / 100)));
      const by = field === 'reps' ? '1 rep' : field === 'seconds' ? `${step} seconds` : `${step} ${unit}`, openPad = () => setKeypad({ setId, field, values });
      return <div className="wo-number">
        <span aria-hidden="true">{suggested ? `Suggested ${label.toLowerCase()}` : label}</span>
        <button type="button" aria-label={`Subtract ${by}`} disabled={off || amount <= lowest} onClick={() => nudge(-step)}><Icon name="minus" size={28}/></button>
        <input type="text" inputMode="none" value={value} placeholder="0" style={{ '--chars': Math.max(2, value.length) } as CSSProperties} disabled={off} aria-label={field === 'weight' ? `Weight (${unit}), ${name}` : `${field === 'reps' ? 'Reps' : 'Seconds'}, ${name}`} aria-describedby={suggested ? 'wo-suggested' : undefined}
          onClick={openPad} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); openPad(); } }} onChange={event => { if (allowed.test(event.target.value) && event.target.value.length <= longest) change(field, event.target.value); }}/>
        <button type="button" aria-label={`Add ${by}`} disabled={off || amount + step > highest} onClick={() => nudge(step)}><Icon name="plus" size={28}/></button>
      </div>;
    };
    return <>
      <div className="wo-numbers">
        {bodyweight ? <p className="wo-fixed">Bodyweight</p> : numberRow('weight', `${hasBar(saved) ? 'Plates' : 'Weight'}, ${unit}`, weightStep, /^\d*(\.\d*)?$/, 8)}
        {prescribed.durationSeconds ? numberRow('seconds', 'Seconds', 5, /^\d*$/, 4) : numberRow('reps', 'Reps', 1, /^\d*$/, 4)}
        <span id="wo-suggested" hidden>Suggested</span>
      </div>
      <div className="wo-pills">
        {index === undefined ? !row.done && <button type="button" className="wo-pill" disabled={off} onClick={() => changeDraft({ ...draftRef.current, warmups: { ...draftRef.current.warmups, [`${exercise.exerciseId}:skip`]: true } })}>Skip warm-up sets</button>
          : <button type="button" className="wo-pill" data-set-type={setType} aria-haspopup="dialog" aria-label={`Set type for ${name}: ${SET_TYPES[setType].label}`} disabled={off} onClick={() => setSetTypeFor({ setId, index: index ?? 0, value: setType })}>{SET_TYPES[setType].label}<Icon name="chevron-down" size={16}/></button>}
        {setType !== 'warmup' && <button type="button" className="wo-pill" disabled={off} aria-label={`${values.rpe ? effortLabel(Number(values.rpe), effortScale) : 'Add effort'}, ${name}`} onClick={() => setKeypad({ setId, field: 'rpe', values })}>{values.rpe ? effortLabel(Number(values.rpe), effortScale) : <><Icon name="plus" size={16}/>Add effort</>}</button>}
        {hasBar(saved) && <button type="button" className="wo-pill" disabled={off} aria-haspopup="dialog" onClick={() => { setError(''); setMenu(true); }}>Bar {barInput || 0} kg</button>}
      </div>
    </>;
  };

  const warmChip = (index: number) => {
    const { done, values } = readWarm(index), active = index === activeWarm, work = `${values.weight && !bodyweight ? `${values.weight} × ` : ''}${values.reps}${values.weight && !bodyweight ? '' : ' reps'}`;
    return <button type="button" key={`w${index}`} ref={active ? chipRef : undefined} className={`wo-chip is-warmup${done ? ' is-done' : ''}`} aria-current={active ? 'step' : undefined} disabled={saving}
      aria-label={`Warm-up set ${index + 1}: ${work}${done ? ', done' : ''}`} onClick={() => setPicked(warmId(index))}>
      <span>{done && <Icon name="check" size={16}/>}<b>W</b>{done && work}</span>
    </button>;
  };

  const setChip = (index: number) => {
    const { setId, saved, input, setType, done, values } = readSet(index), active = index === activeSet && activeWarm === undefined, badge = SET_TYPES[setType].badge;
    const work = timed ? `${saved?.durationSeconds ?? 0} s` : saved?.reps;
    const text = done ? saved!.loadKg === undefined || bodyweight ? timed ? work : `${work} reps` : `${Number(displayedLoad(saved!).toFixed(1))} × ${work}` : `Set ${index + 1}`;
    const state = input || (done && draft.setTypes?.[setId]) ? 'Not saved' : saved?.status === 'skipped' ? 'Skipped' : setType !== 'normal' ? SET_TYPES[setType].label : '';
    return <button type="button" key={index} ref={active ? chipRef : undefined} className={`wo-chip${done ? ' is-done' : ''}`} aria-current={active ? 'step' : undefined} disabled={saving}
      aria-label={`${done ? `Set ${index + 1}: ${text}, done` : text}${state ? `, ${state.toLowerCase()}` : ''}${done && values.rpe ? `, ${effortLabel(Number(values.rpe), effortScale)}` : ''}`} onClick={() => setPicked(`${exercise.exerciseId}:${index}`)}>
      <span>{done && <Icon name="check" size={16}/>}{badge && <b>{badge}</b>}{(done || !badge) && text}</span>{state && state !== SET_TYPES[setType].label && <small>{state}</small>}
    </button>;
  };

  const mainButton = (paused: boolean) => {
    if (activeWarm !== undefined) return warmDone(activeWarm) ? <button type="button" className="pq-button" disabled={settling} onClick={leaveSet}>Back</button>
      : <button type="button" className="pq-button is-primary wo-log" aria-label={`Log warm-up set ${activeWarm + 1}`} disabled={paused || saving || settling || historyLoading} onClick={() => logWarm(activeWarm)}>Log warm-up</button>;
    if (activeSet === undefined) return settled ? <button type="button" className="pq-button is-primary" disabled={saving || settling} onClick={() => void end()}>Finish workout</button>
      : following && <button type="button" className="pq-button is-primary" disabled={saving || settling} onClick={() => { setPicked(null); setBack(null); select(exercises.indexOf(following)); }}>Next: {titleCase(following.name)}</button>;
    const { setId, saved, input, done } = readSet(activeSet), number = activeSet + 1;
    if (!done) return <button type="button" className="pq-button is-primary wo-log" aria-label={`Log set ${number}`} disabled={paused || saving || settling || (historyLoading && !saved && !input)} onClick={() => void log(activeSet)}>Log set</button>;
    const changed = input || draft.setTypes?.[setId] || (saved!.loadUnit && saved!.loadUnit !== unit) || (saved!.barWeightKg !== undefined && saved!.barWeightKg !== Number(barInput));
    return changed ? <button type="button" className="pq-button is-primary" aria-label={`Update set ${number}`} disabled={paused || saving} onClick={() => void log(activeSet)}>Update set</button>
      : <button type="button" className="pq-button" disabled={saving || settling} onClick={leaveSet}>Back</button>;
  };

  const routine = (paused: boolean) => <>
    <div className="wo-page" hidden={resting}>
      {restUntil > 0 && restAside && <button type="button" className="wo-rest-chip" onClick={leaveSet}><Icon name="clock" size={18}/>Rest {clock(restLeft)}<span className="visually-hidden">, back to the rest screen</span></button>}
      {exercise && <section aria-label="Current exercise" className="routine-current wo-current">
        <h2 ref={headingRef} tabIndex={-1}>{titleCase(exercise.name)}</h2>
        <p className="wo-lead">{activeWarm !== undefined ? `Warm-up set ${activeWarm + 1} of ${warmSets.length}.${bodyweight || readWarm(activeWarm).values.weight ? '' : ` Use about ${ramps[exercise.exerciseId][activeWarm].percent}% of your working weight.`}` : activeSet !== undefined && <span>Set {activeSet + 1} of {exercise.sets}. </span>}{activeWarm === undefined && lastSet && !timed && `Last time ${lastLoad}${lastSet.reps}${lastLoad ? '' : ' reps'}.`}</p>
        <div className="wo-links"><button type="button" className="k-text" aria-haspopup="dialog" onClick={() => setGuide(true)}><Icon name="play" size={16}/>Watch demo</button>
          <button type="button" className="k-text" aria-haspopup="dialog" aria-label={`Exercise ${selected + 1} of ${exercises.length}, show all`} onClick={() => { setError(''); setListOpen(true); }}><Icon name="tracking" size={18}/>Exercise {selected + 1} of {exercises.length}</button></div>
        {soreReport && <div className="wo-sore" role="status"><p>{soreText(soreReport, exercise.name)}</p><div><button type="button" className="k-chip is-on" disabled={paused || saving} onClick={swapSore}>Swap exercise</button><button type="button" className="k-chip" disabled={saving} onClick={() => sore.fine(soreReport)}>{fineLabel(soreReport)}</button></div></div>}
        {tip && <p className="wo-tip">{tip}</p>}
        {/* Hidden, not removed, while another set is corrected: it remembers a reported equipment problem. */}
        <div hidden={activeWarm !== undefined ? activeWarm !== nextWarm : activeSet !== nextOpenSet}>{trackPanel(paused)}</div>
        {activeWarm !== undefined ? setNumbers(readWarm(activeWarm), paused) : activeSet !== undefined ? setNumbers(readSet(activeSet), paused, activeSet) : <div className="wo-settled"><span className="k-mark" data-tone="green" aria-hidden="true"><Icon name="check" size={26}/></span>
          <h3>{settled ? skipped ? 'All sets logged or skipped' : 'All sets logged' : 'Exercise finished'}</h3><p>Tap a set below to {settled && skipped ? 'log or correct' : 'correct'} it.</p></div>}
      </section>}
      <div className="k-dock wo-dock">
        {storageError && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>Device draft storage is unavailable. Unsaved inputs will be lost if you close the app.</p>}
        {error && !menu && !hurting && !listOpen && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
        {notice && !error && <p className="wo-alert" role="status"><Icon name="check" size={18}/>{notice}</p>}
        {exercise && <div className="wo-chips" role="group" aria-label="Sets">{warmSets.map(warmChip)}{Array.from({ length: exercise.sets }, (_, index) => setChip(index))}
          {exercise.sets < 10 && <button type="button" className="wo-chip is-add" aria-label="Add set" disabled={paused || saving} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === exercise.exerciseId ? { ...item, sets: item.sets + 1 } : item))}><Icon name="plus" size={20}/></button>}</div>}
        {mainButton(paused)}
        {exercise && <button type="button" className="k-text is-danger" aria-haspopup="dialog" disabled={saving} onClick={() => { setError(''); setHurting(true); }}>This hurts</button>}
      </div>
    </div>
    {resting && <section ref={restRef} tabIndex={-1} className="wo-rest" aria-label="Rest time">
      <div className="wo-rest-clock"><p>Rest</p>
        <strong role="timer" aria-label="Rest time remaining" className={restLeft >= 600 ? 'is-long' : undefined}>{clock(restLeft)}</strong>
        <div><button type="button" onClick={() => { const until = restUntil - 15_000; setRestUntil(until > Date.now() ? until : 0); }}>−15 s<span className="visually-hidden"> of rest</span></button><button type="button" onClick={() => setRestUntil(Math.min(restUntil + 15_000, Date.now() + 3_540_000))}>+15 s<span className="visually-hidden"> of rest</span></button></div></div>
      {restingNext && <div className="wo-rest-next"><p>Next</p><h2>{titleCase(restingNext.name)}</h2><p>{upNext}</p></div>}
      <div className="wo-rest-links">{lastLogged && <button type="button" onClick={() => openLast(true)}><Icon name="edit" size={18}/>Edit last set</button>}
        <button type="button" aria-haspopup="dialog" onClick={() => { setError(''); if (lastLogged && lastLogged.exerciseId !== exercise?.exerciseId) openLast(false); setHurting(true); }}><Icon name="warning" size={18}/>This hurts</button></div>
      <div className="wo-rest-foot"><button type="button" className="pq-button is-light" disabled={settling} onClick={() => setRestUntil(0)}>Skip rest</button>
        <p>{finished ? safetyLine(finished) : STOP_LINE}</p></div>
    </section>}
  </>;

  const segments = total <= MAX_SEGMENTS
    ? exercises.flatMap(row => Array.from({ length: row.sets }, (_, index) => { const id = `${row.exerciseId}:${index}`, status = sets.find(set => set.setId === id)?.status; return { id, fill: status === 'completed' ? 100 : 0, now: row === exercise && index === activeSet && !status, skipped: status === 'skipped' }; }))
    : exercises.map(row => ({ id: row.exerciseId, fill: sets.filter(set => set.exerciseId === row.exerciseId && set.status === 'completed').length / row.sets * 100, now: row === exercise, skipped: exerciseProgress(row, sets) === 'skipped' }));

  return <div className={`routine-session${resting ? ' is-resting' : ''}`}>
    <LiveSession exercise={exercise ?? { exerciseId: record.exerciseIds[0], name: 'Workout session', equipment: '' }} workoutId={workout._id} thresholdSeconds={thresholdSeconds} contactName={contactName} contactPhone={contactPhone}
      routineTitle={record.routineName || title} onMenu={() => { setError(''); setSessionMenu(true); }}
      routineProgress={<><button type="button" className="wo-icon wo-close" aria-label="End workout" aria-haspopup="dialog" disabled={saving} onClick={() => { setError(''); setEnding(true); }}><Icon name="close" size={24}/></button>
        <span className="wo-segments" aria-hidden="true">{segments.map(row => <i key={row.id} className={row.now ? 'is-now' : row.skipped ? 'is-skipped' : undefined}><b style={{ width: `${row.fill}%` }}/></i>)}</span>
        <strong className="routine-progress" role="status">{completed} of {total} sets<span className="visually-hidden"> completed</span></strong></>}
      initialSeconds={initialSeconds} initialPaused={Boolean(record.pausedAt)} onCheckpoint={checkpoint} controlsDisabled={saving}
      onPause={async paused => { const saved = await attempt(async () => { updateRecord(await api.pauseWorkout(workout._id, { paused, occurredAt: new Date().toISOString(), expectedRevision: recordRef.current.revision ?? 0 })); }); if (!saved) throw new Error('Pause state was not saved. Review the error and retry.'); }}
      onEnd={end} renderRoutine={mode === 'manual' || warmingUp ? warmingUp ? warmupStep : routine : undefined}/>
    {listOpen && <Sheet title="Exercises" busy={saving} onClose={() => setListOpen(false)}>
      <ol className="wo-list">{exercises.map((row, index) => {
        const status = exerciseProgress(row, sets), name = titleCase(row.name), work = prescribedWork(row.prescription);
        const doneSets = sets.filter(set => set.exerciseId === row.exerciseId && set.status === 'completed').length;
        return <li key={row.exerciseId}>
          <button type="button" className="k-row" aria-current={index === selected ? 'step' : undefined} disabled={saving} onClick={() => open(index)} aria-label={`${status === 'completed' || status === 'skipped' ? 'Revisit' : 'View'} ${name}`} aria-describedby={`wo-list-${index}`}>
            <span className={`k-tick${status === 'completed' ? ' is-on' : ''}`} aria-hidden="true">{status === 'completed' && <Icon name="check" size={16}/>}</span>
            <span className="k-grow"><strong>{name}</strong><small id={`wo-list-${index}`}>{index === selected ? 'Now, ' : ''}{status === 'completed' ? `${row.sets} of ${row.sets} sets done` : status === 'skipped' ? `skipped, ${doneSets} of ${row.sets} sets logged` : doneSets ? `${doneSets} of ${row.sets} sets done` : `${row.sets} ${row.sets === 1 ? 'set' : 'sets'}${work.durationSeconds ? ` of ${work.durationSeconds} sec` : work.reps ? ` of ${work.reps}` : ''}`}</small></span>
          </button>
        </li>; })}</ol>
      <button type="button" className="pq-action" disabled={Boolean(record.pausedAt) || saving || exercises.length >= 50} onClick={() => { setListOpen(false); setError(''); setEditor({ kind: 'add' }); }}><Icon name="plus" size={20}/>Add exercise</button>
    </Sheet>}
    {guide && exercise && <ExerciseGuide exerciseId={exercise.exerciseId} name={exercise.name} equipment={exercise.equipment} onClose={() => setGuide(false)}/>}
    {hurting && exercise && <PainSheet exercise={exercise.name} reports={sore.reports} busy={saving} paused={Boolean(record.pausedAt)} error={error} finished={exerciseProgress(exercise, sets) === 'completed'} onReport={sore.report} onUndo={sore.undo} onSwap={swapSore}
      onSkip={() => void skip(exercise).then(ok => { if (ok) setHurting(false); })} onClose={() => { setHurting(false); setError(''); }}/>}
    {sessionMenu && <Sheet title="Workout menu" subtitle={record.routineName || title} onClose={() => setSessionMenu(false)}>
      {!warmingUp && exercise && <>
        <button type="button" className="pq-action" aria-label={`Options for ${titleCase(exercise.name)}`} disabled={saving} onClick={() => { setSessionMenu(false); setMenu(true); }}><Icon name="sliders" size={20}/><span>Options for {titleCase(exercise.name)}<small>Rest, unit, order, replace, skip, rename</small></span></button>
        <button type="button" className="pq-action" disabled={saving} onClick={() => { setSessionMenu(false); setListOpen(true); }}><Icon name="tracking" size={20}/>All exercises</button>
        <button type="button" className="pq-action" disabled={Boolean(record.pausedAt) || saving || exercises.length >= 50} onClick={() => { setSessionMenu(false); setEditor({ kind: 'add' }); }}><Icon name="plus" size={20}/>Add exercise</button></>}
      <button type="button" className="pq-action" disabled={saving} onClick={() => { setSessionMenu(false); setEditor({ kind: 'routine' }); }}><Icon name="edit" size={20}/>Rename workout</button>
      {unlogged > 0 && <button type="button" className="pq-action" disabled={saving} onClick={() => { setSessionMenu(false); void end(); }}><Icon name="flag" size={20}/>End workout early</button>}
      <button type="button" className="pq-action is-danger" disabled={saving} onClick={() => { setSessionMenu(false); setCancelling(true); }}><Icon name="trash" size={20}/><span>Discard workout<small>Deletes this workout and its sets</small></span></button>
    </Sheet>}
    {menu && exercise && <Sheet title={titleCase(exercise.name)} busy={saving} onClose={closeOptions} description={optionsLogged ? 'Sets are already saved here, so this exercise cannot be replaced or removed.' : undefined}>
      {error && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
      {(() => { const off = saving || Boolean(record.pausedAt), name = titleCase(exercise.name); return <>
        {record.pausedAt && <p className="wo-alert">Resume the workout to change this exercise.</p>}
        {lastSets && <p className="wo-tip">Last time {lastSets}</p>}
        {!bodyweight && <div className="wo-stepper"><span>Weight unit</span><div className="k-seg" role="group" aria-label={`Weight unit for ${name}`}>{(['lbs', 'kg'] as const).map(value => <button type="button" key={value} aria-pressed={unit === value} disabled={off} onClick={() => setUnit(value)}>{value}</button>)}</div></div>}
        {usesEstimatedBar && <label className="wo-stepper"><span>Bar estimate (kg)</span><input type="number" min="0" max="100" step="0.1" inputMode="decimal" value={barInput} disabled={off} onChange={event => setBarWeights(current => ({ ...current, [exercise.exerciseId]: event.target.value }))}/></label>}
        {([['Between sets', 'restBetweenSets', exercise.restBetweenSets ?? DEFAULT_REST_SECONDS], ['Before next exercise', 'restAfterExercise', exercise.restAfterExercise ?? DEFAULT_REST_SECONDS]] as const).map(([label, key, seconds]) => <div className="wo-stepper" key={key}><span>Rest {label.toLowerCase()}</span>
          <button type="button" aria-label={`Decrease ${label.toLowerCase()} rest for ${name}`} disabled={off || seconds <= 0} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === exercise.exerciseId ? { ...item, [key]: Math.max(0, seconds - 15) } : item))}><Icon name="minus" size={18}/></button><b aria-live="polite">{clock(seconds)}</b>
          <button type="button" aria-label={`Increase ${label.toLowerCase()} rest for ${name}`} disabled={off || seconds >= 600} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === exercise.exerciseId ? { ...item, [key]: Math.min(600, seconds + 15) } : item))}><Icon name="plus" size={18}/></button></div>)}
        {exercises.length > 1 && <div className="wo-stepper"><span>Order in workout</span>
          <button type="button" aria-label="Move up" disabled={off || selected === 0} onClick={() => moveExercise(selected, -1)}><Icon name="arrow-up" size={18}/></button><b aria-live="polite">{selected + 1} of {exercises.length}</b>
          <button type="button" aria-label="Move down" disabled={off || selected === exercises.length - 1} onClick={() => moveExercise(selected, 1)}><Icon name="arrow-down" size={18}/></button></div>}
        {!optionsLogged && <button type="button" className="pq-action" disabled={off} onClick={() => { closeOptions(); setEditor({ kind: 'replace', id: exercise.exerciseId }); }}><Icon name="retake" size={20}/>Replace exercise</button>}
        <button type="button" className="pq-action" disabled={off || exerciseProgress(exercise, sets) === 'completed'} onClick={() => void skip(exercise).then(ok => { if (ok) setMenu(false); })}><SkipForward size={20} aria-hidden="true"/><span>Skip exercise<small>Marks its unfinished sets as skipped</small></span></button>
        <button type="button" className="pq-action" disabled={off} onClick={() => { closeOptions(); setEditor({ kind: 'rename', id: exercise.exerciseId }); }}><Icon name="edit" size={20}/>Rename exercise</button>
        {!optionsLogged && <button type="button" className="pq-action is-danger" disabled={off || exercises.length <= 1} onClick={() => { closeOptions(); setRemoving(exercise.exerciseId); }}><Icon name="trash" size={20}/>Remove exercise</button>}
      </>; })()}
    </Sheet>}
    {setTypeFor && <SetTypeSheet index={setTypeFor.index} value={setTypeFor.value} onClose={() => setSetTypeFor(null)} onChoose={type => changeDraft({ ...draftRef.current, setTypes: { ...draftRef.current.setTypes, [setTypeFor.setId]: type } })}/>}
    {keypad && <WorkoutKeypad key={`${keypad.setId}:${keypad.field}`} field={keypad.field === 'rpe' ? 'effort' : keypad.field} value={keypad.values[keypad.field] ?? ''} unit={unit} onClose={() => setKeypad(null)} onApply={(value, nextUnit) => {
      if (keypad.field === 'weight') setUnit(nextUnit); else nextUnit = unit;
      const values = draftRef.current.values[keypad.setId] ?? keypad.values;
      changeDraft({ ...draftRef.current, units: { ...draftRef.current.units, [exercise.exerciseId]: nextUnit }, values: { ...draftRef.current.values, [keypad.setId]: { ...values, [keypad.field]: value } } });
    }}/>}
    {(editor?.kind === 'replace' || editor?.kind === 'add') && <ExercisePicker busy={saving} error={error} excluded={exercises} replacing={exercises.find(row => row.exerciseId === editor.id)} onClose={() => { setEditor(null); setError(''); }} onPick={item => {
      const added = { exerciseId: item._id, name: item.name, equipment: item.equipment };
      const [fresh] = routineSnapshot([{ ...added, prescription: item.prescription || '3 x 10' }]);
      void (editor.kind === 'add' && editor.id ? addAfter(editor.id, fresh) : changeRoutine(editor.kind === 'add' ? [...exercises, fresh] : exercises.map(row => row.exerciseId === editor.id ? { ...row, ...added, prescription: item.prescription || '1 x 10' } : row))).then(ok => { if (ok) setEditor(null); });
    }}/>}
    {(editor?.kind === 'routine' || editor?.kind === 'rename') && <WorkoutEditor title={editor.kind === 'routine' ? 'Rename workout' : 'Rename exercise'} label={editor.kind === 'routine' ? 'Workout session name' : 'Name'} hint={editor.kind === 'routine' ? 'Shown on this session, its report and your history.' : 'Changes how this exercise is named in this workout.'} initialName={editor.kind === 'routine' ? record.routineName || title : exercises.find(row => row.exerciseId === editor.id)?.name || ''} busy={saving} error={error} onClose={() => setEditor(null)} onSave={name => { void changeRoutine(editor.kind === 'routine' ? exercises : exercises.map(row => row.exerciseId === editor.id ? { ...row, name } : row), editor.kind === 'routine' ? name : undefined).then(ok => { if (ok) setEditor(null); }); }}/>}
    {cancelling && <DeleteConfirmation title="Discard workout?" description="This deletes this workout and all its sets. It will not count toward your progress. To keep your logged sets, go back and choose End workout." confirmLabel="Discard workout" busy={saving} error={error} onCancel={() => setCancelling(false)} onConfirm={() => void attempt(async () => { await api.cancelWorkout(workout._id, recordRef.current.revision ?? 0); try { localStorage.removeItem(workoutDraftKey(workout._id)); } catch {} onCancel?.(); })}/>}
    {removing && <DeleteConfirmation title="Remove this exercise?" description={`${titleCase(exercises.find(row => row.exerciseId === removing)?.name ?? 'This exercise')} will be removed from this workout.`} confirmLabel="Remove exercise" busy={saving} error={error} onCancel={() => { setRemoving(null); setError(''); }} onConfirm={() => { void changeRoutine(exercises.filter(row => row.exerciseId !== removing)).then(ok => { if (ok) setRemoving(null); }); }}/>}
    {ending && <Sheet title={unlogged > 0 ? 'End workout early?' : 'Finish workout?'} busy={saving} onClose={keepTraining} footer={<><button type="button" className="pq-button is-primary" disabled={saving} onClick={() => void finish()}>{saving ? 'Saving…' : 'Save and end workout'}</button><button type="button" className="pq-button" disabled={saving} onClick={keepTraining}>Keep training</button>{unlogged > 0 && <button type="button" className="pq-button is-quiet-danger" disabled={saving} onClick={() => { keepTraining(); setCancelling(true); }}>Discard workout</button>}</>}>
      <dl className="wo-summary"><div><dt>Sets logged</dt><dd>{completed}<small> of {total}</small></dd></div>{skipped > 0 && <div><dt>Skipped</dt><dd>{skipped}</dd></div>}{unlogged > 0 && <div><dt>Not done</dt><dd>{unlogged}</dd></div>}</dl>
      {unlogged > 0 && <p>{unlogged} {unlogged === 1 ? 'set is' : 'sets are'} not completed and will be saved as skipped.</p>}
      {typedNotLogged > 0 && <p className="wo-alert"><Icon name="alert" size={18}/>You typed values for {typedNotLogged} {typedNotLogged === 1 ? 'set' : 'sets'} without logging {typedNotLogged === 1 ? 'it' : 'them'}. They will not be saved.</p>}
      {error && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
    </Sheet>}
  </div>;
}
