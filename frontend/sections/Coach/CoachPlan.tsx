'use client';
import { titleCase } from '../../lib/titleCase';
import { formatLocalDate } from '../../lib/localDate.mjs';

import { useEffect, useState } from 'react';
import { convertWeightsInText, readWeightDisplay, saveWeightDisplay, type WeightDisplay } from '../../lib/weightDisplay';
import { Icon } from '../Home/icons';
import { useBackendConnection } from '../../hooks/useBackendConnection';
import type { Profile } from '../Home/types';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import type { CoachExercise, WorkoutSessionRecord } from '../../lib/api';
import { formatLoad, restWithPreference, suggestFor } from '../../lib/programSuggest';
import ProgramDayEditor from './ProgramDayEditor';
import WeekCheckIn from './WeekCheckIn';
import Sheet from '../../components/Sheet';
import { PlanRoute, RestRoute, SavedRoute, savedLead, trained } from './WorkoutRoute';
import { useTrainingContext } from '../../hooks/useTrainingContext';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { catchUpSession } from '../../lib/catchUp';
import { IconTile } from '../../components/Tone';

const hasLoad = (prescription = '') => /(?:@|·)\s*(?:[A-Za-z][A-Za-z .-]{0,30}?\s*\+\s*)?\d+(?:\.\d+)?\s*(?:kg|lbs?)\b/i.test(prescription);

const REOPENS = 'It reopens paused. Inputs you did not save come back only on this device.';

