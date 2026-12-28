'use client';
import './workout-route.css';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Moon } from 'lucide-react';
import ExerciseThumb from '../../components/ExerciseThumb';
import { useActivity } from '../../hooks/useActivity';
import { useExerciseMedia } from '../../hooks/useExerciseMedia';
import type { CoachDay, CoachExercise, WorkoutSessionRecord } from '../../lib/api';
import { equipmentLabel } from '../../lib/equipment';
import { formatLocalDate } from '../../lib/localDate.mjs';
import { formatLoad, formatRest, type Suggestion } from '../../lib/programSuggest';
import { titleCase } from '../../lib/titleCase';
import { warmupRoutine } from '../../lib/warmup';
import { convertWeightsInText, type WeightDisplay } from '../../lib/weightDisplay';
import { minutesLeft, minutesTaken, routeStops } from '../../lib/workoutRoute';
import { Icon } from '../Home/icons';
import ExerciseGuide from './ExerciseGuide';
import { muscleLabel } from './programModel';

type Stop = {
  key: string; title: string; state: 'done' | 'now' | 'next';
  /** An exercise shows its picture and opens its demo and guide; anything else shows an icon. */
  exercise?: { id: string; equipment: string }; icon?: ReactNode;
  /** Small line above the title of the green card. */
  eyebrow?: string; note?: ReactNode; openNote?: string; end?: ReactNode; bars?: { done: number; target: number };
  skipped?: boolean; goal?: boolean; facts?: ReactNode; onClick?: () => void;
};
export type EditDay = { disabled: boolean; title?: string; onClick: () => void };
type PlanRow = { exercise: CoachExercise; hint: Suggestion; rest: { restSets: number; restNext: number } };

