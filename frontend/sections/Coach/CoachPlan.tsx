'use client';
import { titleCase } from '../../lib/titleCase';
import { equipmentLabel } from '../../lib/equipment';
import { formatLocalDate } from '../../lib/localDate.mjs';

import { useEffect, useState } from 'react';
import { convertWeightsInText, readWeightDisplay, saveWeightDisplay, type WeightDisplay } from '../../lib/weightDisplay';
import { Icon } from '../Home/icons';
import { useBackendConnection } from '../../hooks/useBackendConnection';
import type { Profile } from '../Home/types';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import type { CoachExercise } from '../../lib/api';
import { formatLoad, formatRest, restWithPreference, suggestFor } from '../../lib/programSuggest';
import ProgramDayEditor from './ProgramDayEditor';
import { useTrainingContext } from '../../hooks/useTrainingContext';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { catchUpSession } from '../../lib/catchUp';

const hasLoad = (prescription = '') => /(?:@|·)\s*(?:[A-Za-z][A-Za-z .-]{0,30}?\s*\+\s*)?\d+(?:\.\d+)?\s*(?:kg|lbs?)\b/i.test(prescription);

// Programs and the exercise library are reached through the Coach tabs above this view.
export default function CoachPlan({ profile, checking, resumable, onStart }: { profile: Profile; checking: boolean; resumable: boolean; onStart: (exercises: CoachExercise[], title?: string) => void }) {
  const { plan, loading, error, refresh } = useCoachPlan(profile as unknown as Record<string, unknown>);
  const ctx = useTrainingContext(profile);
  const online = useBackendConnection();
  const { workouts } = useWorkoutHistory();
  const [selectedDay, setSelectedDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [editing, setEditing] = useState(false);
  const [weights, setWeights] = useState<WeightDisplay>('logged');
  useEffect(() => setWeights(readWeightDisplay()), []);
  const chooseWeights = (value: WeightDisplay) => { setWeights(value); saveWeightDisplay(value); };

  if (loading) return <div className="ch-stack" role="status" aria-label="Loading plan" aria-busy="true"><span className="k-skel"/><span className="k-skel ch-skel-hero"/><span className="k-skel ch-skel-list"/></div>;
  if (error || !plan) return <div className="k-empty" role="alert"><strong>Could not load your plan</strong><p>{error || 'Your profile is required to build a plan.'}</p><button type="button" className="k-text" onClick={() => void refresh()}>Try again</button></div>;

  const currentDay = plan.days[selectedDay] ?? plan.days[0];
  const todayIndex = (new Date().getDay() + 6) % 7;
  const monday = new Date(); monday.setDate(monday.getDate() - todayIndex);
  const isWorkoutDay = currentDay?.isWorkoutDay ?? false;
  const toRow = (exercise: CoachExercise) => {
    const [, sets, reps] = exercise.prescription?.match(/^(\d+)\s*[×x]\s*(\d+(?:-\d+)?(?:\s*s\b)?)/i) ?? [];
    const hint = suggestFor(exercise, ctx, {}, { sets: sets ? Number(sets) : undefined, reps });
    const prescription = hasLoad(exercise.prescription) || hint.weight === undefined ? exercise.prescription : `${exercise.prescription || plan.sets} @ ${hint.weight} ${hint.unit}`;
    const rest = restWithPreference(exercise.restBetweenSets ?? hint.restSets, exercise.restAfterExercise ?? hint.restNext, profile.restSeconds);
    return { exercise, hint, rest, session: { ...exercise, prescription, restBetweenSets: rest.restSets, restAfterExercise: rest.restNext } as CoachExercise };
  };
  const rows = (currentDay?.exercises ?? []).map(toRow);
  // Missed training days this week fold into today's session; the saved program is untouched.
  const catchUp = selectedDay === todayIndex && plan.libraryReady ? catchUpSession(plan.days, workouts, plan.duration) : null;
  const missedNames = catchUp ? catchUp.missed.map(day => titleCase(day.title)).join(', ').replace(/, ([^,]*)$/, ' and $1') : '';
  const totalSets = rows.reduce((sum, row) => sum + row.hint.sets, 0);
  const doneDates = new Set(workouts.filter(workout => workout.status === 'completed').map(workout => formatLocalDate(new Date(workout.startedAt))));
  const focus = [...new Set(rows.map(row => row.exercise.targetMuscle).filter(Boolean) as string[])].slice(0, 3);

  const editButton = <button type="button" className="k-text" onClick={() => setEditing(true)} disabled={!plan.programVersion || !online} title={online ? undefined : 'Needs an internet connection'}>Edit day</button>;
  return <>
    <section className="ch-week" aria-label="This week">{plan.days.map((day, index) => {
      const date = new Date(monday); date.setDate(monday.getDate() + index);
      const done = doneDates.has(formatLocalDate(date));
      const missed = !done && day.isWorkoutDay && index < todayIndex;
      return <button type="button" key={day.index} disabled={editing} aria-pressed={selectedDay === index} className={`ch-day ${index === todayIndex ? 'is-today' : ''} ${done ? 'is-done' : missed ? 'is-missed' : day.isWorkoutDay ? 'is-planned' : ''}`} aria-label={`${day.name}, ${done ? 'workout done' : missed ? 'workout missed' : day.isWorkoutDay ? 'workout day' : 'recovery day'}`} onClick={() => setSelectedDay(index)}>
        <span>{day.name.slice(0, 2)}</span><b>{date.getDate()}</b><i aria-hidden="true">{done && <Icon name="check" size={14}/>}</i>
      </button>;
    })}</section>

    {editing && currentDay && plan.programVersion ? <ProgramDayEditor key={currentDay.index} day={currentDay} version={plan.programVersion} onCancel={() => setEditing(false)} onSaved={async () => { await refresh(); setEditing(false); }}/> : isWorkoutDay ? <div className="ch-today k-enter" key={selectedDay}>
      <div className="ch-lead">
        <section className="ch-hero">
          <div className="k-head"><span>{selectedDay === todayIndex ? 'Today' : currentDay?.name ?? 'Selected day'}</span>{editButton}</div>
          <h3 className="ch-title">{titleCase(currentDay.title)}</h3>
          {focus.length > 0 && <p className="ch-focus" aria-label="Muscle focus">{focus.map(muscle => titleCase(muscle)).join(', ')}</p>}
          <dl className="ch-stats">
            <div><dt>Time</dt><dd>{plan.duration}</dd></div>
            <div><dt>Exercises</dt><dd>{rows.length}</dd></div>
            {totalSets > 0 && <div><dt>Sets</dt><dd>{totalSets}</dd></div>}
          </dl>
          <button type="button" className={`pq-button ${resumable ? '' : 'is-primary'}`} disabled={checking || !rows.length || !plan.libraryReady} onClick={() => onStart(rows.map(row => row.session), currentDay.title)}>{checking ? 'Checking saved workout…' : 'Start session'}</button>
          {currentDay.equipmentLabel && <p className="k-note ch-equipment">{currentDay.equipmentLabel}</p>}
        </section>
        {catchUp && <section className="k-group ch-catchup" aria-labelledby="ch-catchup-title">
          <details>
            <summary className="k-row"><span className="k-grow"><strong id="ch-catchup-title" role="heading" aria-level={3}>Catch up on {missedNames}</strong><small>{catchUp.exercises.length} lifts · {catchUp.totalSets} sets. Your program stays the same.</small></span><Icon name="chevron-down" size={20}/></summary>
            <ol>{catchUp.exercises.map(exercise => <li key={exercise.exerciseId}><span><b>{titleCase(exercise.name)}</b><small>{exercise.catchUpFrom ? `From ${titleCase(exercise.catchUpFrom)}` : 'Today'}</small></span><span>{convertWeightsInText(exercise.prescription ?? '', weights)}</span></li>)}</ol>
          </details>
          <button type="button" className="k-text" onClick={() => onStart(catchUp.exercises.map(exercise => toRow(exercise).session), catchUp.title)}>Start catch-up session</button>
        </section>}
      </div>
      {!plan.libraryReady ? <div className="k-empty"><strong>Exercises coming soon</strong></div> : <div className="ch-detail">
        <section aria-label="Suggested exercises">
          <div className="k-head"><h3>Exercises</h3>
            {rows.some(row => /\d\s*(kg|lbs?)\b/i.test(`${row.exercise.prescription} ${row.hint.weight !== undefined ? formatLoad(row.hint) : ''}`)) && <div className="k-seg ch-units" role="group" aria-label="Show weights in">
              {(['logged', 'kg', 'lbs'] as const).map(option => <button type="button" key={option} aria-pressed={weights === option} onClick={() => chooseWeights(option)}>{option === 'logged' ? 'As logged' : option}</button>)}
            </div>}
          </div>
          {rows.length > 0 && <ol className="k-group">{rows.map(({ exercise, hint, rest }, index) => <li key={exercise.exerciseId ?? `${exercise.name}-${index}`} className="ch-exercise">
            <span className="ch-num" aria-hidden="true">{index + 1}</span>
            <div>
              <strong>{titleCase(exercise.name)}</strong>
              <small>{[exercise.targetMuscle, exercise.equipment && equipmentLabel(exercise.equipment)].filter(Boolean).map(tag => titleCase(tag as string)).join(' · ')}{exercise.tracking === 'AI tracked' && ' · AI tracked'}</small>
              <p className="ch-dose"><b>{convertWeightsInText(exercise.prescription || plan.sets, weights)}</b>{!hasLoad(exercise.prescription) && hint.weight !== undefined && <span className="ch-suggested">{convertWeightsInText(formatLoad(hint), weights)}</span>}<span className="ch-rest" aria-label={`Rest ${formatRest(rest.restSets)} between sets${rest.restNext !== rest.restSets ? `, ${formatRest(rest.restNext)} before next exercise` : ''}`}><Icon name="clock" size={14}/>{formatRest(rest.restSets)}{rest.restNext !== rest.restSets ? ` · ${formatRest(rest.restNext)} next` : ''}</span></p>
              {exercise.feedbackTip && <details className="ch-tip"><summary>{convertWeightsInText(exercise.feedbackTip, weights)}</summary></details>}
            </div>
          </li>)}</ol>}
        </section>
        {!rows.length && <p className="k-notice">No matching exercises for this day. Check your preferences.</p>}
        {rows.some(row => row.hint.weight !== undefined) && <p className="k-note">Suggested weights are starting points.</p>}
        {!!rows.length && currentDay.availabilityNote && <p className="k-note">{currentDay.availabilityNote}</p>}
        {plan.ageNote && <p className="k-note" role="note">{plan.ageNote}</p>}
        {plan.intensityNote && <p className="k-note" role="note">{plan.intensityNote}</p>}
        {currentDay.formTip && <aside className="ch-form"><h3>Form tip: {currentDay.formTip.exerciseName}</h3><p>{currentDay.formTip.text}</p></aside>}
      </div>}
    </div> : <section className="ch-hero k-enter" key={selectedDay}>
      <div className="k-head"><span>{selectedDay === todayIndex ? 'Today' : currentDay?.name}</span>{editButton}</div>
      <h3 className="ch-title">{currentDay?.title ?? 'Rest day'}</h3>
      <p className="ch-focus">No workout scheduled.</p>
    </section>}
  </>;
}