// Programs and the exercise library are reached through the Coach tabs above this view.
export default function CoachPlan({ profile, checking, open, openCamera = false, onResume, starting, onStart, onBrowse, onReport }: { profile: Profile; checking: boolean; /** The saved workout still in progress. */ open?: WorkoutSessionRecord | null; openCamera?: boolean; onResume?: () => void; starting?: boolean; onStart: (exercises: CoachExercise[], title?: string) => void; onBrowse: () => void; onReport: (workout: WorkoutSessionRecord) => void }) {
  const { plan, loading, error, refresh } = useCoachPlan(profile as unknown as Record<string, unknown>);
  const ctx = useTrainingContext(profile);
  const online = useBackendConnection();
  const { workouts } = useWorkoutHistory();
  const [selectedDay, setSelectedDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [editing, setEditing] = useState(false);
  const [options, setOptions] = useState(false);
  const [weights, setWeights] = useState<WeightDisplay>('logged');
  useEffect(() => setWeights(readWeightDisplay()), []);
  const chooseWeights = (value: WeightDisplay) => { setWeights(value); saveWeightDisplay(value); };

  const optionsButton = (dot = false) => <button type="button" className={`k-icon${dot ? ' has-dot' : ''}`} aria-label={`Workout options${dot ? ', missed workout to catch up on' : ''}`} aria-haspopup="dialog" onClick={() => setOptions(true)}><Icon name="more" size={22}/></button>;
  const resumeNote = open && <p className="k-note">{REOPENS}</p>;
  const resumeDock = open && <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={checking || starting} onClick={onResume}>{checking ? 'Checking saved workout…' : starting ? 'Opening…' : 'Resume workout'}</button></div>;
  const message = loading ? <div className="ch-stack" role="status" aria-label="Loading plan" aria-busy="true">{Array.from({ length: 6 }, (_, index) => <span key={index} className="k-skel"/>)}</div>
    : error || !plan ? <div className="k-empty" role="alert"><IconTile name="warning" tone="red"/><strong>Could not load your plan</strong><p>{error || 'Your profile is required to build a plan.'}</p><button type="button" className={`pq-button${open ? '' : ' is-primary'}`} onClick={() => void refresh()}>Try again</button></div>
    : !plan.days.length ? <div className="k-empty ch-hero"><IconTile name="dumbbell" tone="green"/><strong>No plan yet</strong><p>Pick a program, or build your own.</p><button type="button" className={`pq-button${open ? '' : ' is-primary'}`} onClick={onBrowse}>Browse programs</button></div> : null;
  const openView = open && <>
    <section className="ch-hero"><h2 className="k-big">{titleCase(open.routineName || 'Your workout')}</h2><div className="wr-lead"><p className="k-lead">{savedLead(open)}{openCamera && ', with camera'}</p>{plan && !message && optionsButton()}</div></section>
    <SavedRoute key={open._id} workout={open} weights={weights}/>
  </>;
  // An open workout does not need the plan, so it can always be resumed.
  if (message || !plan) return open ? <><div className="ch-today">{openView}<div className="ch-detail">{resumeNote}{!loading && message}</div></div>{resumeDock}</> : message;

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
  const missedNames = catchUp ? [...new Set(catchUp.missed.map(day => titleCase(day.title)))].join(', ').replace(/, ([^,]*)$/, ' and $1') : '';
  const finished = workouts.filter(workout => workout.status === 'completed');
  const dates = plan.days.map((_, index) => { const date = new Date(monday); date.setDate(monday.getDate() + index); return formatLocalDate(date); });
  const doneDates = new Set(finished.map(workout => formatLocalDate(new Date(workout.startedAt))));
  const onToday = selectedDay === todayIndex, openHere = onToday && !!open;
  const doneToday = onToday ? finished.filter(workout => formatLocalDate(new Date(workout.startedAt)) === formatLocalDate(new Date())).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)) : [];
  // An empty workout, or another one such as a lift from the library, leaves the day's own plan still to do.
  const doneHere = openHere ? undefined : doneToday.find(workout => trained(workout) && (!rows.length || rows.some(row => workout.exerciseIds.includes(row.exercise.exerciseId))));
  const doneOther = openHere || doneHere ? undefined : doneToday[0], doneSets = doneOther?.sets?.filter(set => set.status === 'completed').length ?? 0;
  const startable = isWorkoutDay && rows.length > 0 && plan.libraryReady, start = () => onStart(rows.map(row => row.session), currentDay.title);
  const edit = { disabled: !plan.programVersion || !online, title: online ? undefined : 'Needs an internet connection', onClick: () => setEditing(true) };
  // The route lists this week; with nothing left in it, the next workout is in the coming week.
  const nextDay = isWorkoutDay || plan.days.some((day, index) => day.isWorkoutDay && index > selectedDay) ? undefined : [1, 2, 3, 4, 5, 6].map(step => plan.days.find(day => day.index === (selectedDay + step) % 7)).find(day => day?.isWorkoutDay);
  const notes = [open && REOPENS, isWorkoutDay && plan.libraryReady && rows.length > 0 && currentDay.availabilityNote, isWorkoutDay && plan.ageNote, isWorkoutDay && plan.intensityNote].filter((note): note is string => Boolean(note));
  const shown = openHere ? open : doneHere;
  const weighted = shown ? shown.sets?.some(set => set.loadKg !== undefined || set.loadValue !== undefined) || shown.exercises?.some(row => hasLoad(row.prescription))
    : plan.libraryReady && rows.some(row => /\d\s*(kg|lbs?)\b/i.test(`${row.exercise.prescription} ${row.hint.weight !== undefined ? formatLoad(row.hint) : ''}`));

  return <>
    <section className="ch-week" aria-label="This week">{plan.days.map((day, index) => {
      const done = doneDates.has(dates[index]);
      const missed = !done && day.isWorkoutDay && index < todayIndex;
      return <button type="button" key={day.index} disabled={editing} aria-pressed={selectedDay === index} className={`ch-day ${index === todayIndex ? 'is-today' : ''} ${done ? 'is-done' : missed ? 'is-missed' : day.isWorkoutDay ? 'is-planned' : ''}`} aria-label={`${day.name}, ${done ? 'workout done' : missed ? 'workout missed' : day.isWorkoutDay ? 'workout day' : 'recovery day'}`} onClick={() => setSelectedDay(index)}>
        <span>{day.name.slice(0, 1)}</span><b>{Number(dates[index].slice(-2))}</b><i aria-hidden="true">{done && <Icon name="check" size={14}/>}</i>
      </button>;
    })}</section>

    {editing && currentDay && plan.programVersion ? <ProgramDayEditor key={currentDay.index} day={currentDay} version={plan.programVersion} onCancel={() => setEditing(false)} onSaved={async () => { await refresh(); setEditing(false); }}/> : <>
      <div className="ch-today k-enter" key={selectedDay}>
        {openHere ? openView : <>
          <section className="ch-hero">
            {doneOther && <p className="ch-done"><Icon name="check-circle" size={20}/>Done today{doneSets > 0 && `, ${doneSets} ${doneSets === 1 ? 'set' : 'sets'}`}<button type="button" className="k-text" onClick={() => onReport(doneOther)}>See report</button></p>}
            <h2 className="k-big">{doneHere ? titleCase(doneHere.routineName || currentDay.title) : isWorkoutDay ? titleCase(currentDay.title) : currentDay?.title || 'Rest day'}</h2>
            <div className="wr-lead"><p className="k-lead">{doneHere ? savedLead(doneHere) : isWorkoutDay
              ? [onToday ? rows.length > 0 && `${rows.length} ${rows.length === 1 ? 'exercise' : 'exercises'}` : currentDay?.name, rows.length > 0 && plan.duration && `about ${plan.duration.replaceAll(' ', '\u00a0')}`].filter(Boolean).join(', ')
              : 'Your muscles grow while you rest'}</p>
              {optionsButton(!!catchUp)}</div>
          </section>
          {doneHere ? <SavedRoute key={doneHere._id} workout={doneHere} weights={weights}/>
            : !isWorkoutDay ? <RestRoute days={plan.days} dates={dates} selected={selectedDay} today={todayIndex} finished={finished} onDay={setSelectedDay} onReport={onReport}/>
            : !plan.libraryReady ? <div className="k-empty"><strong>Exercises coming soon</strong></div>
            : rows.length ? <PlanRoute rows={rows} sets={plan.sets} weights={weights} edit={edit} tip={currentDay.formTip}/>
            : <p className="k-notice">No matching exercises for this day. Check your preferences.</p>}
        </>}

        {nextDay && <div className="k-group ch-more">
          <button type="button" className="k-row" onClick={() => setSelectedDay(plan.days.indexOf(nextDay))}><IconTile name="tab-coach" tone="green"/><span className="k-grow"><strong>{titleCase(nextDay.title)}</strong><small>Next workout, {nextDay.name}</small></span><Icon name="chevron-right" size={20}/></button>
        </div>}
      </div>
      {options && <Sheet title="Workout options" onClose={() => setOptions(false)}>
        <div className="k-group">
          <button type="button" className="k-row" disabled={edit.disabled} onClick={() => { setOptions(false); edit.onClick(); }}><IconTile name="edit" tone="green"/><span className="k-grow"><strong>Edit day</strong>{edit.title && <small>{edit.title}</small>}</span><Icon name="chevron-right" size={20}/></button>
          {doneHere && !open && startable && <button type="button" className="k-row" disabled={checking || starting} onClick={() => { setOptions(false); start(); }}><IconTile name="retake" tone="green"/><span className="k-grow"><strong>Start again</strong><small>{titleCase(currentDay.title)}</small></span><Icon name="chevron-right" size={20}/></button>}
          {catchUp && <section aria-labelledby="ch-catchup-title"><details className="ch-more-fold">
            <summary className="k-row"><IconTile name="catch-up" tone="green"/><span className="k-grow"><strong id="ch-catchup-title" role="heading" aria-level={3}>Catch up on {missedNames}</strong><small>{catchUp.exercises.length} lifts, {catchUp.totalSets} sets</small></span><Icon name="chevron-down" size={20}/></summary>
            <div><ol>{catchUp.exercises.map(exercise => <li key={exercise.exerciseId}><span><b>{titleCase(exercise.name)}</b><small>{exercise.catchUpFrom ? `From ${titleCase(exercise.catchUpFrom)}` : 'Today'}</small></span><span>{convertWeightsInText(exercise.prescription ?? '', weights)}</span></li>)}</ol>
              <p className="k-note">Your program stays the same.</p>
              <button type="button" className="k-pill" disabled={starting} onClick={() => { setOptions(false); onStart(catchUp.exercises.map(exercise => toRow(exercise).session), catchUp.title); }}>Start catch-up workout</button></div>
          </details></section>}
          <WeekCheckIn plannedDays={plan.days.filter(day => day.isWorkoutDay).length}/>
        </div>
        {weighted && <><h3 className="k-label">Show weights in</h3><div className="k-seg" role="group" aria-label="Show weights in">
            {(['logged', 'kg', 'lbs'] as const).map(option => <button type="button" key={option} aria-pressed={weights === option} onClick={() => chooseWeights(option)}>{option === 'logged' ? 'As logged' : option}</button>)}
          </div></>}
        {notes.length > 0 && <><h3 className="k-label">About this workout</h3>{notes.map(note => <p className="k-note" key={note}>{note}</p>)}</>}
      </Sheet>}
      {open ? resumeDock : doneHere ? <div className="k-dock"><button type="button" className="pq-button is-primary" onClick={() => onReport(doneHere)}>See report</button></div>
        : isWorkoutDay && <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={checking || starting || !startable} onClick={start}>{checking ? 'Checking saved workout…' : starting ? 'Starting…' : 'Start workout'}</button></div>}
    </>}
  </>;
}
