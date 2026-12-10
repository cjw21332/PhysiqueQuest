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
export default function CoachPlan({ profile, onStart }: { profile: Profile; onStart: (exercises: CoachExercise[], title?: string) => void }) {
  const { plan, loading, error, refresh } = useCoachPlan(profile as unknown as Record<string, unknown>);
  const ctx = useTrainingContext(profile);
  const online = useBackendConnection();
  const { workouts } = useWorkoutHistory();
  const [selectedDay, setSelectedDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [editing, setEditing] = useState(false);
  const [weights, setWeights] = useState<WeightDisplay>('logged');
  useEffect(() => setWeights(readWeightDisplay()), []);
  const chooseWeights = (value: WeightDisplay) => { setWeights(value); saveWeightDisplay(value); };

  if (loading) return <div className="cq-today"><div className="profile-load-state" role="status" aria-label="Loading plan" aria-busy="true"><div className="section-placeholder" aria-hidden="true" /></div></div>;
  if (error || !plan) return <div className="cq-today"><div className="profile-load-state" role="alert"><h2>Could not load your plan</h2><p>{error || 'Your profile is required to build a plan.'}</p><button type="button" onClick={() => void refresh()}>Try again</button></div></div>;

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

  return <div className="cq-today">
    <section className="cq-week" aria-label="This week">
      <div className="cq-week-head">{plan.weekLabel}</div>
      <div className="cq-week-grid">{plan.days.map((day, index) => {
        const date = new Date(monday); date.setDate(monday.getDate() + index);
        const done = doneDates.has(formatLocalDate(date));
        const missed = !done && day.isWorkoutDay && index < todayIndex;
        return <button type="button" key={day.index} disabled={editing} aria-pressed={selectedDay === index} className={`cq-day day-button ${selectedDay === index ? 'selected' : ''} ${day.isWorkoutDay ? 'has-session' : ''} ${index === todayIndex ? 'is-today' : ''} ${done ? 'is-done' : missed ? 'is-missed' : ''}`} aria-label={`${day.name}, ${done ? 'workout done' : missed ? 'workout missed' : day.isWorkoutDay ? 'workout day' : 'recovery day'}`} onClick={() => setSelectedDay(index)}>
          <span className="day-label">{day.name.slice(0, 2)}</span><b>{date.getDate()}</b>{done ? <span className="day-check" aria-hidden="true"><Icon name="check" size={11}/></span> : <span className="day-dot" aria-hidden="true" />}
        </button>;
      })}</div>
    </section>

    {editing && currentDay && plan.programVersion ? <ProgramDayEditor key={currentDay.index} day={currentDay} version={plan.programVersion} onCancel={() => setEditing(false)} onSaved={async () => { await refresh(); setEditing(false); }}/> : <>
      {isWorkoutDay ? <>
        <section className="cq-hero">
          <div className="cq-hero-top">
            <span className="cq-hero-label">{selectedDay === todayIndex ? 'Today' : currentDay?.name ?? 'Selected day'}</span>
            <button type="button" className="cq-hero-edit" onClick={() => setEditing(true)} disabled={!plan.programVersion || !online} title={online ? undefined : 'Needs an internet connection'}><Icon name="edit" size={14}/>Edit day</button>
          </div>
          <h3 className="cq-hero-title">{titleCase(currentDay.title)}</h3>
          <div className="cq-hero-meta">
            <span><Icon name="clock" size={14}/>{plan.duration}</span>
            <span><Icon name="dumbbell" size={14}/>{rows.length} exercises</span>
            {totalSets > 0 && <span><Icon name="sets" size={14}/>{totalSets} sets</span>}
          </div>
          {focus.length > 0 && <div className="cq-hero-focus" aria-label="Muscle focus">{focus.map(muscle => <span key={muscle}>{titleCase(muscle)}</span>)}</div>}
          {currentDay.equipmentLabel && <p className="cq-hero-equipment">{currentDay.equipmentLabel}</p>}
          <button type="button" className="cq-start primary" disabled={!rows.length || !plan.libraryReady} onClick={() => onStart(rows.map(row => row.session), currentDay.title)}><Icon name="play" size={18} />Start session</button>
        </section>
        {catchUp && <section className="cq-catchup" aria-labelledby="cq-catchup-title">
          <div className="cq-catchup-head">
            <span className="cq-catchup-icon" aria-hidden="true"><Icon name="catch-up" size={18}/></span>
            <div><h3 id="cq-catchup-title">Catch up on {missedNames}</h3><p>Missed this week. Today can cover {catchUp.missed.length > 1 ? 'them' : 'it'} without changing your program.</p></div>
          </div>
          <details className="cq-catchup-list">
            <summary>{catchUp.exercises.length} lifts · {catchUp.totalSets} sets<Icon name="chevron-down" size={16}/></summary>
            <p className="cq-catchup-why">Compound lifts first, at least 2 sets each, with 2–3 min rest so fatigue stays in check. The rest of the week stays the same.</p>
            <ol>{catchUp.exercises.map(exercise => <li key={exercise.exerciseId}><b>{titleCase(exercise.name)}</b><span>{convertWeightsInText(exercise.prescription ?? '', weights)}</span><small>{exercise.catchUpFrom ? `From ${titleCase(exercise.catchUpFrom)}` : 'Today'}</small></li>)}</ol>
          </details>
          <button type="button" className="cq-catchup-start primary" onClick={() => onStart(catchUp.exercises.map(exercise => toRow(exercise).session), catchUp.title)}><Icon name="play" size={16}/>Start catch-up session</button>
        </section>}
        {!plan.libraryReady ? <div><h3>Exercises coming soon</h3><p>Your coach needs published exercises in the library before it can fill this session.</p></div> : <>
          <section aria-label="Suggested exercises">
            {rows.some(row => /\d\s*(kg|lbs?)\b/i.test(`${row.exercise.prescription} ${row.hint.weight !== undefined ? formatLoad(row.hint) : ''}`)) && <div className="cq-weight-units" role="group" aria-label="Show weights in">
              <span>Show weights in</span>
              {(['logged', 'kg', 'lbs'] as const).map(option => <button type="button" key={option} aria-pressed={weights === option} className={weights === option ? 'active' : ''} onClick={() => chooseWeights(option)}>{option === 'logged' ? 'As logged' : option}</button>)}
            </div>}
            <ol className="cq-exercises cq-compact">{rows.map(({ exercise, hint, rest }, index) => <li key={exercise.exerciseId ?? `${exercise.name}-${index}`} className="cq-exercise exercise-item">
              <span className="cq-ex-num" aria-hidden="true">{index + 1}</span>
              <div className="cq-ex-body">
                <strong>{titleCase(exercise.name)}</strong>
                <span className="cq-ex-dose">{convertWeightsInText(exercise.prescription || plan.sets, weights)}{!hasLoad(exercise.prescription) && hint.weight !== undefined && <> · <span className="cq-suggested">{convertWeightsInText(formatLoad(hint), weights)}</span></>}</span>
                <span className="cq-ex-tags">{[exercise.targetMuscle, exercise.equipment && equipmentLabel(exercise.equipment)].filter(Boolean).map(tag => <i key={tag}>{titleCase(tag as string)}</i>)}<i className="cq-ex-rest" aria-label={`Rest ${formatRest(rest.restSets)} between sets${rest.restNext !== rest.restSets ? `, ${formatRest(rest.restNext)} before next exercise` : ''}`}><Icon name="clock" size={11}/>{formatRest(rest.restSets)}{rest.restNext !== rest.restSets ? ` · ${formatRest(rest.restNext)} next` : ''}</i></span>
                {exercise.feedbackTip && <details className="cq-ex-feedback"><summary><Icon name="coach-wand" size={13}/><span>{convertWeightsInText(exercise.feedbackTip, weights)}</span></summary><p>{convertWeightsInText(exercise.feedbackTip, weights)}</p></details>}
              </div>
              {/* Manual is the default, so only camera-tracked exercises get a badge. */}
              {exercise.tracking === 'AI tracked' && <span className="cq-badge">AI tracked</span>}
            </li>)}</ol>
          </section>
          {rows.some(row => row.hint.weight !== undefined) && <p className="cq-fineprint">Suggested weights are starting points from your profile{ctx.records.length ? ' and logged sets' : ''}. Adjust to how each set feels.</p>}
          {currentDay.formTip && <div className="form-tip-card cq-note"><div className="tip-icon"><Icon name="lightbulb" size={18} /></div><div className="tip-content"><div className="tip-title">Form tip · {currentDay.formTip.exerciseName}</div><div className="tip-text">{currentDay.formTip.text}</div></div></div>}
          {!rows.length && <p className="coach-plan-note">No matching exercises are available for this day. Check your preferences or browse the library.</p>}
          {!!rows.length && currentDay.availabilityNote && <p className="coach-plan-note">{currentDay.availabilityNote}</p>}
          {plan.ageNote && <p className="coach-plan-note" role="note">{plan.ageNote}</p>}
          {plan.intensityNote && <p className="coach-plan-note" role="note">{plan.intensityNote}</p>}
        </>}
      </> : <section className="cq-rest">
        <span className="cq-rest-icon" aria-hidden="true"><Icon name="sun" size={22}/></span>
        <h3>{currentDay?.title ?? 'Rest day'}</h3>
        <p>No workout scheduled for this day. Recovery is part of the plan; the Programs tab has sessions if you want to train.</p>
        <div className="cq-rest-actions"><button type="button" className="secondary" onClick={() => setEditing(true)} disabled={!plan.programVersion || !online} title={online ? undefined : 'Needs an internet connection'}>Edit day</button></div>
      </section>}
    </>}
  </div>;
}
