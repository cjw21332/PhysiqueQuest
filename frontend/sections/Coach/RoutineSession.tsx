'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiRequestError, getApiBaseUrl, type WorkoutSessionRecord, type WorkoutSetResult } from '../../lib/api';
import { getCurrentUser } from '../../lib/auth';
import LiveSession, { postToHost } from './LiveSession';
import './workout.css';
import { Icon } from '../Home/icons';
import { DEFAULT_REST_SECONDS, exerciseProgress, prescribedWork, plannedLoadKg, plannedLoadUnit, plannedOnBar, routineSnapshot } from './workoutRoutine';
import WorkoutFeedback, { answerKey, cachedAnswers } from './WorkoutFeedback';
import { titleCase } from '../../lib/titleCase';
import WorkoutKeypad, { effortLabel, readEffortScale, type EffortScale } from './WorkoutKeypad';
import WorkoutEditor from './WorkoutEditor';
import SetTypeSheet, { SET_TYPES, setTypeBadge } from './SetTypeSheet';
import ExercisePicker from './ExercisePicker';
import ExerciseGuide from './ExerciseGuide';
import Sheet from '../../components/Sheet';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { estimatedOneRepMax, exerciseAnalytics, progressedWorkingSet, suggestedWorkingSet, groupSets } from '../../lib/trainingProgress';
import { TRACKER_VERSION, easeLoad, ENERGY_KEYS, extraRest, fatigueOf, readResults, totalReps, type Energy, type TrackedResult } from '../../lib/trackedSet';
import TrackedSetPanel from './TrackedSetPanel';
import PainSheet, { fineLabel, soreText } from './PainSheet';
import { soreReportFor } from '../../lib/soreAreas';
import { useSoreReports } from '../../hooks/useSoreReports';
import { rampWeight, warmupRoutine, warmupSetPlan } from '../../lib/warmup';

