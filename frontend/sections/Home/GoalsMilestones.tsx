'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Profile } from './types';
import { Icon } from './icons';
import PageBar, { AskPhiq } from '../../components/PageBar';
import { goalPace } from '../../lib/goalProjection';
import { useProgress } from '../../hooks/useProgress';
import { useWorkoutSummary } from '../../hooks/useWorkoutSummary';
import { normalizeTrainingDays, TRAINING_DAYS } from '../../lib/trainingDays';
import { formatLocalDate } from '../../lib/localDate.mjs';
import WeightModal from '../../components/WeightModal';

function shortDate(value?: string) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function GoalsMilestones({ profile, refreshProfile }: { profile: Profile; refreshProfile: () => Promise<unknown> }) {
  const { push } = useRouter();
  const [weightOpen, setWeightOpen] = useState(false);
  const [weightNotice, setWeightNotice] = useState('');
  const { entries, loading, error, refresh } = useProgress('weight');
  const { summary, loading: workoutLoading, error: workoutError, refresh: refreshWorkouts } = useWorkoutSummary();
  const ordered = [...entries].sort((a, b) => new Date(b.measuredAt ?? b.date ?? 0).getTime() - new Date(a.measuredAt ?? a.date ?? 0).getTime());
  const unit = profile.weightUnit === 'lbs' || profile.weightUnit === 'lb' ? 'lb' : 'kg';
  const target = Number(profile.targetWeight);
  const current = Number(profile.weight);
  const hasCurrent = Number.isFinite(current) && current > 0;
  const hasTarget = Number.isFinite(target) && target > 0;
  const difference = hasCurrent && hasTarget ? Math.abs(target - current) : null;
  const reached = difference !== null && difference < 0.05;
  const days = normalizeTrainingDays(profile.days || []);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);
  const workouts = summary?.trainingDates.filter(date => date >= formatLocalDate(weekStart) && date <= formatLocalDate()).length ?? 0;
  const percent = days.length ? Math.min(100, Math.round(workouts / days.length * 100)) : 0;
  // The goal track starts at the earliest recorded weight, in the profile's unit.
  const first = ordered.at(-1);
  const start = !first ? null : unit === 'kg' && first.unit === 'lb' ? first.value * 0.45359237 : unit === 'lb' && first.unit === 'kg' ? first.value / 0.45359237 : first.value;
  const travelled = start !== null && hasCurrent && hasTarget && Math.abs(start - target) >= 0.05 && (reached || (start - target) * (current - target) > 0) ? Math.round(Math.min(1, Math.max(0, (start - current) / (start - target))) * 100) : null;
  const pace = goalPace(current, target, profile.targetDate ?? '', formatLocalDate());
  const targetDate = profile.targetDate ? new Date(`${profile.targetDate}T12:00:00`) : null;
  const validDate = targetDate && !Number.isNaN(targetDate.getTime()) ? targetDate : null;

  return <div className="k-page">
    <PageBar title="Goals" onBack={() => push('/home')} backLabel="Back to Home"><button type="button" className="k-text" onClick={() => push('/me/goals?from=goals')}>Edit</button><AskPhiq/></PageBar>

    <section aria-labelledby="goal-primary">
      <h2 id="goal-primary" className="jn-goal-name">{profile.goal || 'Choose your goal'}</h2>
      <div className="jn-goal-figures">
        <div><span className="jn-muted">Current</span><p className="k-figure">{hasCurrent ? <>{current.toLocaleString()}<small>{unit}</small></> : <small>Not set</small>}</p></div>
        <div className="jn-goal-target"><span className="jn-muted">Target</span><p className="k-figure">{hasTarget ? <>{target.toLocaleString()}<small>{unit}</small></> : <small>Not set</small>}</p></div>
      </div>
      {travelled !== null && start !== null && <>
        <div className="k-track" role="progressbar" aria-label="Goal progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={travelled}><span style={{ width: `${travelled}%` }}/></div>
        <p className="jn-ends"><span>Start {Number(start.toFixed(1))} {unit}</span><span>{travelled}%</span></p>
      </>}
      <p className="jn-gap"><Icon name={reached ? 'check-circle' : 'flag'} size={18}/><span>{difference === null ? 'Add a current and target weight to compare.' : reached ? 'You’re at your target weight.' : `${Number(difference.toFixed(1))} ${unit} ${current < target ? 'below' : 'above'} your target`}</span></p>
      {pace && !reached && <p className="jn-muted">{pace.past ? 'This date has passed. Pick a new target date.' : pace.fast && pace.days < 14 ? `This date is only ${pace.days} day${pace.days === 1 ? '' : 's'} away, too soon to change ${Math.round(pace.remaining * 10) / 10} ${unit} safely. Pick a later date.` : `About ${pace.perWeek} ${unit} per week to reach it by this date.${pace.fast ? " That's faster than usually recommended (about 1% of body weight a week); consider a later date." : ''}`}</p>}
      <div className="jn-actions"><button type="button" className="pq-button is-primary" onClick={() => setWeightOpen(true)}>Update weight</button><button type="button" className="pq-button" onClick={() => push('/me/goals?from=goals')}>{profile.goal ? 'Edit goal' : 'Set a goal'}</button></div>
      {weightNotice && <p className="k-notice jn-gap" role="status">{weightNotice}</p>}
    </section>

    <div className="k-group k-block"><button type="button" className="k-row" onClick={() => push('/me/goals?from=goals')} aria-label="Edit target date"><span className="k-grow"><small>Target date</small><strong>{validDate ? shortDate(validDate.toISOString()) : 'No date set'}</strong></span><Icon name="chevron-right" size={18}/></button></div>

    <section className="k-block" aria-labelledby="training-heading">
      <div className="k-head"><h2 id="training-heading">This week’s training</h2><button type="button" className="k-text" onClick={() => push('/me/training?from=goals')}>Schedule</button></div>
      {!workoutLoading && !workoutError && days.length > 0 && <p className="k-figure">{workouts}<small>of {days.length}</small></p>}
      {!workoutLoading && !workoutError && days.length > 0 && <span className="k-track jn-space" role="progressbar" aria-label="Weekly training days completed" aria-valuemin={0} aria-valuemax={days.length} aria-valuenow={Math.min(workouts, days.length)}><span style={{ width: `${percent}%` }}/></span>}
      <p><strong>{days.length ? `${days.length} ${days.length === 1 ? 'day' : 'days'} planned` : 'Set your training days'}</strong></p>
      <p className="jn-muted">{days.length ? days.map(day => day.slice(0, 3)).join(' · ') : 'Choose a weekly schedule that works for you.'}</p>
      {!workoutLoading && !workoutError && days.length > 0 && <>
        <div className="jn-week" aria-label="This week’s planned and completed training days">{TRAINING_DAYS.map((day, index) => { const date = new Date(weekStart); date.setDate(date.getDate() + index); const completed = !!summary?.trainingDates.includes(formatLocalDate(date)); const planned = days.includes(day.value); const today = formatLocalDate(date) === formatLocalDate(); return <div key={day.value} className={`jn-day${completed ? ' is-complete' : planned ? ' is-planned' : ''}${today ? ' is-today' : ''}`} aria-label={`${day.value}${today ? ' (today)' : ''}: ${completed ? 'workout completed' : planned ? 'planned' : 'not planned'}`}><i>{completed && <Icon name="check" size={16}/>}</i><span>{day.label.slice(0, 1)}</span></div>; })}</div>
        <p className="jn-legend"><span><i className="is-complete"/> Completed</span><span><i className="is-planned"/> Planned</span></p>
      </>}
      {workoutLoading && <p role="status" className="k-note">Loading training activity…</p>}{workoutError && <p role="alert" className="k-notice is-danger">Training activity couldn’t be loaded. <button type="button" className="k-text" onClick={() => void refreshWorkouts()}>Retry</button></p>}
    </section>

    <section className="k-block" aria-labelledby="checkins-heading">
      <div className="k-head"><h2 id="checkins-heading">Recent check-ins</h2><button type="button" className="k-text" onClick={() => push('/progress?from=goals')}>View all</button></div>
      <div aria-busy={loading}>{loading ? <p role="status" className="k-note">Loading your check-ins…</p> : error ? <p role="alert" className="k-notice is-danger">Your check-ins couldn’t be loaded. <button type="button" className="k-text" onClick={() => void refresh()}>Retry</button></p> : ordered.length ? <ol className="jn-timeline">{ordered.slice(0, 3).map((entry, index) => <li key={entry._id}><div><strong>{index === 0 ? 'Latest check-in' : 'Weight check-in'}</strong><small>{shortDate(entry.measuredAt ?? entry.date)}</small></div><b>{Number(Number(entry.value).toFixed(1))} <small>{entry.unit}</small></b></li>)}</ol> : <div className="k-empty"><strong>Your first check-in starts here</strong><button type="button" className="k-text" onClick={() => setWeightOpen(true)}>Log weight</button></div>}</div>
    </section>
    {weightOpen && <WeightModal profile={profile} onClose={() => setWeightOpen(false)} onSaved={message => { setWeightOpen(false); setWeightNotice(message); void refresh(); void refreshProfile(); }}/>}
  </div>;
}
