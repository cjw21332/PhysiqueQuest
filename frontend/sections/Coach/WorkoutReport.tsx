'use client';

import WorkoutFeedback, { answerKey, cachedAnswers, type ExerciseAnswer } from './WorkoutFeedback';
import { SessionFeedbackDialog, type SessionAnswer } from './SessionFeedback';
import './workout-report.css';
import { Icon } from '../Home/icons';
import type { CoachExercise, WorkoutSessionRecord } from '../../lib/api';
import { titleCase } from '../../lib/titleCase';
import { effortLabel, readEffortScale } from './WorkoutKeypad';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { canvasToPng, exportImage, loadImage } from '../../lib/shareImage';

export default function WorkoutReport({ workout, title = 'Workout session', exercises = [], onBack, onHome }: { workout: WorkoutSessionRecord; title?: string; exercises?: CoachExercise[]; onBack: () => void; onHome: () => void }) {
  const [shareBusy, setShareBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<{ error: boolean; text: string } | null>(null);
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

  const makeCard = async () => {
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Could not create the image.');
    const gradient = ctx.createLinearGradient(0, 0, 1080, 1350); gradient.addColorStop(0, '#092419'); gradient.addColorStop(.5, '#0b1519'); gradient.addColorStop(1, '#111b27'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = '#1bdd7c'; ctx.fillRect(84, 90, 8, 50);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ecfff3'; ctx.font = 'bold 32px sans-serif'; ctx.fillText('PHYSIQUEQUEST', 112, 126);
    ctx.textAlign = 'right'; ctx.fillStyle = '#a9cfb9'; ctx.font = 'bold 24px sans-serif'; ctx.fillText(finished.toUpperCase(), 996, 126);
    ctx.strokeStyle = '#326249'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(84, 175); ctx.lineTo(996, 175); ctx.stroke();
    ctx.textAlign = 'left'; ctx.fillStyle = '#73e8a6'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(dateLabel.toUpperCase(), 84, 240);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 72px sans-serif';
    let line = '', y = 330;
    for (const word of title.split(/\s+/)) { const next = line ? `${line} ${word}` : word; if (ctx.measureText(next).width > 900 && line) { ctx.fillText(line, 84, y); y += 84; line = word; } else line = next; }
    if (line) ctx.fillText(line, 84, y);
    const stats: [string, string, string][] = [['DURATION', elapsed, 'min'], ['SETS', String(completed.length), 'logged'], ['VOLUME', hasVolume ? Math.round(volume).toLocaleString() : '—', hasVolume ? 'kg' : 'no load']];
    stats.forEach(([label, value, unit], index) => {
      const x = 84 + index * 312, top = y + 70;
      ctx.fillStyle = '#12261e'; ctx.fillRect(x, top, 288, 170);
      ctx.fillStyle = '#83eeb0'; ctx.font = 'bold 22px sans-serif'; ctx.fillText(label, x + 24, top + 46);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 56px sans-serif'; ctx.fillText(value, x + 24, top + 112);
      ctx.fillStyle = '#a2bcb0'; ctx.font = '22px sans-serif'; ctx.fillText(unit, x + 24, top + 148);
    });
    let rowY = y + 320;
    ctx.fillStyle = '#83eeb0'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('BEST SETS', 84, rowY); rowY += 56;
    for (const row of rows.filter(item => item.sets.some(set => set.status === 'completed')).slice(0, 6)) {
      if (rowY > 1150) break;
      const best = row.sets.filter(set => set.status === 'completed').sort((a, b) => (b.loadKg ?? 0) * b.reps - (a.loadKg ?? 0) * a.reps)[0];
      const detail = best.durationSeconds ? `${best.durationSeconds} sec` : best.loadKg === undefined ? `${best.reps} reps` : `${best.reps} × ${best.loadValue ?? Math.round(best.loadKg * 100) / 100} ${best.loadUnit ?? 'kg'}`;
      ctx.textAlign = 'left'; ctx.fillStyle = '#ecfff3'; ctx.font = '32px sans-serif';
      let name = titleCase(row.name); while (ctx.measureText(name).width > 560 && name.length > 4) name = `${name.slice(0, -2)}…`;
      ctx.fillText(name, 84, rowY);
      ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.font = 'bold 32px sans-serif'; ctx.fillText(detail, 996, rowY);
      rowY += 54;
    }
    ctx.textAlign = 'left'; ctx.strokeStyle = '#326249'; ctx.beginPath(); ctx.moveTo(84, 1190); ctx.lineTo(996, 1190); ctx.stroke();
    const logo = await loadImage('/physiquequest-icon.png'); ctx.save(); ctx.beginPath(); ctx.arc(126, 1262, 40, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(logo, 86, 1222, 80, 80); ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('PHYSIQUEQUEST', 184, 1257); ctx.fillStyle = '#a2bcb0'; ctx.font = '24px sans-serif'; ctx.fillText('BUILD YOUR LEGACY', 184, 1292);
    return canvasToPng(canvas);
  };
  const shareCard = async (action: 'share' | 'save') => {
    setShareBusy(true); setShareStatus(null);
    try {
      const result = await exportImage(await makeCard(), `PhysiqueQuest-workout-${startedAt.toISOString().slice(0, 10)}.png`, action, 'PhysiqueQuest workout');
      setShareStatus({ error: false, text: result === 'device' ? (action === 'save' ? 'Saved to Pictures / PhysiqueQuest.' : 'Choose an app to share your workout. A copy was saved to Pictures / PhysiqueQuest.') : result === 'shared' ? 'Your workout card was handed to the sharing app.' : 'Your workout card is downloading.' });
    } catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setShareStatus({ error: true, text: cause instanceof Error ? cause.message : 'Could not create the image. Please try again.' }); }
    finally { setShareBusy(false); }
  };

  return <div className="manual-report">
    <header className="manual-report-header pq-page-heading"><button type="button" className="coach-back" onClick={() => close(onBack)} aria-label="Back to AI Coach"><Icon name="arrow" size={20}/></button><h2>Workout report</h2></header>
    <div className="manual-report-content">
      <section className="manual-report-hero"><span className="manual-report-badge"><Icon name="check" size={16}/> {finished}</span><p className="manual-report-date">{startedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · {startedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p><h1>{title}</h1><p role="status">{local ? (sync?.pending === 0 ? 'Synchronized with your account.' : sync?.error ? 'Saved on this device. Sync failed: ' + sync.error : 'Saved on this device. Awaiting synchronization.') : 'Your workout is saved. Here’s what you logged.'}</p></section>
      <section className="manual-report-overview" aria-label="Workout summary"><div><span>Duration</span><strong>{elapsed}</strong><small>minutes</small></div><div><span>Sets logged</span><strong>{completed.length}{expected > 0 && <small> / {expected}</small>}</strong><small>{skipped ? `${skipped} skipped` : 'completed'}</small></div><div><span>Volume</span><strong>{hasVolume ? Math.round(volume).toLocaleString() : '—'}</strong><small>{hasVolume ? 'kg lifted' : 'no load logged'}</small></div></section>
      <section className="manual-report-exercise" aria-label="AI workout insight"><h3>AI workout insight</h3><p>Requesting an insight sends this workout's exercises and sets to an external AI service.</p>{insight ? <><p>{insight.summary}</p><p>{insight.suggestion}</p></> : <button type="button" disabled={busy || Boolean(local && sync?.pending !== 0)} onClick={async () => { setBusy(true); setError(''); try { setInsight(await api.getWorkoutAiSummary(workout._id)); } catch { setError('AI insight is unavailable. Please try again.'); } finally { setBusy(false); } }}>{busy ? 'Preparing insight…' : 'Get workout insight'}</button>}{error && <p role="alert">{error}</p>}</section>
      <section className="manual-report-exercises" aria-label="Confirmed results"><div className="manual-report-section-title"><div><span>YOUR SESSION</span><h3>Exercise breakdown</h3></div><small>{rows.length} {rows.length === 1 ? 'exercise' : 'exercises'}</small></div>
        {rows.map((row, index) => <article className="manual-report-exercise" key={row.id}><div className="manual-report-exercise-head"><span className="manual-report-number">{index + 1}</span><div><h4>{titleCase(row.name)}</h4><p>{row.sets.filter(set => set.status === 'completed').length} {row.sets.filter(set => set.status === 'completed').length === 1 ? 'set' : 'sets'} logged</p></div></div>{row.sets.length > 0 ? <ul>{row.sets.map(set => <li key={set.setId}><span>{set.setType === 'warmup' ? 'Warm-up' : set.setType === 'drop' ? 'Drop' : set.setType === 'failure' ? 'Failure' : 'Set ' + (set.setIndex + 1)}</span><strong>{set.status === 'skipped' ? 'Skipped' : <>{set.durationSeconds ? `${set.durationSeconds} sec` : `${set.reps} reps`} <span>·</span> {set.loadKg === undefined ? 'Bodyweight / no load' : `${set.loadValue ?? Math.round(set.loadKg * 100) / 100} ${set.loadUnit ?? 'kg'}`}{set.rpe !== undefined && <> <span>·</span> {effortLabel(set.rpe, readEffortScale())}</>}</>}</strong></li>)}</ul> : <p className="manual-report-empty">{row.result ? `${row.result.reps} reps recorded${row.result.loadKg === undefined ? '' : ` · ${row.result.loadKg} kg`}` : 'No sets logged'}</p>}<WorkoutFeedback source="manual" exercise={row.name} sessionRef={workout._id} saved={answers[answerKey(row.name)]}/></article>)}
      </section>
      <section className="manual-report-share" aria-label="Share workout"><button type="button" disabled={shareBusy || completed.length === 0} onClick={() => void shareCard('share')}><Icon name="share" size={18}/> {shareBusy ? 'Preparing card…' : 'Share workout card'}</button><button type="button" disabled={shareBusy || completed.length === 0} onClick={() => void shareCard('save')}>Save image</button>{shareStatus && <p role={shareStatus.error ? 'alert' : 'status'}>{shareStatus.text}</p>}</section>
      <button type="button" className="manual-report-home" onClick={() => close(onHome)}>Back to home <Icon name="arrow" size={18}/></button>
    </div>
    {leaving && workout._id && <SessionFeedbackDialog sessionRef={workout._id} onDone={finishClose}/>}
  </div>;
}
