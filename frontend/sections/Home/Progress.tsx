'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useProgress } from '../../hooks/useProgress';
import type { AnalyticsRange, ProgressRecord } from '../../lib/api';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { useWorkoutSummary } from '../../hooks/useWorkoutSummary';
import { Icon } from './icons';
import { useRouter } from 'next/navigation';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import WeightModal from '../../components/WeightModal';
import { useCurrentProfile } from '../../hooks/useCurrentProfile';
import TrainingProgress from './TrainingProgress';
import PersonalRecords from './PersonalRecords';
import { titleCase } from '../../lib/titleCase';
import { useActivity } from '../../hooks/useActivity';
import { endOfDay, localDate, localDateString, recentRange, validCustomRange } from '../../lib/progressDates';
import { RangeSwitch } from '../../components/Charts';
import MeasurementChart from './MeasurementChart';
import { MuscleInsight, StrengthInsight, VolumeInsight } from './TrainingInsights';
import OutcomeDialog from '../../components/OutcomeDialog';
import PageBar from '../../components/PageBar';

const choices: { metric: ProgressRecord['metric']; label: string; unit: ProgressRecord['unit'] }[] = [
  { metric: 'weight', label: 'Weight', unit: 'kg' },
  { metric: 'chest', label: 'Chest', unit: 'cm' },
  { metric: 'waist', label: 'Waist', unit: 'cm' },
  { metric: 'arms', label: 'Arms', unit: 'cm' },
];
const tabs = [['overview', 'Overview'], ['exercise', 'Exercises'], ['muscle', 'Muscles'], ['records', 'Records']] as const;

function shortDate(value?: string) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