type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
type SetValues = { reps: string; weight: string; rpe?: string };
type Draft = { selected: number; values: Record<string, SetValues>; checkpoint?: string; unit?: 'kg' | 'lbs'; units?: Record<string, 'kg' | 'lbs'>; setTypes?: Record<string, SetType>; warmedUp?: boolean; warmups?: Record<string, boolean>; restUntil?: number; /** Reps come from the camera in this workout. */ camera?: boolean; energy?: Energy; results?: Record<string, TrackedResult> };
export function workoutDraftKey(id: string) { return `physiquequest-workout-draft:${getApiBaseUrl()}:${getCurrentUser()?.id ?? 'signed-out'}:${id}`; }
export function readWorkoutDraft(id: string): Draft {
  try {
    const value = JSON.parse(localStorage.getItem(workoutDraftKey(id)) ?? 'null');
    if (value && Number.isInteger(value.selected) && value.selected >= 0 && value.values && typeof value.values === 'object' && !Array.isArray(value.values)) {
      const values: Draft['values'] = {};
      for (const [key, row] of Object.entries(value.values).slice(0, 500)) {
        const item = row as { reps?: unknown; weight?: unknown };
        if (item && typeof item.reps === 'string' && item.reps.length <= 8 && typeof item.weight === 'string' && item.weight.length <= 8) values[key] = { reps: item.reps, weight: item.weight };
      }
      const units = Object.fromEntries(Object.entries(value.units ?? {}).filter(([, unit]) => unit === 'kg' || unit === 'lbs')) as Draft['units'];
      const setTypes = Object.fromEntries(Object.entries(value.setTypes ?? {}).filter(([, type]) => ['normal','warmup','drop','failure'].includes(String(type)))) as Draft['setTypes'];
      // Ticked warm-up moves ("move:2") and warm-up sets ("<exerciseId>:w0"); booleans only.
      const warmups = Object.fromEntries(Object.entries(value.warmups ?? {}).slice(0, 200).filter(([key, done]) => key.length <= 140 && done === true)) as Draft['warmups'];
      return { ...(value.camera === true && { camera: true, results: readResults(value.results), energy: ENERGY_KEYS.find(key => key === value.energy) }), selected: value.selected, values, units, setTypes, warmups, warmedUp: value.warmedUp === true, ...(Number.isFinite(value.restUntil) && value.restUntil > Date.now() && value.restUntil < Date.now() + 3_600_000 && { restUntil: value.restUntil }), unit: value.unit === 'kg' ? 'kg' : 'lbs', checkpoint: typeof value.checkpoint === 'string' && Number.isFinite(Date.parse(value.checkpoint)) ? value.checkpoint : undefined };
    }
  } catch { /* A damaged or unavailable device draft never replaces server records. */ }
  return { selected: 0, values: {} };
}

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
  const currentRef = useRef<HTMLElement>(null);
  const [guide, setGuide] = useState(false);
  const [sessionMenu, setSessionMenu] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const sore = useSoreReports();
  const [hurting, setHurting] = useState(false);
  const [restUntil, setRestUntilState] = useState(() => draft.restUntil ?? 0);
  const [restNow, setRestNow] = useState(Date.now());
  // Saved with the draft so a reload or app kill keeps the rest countdown.
  const setRestUntil = (until: number) => { setRestUntilState(until); persist({ ...draftRef.current, restUntil: until || undefined }); };
  useEffect(() => { if (!restUntil) return; const timer = window.setInterval(() => { const now = Date.now(); setRestNow(now); if (now >= restUntil) { setRestUntil(0); restEndCue(); } }, 1000); return () => window.clearInterval(timer); }, [restUntil]);
  // Exercise just finished: its quick review keeps the rest bar open after the timer ends.
  const [reviewing, setReviewing] = useState<string | null>(null);
  const endRest = () => { setRestUntil(0); setReviewing(null); };
  const [cancelling, setCancelling] = useState(false);
  const [editor, setEditor] = useState<{ kind: 'routine' | 'rename' | 'replace' | 'add'; id?: string } | null>(null);
  const [keypad, setKeypad] = useState<{ setId: string; field: 'weight' | 'reps' | 'rpe'; values: SetValues } | null>(null);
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
  const usesEstimatedBar = /smith|ez.?bar|barbell/i.test(barDescription) && !/t.?bar/i.test(barDescription);
  const suggestion = exercise && !historyLoading && !historyError && !prescribedWork(exercise.prescription).durationSeconds
    ? suggestedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar) : null;
  const oneRepMaxKg = exercise && !historyLoading && !historyError ? estimatedOneRepMax(history, exercise.exerciseId, record.startedAt) : null;
  const hasExerciseDraft = exercise && Object.keys(draft.values).some(key => key.startsWith(`${exercise.exerciseId}:`));
  const plannedUnit = plannedLoadUnit(exercise?.prescription);
  const unit = (exercise && draft.units?.[exercise.exerciseId]) || record.sets?.find(set => set.exerciseId === exercise?.exerciseId && set.loadUnit)?.loadUnit || (hasExerciseDraft ? draft.unit : suggestion?.preferredUnit ?? plannedUnit) || draft.unit || 'lbs';
  const defaultBarKg = /smith/i.test(barDescription) ? 20 : /ez.?bar/i.test(barDescription) ? 10 : 20;
  const barInput = exercise ? (barWeights[exercise.exerciseId] ?? String(record.sets?.find(set => set.exerciseId === exercise.exerciseId && set.barWeightKg !== undefined)?.barWeightKg ?? defaultBarKg)) : String(defaultBarKg);
  const estimatedBarKg = Number(barInput);
  const displayedLoad = (set: WorkoutSetResult) => set.barWeightKg !== undefined && set.loadKg !== undefined ? Math.max(0, set.loadKg - set.barWeightKg) * (unit === 'lbs' ? 2.2046226218 : 1) : set.loadUnit === unit && set.loadValue !== undefined ? set.loadValue : (set.loadKg ?? 0) * (unit === 'lbs' ? 2.2046226218 : 1);
  const defaultSetValues = (saved: WorkoutSetResult | undefined, input: SetValues | undefined, setType: SetType, index: number): SetValues => {
    const prescribed = prescribedWork(exercise?.prescription);
    const workingIndex = Array.from({ length: index }, (_, i) => {
      const id = `${exercise.exerciseId}:${i}`;
      return draft.setTypes?.[id] ?? record.sets?.find(set => set.setId === id)?.setType ?? 'normal';
    }).filter(type => type === 'normal').length;
    const suggest = !saved && setType === 'normal' && suggestion
      ? draft.camera ? progressedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, { reps: prescribed.reps, sets: exercise.sets }, unit, workingIndex)
        : suggestedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, workingIndex) : null;
    // Without history, fall back to the program's planned load (bar excluded where the field logs plates only).
    const planned = !suggest && setType === 'normal' ? plannedLoadKg(exercise?.prescription) : undefined;
    // "Bar + 25 kg" is already the added plates; only a plain total has the bar taken off.
    const plainKg = suggest?.weightKg ?? (planned === undefined ? undefined : Math.max(0, planned - (usesEstimatedBar && !plannedOnBar(exercise?.prescription) ? estimatedBarKg || 0 : 0)));
    const suggestedKg = plainKg === undefined || !draft.camera ? plainKg : easeLoad(plainKg, draft.energy, fatigueOf(draft.results?.[`${exercise.exerciseId}:${index - 1}`]));
    const suggestedWeight = suggestedKg === undefined ? '' : String(Number((suggestedKg * (unit === 'lbs' ? 2.2046226218 : 1)).toFixed(unit === 'lbs' ? 0 : 1)));
    return {
      reps: input?.reps ?? String(saved?.status === 'completed' ? saved.reps : suggest?.reps ?? (prescribed.reps || '')),
      weight: input?.weight ?? (saved?.loadKg === undefined ? suggestedWeight : String(Number(displayedLoad(saved).toFixed(2)))),
      rpe: input?.rpe ?? (saved?.rpe !== undefined ? String(saved.rpe) : ''),
    };
  };
  useEffect(() => { setKeypad(null); setSetTypeFor(null); setMenu(null); setGuide(false); }, [exercise?.exerciseId]);
  // A safety countdown or alarm must never sit under an open sheet.
  useEffect(() => {
    const clear = (event: Event) => {
      if (!['countdown-started', 'alarm-started', 'alarm'].includes((event as CustomEvent<{ type?: string }>).detail?.type ?? '')) return;
      setKeypad(null); setSetTypeFor(null); setMenu(null); setGuide(false); setSessionMenu(false); setEditor(null); setCancelling(false); setRemoving(null); setEnding(false);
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
  const updateRecord = (next: WorkoutSessionRecord) => { recordRef.current = next; setRecord(next); onSaved(next); };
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
    if (next >= 0) changeDraft({ ...draftRef.current, selected: next });
  };
  const save = (index: number) => attempt(async () => {
    const setId = `${exercise.exerciseId}:${index}`;
    const prescribed = prescribedWork(exercise.prescription);
    const existing = sets.find(set => set.setId === setId);
    const input = draftRef.current.values[setId];
    const values = defaultSetValues(existing, input, draftRef.current.setTypes?.[setId] ?? existing?.setType ?? 'normal', index);
    const reps = prescribed.durationSeconds ? 0 : Number(values.reps);
    const seconds = prescribed.durationSeconds && (draftRef.current.results?.[setId]?.holdSeconds || prescribed.durationSeconds);
    const weight = values.weight;
    const addedKg = weight === '' ? undefined : Number(weight) / (unit === 'lbs' ? 2.2046226218 : 1);
    if (usesEstimatedBar && (!barInput.trim() || !Number.isFinite(estimatedBarKg) || estimatedBarKg < 0 || estimatedBarKg > 100)) throw new Error('Enter a bar weight between 0 and 100 kg.');
    const loadKg = addedKg === undefined ? undefined : addedKg + (usesEstimatedBar ? estimatedBarKg : 0);
    if ((!prescribed.durationSeconds && (input?.reps === '' || !Number.isInteger(reps) || reps < 1 || reps > 1000)) || (loadKg !== undefined && (!Number.isFinite(loadKg) || loadKg < 0 || loadKg > 1000))) throw new Error('Enter 1 to 1000 whole reps and a valid weight, or leave weight blank.');
    const setType = draftRef.current.setTypes?.[setId] ?? existing?.setType ?? 'normal';
    // The camera's count and form stay beside the reps the user confirms or corrects, also when the set is edited later.
    const seen = draftRef.current.results?.[setId];
    const camera = seen && !prescribed.durationSeconds && totalReps(seen) > 0 ? { detectedReps: totalReps(seen), algorithmVersion: TRACKER_VERSION, ...(seen.form ? { form: seen.form } : {}) }
      : existing?.detectedReps !== undefined ? { detectedReps: existing.detectedReps, algorithmVersion: existing.algorithmVersion, form: existing.form } : {};
    await writeSet({ setId, exerciseId: exercise.exerciseId, setIndex: index, reps, setType, ...camera, ...(setType !== 'warmup' && values.rpe ? { rpe: Number(values.rpe) } : {}), ...(seconds ? { durationSeconds: seconds } : {}), ...(loadKg !== undefined ? { loadKg, loadValue: loadKg * (unit === 'lbs' ? 2.2046226218 : 1), loadUnit: unit, ...(usesEstimatedBar ? { barWeightKg: estimatedBarKg } : {}) } : {}), status: 'completed', source: 'manual' });
    if (existing?.status !== 'completed') { const done = exerciseProgress(exercise, recordRef.current.sets ?? []) === 'completed'; const rest = (done ? exercise.restAfterExercise ?? DEFAULT_REST_SECONDS : exercise.restBetweenSets ?? DEFAULT_REST_SECONDS) + extraRest(draftRef.current.results?.[setId]); const now = Date.now(); setRestNow(now); setRestUntil(rest > 0 ? now + rest * 1000 : 0); if (done) setReviewing(exercise.name); }
    const remainingValues = { ...draftRef.current.values }; delete remainingValues[setId];
    const setTypes = { ...draftRef.current.setTypes }; delete setTypes[setId];
    changeDraft({ ...draftRef.current, values: remainingValues, setTypes });
    setNotice(`Set ${index + 1} saved to ${workout._id.startsWith('local-') ? 'this device' : 'your account'}.`);
    if (exerciseProgress(exercise, recordRef.current.sets ?? []) === 'completed' && existing?.status !== 'completed') advance();
  });
  const skip = (row: typeof exercises[number]) => attempt(async () => {
    for (let index = 0; index < row.sets; index++) {
      const setId = `${row.exerciseId}:${index}`;
      if (recordRef.current.sets?.some(set => set.setId === setId)) continue;
      await writeSet({ setId, exerciseId: row.exerciseId, setIndex: index, reps: 0, status: 'skipped', source: 'manual' });
    }
    setNotice('Unfinished sets skipped. You can revisit them before ending.');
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
  // The alarm screen and camera sessions end here; the manual log always reviews its sets first.
  const end = async () => {
    if (completed < total) { setEnding(true); return; }
    await finish();
  };
  const keepTraining = () => { completionRequest.current = null; setEnding(false); setError(''); };
  const timeEndpoint = record.pausedAt ? Date.parse(record.pausedAt) : Date.now();
  const initialSeconds = Math.max(0, Math.floor((timeEndpoint - Date.parse(record.startedAt)) / 1000) - (record.pausedSeconds ?? 0));
  const restLeft = Math.max(0, Math.ceil((restUntil - restNow) / 1000));
  const skipped = sets.filter(set => set.status === 'skipped').length;
  const unlogged = total - completed - skipped;
  // Values typed for a set that was never ticked: they are not counted, so the finish summary says so.
  const typedNotLogged = exercises.reduce((sum, row) => sum + Array.from({ length: row.sets }, (_, index) => `${row.exerciseId}:${index}`).filter(id => draft.values[id] && !sets.some(set => set.setId === id && set.status === 'completed')).length, 0);
  const lastTime = exercise && !historyLoading && !historyError ? exerciseAnalytics(history, exercise.exerciseId).filter(row => Date.parse(row.date) < Date.parse(record.startedAt)).at(-1) : undefined;
  const optionsRow = exercises.find(row => row.exerciseId === menu);
  const optionsIndex = exercises.findIndex(row => row.exerciseId === menu);
  const optionsLogged = sets.some(set => set.exerciseId === menu);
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
  const closeOptions = () => { setMenu(null); setError(''); };
  const select = (index: number) => { changeDraft({ ...draftRef.current, selected: index }); window.requestAnimationFrame(() => currentRef.current?.scrollIntoView({ block: 'start' })); };
  const kgToUnit = (kg: number) => Number((kg * (unit === 'lbs' ? 2.2046226218 : 1)).toFixed(1));
  const nextOpenSet = exercise ? Array.from({ length: exercise.sets }, (_, index) => index).find(index => !sets.some(set => set.setId === `${exercise.exerciseId}:${index}`)) : undefined;

  const finishWarmup = () => { changeDraft({ ...draftRef.current, warmedUp: true }); window.requestAnimationFrame(() => currentRef.current?.closest('.manual-session')?.scrollTo(0, 0)); };
  const warmupStep = (paused: boolean) => <section className="wo-warmup" aria-labelledby="wo-warmup-title">
    <h2 id="wo-warmup-title">Warm up first</h2>
    <p>About {Math.max(5, Math.round(warmupMoves.length * 0.9 + 2))} minutes. These moves loosen the joints and muscles this session trains. Tick each one as you finish it.</p>
    <ol>{warmupMoves.map((move, index) => { const key = `move:${index}`, done = Boolean(draft.warmups?.[key]); return <li key={move.name}><button type="button" className={done ? 'is-done' : ''} aria-pressed={done} disabled={paused} onClick={() => toggleWarmup(key)}>
      <span className="wo-check" aria-hidden="true">{done && <Icon name="check" size={16}/>}</span>
      <span><strong>{move.name}</strong> <em>{move.dose}</em><small>{move.cue}</small></span>
    </button></li>; })}</ol>
    <button type="button" className="pq-button is-primary" disabled={paused} onClick={finishWarmup}>{warmupMoves.every((_, index) => draft.warmups?.[`move:${index}`]) ? 'Start workout' : 'Done, start workout'}</button>
    <button type="button" className="pq-button" disabled={paused} onClick={finishWarmup}>Skip warm-up</button>
  </section>;

  const trackPanel = (paused: boolean) => {
    if (!draft.camera) return null;
    const index = nextOpenSet, setId = `${exercise.exerciseId}:${index}`, prescribed = prescribedWork(exercise.prescription);
    const setType = draft.setTypes?.[setId] ?? 'normal';
    const values = index === undefined ? { reps: '', weight: '' } : defaultSetValues(undefined, draft.values[setId], setType, index);
    const bodyweight = /body\s*weight|bodyweight|none/i.test(exercise.equipment);
    return <TrackedSetPanel key={exercise.exerciseId} exercise={exercise} workoutId={workout._id} setNumber={index === undefined ? undefined : index + 1}
      load={bodyweight ? 'Bodyweight' : values.weight === '' ? '' : `${values.weight} ${unit}${usesEstimatedBar ? ' + bar' : ''}`} needsLoad={!bodyweight && values.weight === ''}
      target={{ reps: prescribed.reps, seconds: prescribed.durationSeconds }} result={draft.results?.[setId]} energy={draft.energy} disabled={paused || saving || historyLoading}
      onEnergy={energy => changeDraft({ ...draftRef.current, energy })} onEditLoad={() => setKeypad({ setId, field: 'weight', values })}
      onResult={result => changeDraft({ ...draftRef.current, results: { ...draftRef.current.results, [setId]: result }, ...(totalReps(result) > 0 ? { units: { ...draftRef.current.units, [exercise.exerciseId]: unit }, values: { ...draftRef.current.values, [setId]: { ...(draftRef.current.values[setId] ?? values), reps: String(totalReps(result)) } } } : {}) })}
      onSave={() => { if (index !== undefined) void save(index); }}/>;
  };

  const setRow = (index: number, paused: boolean) => {
    const setId = `${exercise.exerciseId}:${index}`, saved = sets.find(set => set.setId === setId), input = draft.values[setId], prescribed = prescribedWork(exercise.prescription);
    const setType = draft.setTypes?.[setId] ?? saved?.setType ?? 'normal';
    const values = defaultSetValues(saved, input, setType, index);
    const bodyweight = /body\s*weight|bodyweight|none/i.test(exercise.equipment);
    const change = (key: 'reps' | 'weight', value: string) => changeDraft({ ...draftRef.current, values: { ...draftRef.current.values, [setId]: { ...values, [key]: value } } });
    const done = saved?.status === 'completed';
    const edited = Boolean(input);
    const suggested = (value: string) => !saved && !edited && value !== '';
    const loadKg = values.weight === '' ? NaN : Number(values.weight) / (unit === 'lbs' ? 2.2046226218 : 1) + (usesEstimatedBar ? estimatedBarKg || 0 : 0);
    const intensity = setType !== 'warmup' && oneRepMaxKg && loadKg > 0 ? Math.round(loadKg / oneRepMaxKg * 100) : null;
    const note = done ? edited ? 'Edited. Tap Done again to update this set.' : '' : saved ? 'Skipped. Log it any time before you finish.'
      : index !== nextOpenSet ? '' : [suggested(values.reps || values.weight) && 'Suggested', intensity !== null && intensity <= 150 && `${intensity}% of estimated 1-rep max`].filter(Boolean).join(' · ');
    const noteId = `wo-note-${setId}`;
    return <form key={setId} className={`wo-set is-${setType}${done ? ' is-done' : saved ? ' is-skipped' : ''}`} onSubmit={event => { event.preventDefault(); void save(index); }}>
      <button type="button" className="wo-set-type" data-set-type={setType} aria-haspopup="dialog" aria-label={`Set type for set ${index + 1}: ${SET_TYPES[setType].label}`} disabled={paused || saving} onClick={() => setSetTypeFor({ setId, index, value: setType })}>{setTypeBadge(setType, index)}</button>
      {bodyweight ? <p className="wo-static">Body</p> : <input className={suggested(values.weight) ? 'is-suggested' : ''} type="text" inputMode="none" onClick={() => setKeypad({ setId, field: 'weight', values })} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); setKeypad({ setId, field: 'weight', values }); } }} value={values.weight} placeholder={unit} disabled={paused || saving} aria-label={`Weight (${unit}), set ${index + 1}`} aria-describedby={note ? noteId : undefined} onChange={event => { if (/^\d*(\.\d*)?$/.test(event.target.value) && event.target.value.length <= 8) change('weight', event.target.value); }}/>}
      {prescribed.durationSeconds ? <p className="wo-static">{prescribed.durationSeconds} sec</p> : <input className={suggested(values.reps) ? 'is-suggested' : ''} type="text" inputMode="none" onClick={() => setKeypad({ setId, field: 'reps', values })} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); setKeypad({ setId, field: 'reps', values }); } }} required value={values.reps} placeholder="0" disabled={paused || saving} aria-label={`Reps, set ${index + 1}`} aria-describedby={note ? noteId : undefined} onChange={event => { if (/^\d*$/.test(event.target.value) && event.target.value.length <= 4) change('reps', event.target.value); }}/>}
      {setType === 'warmup' ? <span aria-hidden="true"/> : <button type="button" className={`wo-effort${values.rpe ? ' is-set' : ''}`} disabled={paused || saving} aria-label={`${values.rpe ? effortLabel(Number(values.rpe), effortScale) : 'Add effort'}, set ${index + 1}`} onClick={() => setKeypad({ setId, field: 'rpe', values })}>{values.rpe ? effortLabel(Number(values.rpe), effortScale).replace(/^RPE\s*/i, '') : <Icon name="plus" size={16}/>}</button>}
      <button type="submit" className="wo-done" aria-label={`${done ? 'Update' : 'Save'} set ${index + 1}`} disabled={paused || saving || (historyLoading && !saved && !input)}><Icon name="check" size={22}/></button>
      {note && <small id={noteId} className="wo-set-note">{note}</small>}
    </form>;
  };

  const warmupSets = (paused: boolean) => {
    if (!ramps[exercise.exerciseId]) return null;
    const first = defaultSetValues(sets.find(set => set.setId === `${exercise.exerciseId}:0`), draft.values[`${exercise.exerciseId}:0`], 'normal', 0);
    // With a bar, the field holds added plates; ramp from the total and show totals.
    const barInUnit = usesEstimatedBar ? (estimatedBarKg || 0) * (unit === 'lbs' ? 2.2046226218 : 1) : 0;
    const working = Number(first.weight) > 0 ? Number(first.weight) + barInUnit : 0;
    return <div className="wo-ramp" role="group" aria-labelledby="wo-ramp-title">
      <h3 id="wo-ramp-title">Warm-up sets</h3>
      {(!working || usesEstimatedBar) && <p>{working ? 'Includes the bar' : 'Share of your working weight'}</p>}
      <div>{ramps[exercise.exerciseId].map((ramp, index) => { const key = `${exercise.exerciseId}:w${index}`, done = Boolean(draft.warmups?.[key]); const weight = rampWeight(working, ramp.percent, unit);
        return <button type="button" key={key} className={done ? 'is-done' : ''} aria-pressed={done} disabled={paused || saving} onClick={() => toggleWarmup(key)} aria-label={`Warm-up set ${index + 1}: ${ramp.reps} reps at ${weight === undefined ? `about ${ramp.percent}% of your working weight` : `${weight} ${unit}`}`}>
          <span className="wo-check" aria-hidden="true">{done && <Icon name="check" size={16}/>}</span><span><b>{weight === undefined ? `${ramp.percent}%` : `${weight} ${unit}`}</b><small>{ramp.reps} reps</small></span>
        </button>; })}</div>
    </div>;
  };

  const routine = (paused: boolean) => <>
    {exercise && <section ref={currentRef} aria-label="Current exercise" className="routine-current wo-current">
      <div className="wo-current-head"><div><h2>{titleCase(exercise.name)}</h2><p>Exercise {selected + 1} of {exercises.length} · {exercise.equipment || 'No equipment'}</p></div>
        <button type="button" className="wo-icon" disabled={saving} aria-label={`Options for ${titleCase(exercise.name)}`} aria-haspopup="dialog" onClick={() => { setError(''); setMenu(exercise.exerciseId); }}><Icon name="more" size={22}/></button></div>
      <div className="wo-links"><button type="button" className="wo-guide-open" aria-haspopup="dialog" onClick={() => setGuide(true)}><Icon name="play" size={14}/>Demo and form cues</button>
        <button type="button" className="wo-guide-open is-hurt" aria-haspopup="dialog" disabled={saving} onClick={() => { setError(''); setHurting(true); }}><Icon name="warning" size={16}/>This hurts</button></div>
      {soreReport && <div className="wo-sore" role="status"><p>{soreText(soreReport, exercise.name)}</p><div><button type="button" className="k-chip is-on" disabled={paused || saving} onClick={swapSore}>Swap exercise</button><button type="button" className="k-chip" disabled={saving} onClick={() => sore.fine(soreReport)}>{fineLabel(soreReport)}</button></div></div>}
      {lastTime && <p className="wo-last"><b>Last time</b> {new Date(lastTime.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: {groupSets(lastTime.sets.map(set => `${set.reps}${set.loadKg ? ` at ${kgToUnit(set.loadKg)} ${unit}` : ' reps'}`))}{usesEstimatedBar && lastTime.sets.some(set => set.barWeightKg !== undefined) ? ' (bar included)' : ''}</p>}
      {!soreReport && !prescribedWork(exercise.prescription).durationSeconds && !historyLoading && (historyError || suggestion) && <p className="wo-tip">{historyError ? 'History is unavailable. Enter your own values.' : suggestion!.unknownBar ? 'Check the bar weight and enter your added plates.' : (draft.camera && nextOpenSet !== undefined && progressedWorkingSet(history, exercise.exerciseId, exercise.equipment, record.startedAt, usesEstimatedBar, { reps: prescribedWork(exercise.prescription).reps, sets: exercise.sets }, unit)?.note) || suggestion!.note}</p>}
      {warmupSets(paused)}
      {trackPanel(paused)}
      <div className="wo-sets-head"><h3>Working sets</h3><div className="wo-unit" role="group" aria-label={`Weight unit for ${titleCase(exercise.name)}`}>{(['lbs', 'kg'] as const).map(value => <button type="button" key={value} aria-pressed={unit === value} disabled={paused || saving} onClick={() => setUnit(value)}>{value}</button>)}</div></div>
      {usesEstimatedBar && <label className="wo-bar">Bar estimate (kg) <input type="number" min="0" max="100" step="0.1" inputMode="decimal" value={barInput} disabled={paused || saving} onChange={event => setBarWeights(current => ({ ...current, [exercise.exerciseId]: event.target.value }))}/></label>}
      <div className="wo-cols" aria-hidden="true"><span>Set</span><span>{usesEstimatedBar ? `Plates ${unit}` : unit}</span><span>{prescribedWork(exercise.prescription).durationSeconds ? 'Time' : 'Reps'}</span><span>{effortScale.toUpperCase()}</span><span>Done</span></div>
      {Array.from({ length: exercise.sets }, (_, index) => setRow(index, paused))}
      <button type="button" className="wo-add" disabled={paused || saving || exercise.sets >= 10} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === exercise.exerciseId ? { ...item, sets: item.sets + 1 } : item))}>{exercise.sets >= 10 ? '10-set limit reached' : <><Icon name="plus" size={18}/>Add set</>}</button>
    </section>}
    {storageError && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>Device draft storage is unavailable. Unsaved inputs will be lost if you close the app.</p>}
    {error && !menu && !hurting && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
    {notice && !error && <p className="wo-alert" role="status"><Icon name="check" size={18}/>{notice}</p>}
    <nav aria-label="Workout routine" className="wo-queue"><h2>All exercises</h2><ol>{exercises.map((row, index) => {
      const status = exerciseProgress(row, sets), name = titleCase(row.name), work = prescribedWork(row.prescription);
      const doneSets = sets.filter(set => set.exerciseId === row.exerciseId && set.status === 'completed').length;
      return <li key={row.exerciseId} className={index === selected ? 'is-current' : ''}>
        <button type="button" className="wo-queue-open" aria-current={index === selected ? 'step' : undefined} disabled={saving} onClick={() => select(index)} aria-label={`${status === 'completed' || status === 'skipped' ? 'Revisit' : 'View'} ${name}`} aria-describedby={`wo-queue-${index}`}>
          <span className={`wo-check${status === 'completed' ? ' is-done' : ''}`} aria-hidden="true">{status === 'completed' ? <Icon name="check" size={16}/> : index + 1}</span>
          <span><strong>{name}</strong><small id={`wo-queue-${index}`}>{index === selected ? 'Now · ' : ''}{status === 'completed' ? `Done, ${row.sets} of ${row.sets} sets` : status === 'skipped' ? `Skipped, ${doneSets} of ${row.sets} sets logged` : doneSets ? `${doneSets} of ${row.sets} sets` : `${row.sets} sets · ${work.durationSeconds ? `${work.durationSeconds} sec` : work.reps ? `${work.reps} reps` : 'No target'}`}</small></span>
        </button>
        {index !== selected && <button type="button" className="wo-icon" disabled={saving} aria-label={`Options for ${name}`} aria-haspopup="dialog" onClick={() => { setError(''); setMenu(row.exerciseId); }}><Icon name="more" size={22}/></button>}
      </li>; })}</ol>
      <button type="button" className="wo-add" disabled={paused || saving || exercises.length >= 50} onClick={() => { setError(''); setEditor({ kind: 'add' }); }}><Icon name="plus" size={18}/>Add exercise</button>
    </nav>
    <button type="button" className={`pq-button${unlogged === 0 ? ' is-primary' : ''}`} disabled={saving} onClick={() => setEnding(true)}>Finish workout</button>
  </>;

  return <div className="routine-session">
    <LiveSession exercise={exercise ?? { exerciseId: record.exerciseIds[0], name: 'Workout session', equipment: '' }} workoutId={workout._id} thresholdSeconds={thresholdSeconds} contactName={contactName} contactPhone={contactPhone}
      routineTitle={record.routineName || title} onMenu={() => { setError(''); setSessionMenu(true); }}
      routineProgress={<div className="wo-progress"><strong className="routine-progress" role="status">{completed} of {total} sets completed</strong><span aria-hidden="true"><i style={{ width: `${total ? completed / total * 100 : 0}%` }}/></span></div>}
      initialSeconds={initialSeconds} initialPaused={Boolean(record.pausedAt)} onCheckpoint={checkpoint} controlsDisabled={saving}
      onPause={async paused => { const saved = await attempt(async () => { updateRecord(await api.pauseWorkout(workout._id, { paused, occurredAt: new Date().toISOString(), expectedRevision: recordRef.current.revision ?? 0 })); }); if (!saved) throw new Error('Pause state was not saved. Review the error and retry.'); }}
      onEnd={end} renderRoutine={mode === 'manual' || warmingUp ? warmingUp ? warmupStep : routine : undefined}/>
    {(restUntil > 0 || reviewing) && <section className="wo-rest" aria-labelledby="wo-rest-title">
      <div className="wo-rest-row"><div><h2 id="wo-rest-title">Rest time</h2><strong role="timer" aria-label="Rest time remaining">{Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')}</strong></div>
        <button type="button" onClick={() => setRestUntil(Math.max(restUntil, Date.now()) + 60000)}>+1 min</button><button type="button" className="is-end" onClick={endRest}>{reviewing && !restUntil ? 'Continue' : 'End rest'}</button></div>
      {reviewing && <><p>{titleCase(reviewing)} done. Stop if you feel chest pain, dizziness or sharp joint pain.</p><WorkoutFeedback key={reviewing} source="manual" exercise={reviewing} sessionRef={workout._id} saved={cachedAnswers(workout._id)[answerKey(reviewing)]}/></>}
    </section>}
    {guide && exercise && <ExerciseGuide exerciseId={exercise.exerciseId} name={exercise.name} equipment={exercise.equipment} onClose={() => setGuide(false)}/>}
    {hurting && exercise && <PainSheet exercise={exercise.name} reports={sore.reports} busy={saving} paused={Boolean(record.pausedAt)} error={error} finished={exerciseProgress(exercise, sets) === 'completed'} onReport={sore.report} onUndo={sore.undo} onSwap={swapSore}
      onSkip={() => void skip(exercise).then(ok => { if (ok) setHurting(false); })} onClose={() => { setHurting(false); setError(''); }}/>}
    {sessionMenu && <Sheet title="Workout menu" onClose={() => setSessionMenu(false)}>
      <button type="button" className="pq-action" disabled={saving} onClick={() => { setSessionMenu(false); setEditor({ kind: 'routine' }); }}><Icon name="edit" size={20}/>Rename workout</button>
      <button type="button" className="pq-action" disabled={saving || Boolean(record.pausedAt) || exercises.length >= 50} onClick={() => { setSessionMenu(false); setEditor({ kind: 'add' }); }}><Icon name="plus" size={20}/>Add exercise</button>
      <button type="button" className="pq-action" disabled={saving} onClick={() => { setSessionMenu(false); setEnding(true); }}><Icon name="flag" size={20}/><span>End workout</span></button>
      <button type="button" className="pq-action is-danger" disabled={saving} onClick={() => { setSessionMenu(false); setCancelling(true); }}><Icon name="trash" size={20}/><span>Discard workout<small>Deletes this workout and its sets</small></span></button>
    </Sheet>}
    {optionsRow && <Sheet title={titleCase(optionsRow.name)} busy={saving} onClose={closeOptions} description={optionsLogged ? 'Sets are already saved here, so this exercise cannot be replaced or removed.' : undefined}>
      {error && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
      {(() => { const off = saving || Boolean(record.pausedAt), name = titleCase(optionsRow.name); return <>
        {record.pausedAt && <p className="wo-alert">Resume the workout to change this exercise.</p>}
        <button type="button" className="pq-action" disabled={off} onClick={() => { closeOptions(); setEditor({ kind: 'replace', id: optionsRow.exerciseId }); }} hidden={optionsLogged}><Icon name="retake" size={20}/>Replace exercise</button>
        <button type="button" className="pq-action" disabled={off || exerciseProgress(optionsRow, sets) === 'completed'} onClick={() => void skip(optionsRow).then(ok => { if (ok) setMenu(null); })}><Icon name="arrow" size={20}/><span>Skip exercise<small>Marks its unfinished sets as skipped</small></span></button>
        <button type="button" className="pq-action" disabled={off || optionsIndex === 0} onClick={() => moveExercise(optionsIndex, -1)}><Icon name="arrow-up" size={20}/>Move up</button>
        <button type="button" className="pq-action" disabled={off || optionsIndex === exercises.length - 1} onClick={() => moveExercise(optionsIndex, 1)}><Icon name="arrow-down" size={20}/>Move down</button>
        <button type="button" className="pq-action" disabled={off} onClick={() => { closeOptions(); setEditor({ kind: 'rename', id: optionsRow.exerciseId }); }}><Icon name="edit" size={20}/>Rename exercise</button>
        {([['Between sets', 'restBetweenSets', optionsRow.restBetweenSets ?? DEFAULT_REST_SECONDS], ['Before next exercise', 'restAfterExercise', optionsRow.restAfterExercise ?? DEFAULT_REST_SECONDS]] as const).map(([label, key, seconds]) => <div className="wo-stepper" key={key}><span>Rest {label.toLowerCase()}</span>
          <button type="button" aria-label={`Decrease ${label.toLowerCase()} rest for ${name}`} disabled={off || seconds <= 0} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === optionsRow.exerciseId ? { ...item, [key]: Math.max(0, seconds - 15) } : item))}><Icon name="minus" size={18}/></button><b aria-live="polite">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</b>
          <button type="button" aria-label={`Increase ${label.toLowerCase()} rest for ${name}`} disabled={off || seconds >= 600} onClick={() => void changeRoutine(exercises.map(item => item.exerciseId === optionsRow.exerciseId ? { ...item, [key]: Math.min(600, seconds + 15) } : item))}><Icon name="plus" size={18}/></button></div>)}
        <button type="button" className="pq-action is-danger" hidden={optionsLogged} disabled={off || exercises.length <= 1} onClick={() => { closeOptions(); setRemoving(optionsRow.exerciseId); }}><Icon name="trash" size={20}/>Remove exercise</button>
      </>; })()}
    </Sheet>}
    {setTypeFor && <SetTypeSheet index={setTypeFor.index} value={setTypeFor.value} onClose={() => setSetTypeFor(null)} onChoose={type => changeDraft({ ...draftRef.current, setTypes: { ...draftRef.current.setTypes, [setTypeFor.setId]: type } })}/>}
    {keypad && <WorkoutKeypad key={`${keypad.setId}:${keypad.field}`} field={keypad.field === 'rpe' ? 'effort' : keypad.field} value={keypad.values[keypad.field] ?? ''} unit={unit} onClose={() => setKeypad(null)} onApply={(value, nextUnit) => {
      if (keypad.field === 'weight') setUnit(nextUnit);
      const values = draftRef.current.values[keypad.setId] ?? keypad.values;
      changeDraft({ ...draftRef.current, values: { ...draftRef.current.values, [keypad.setId]: { ...values, [keypad.field]: value } } });
    }}/>}
    {(editor?.kind === 'replace' || editor?.kind === 'add') && <ExercisePicker busy={saving} error={error} excluded={exercises} replacing={exercises.find(row => row.exerciseId === editor.id)} onClose={() => { setEditor(null); setError(''); }} onPick={item => {
      const added = { exerciseId: item._id, name: item.name, equipment: item.equipment };
      const [fresh] = routineSnapshot([{ ...added, prescription: item.prescription || '3 x 10' }]);
      void (editor.kind === 'add' && editor.id ? addAfter(editor.id, fresh) : changeRoutine(editor.kind === 'add' ? [...exercises, fresh] : exercises.map(row => row.exerciseId === editor.id ? { ...row, ...added, prescription: item.prescription || '1 x 10' } : row))).then(ok => { if (ok) setEditor(null); });
    }}/>}
    {(editor?.kind === 'routine' || editor?.kind === 'rename') && <WorkoutEditor title={editor.kind === 'routine' ? 'Rename workout' : 'Rename exercise'} label={editor.kind === 'routine' ? 'Workout session name' : 'Name'} hint={editor.kind === 'routine' ? 'Shown on this session, its report and your history.' : 'Changes how this exercise is named in this workout.'} initialName={editor.kind === 'routine' ? record.routineName || title : exercises.find(row => row.exerciseId === editor.id)?.name || ''} busy={saving} error={error} onClose={() => setEditor(null)} onSave={name => { void changeRoutine(editor.kind === 'routine' ? exercises : exercises.map(row => row.exerciseId === editor.id ? { ...row, name } : row), editor.kind === 'routine' ? name : undefined).then(ok => { if (ok) setEditor(null); }); }}/>}
    {cancelling && <DeleteConfirmation title="Discard workout?" description="This deletes this workout and all its sets. It will not count toward your progress. To keep your logged sets, go back and choose End workout." confirmLabel="Discard workout" busy={saving} error={error} onCancel={() => setCancelling(false)} onConfirm={() => void attempt(async () => { await api.cancelWorkout(workout._id, recordRef.current.revision ?? 0); try { localStorage.removeItem(workoutDraftKey(workout._id)); } catch {} onCancel?.(); })}/>}
    {removing && <DeleteConfirmation title="Remove this exercise?" description={`${titleCase(exercises.find(row => row.exerciseId === removing)?.name ?? 'This exercise')} will be removed from this workout.`} confirmLabel="Remove exercise" busy={saving} error={error} onCancel={() => { setRemoving(null); setError(''); }} onConfirm={() => { void changeRoutine(exercises.filter(row => row.exerciseId !== removing)).then(ok => { if (ok) setRemoving(null); }); }}/>}
    {ending && <Sheet title={unlogged > 0 ? 'End workout early?' : 'Finish workout?'} busy={saving} onClose={keepTraining} footer={<><button type="button" className="pq-button is-primary" disabled={saving} onClick={() => void finish()}>{saving ? 'Saving…' : 'Save and end workout'}</button><button type="button" className="pq-button" disabled={saving} onClick={keepTraining}>Keep training</button></>}>
      <dl className="wo-summary"><div><dt>Sets logged</dt><dd>{completed}<small> of {total}</small></dd></div>{skipped > 0 && <div><dt>Skipped</dt><dd>{skipped}</dd></div>}{unlogged > 0 && <div><dt>Not done</dt><dd>{unlogged}</dd></div>}</dl>
      {unlogged > 0 && <p>{unlogged} {unlogged === 1 ? 'set is' : 'sets are'} not completed and will be saved as skipped.</p>}
      {typedNotLogged > 0 && <p className="wo-alert"><Icon name="alert" size={18}/>You typed values for {typedNotLogged} {typedNotLogged === 1 ? 'set' : 'sets'} without tapping Done. They will not be counted.</p>}
      {error && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
    </Sheet>}
  </div>;
}