const FLAG = <Icon name="flag" size={26}/>;
const LOAD = /\s*(?:@|·)\s*((?:[A-Za-z][A-Za-z .-]{0,30}?\s*\+\s*)?\d+(?:\.\d+)?\s*(?:kg|lbs?)\b.*)$/i;
/** "3 × 10 @ 60 kg" as "3 sets of 10" and "60 kg"; anything else stays as it was written. */
const readDose = (prescription: string) => {
  const load = prescription.match(LOAD)?.[1], work = prescription.replace(LOAD, ''), [, sets, reps] = work.match(/^(\d+)\s*[×x]\s*(.+)$/i) ?? [];
  return { work: sets ? `${sets} ${sets === '1' ? 'set' : 'sets'} of ${reps}` : work, load };
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const workingSets = (workout: WorkoutSessionRecord) => workout.sets?.filter(set => set.status === 'completed' && set.setType !== 'warmup').length ?? 0;

/** False for a workout ended with nothing logged; old records without a set list count as trained. */
export const trained = (workout: WorkoutSessionRecord) => !workout.sets || workout.sets.some(set => set.status === 'completed');

/** The opened stop's demo. People who asked for less motion get the still picture; the guide lets them play it. */
function Demo({ url, name }: { url?: string; name: string }) {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [failed, setFailed] = useState('');
  return <div className="wr-demo">{url && !still && failed !== url ? <img src={url} alt={`Demonstration of ${name}`} onError={() => setFailed(url)}/> : <ExerciseThumb url={failed === url ? undefined : url}/>}</div>;
}

function Route({ label, stops, edit }: { label: string; stops: Stop[]; edit?: EditDay }) {
  const media = useExerciseMedia(stops.flatMap(stop => stop.exercise ? [{ id: stop.exercise.id, name: stop.title, equipment: stop.exercise.equipment }] : []));
  const [open, setOpen] = useState<string | null>(null);
  const [guide, setGuide] = useState<Stop | null>(null);
  const opened = useRef<HTMLLIElement>(null);
  useEffect(() => { if (open) opened.current?.scrollIntoView({ block: 'nearest' }); }, [open]);
  // On a short screen an open workout's current stop can start below the docked button.
  const route = useRef<HTMLOListElement>(null), resumes = stops.some(stop => stop.state === 'now' && stop.bars);
  useEffect(() => { if (resumes) route.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [resumes]);
  return <>
    <ol ref={route} className="wr-route" aria-label={label}>{stops.map(stop => {
      const { exercise, bars } = stop, isOpen = open === stop.key, opens = Boolean(exercise || stop.facts);
      const row = <>
        <span className="wr-node" aria-hidden="true">
          {exercise ? <ExerciseThumb url={media[exercise.id]}/> : stop.icon}
          {stop.state === 'done' && <i><Icon name={stop.skipped ? 'minus' : 'check'} size={14}/></i>}
        </span>
        <span className="wr-text">
          {stop.eyebrow && <small>{stop.eyebrow} </small>}
          {stop.state === 'done' && !stop.skipped && <span className="visually-hidden">Done: </span>}
          <strong>{stop.title}</strong>
          {stop.note && <small> {isOpen && stop.openNote ? stop.openNote : stop.note}</small>}
          {bars && <><span className="visually-hidden">, {bars.done} of {plural(bars.target, 'set')}</span><span className="wr-bars" aria-hidden="true">{Array.from({ length: bars.target }, (_, index) => <i key={index} className={index < bars.done ? 'is-on' : undefined}/>)}</span></>}
        </span>
        {stop.end && <span className="wr-end"> {stop.end}</span>}
      </>;
      return <li key={stop.key} ref={isOpen ? opened : undefined} aria-current={stop.state === 'now' ? 'step' : undefined} className={`wr-stop is-${stop.state}${exercise ? ' ch-exercise' : ''}${isOpen ? ' is-open' : ''}${stop.goal ? ' is-goal' : ''}`}>
        {opens || stop.onClick ? <button type="button" className="wr-row" aria-expanded={opens ? isOpen : undefined} onClick={stop.onClick ?? (() => setOpen(isOpen ? null : stop.key))}>{row}</button> : <div className="wr-row">{row}</div>}
        {isOpen && <div className="wr-more">
          {exercise && <Demo url={media[exercise.id]} name={stop.title}/>}
          {stop.facts}
          {exercise && <div className="wr-actions">
            <button type="button" className="k-pill" aria-haspopup="dialog" onClick={() => setGuide(stop)}><Icon name="book-open" size={18}/>How to do it</button>
            {edit && <button type="button" className="k-pill" disabled={edit.disabled} title={edit.title} onClick={edit.onClick}><Icon name="edit" size={18}/>Edit</button>}
          </div>}
        </div>}
      </li>;
    })}</ol>
    {guide?.exercise && <ExerciseGuide exerciseId={guide.exercise.id} name={guide.title} equipment={guide.exercise.equipment} onClose={() => setGuide(null)}/>}
  </>;
}

/** The day's workout before it starts: warm-up, each exercise, finish. */
export function PlanRoute({ rows, sets, weights, edit, tip }: { rows: PlanRow[]; sets: string; weights: WeightDisplay; edit: EditDay; tip?: CoachDay['formTip'] }) {
  const warmup = warmupRoutine(rows.map(row => row.exercise));
  return <Route label="Exercises" edit={edit} stops={[
    ...(warmup.length ? [{ key: 'warm-up', title: 'Warm-up', state: 'now', eyebrow: 'Start here', icon: <Icon name="fire" size={26}/>, facts: <ul className="wr-facts wr-moves">{warmup.map(move => <li key={move.name}><span>{move.name}</span><span>{move.dose}</span></li>)}</ul> } satisfies Stop] : []),
    ...rows.map(({ exercise, hint, rest }, index): Stop => {
      const dose = readDose(exercise.prescription || sets || ''), work = convertWeightsInText(dose.work, weights), first = !index && !warmup.length;
      return {
        key: `${exercise.exerciseId}-${index}`, title: titleCase(exercise.name), state: first ? 'now' : 'next', eyebrow: first ? 'Start here' : undefined,
        exercise: { id: exercise.exerciseId, equipment: exercise.equipment }, note: work, openNote: `${work}, rest ${formatRest(rest.restSets)}`,
        end: dose.load ? convertWeightsInText(dose.load, weights) : hint.weight !== undefined && <span className="ch-suggested"><span className="visually-hidden">Suggested </span>{convertWeightsInText(formatLoad(hint), weights)}</span>,
        facts: <div className="wr-facts">
          <p>{[exercise.targetMuscle && muscleLabel(exercise.targetMuscle), exercise.equipment && equipmentLabel(exercise.equipment)].filter(Boolean).map(tag => titleCase(tag as string)).join(', ')}{exercise.tracking === 'AI tracked' && ', the camera can count reps'}</p>
          {rest.restNext !== rest.restSets && <p>Rest {formatRest(rest.restNext)} before the next exercise</p>}
          {!dose.load && hint.weight !== undefined && <p>The weight is a suggestion to start with.</p>}
          {exercise.feedbackTip && <p>{convertWeightsInText(exercise.feedbackTip, weights)}</p>}
          {tip?.exerciseName === exercise.name && <p>{tip.text}</p>}
        </div>,
      };
    }),
    { key: 'finish', title: 'Finish', state: 'next', icon: FLAG, goal: true, note: 'See your report and quest points' },
  ]}/>;
}

/** Sets done, and the points the server has already given for training today; no points while that is unknown. */
function FinishedNote({ sets }: { sets: number }) {
  const { activity, dailyMissions } = useActivity();
  const mission = dailyMissions.find(item => item.key === 'workout');
  // A copy saved yesterday can still say "complete", so today must be among the active days too.
  const points = mission?.complete && !mission.restDay && activity.activityDates?.includes(formatLocalDate()) ? mission.points : 0;
  return <>{[sets > 0 && plural(sets, 'set'), points > 0 && `${points} quest points`].filter(Boolean).join(', ')}</>;
}

/** An open or finished workout, from its own exercises and logged sets. */
export function SavedRoute({ workout, weights }: { workout: WorkoutSessionRecord; weights: WeightDisplay }) {
  const stops = routeStops(workout).map((stop, index): Stop => {
    const saved = workout.exercises?.find(row => row.exerciseId === stop.exerciseId), load = stop.load && convertWeightsInText(stop.load, weights);
    const logged = !stop.doneSets ? stop.skipped ? 'Skipped' : 'Warm-up sets only' : [stop.skipped ? `${stop.doneSets} of ${plural(stop.targetSets, 'set')}` : plural(stop.doneSets, 'set'), load].filter(Boolean).join(', ');
    return {
      key: `${stop.exerciseId}-${index}`, title: titleCase(stop.name), state: stop.state, skipped: stop.skipped, eyebrow: stop.state === 'now' ? 'You are here' : undefined,
      exercise: { id: stop.exerciseId, equipment: saved?.equipment ?? '' },
      note: stop.state === 'done' ? logged : stop.state === 'next' ? convertWeightsInText(readDose(saved?.prescription ?? '').work, weights) || plural(stop.targetSets, 'set') : undefined,
      bars: stop.state === 'now' && stop.targetSets > 0 ? { done: stop.doneSets, target: stop.targetSets } : undefined, end: stop.state === 'done' ? undefined : load,
      facts: <div className="wr-facts">
        {saved?.equipment && <p>{titleCase(equipmentLabel(saved.equipment))}</p>}
        {saved?.restBetweenSets !== undefined && <p>Rest {formatRest(saved.restBetweenSets)} between sets</p>}
      </div>,
    };
  });
  const finished = workout.status === 'completed';
  return <Route label={finished ? 'Finished workout' : 'Workout in progress'} stops={[...stops,
    finished ? { key: 'finish', title: 'Finished', state: 'now', icon: FLAG, note: <FinishedNote sets={workingSets(workout)}/> }
      : stops.some(stop => stop.state === 'now') ? { key: 'finish', title: 'Finish', state: 'next', icon: FLAG, goal: true, note: 'See your report and quest points' }
      // Every set is logged, or an old record has no exercise list.
      : { key: 'finish', title: stops.length ? 'Finish' : 'Workout', state: 'now', icon: FLAG, eyebrow: 'You are here' },
  ]}/>;
}

/** One line under the workout's name: what is left, or how long it took. */
export function savedLead(workout: WorkoutSessionRecord) {
  if (workout.status === 'completed') { const minutes = minutesTaken(workout); return minutes === null ? 'Done today' : `Done in ${minutes} min`; }
  const minutes = minutesLeft(workout);
  return minutes === null ? `${plural(workingSets(workout), 'set')} done` : `About ${minutes} min left`;
}

/** A rest day: the last workout before it, the rest itself, and what the week still holds. */
export function RestRoute({ days, dates, selected, today, finished, onDay, onReport }: { days: CoachDay[]; dates: string[]; selected: number; today: number; finished: WorkoutSessionRecord[]; onDay: (index: number) => void; onReport: (workout: WorkoutSessionRecord) => void }) {
  const dateOf = (workout: WorkoutSessionRecord) => formatLocalDate(new Date(workout.startedAt)), done = new Set(finished.map(dateOf));
  const last = finished.filter(workout => trained(workout) && dateOf(workout) < dates[selected]).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
  const planned = days.map((day, index) => ({ day, index, done: done.has(dates[index]) })).filter(item => item.day.isWorkoutDay);
  const left = planned.filter(item => !item.done && item.index >= today).length;
  const when = (date: Date) => date.toLocaleDateString('en-US', Date.now() - date.getTime() < 6 * 86_400_000 ? { weekday: 'long' } : { month: 'long', day: 'numeric' });
  return <Route label="This week's workouts" stops={[
    ...(last ? [{ key: last._id, title: titleCase(last.routineName || 'Workout'), state: 'done', icon: <Icon name="dumbbell" size={26}/>, note: [when(new Date(last.startedAt)), workingSets(last) > 0 && plural(workingSets(last), 'set')].filter(Boolean).join(', '), onClick: () => onReport(last) } satisfies Stop] : []),
    { key: 'rest', title: 'Rest', state: 'now', icon: <Moon size={26} aria-hidden="true"/>, eyebrow: selected === today ? 'Today' : days[selected].name },
    ...planned.filter(item => item.index > selected).map((item): Stop => ({ key: `day-${item.index}`, title: titleCase(item.day.title), state: item.done ? 'done' : 'next', icon: <Icon name="dumbbell" size={26}/>, note: `${item.day.name}, ${!item.done && item.index < today ? 'missed' : plural(item.day.exercises.length, 'exercise')}`, onClick: () => onDay(item.index) })),
    { key: 'week', title: 'Week done', state: 'next', icon: FLAG, goal: true, note: left ? `${plural(left, 'workout')} to go` : 'No workouts left this week' },
  ]}/>;
}
