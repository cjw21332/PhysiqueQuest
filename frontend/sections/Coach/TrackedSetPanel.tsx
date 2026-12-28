'use client';
import { useEffect, useRef, useState } from 'react';
import { api, type WorkoutExerciseSnapshot } from '../../lib/api';
import { canTrack, reconcileNativeTrackingConfig, resolveTrackingConfig, type TrackingConfig } from '../../../backend/src/pose-tracker/exercise-registry';
import { trackingRow } from '../../lib/exerciseLookup';
import { parseNativePoseSummary, POSE_ISSUES, type PoseIssueId } from '../../../shared/poseSessionSummary';
import { patternSpec, isPatternId } from '../../../shared/exerciseEngine';
import { titleCase } from '../../lib/titleCase';
import { fatigueOf, totalReps, type Energy, type TrackedResult } from '../../lib/trackedSet';
import { emergencyTextDetails, usePoseSafetyRelay } from '../../hooks/usePoseSafetyRelay';
import { Icon } from '../Home/icons';
import EquipmentCheck from './EquipmentCheck';
import FormReport from './FormReport';
import { postToHost } from './LiveSession';

// "-3": asked again since the phone itself texts the contact, with the location.
const CONSENT_KEY = 'physiquequest-camera-tracking-consent-3';
const ENERGY: { key: Energy; label: string }[] = [{ key: 'good', label: 'Good' }, { key: 'low', label: 'Low energy' }, { key: 'unwell', label: 'Unwell' }];
const REPS = (n: number) => `${n} ${n === 1 ? 'rep' : 'reps'}`;

