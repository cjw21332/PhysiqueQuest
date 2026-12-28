'use client';

import WorkoutFeedback, { answerKey, cachedAnswers, type ExerciseAnswer } from './WorkoutFeedback';
import SessionFeedback, { type SessionAnswer } from './SessionFeedback';
import PageBar from '../../components/PageBar';
import { Icon } from '../Home/icons';
import type { CoachExercise, WorkoutSessionRecord } from '../../lib/api';
import { titleCase } from '../../lib/titleCase';
import { effortLabel, readEffortScale } from './WorkoutKeypad';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { workoutCard, type CardFormat } from '../../lib/shareCard';
import ShareSheet from '../../components/ShareSheet';
import { IconTile } from '../../components/Tone';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { exerciseHistory } from '../../lib/trainingProgress';
import FormReport from './FormReport';
import { SetBars } from '../../components/Charts';

export default function WorkoutReport({ workout, title = 'Workout session', exercises = [], onBack, onHome }: { workout: WorkoutSessionRecord; title?: string; exercises?: CoachExercise[]; onBack: () => void; onHome: () => void }) {
  const [sharing, setSharing] = useState(false);
  const [insight, setInsight] = useState<{ summary: string; suggestion: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const local = workout._id?.startsWith('local-');
  const [sync, setSync] = useState<{pending:number;error?:string} | null>(null);
  // In-session answers: this device's copy first, then the server's (it wins) so nothing is asked twice.
  const [answers, setAnswers] = useState<Record<string, ExerciseAnswer>>(() => cachedAnswers(workout._id));
  // Undefined until the saved rating is known (or cannot be loaded), so a given one is never asked again.
  const [sessionAnswer, setSessionAnswer] = useState<SessionAnswer | null>();
  useEffect(() => {
    if (!workout._id) return;
    let active = true;
    api.getSessionFeedback(workout._id).then(value => {
      if (!active) return;
      // Parse outside the state updater: a malformed reply must not throw during render.
      const fetched = Object.fromEntries((Array.isArray(value?.exercises) ? value.exercises : []).filter(item => typeof item?.exercise === 'string').map(item => [answerKey(item.exercise), item]));
      setAnswers(current => ({ ...current, ...fetched }));
      setSessionAnswer(value?.session?.rating ? value.session : null);
    }).catch(() => { if (active) setSessionAnswer(null); });
    return () => { active = false; };
  }, [workout._id]);
  useEffect(() => {
    if (!local) return;
    let active = true;
    const refresh = () => void api.workoutSyncStatus(workout._id).then(value => { if (active) setSync(value); }).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh,3000);
    return () => { active = false; window.clearInterval(timer); };
  },[local,workout._id]);
  const duration = workout.durationSeconds ?? 0;
  const minutes = Math.floor(duration / 60);
  const elapsed: [number, string][] = duration < 60 ? [[duration, 'sec']] : minutes < 60 ? [[minutes, 'min']] : [[Math.floor(minutes / 60), 'hr'], ...(minutes % 60 ? [[minutes % 60, 'min'] as [number, string]] : [])];
  const startedAt = new Date(workout.startedAt);
  const sets = workout.sets ?? [];
  const completed = sets.filter(set => set.status === 'completed');
  const routine = workout.exercises ?? [];
  const expected = routine.reduce((sum, exercise) => sum + exercise.sets, 0);
  const skipped = sets.filter(set => set.status === 'skipped').length;
  // Loads are stored in kilograms; the total reads in the unit most of these sets were logged in.
  const inLbs = completed.filter(set => set.loadUnit === 'lbs').length > completed.filter(set => set.loadKg !== undefined && set.loadUnit !== 'lbs').length;
  const volumeUnit = inLbs ? 'lbs' : 'kg';
  const volume = completed.reduce((sum, set) => sum + set.reps * (set.loadKg ?? 0), 0) * (inLbs ? 2.2046226218 : 1);
  const hasVolume = completed.some(set => set.loadKg !== undefined);
  const rows = workout.exerciseIds.map(id => ({ id, name: routine.find(item => item.exerciseId === id)?.name ?? exercises.find(item => item.exerciseId === id)?.name ?? id.replace(/[-_]+/g, ' '), sets: sets.filter(set => set.exerciseId === id).sort((a, b) => a.setIndex - b.setIndex), result: workout.exerciseResults?.find(result => result.exerciseId === id) }));
  const early = expected > 0 && completed.length < expected;
  const dateLabel = startedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  // A best is a heavier working set than any earlier workout had for that exercise; a first time has nothing to beat.
  const { workouts: history, workoutLoading, workoutError } = useWorkoutHistory();
  const bests = workoutLoading || workoutError ? [] : rows.flatMap(row => {
    const [now] = exerciseHistory([workout], row.id), earlier = exerciseHistory(history.filter(item => item._id !== workout._id && Date.parse(item.startedAt) < startedAt.getTime()), row.id);
    const before = Math.max(0, ...earlier.map(item => item.maxLoad));
    if (!now || !before || now.maxLoad <= before) return [];
    const set = now.sets.find(item => item.loadKg === now.maxLoad)!, factor = set.loadUnit === 'lbs' ? 2.2046226218 : 1, unit = set.loadUnit ?? 'kg';
    const load = (kg: number) => `${Number((kg * factor).toFixed(1))} ${unit}`;
    return load(now.maxLoad) === load(before) ? [] : [{ id: row.id, name: titleCase(row.name), load: load(now.maxLoad), before: load(before) }];
  });
  const brief = (set: typeof sets[number]) => set.durationSeconds ? `${set.durationSeconds} sec` : `${set.reps} reps`;
  const loadText = (set: typeof sets[number]) => set.loadKg === undefined ? 'no weight' : `${Number((set.loadValue ?? set.loadKg).toFixed(2))} ${set.loadUnit ?? 'kg'}`;

  const best = (row: typeof rows[number]) => row.sets.filter(set => set.status === 'completed').sort((a, b) => (b.loadKg ?? 0) * b.reps - (a.loadKg ?? 0) * a.reps)[0];
  const card = (format: CardFormat) => workoutCard({
    title: titleCase(title), date: dateLabel,
    stats: [duration < 60 ? [String(duration), 'seconds'] : [String(minutes), minutes === 1 ? 'minute' : 'minutes'], [String(completed.length), completed.length === 1 ? 'set' : 'sets'], ...(hasVolume ? [[Math.round(volume).toLocaleString('en-US'), `${volumeUnit} lifted`] as [string, string]] : [])],
    sets: rows.filter(row => best(row)).map(row => { const set = best(row); return [titleCase(row.name), set.durationSeconds ? `${set.durationSeconds} sec` : set.loadKg === undefined ? `${set.reps} reps` : `${set.reps} × ${set.loadValue ?? Math.round(set.loadKg * 100) / 100} ${set.loadUnit ?? 'kg'}`]; }),
  }, format);

  return <>
    <PageBar title="Workout report" backLabel="Back to Coach" onBack={onBack}/>
    <section className="ch-result-card" aria-label="Workout summary">
      <p><Icon name={early ? 'flag' : 'check-circle'} size={20}/>{early ? 'Ended early. Your sets are saved.' : 'Workout complete'}</p>
      <h1>{titleCase(title)}</h1>
      <dl>
        <div className="is-time"><dt>Duration</dt><dd>{elapsed.map(([value, unit]) => <span key={unit}>{value}<small>{unit}</small> </span>)}</dd></div>
        <div><dt>Sets logged</dt><dd>{completed.length}{expected > 0 && <small>of {expected}</small>}</dd></div>
        {hasVolume && <div><dt>Volume</dt><dd>{Math.round(volume).toLocaleString()}<small>{volumeUnit}</small></dd></div>}
      </dl>
      {expected > 0 && <span className="k-track" aria-hidden="true"><span style={{ width: `${Math.min(100, completed.length / expected * 100)}%` }}/></span>}
    </section>
    <p className="k-note ch-when">{dateLabel}, {startedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}{skipped > 0 && `. ${skipped} ${skipped === 1 ? 'set' : 'sets'} skipped.`}</p>
    {local && <p className="ch-sync" role="status"><Icon name={sync?.pending === 0 ? 'check' : sync?.error ? 'warning' : 'refresh'} size={18}/>{sync?.pending === 0 ? 'Synced with your account.' : sync?.error ? 'Saved on this device. Sync failed: ' + sync.error : 'Saved on this device. Waiting to sync.'}</p>}
    {bests.length > 0 && <section className="ch-bests" data-tone="violet" aria-labelledby="ch-bests-title"><h3 id="ch-bests-title">{bests.length === 1 ? 'New personal best' : `${bests.length} new personal bests`}</h3>
      <ul>{bests.map(item => <li key={item.id}><IconTile name="medal" tone="violet"/><span><b>{item.name}</b><small>Up from {item.before}</small></span><strong>{item.load}</strong></li>)}</ul></section>}
    {sessionAnswer === undefined ? <span className="k-skel ch-rate-wait"/> : <SessionFeedback sessionRef={workout._id} saved={sessionAnswer}/>}
    <section className="k-block" aria-label="Confirmed results">
      <div className="k-head"><h3>Exercise breakdown</h3></div>
      <div className="k-group">{rows.map(row => { const done = row.sets.filter(set => set.status === 'completed'), top = best(row); return <article className="ch-result" key={row.id}>
        <details><summary className="k-row"><span className="k-grow"><strong role="heading" aria-level={4}>{titleCase(row.name)}</strong>
          <small>{done.length ? `${done.length} ${done.length === 1 ? 'set' : 'sets'}, best ${top.loadKg === undefined ? brief(top) : `${loadText(top)} for ${brief(top)}`}` : row.sets.length ? 'Skipped' : row.result ? `${row.result.reps} reps recorded${row.result.loadKg === undefined ? '' : `, ${row.result.loadKg} kg`}` : 'No sets logged'}</small></span>{done.length > 1 && <SetBars values={done.map(set => set.durationSeconds ?? set.reps * (set.loadKg || 1))}/>}<Icon name="chevron-down" size={20}/></summary>
        {row.sets.length > 0 && <ul>{row.sets.map((set, index) => <li key={set.setId ?? index}><span>{set.setType === 'warmup' ? 'Warm-up' : set.setType === 'drop' ? 'Drop' : set.setType === 'failure' ? 'Failure' : 'Set ' + (set.setIndex + 1)}</span>{set.status === 'skipped' ? <span>Skipped</span> : <strong>{brief(set)}, {loadText(set)}{set.rpe !== undefined && `, ${effortLabel(set.rpe, readEffortScale())}`}</strong>}{set.form && <FormReport report={set.form}/>}</li>)}</ul>}
          <WorkoutFeedback source="manual" exercise={row.name} sessionRef={workout._id} saved={answers[answerKey(row.name)]}/></details>
      </article>; })}</div>
    </section>
    <section className="k-block" aria-label="AI workout insight">
      <div className="k-head"><h3>AI workout insight</h3></div>
      {insight ? <><p>{insight.summary}</p><p>{insight.suggestion}</p></> : <><p className="k-note">Requesting an insight sends this workout&apos;s exercises and sets to an external AI service.</p><button type="button" className="k-pill" disabled={busy || Boolean(local && sync?.pending !== 0)} onClick={async () => { setBusy(true); setError(''); try { setInsight(await api.getWorkoutAiSummary(workout._id)); } catch { setError('AI insight is unavailable. Please try again.'); } finally { setBusy(false); } }}>{busy ? 'Preparing insight…' : 'Get workout insight'}</button></>}
      {error && <p className="k-error" role="alert">{error}</p>}
    </section>
    <div className="k-dock"><button type="button" className="pq-button" disabled={completed.length === 0} onClick={() => setSharing(true)}><Icon name="share" size={18}/> Share</button><button type="button" className="pq-button is-primary" onClick={onHome}>Done</button></div>
    {sharing && <ShareSheet title="Share workout" fileName={`PhysiqueQuest-workout-${startedAt.toISOString().slice(0, 10)}`} draw={card} onClose={() => setSharing(false)}/>}
  </>;
}
