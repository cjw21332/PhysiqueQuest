'use client';

import WorkoutFeedback, { answerKey, cachedAnswers, type ExerciseAnswer } from './WorkoutFeedback';
import { SessionFeedbackDialog, type SessionAnswer } from './SessionFeedback';
import PageBar from '../../components/PageBar';
import { Icon } from '../Home/icons';
import type { CoachExercise, WorkoutSessionRecord } from '../../lib/api';
import { titleCase } from '../../lib/titleCase';
import { effortLabel, readEffortScale } from './WorkoutKeypad';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { workoutCard, type CardFormat } from '../../lib/shareCard';
import ShareSheet from '../../components/ShareSheet';

export default function WorkoutReport({ workout, title = 'Workout session', exercises = [], onBack, onHome }: { workout: WorkoutSessionRecord; title?: string; exercises?: CoachExercise[]; onBack: () => void; onHome: () => void }) {
  const [sharing, setSharing] = useState(false);
  const [insight, setInsight] = useState<{ summary: string; suggestion: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const local = workout._id?.startsWith('local-');
  const [sync, setSync] = useState<{pending:number;error?:string} | null>(null);
  // In-session answers: this device's copy first, then the server's (it wins) so nothing is asked twice.
  const [answers, setAnswers] = useState<Record<string, ExerciseAnswer>>(() => cachedAnswers(workout._id));
  const [sessionAnswer, setSessionAnswer] = useState<SessionAnswer | null>(null);
  // Closing the report asks for an overall rating once per session, unless it was already given.
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  const askedKey = `pq-session-feedback-asked:${workout._id}`;
  const close = (next: () => void) => {
    let asked = false;
    try { asked = localStorage.getItem(askedKey) === '1'; } catch { /* storage blocked: ask anyway */ }
    if (!workout._id || sessionAnswer || asked) { next(); return; }
    setLeaving(() => next);
  };
  const finishClose = () => { try { localStorage.setItem(askedKey, '1'); } catch { /* ignore */ } const next = leaving; setLeaving(null); next?.(); };
  useEffect(() => {
    if (!workout._id) return;
    let active = true;
    api.getSessionFeedback(workout._id).then(value => {
      if (!active) return;
      // Parse outside the state updater: a malformed reply must not throw during render.
      const fetched = Object.fromEntries((Array.isArray(value?.exercises) ? value.exercises : []).filter(item => typeof item?.exercise === 'string').map(item => [answerKey(item.exercise), item]));
      setAnswers(current => ({ ...current, ...fetched }));
      if (value?.session?.rating) setSessionAnswer(value.session);
    }).catch(() => {});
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
  const elapsed = `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`;
  const startedAt = new Date(workout.startedAt);
  const sets = workout.sets ?? [];
  const completed = sets.filter(set => set.status === 'completed');
  const routine = workout.exercises ?? [];
  const expected = routine.reduce((sum, exercise) => sum + exercise.sets, 0);
  const skipped = sets.filter(set => set.status === 'skipped').length;
  const volume = completed.reduce((sum, set) => sum + set.reps * (set.loadKg ?? 0), 0);
  const hasVolume = completed.some(set => set.loadKg !== undefined);
  const rows = workout.exerciseIds.map(id => ({ id, name: routine.find(item => item.exerciseId === id)?.name ?? exercises.find(item => item.exerciseId === id)?.name ?? id.replace(/[-_]+/g, ' '), sets: sets.filter(set => set.exerciseId === id).sort((a, b) => a.setIndex - b.setIndex), result: workout.exerciseResults?.find(result => result.exerciseId === id) }));
  const finished = expected > 0 && completed.length < expected ? 'Workout saved' : 'Workout complete';
  const dateLabel = startedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const best = (row: typeof rows[number]) => row.sets.filter(set => set.status === 'completed').sort((a, b) => (b.loadKg ?? 0) * b.reps - (a.loadKg ?? 0) * a.reps)[0];
  const card = (format: CardFormat) => workoutCard({
    title: titleCase(title), date: dateLabel,
    stats: [[elapsed, 'minutes'], [String(completed.length), completed.length === 1 ? 'set' : 'sets'], ...(hasVolume ? [[Math.round(volume).toLocaleString('en-US'), 'kg lifted'] as [string, string]] : [])],
    sets: rows.filter(row => best(row)).map(row => { const set = best(row); return [titleCase(row.name), set.durationSeconds ? `${set.durationSeconds} sec` : set.loadKg === undefined ? `${set.reps} reps` : `${set.reps} × ${set.loadValue ?? Math.round(set.loadKg * 100) / 100} ${set.loadUnit ?? 'kg'}`]; }),
  }, format);

  return <>
    <PageBar title="Workout report" backLabel="Back to Coach" onBack={() => close(onBack)}/>
    <section className="ch-report-lead">
      <p className="ch-done"><Icon name="check" size={18}/> {finished}</p>
      <h1 className="ch-title">{title}</h1>
      <p className="k-note">{dateLabel} · {startedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p>
      {local && <p className="k-note" role="status">{sync?.pending === 0 ? 'Synced with your account.' : sync?.error ? 'Saved on this device. Sync failed: ' + sync.error : 'Saved on this device. Waiting to sync.'}</p>}
    </section>
    <section aria-label="Workout summary"><dl className="ch-stats is-large">
      <div><dt>Duration</dt><dd>{elapsed}<small>min</small></dd></div>
      <div><dt>Sets logged</dt><dd>{completed.length}{expected > 0 && <small>/ {expected}</small>}</dd>{skipped > 0 && <dd className="ch-skipped">{skipped} skipped</dd>}</div>
      {hasVolume && <div><dt>Volume</dt><dd>{Math.round(volume).toLocaleString()}<small>kg</small></dd></div>}
    </dl></section>
    <section className="k-block" aria-label="Confirmed results">
      <div className="k-head"><h3>Exercise breakdown</h3></div>
      <div className="k-group">{rows.map(row => <article className="ch-result" key={row.id}>
        <h4>{titleCase(row.name)}</h4>
        {row.sets.length > 0 ? <ul>{row.sets.map(set => <li key={set.setId}><span>{set.setType === 'warmup' ? 'Warm-up' : set.setType === 'drop' ? 'Drop' : set.setType === 'failure' ? 'Failure' : 'Set ' + (set.setIndex + 1)}</span>{set.status === 'skipped' ? <span>Skipped</span> : <strong>{set.durationSeconds ? `${set.durationSeconds} sec` : `${set.reps} reps`} · {set.loadKg === undefined ? 'Bodyweight / no load' : `${set.loadValue ?? Math.round(set.loadKg * 100) / 100} ${set.loadUnit ?? 'kg'}`}{set.rpe !== undefined && ` · ${effortLabel(set.rpe, readEffortScale())}`}</strong>}</li>)}</ul> : <p className="k-note">{row.result ? `${row.result.reps} reps recorded${row.result.loadKg === undefined ? '' : ` · ${row.result.loadKg} kg`}` : 'No sets logged'}</p>}
        <WorkoutFeedback source="manual" exercise={row.name} sessionRef={workout._id} saved={answers[answerKey(row.name)]}/>
      </article>)}</div>
    </section>
    <section className="k-block" aria-label="AI workout insight">
      <div className="k-head"><h3>AI workout insight</h3></div>
      {insight ? <><p>{insight.summary}</p><p>{insight.suggestion}</p></> : <><p className="k-note">Requesting an insight sends this workout&apos;s exercises and sets to an external AI service.</p><button type="button" className="k-text ch-flush" disabled={busy || Boolean(local && sync?.pending !== 0)} onClick={async () => { setBusy(true); setError(''); try { setInsight(await api.getWorkoutAiSummary(workout._id)); } catch { setError('AI insight is unavailable. Please try again.'); } finally { setBusy(false); } }}>{busy ? 'Preparing insight…' : 'Get workout insight'}</button></>}
      {error && <p className="k-error" role="alert">{error}</p>}
    </section>
    <div className="k-dock"><button type="button" className="pq-button" disabled={completed.length === 0} onClick={() => setSharing(true)}><Icon name="share" size={18}/> Share</button><button type="button" className="pq-button is-primary" onClick={() => close(onHome)}>Done</button></div>
    {sharing && <ShareSheet title="Share workout" fileName={`PhysiqueQuest-workout-${startedAt.toISOString().slice(0, 10)}`} draw={card} onClose={() => setSharing(false)}/>}
    {leaving && workout._id && <SessionFeedbackDialog sessionRef={workout._id} onDone={finishClose}/>}
  </>;
}