export default function TrackedSetPanel({ exercise, workoutId, setNumber, warmup, load, needsLoad, target, result, energy, disabled, onEnergy, onEditLoad, onResult, onSave }: {
  exercise: WorkoutExerciseSnapshot; workoutId: string;
  /** 1-based next open set; undefined when every set is logged. */
  setNumber?: number;
  /** The warm-up set that comes before it, when one is still open. */ warmup?: { number: number; of: number };
  /** Shown to the user and on the camera screen, for example "40 kg". */
  load: string; needsLoad: boolean; target: { reps: number; seconds?: number };
  result?: TrackedResult; energy?: Energy; disabled: boolean;
  onEnergy: (energy: Energy) => void; onEditLoad: () => void; onResult: (result: TrackedResult) => void; onSave: () => void;
}) {
  /** Null while the exercise is looked up in the library on the phone. */
  const [config, setConfig] = useState<TrackingConfig | null>(null);
  const [equipmentIssue, setEquipmentIssue] = useState(false);
  const [consent, setConsent] = useState(() => { try { return localStorage.getItem(CONSENT_KEY) === '1'; } catch { return false; } });
  const [agreed] = useState(consent);
  const live = useRef(false);
  const newAlert = usePoseSafetyRelay(exercise.exerciseId, live, workoutId);
  const receive = useRef(onResult);
  receive.current = onResult;

  useEffect(() => {
    let active = true;
    setConfig(null); setEquipmentIssue(false);
    const row = { exerciseId: exercise.exerciseId, name: exercise.name, equipment: exercise.equipment };
    void trackingRow(row, !!target.seconds).catch(() => row).then(found => {
      if (!active) return;
      const local = resolveTrackingConfig(found);
      setConfig(local);
      // An administrator can switch an exercise off; offline, the bundled settings apply.
      void api.getPoseTrackerConfig(exercise.exerciseId).then(server => { if (active) setConfig(reconcileNativeTrackingConfig(server, local)); }).catch(() => {});
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.exerciseId]);

  useEffect(() => {
    const closed = (event: Event) => {
      if (!live.current) return;
      live.current = false;
      const summary = parseNativePoseSummary((event as CustomEvent).detail);
      const issues = summary?.issues?.map(issue => issue.id) ?? [];
      if (issues.includes('equipment')) setEquipmentIssue(true);
      receive.current({ full: summary?.completeReps ?? 0, partial: summary?.partialReps ?? 0, issues,
        ...(summary?.holdMs != null ? { holdSeconds: Math.round(summary.holdMs / 1000) } : {}), ...(summary?.slowdownPct !== undefined ? { slowdownPct: summary.slowdownPct } : {}), ...(summary?.form ? { form: summary.form } : {}) });
    };
    const stop = () => { if (live.current) { live.current = false; postToHost({ type: 'posetracker-native-stop' }); } };
    window.addEventListener('physiquequest-posetracker-closed', closed);
    window.addEventListener('physiquequest:session-ended', stop);
    return () => { stop(); window.removeEventListener('physiquequest-posetracker-closed', closed); window.removeEventListener('physiquequest:session-ended', stop); };
  }, []);

  const pattern = config?.nativePattern;
  const supported = !!config && isPatternId(pattern) && canTrack(config);
  const title = warmup ? `Warm-up ${warmup.number} of ${warmup.of}` : `Set ${setNumber} of ${exercise.sets}`;
  const start = async () => {
    if (live.current || !supported || setNumber === undefined) return;
    live.current = true; newAlert();
    try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* Asked again next time. */ }
    const profile = await api.getProfile().catch(() => api.savedProfile());
    if (!live.current) return;
    const age = Number(profile?.age);
    postToHost({ type: 'posetracker-native-start', exercise: exercise.exerciseId, name: titleCase(exercise.name).slice(0, 160), pattern, support: config?.nativeSupport ?? 'NOT_YET_VALIDATED',
      contactName: typeof profile?.contactName === 'string' ? profile.contactName.slice(0, 100) : undefined, ...emergencyTextDetails(profile), age: Number.isInteger(age) ? age : undefined, override: config?.nativeOverride ?? null,
      set: { label: title, load, targetReps: target.seconds ? 0 : target.reps, targetSeconds: target.seconds ?? 0 } });
  };

  if (setNumber === undefined || !config) return null;
  if (!supported) return <p className="wo-alert"><Icon name="alert" size={18}/>The camera cannot count {titleCase(exercise.name)} reliably. Log its sets below.</p>;

  const fatigue = fatigueOf(result);
  const cues = (result?.issues ?? []).filter((id): id is PoseIssueId => id in POSE_ISSUES && id !== 'equipment' && id !== 'fatigue');
  const counted = result && (target.seconds ? (result.holdSeconds ?? 0) > 0 : totalReps(result) > 0);
  const side = patternSpec(pattern).camera === 'side';
  const blocked = needsLoad ? 'Enter your weight to start.' : equipmentIssue ? 'Clear the equipment problem to start.' : energy === 'unwell' ? 'Rest today, or log sets below if you decide to continue.' : !consent ? 'Agree to camera tracking to start.' : '';
  return <section className="wo-track" aria-labelledby="wo-track-title">
    <h3 id="wo-track-title">{title}</h3>
    <div className="wo-track-plan">
      <button type="button" disabled={disabled || load === 'Bodyweight'} onClick={onEditLoad}><small>{load === 'Bodyweight' ? 'Load' : 'Weight, tap to change'}</small><b>{load || 'Enter weight'}</b></button>
      <div><small>Target</small><b>{target.seconds ? `${target.seconds} sec` : target.reps ? REPS(target.reps) : 'Your choice'}</b></div>
    </div>

    <div className="wo-track-energy" role="group" aria-label="How do you feel right now?"><span>How do you feel right now?</span>
      <div>{ENERGY.map(item => <button type="button" key={item.key} aria-pressed={(energy ?? 'good') === item.key} disabled={disabled} onClick={() => onEnergy(item.key)}>{item.label}</button>)}</div></div>
    {energy === 'low' && <p className="wo-tip">Suggested weights are 10% lighter today. Change them if you feel better.</p>}
    {energy === 'unwell' && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>Do not train through chest pain, dizziness, fever or trouble breathing. Get medical help if it is severe or does not pass.</p>}

    {result && <div className="wo-track-result" role="status">
      {counted ? <><strong>{target.seconds ? `${result.holdSeconds} sec held` : REPS(totalReps(result))}</strong>
        <p>{target.seconds ? '' : result.partial > 0 ? `${result.full} full, ${result.partial} partial. All ${totalReps(result)} are logged. ` : 'All full range. '}The camera can miscount. Change the number below if it is wrong.</p></>
        : <p>{target.seconds ? 'No hold was seen.' : 'No reps were seen.'} Track again, or type your reps below.</p>}
      {fatigue !== 'fresh' && <p><b>{fatigue === 'high' ? 'High fatigue.' : 'Some fatigue.'}</b> Your reps slowed{result.slowdownPct ? ` by ${result.slowdownPct}%` : ' sharply'}. {fatigue === 'high' ? 'You get a minute more rest, and the next weight is 10% lighter.' : 'Take your full rest.'}</p>}
      {counted && result.form && <FormReport report={result.form}/>}
      {(result.form ? cues.slice(0, 1) : cues).map(id => <p key={id}><b>{POSE_ISSUES[id].title}.</b> {POSE_ISSUES[id].advice}</p>)}
      {counted && <button type="button" className="pq-button is-primary" disabled={disabled} onClick={onSave}>Save {warmup ? 'warm-up set' : `set ${setNumber}`}</button>}
    </div>}

    <details className="wo-track-equipment" open={equipmentIssue || undefined}><summary>Check your equipment</summary><EquipmentCheck issue={equipmentIssue} onIssue={setEquipmentIssue}/></details>
    {!agreed && <label className="wo-track-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/><span>I agree to camera tracking. Video stays on this phone and is not saved. If I stop moving, the app counts down, sounds an alarm and tries to notify my emergency contact. On Android, this phone texts them my location, which may use my load.</span></label>}
    <button type="button" className={`pq-button${counted ? '' : ' is-primary'}`} disabled={disabled || Boolean(blocked)} aria-describedby="wo-track-help" onClick={() => void start()}><Icon name="camera" size={20}/>{result ? 'Track again' : warmup ? 'Track warm-up set' : `Track set ${setNumber}`}</button>
    <p id="wo-track-help" className="wo-tip">{blocked || `Prop your phone up${side ? ', stand side-on' : ' facing you'} and keep your head and working joints in view.`}</p>
  </section>;
}