function formatValue(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export default function Progress() {
  const { push: navigate } = useRouter();
  const [metric, setMetric] = useState<ProgressRecord['metric']>('weight');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deleting, setDeleting] = useState<ProgressRecord | null>(null);
  const [weightOpen, setWeightOpen] = useState(false);
  const [weightNotice, setWeightNotice] = useState('');
  const [view, setView] = useState<'overview' | 'exercise' | 'muscle' | 'records'>('overview');
  const [range, setRange] = useState<AnalyticsRange>('30D');
  const { profile } = useCurrentProfile();
  const { activity, loading: activityLoading, error: activityError, refresh: refreshActivity } = useActivity();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, []);
  const [period, setPeriod] = useState<AnalyticsRange | 'custom'>('30D');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { workouts, workoutLoading, workoutError } = useWorkoutHistory();
  const { summary, loading: summaryLoading, error: summaryError, refresh: refreshSummary } = useWorkoutSummary();
  const weight = useProgress('weight');
  const chest = useProgress('chest');
  const waist = useProgress('waist');
  const arms = useProgress('arms');
  const weightUnit: ProgressRecord['unit'] = profile?.weightUnit === 'lb' || profile?.weightUnit === 'lbs' ? 'lb' : 'kg';
  const base = choices.find(choice => choice.metric === metric)!;
  // Weight follows the profile's unit so a lb user is not shown converted kg.
  const selected = metric === 'weight' ? { ...base, unit: weightUnit } : base;
  const selectedProgress = metric === 'weight' ? weight : metric === 'chest' ? chest : metric === 'waist' ? waist : arms;
  const { entries, loading, error, refresh, addMeasurement, deleteMeasurement } = selectedProgress;
  const sortedEntries = entries.map(entry => ({ ...entry, value: selected.unit === 'kg' && entry.unit === 'lb' ? entry.value * 0.45359237 : selected.unit === 'lb' && entry.unit === 'kg' ? entry.value / 0.45359237 : selected.unit === 'cm' && entry.unit === 'in' ? entry.value * 2.54 : entry.value, unit: selected.unit })).sort((a, b) =>
    new Date(a.measuredAt ?? a.date ?? 0).getTime() - new Date(b.measuredAt ?? b.date ?? 0).getTime(),
  );
  const todayKey = localDateString(now);
  const accountDate = activity.accountCreatedAt ? new Date(activity.accountCreatedAt) : null;
  const accountKey = accountDate && !Number.isNaN(accountDate.getTime()) ? localDateString(accountDate) : '';
  const validAccount = Boolean(accountKey && accountKey <= todayKey);
  const customValid = validCustomRange(from, to, accountKey, todayKey);
  const rangeDates = period === 'custom' ? (customValid ? { start: localDate(from)!, end: localDate(to)! } : null) : recentRange(period, now);
  const fromTime = rangeDates?.start.getTime() ?? Infinity;
  const toTime = rangeDates ? Math.min(endOfDay(rangeDates.end).getTime(), endOfDay(now).getTime()) : -Infinity;
  const chartEntries = sortedEntries.filter(entry => { const date = new Date(entry.measuredAt ?? entry.date ?? '').getTime(); return date >= fromTime && date <= toTime; });
  const firstValue = chartEntries[0]?.value;
  const latestValue = chartEntries.at(-1)?.value;
  const delta = chartEntries.length > 1 && firstValue !== undefined && latestValue !== undefined ? latestValue - firstValue : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) { setActionError('Enter a number greater than zero.'); return; }
    setSaving(true); setActionError('');
    try {
      await addMeasurement(amount, selected.unit);
      setValue('');
      setShowEntryForm(false);
      setWeightNotice(`${selected.label} measurement saved.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save measurement.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setActionError('');
    try { await deleteMeasurement(id); setWeightNotice('Measurement removed.'); }
    catch (err) { setActionError(err instanceof Error ? err.message : 'Could not delete measurement.'); }
  };

  const completedWorkouts = workouts
    .filter(workout => workout.status === 'completed' && workout.endedAt)
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime());

  const fromGoals = () => new URLSearchParams(window.location.search).get('from') === 'goals';
  return <div className="k-page">
    <PageBar title="Progress" onBack={() => { if (view !== 'overview') setView('overview'); else navigate(new URLSearchParams(window.location.search).get('from') === 'goals' ? '/goals' : '/home'); }} backLabel={view !== 'overview' ? 'Back to Progress overview' : typeof window !== 'undefined' && fromGoals() ? 'Back to Goals' : 'Back to Home'}/>
    <div><nav className="k-seg jn-views" aria-label="Progress sections">{tabs.map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</nav></div>

    {view === 'overview' && <div className="k-enter">
      <section className="k-block" aria-labelledby="jn-measure-title">
        <div className="k-head"><h2 id="jn-measure-title">Body measurements</h2><button type="button" className="pq-button is-primary jn-add" onClick={() => { if (metric === 'weight' && profile) setWeightOpen(true); else setShowEntryForm(open => !open); setActionError(''); }}><Icon name="plus" size={16}/> Add</button></div>
        <div className="k-chips jn-space" role="group" aria-label="Choose a measurement">{choices.map(choice => <button type="button" className="k-chip" key={choice.metric} aria-pressed={metric === choice.metric} onClick={() => { setMetric(choice.metric); setActionError(''); setShowEntryForm(false); }}>{choice.label}</button>)}</div>
        {error && <div role="alert" className="k-notice is-danger">{error} <button type="button" className="k-text" onClick={() => void refresh()}>Retry</button></div>}
        <div className="jn-measure">
          <span className="jn-muted">{selected.label}</span>
          <strong className="k-figure">{latestValue === undefined ? '—' : formatValue(latestValue)} <small>{latestValue === undefined ? '' : selected.unit}</small></strong>
          {delta !== null && <span className="jn-delta">{delta === 0 ? 'No change' : `${delta > 0 ? '+' : '−'}${formatValue(Math.abs(delta))} ${selected.unit}`}</span>}
        </div>
        {!entries.length && <p className="k-note">Add your first measurement to see your trend</p>}
        {showEntryForm && metric !== 'weight' && <form onSubmit={event => void submit(event)} className="jn-form"><label className="k-field"><span className="k-label">Log {selected.label.toLowerCase()} ({selected.unit})</span><input className="k-input" inputMode="decimal" type="number" min="0.1" step="any" value={value} onChange={event => setValue(event.target.value)} required /></label><button type="submit" className="pq-button" disabled={saving}>{saving ? 'Saving…' : 'Save measurement'}</button></form>}
        {loading ? <p role="status" className="k-note">Loading measurements…</p> : chartEntries.length ? <MeasurementChart entries={chartEntries} label={selected.label} unit={selected.unit}/> : <p className="k-empty">{period === 'custom' && !customValid ? 'Select a valid date range to see measurements.' : 'No measurements in this period.'}</p>}
        <RangeSwitch label="Progress date range" value={period === 'custom' ? null : period} onChange={setPeriod}><button type="button" aria-pressed={period === 'custom'} onClick={() => setPeriod('custom')}>Custom</button></RangeSwitch>
        {period === 'custom' && <div className="jn-dates"><label className="k-field"><span className="k-label">From</span><input className="k-input" type="date" value={from} min={validAccount ? accountKey : undefined} max={to && to <= todayKey ? to : todayKey} disabled={!validAccount} onChange={e => setFrom(e.target.value)}/></label><label className="k-field"><span className="k-label">To</span><input className="k-input" type="date" value={to} min={from && from >= accountKey ? from : accountKey} max={todayKey} disabled={!validAccount} onChange={e => setTo(e.target.value)}/></label>{!validAccount ? <p role="status" className="k-note">{activityLoading ? 'Loading your account date…' : 'Your account date is unavailable. '}{!activityLoading && <button type="button" className="k-text" onClick={() => void refreshActivity()}>Retry</button>}</p> : from && to && !customValid ? <p role="alert" className="k-error">Choose dates from your account creation date through today, with From on or before To.</p> : null}{activityError && !validAccount && <p role="alert" className="k-error">{activityError}</p>}</div>}
        {rangeDates && <p className="jn-range" aria-label="Selected date range">{shortDate(rangeDates.start.toISOString())} – {shortDate(rangeDates.end.toISOString())}</p>}
        {!!entries.length && <details className="jn-history k-group"><summary className="k-row"><span className="k-grow">Measurement history</span><span className="k-end">{entries.length}</span><Icon name="chevron-down" size={18}/></summary><ul>{[...sortedEntries].reverse().map(entry => <li key={entry._id} className="k-row"><span className="k-grow"><strong>{formatValue(entry.value)} {entry.unit}</strong><small>{shortDate(entry.measuredAt ?? entry.date)}</small></span><button type="button" className="k-icon is-danger" aria-label={`Delete ${entry.value} ${entry.unit} measurement`} onClick={() => setDeleting(entry)}><Icon name="trash" size={18}/></button></li>)}</ul></details>}
      </section>

      <VolumeInsight range={range} onRange={setRange} unit={weightUnit}/>

      <section className="k-block jn-stats" aria-label="Your activity summary">
        <div><strong>{workoutLoading ? '—' : completedWorkouts.length}</strong><span>Completed workouts</span></div>
        <div><strong>{summaryLoading ? '—' : summary?.personalRecords.filter(record => typeof record.loadKg === 'number' && record.loadKg > 0).length ?? 0}</strong><span>Personal records</span></div>
      </section>

      <section className="k-block" aria-labelledby="jn-sessions-title"><div className="k-head"><h2 id="jn-sessions-title">Recent sessions</h2></div>{workoutError ? <p role="alert" className="k-notice is-danger">{workoutError}</p> : workoutLoading ? <p role="status" className="k-note">Loading sessions…</p> : completedWorkouts.length ? <div className="k-group">{completedWorkouts.slice(0, 3).map(workout => <article key={workout._id} className="k-row"><span className="k-grow"><strong>{titleCase(workout.routineName || 'Workout session')}</strong><small>{shortDate(workout.startedAt)} · {workout.exerciseIds.length} exercises</small></span><span className="k-end">{workout.durationSeconds === undefined ? '' : `${Math.round(workout.durationSeconds / 60)} min`}</span></article>)}</div> : <p className="k-empty">Your completed workouts will appear here.</p>}</section>
      <div className="k-group k-block"><button type="button" className="k-row" onClick={() => setView('records')}><span className="k-grow"><strong>Personal records</strong></span><Icon name="chevron-right" size={18}/></button></div>
    </div>}

    {(view === 'exercise' || view === 'muscle') && <div className="k-enter k-block">{view === 'muscle' && <MuscleInsight range={range} onRange={setRange} unit={weightUnit} female={profile?.gender === 'Female'}/>}{workoutLoading ? <p role="status" className="k-note">Loading training history…</p> : workoutError ? <p role="alert" className="k-notice is-danger">{workoutError}</p> : <TrainingProgress workouts={workouts} tab={view}/>}</div>}

    {view === 'records' && <div className="k-enter k-block"><PersonalRecords records={summary?.personalRecords ?? []} loading={summaryLoading} error={summaryError} retry={() => void refreshSummary()}/><StrengthInsight range={range} onRange={setRange} unit={weightUnit}/></div>}
    {deleting && <DeleteConfirmation title="Delete this measurement?" description={`${deleting.value} ${deleting.unit} will be removed from your progress history.`} confirmLabel="Delete measurement" onCancel={() => setDeleting(null)} onConfirm={() => { void remove(deleting._id); setDeleting(null); }}/>}
    {weightOpen && profile && <WeightModal profile={profile} onClose={() => setWeightOpen(false)} onSaved={message => { setWeightOpen(false); setWeightNotice(message); void weight.refresh(); }}/>}
    {actionError && <OutcomeDialog kind="error" title="Something went wrong" message={actionError} onClose={() => setActionError('')} actionLabel="Got it"/>}
    {weightNotice && <OutcomeDialog kind={/but|not changed|choose|review/i.test(weightNotice) ? 'info' : 'success'} title={/but|not changed|choose|review/i.test(weightNotice) ? 'Update details' : 'Measurement updated'} message={weightNotice} onClose={() => setWeightNotice('')}/>}
  </div>;
}
