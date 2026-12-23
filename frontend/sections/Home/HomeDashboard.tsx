'use client';
import { useEffect, useState } from 'react';

import { knownNutrientTotal, nutrientTotal } from '../Scan/nutrientTotal';

import { Icon } from './icons';
import CalorieProgress from './CalorieProgress';
import { Spark } from '../../components/Charts';
import { useActivity } from '../../hooks/useActivity';
import { useNutrition } from '../../hooks/useNutrition';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { useNotifications } from '../../hooks/useNotifications';
import { useRouter } from 'next/navigation';
import { formatLocalDate } from '../../lib/localDate.mjs';
import type { Profile } from './types';
import './home.css';
import { nutritionTargets } from '../Scan/types';
import { planTargets } from '../Scan/DietaryPlan';
import { useActiveWorkout } from '../../hooks/useActiveWorkout';
import { useProgress } from '../../hooks/useProgress';
import { useWorkoutSummary } from '../../hooks/useWorkoutSummary';
import { weeklyInsight } from './weeklyInsight';

export default function HomeDashboard({ profile, onNotify }: {
  profile: Profile;
  onNotify: () => void;
}) {
  const { push: navigate } = useRouter();
  const { activity, dailyMissions, loading: activityLoading, error: activityError, refresh: refreshActivity } = useActivity();
  const { meals, waterLog, dietaryPlan, loading: nutritionLoading, error: nutritionError, refresh: refreshNutrition } = useNutrition();
  const targets = dietaryPlan ? planTargets(dietaryPlan) : nutritionTargets;
  const macroTargets = { Protein: targets.protein, Carbs: targets.carbs, Fats: targets.fats };
  const { summary: workoutSummary } = useWorkoutSummary();
  const { plan, loading: planLoading, error: planError, refresh: refreshPlan } = useCoachPlan();
  const { items: notifications } = useNotifications();
  const unread = notifications.filter(item => item.unread).length;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refreshDate = () => setNow(new Date());
    const timer = window.setInterval(refreshDate, 60_000);
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshDate);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshDate); document.removeEventListener('visibilitychange', refreshDate); };
  }, []);
  const today = formatLocalDate(now);
  const todayIndex = (now.getDay() + 6) % 7;
  const todayPlan = plan?.days.find(day => day.index === todayIndex);
  const todayMeals = meals.filter(meal => meal.date === today);
  const totals = {
    calories: nutrientTotal(todayMeals, item => item.calories),
    Protein: nutrientTotal(todayMeals, item => item.protein),
    Carbs: nutrientTotal(todayMeals, item => item.carbs),
    Fats: nutrientTotal(todayMeals, item => item.fat),
  };
  const knownTotals = {
    calories: knownNutrientTotal(todayMeals, item => item.calories).total,
    Protein: knownNutrientTotal(todayMeals, item => item.protein).total,
    Carbs: knownNutrientTotal(todayMeals, item => item.carbs).total,
    Fats: knownNutrientTotal(todayMeals, item => item.fat).total,
  };
  const incompleteNutrition = Object.values(totals).some(value => value === null);
  const required = dailyMissions.filter(mission => !mission.bonus);
  const completed = required.filter(mission => mission.complete).length;
  const workoutDay = !!todayPlan?.isWorkoutDay && todayPlan.exercises.length > 0;
  const calories = totals.calories ?? knownTotals.calories;
  const partialCalories = totals.calories === null && knownTotals.calories !== null;
  const remaining = calories === null ? null : Math.round(targets.calories - calories);

  const activeWorkout = useActiveWorkout();
  const setsLogged = activeWorkout?.sets?.filter(set => set.status === 'completed').length ?? 0;
  const setsPlanned = activeWorkout?.exercises?.reduce((sum, row) => sum + row.sets, 0) ?? 0;
  const trainedDates = new Set(workoutSummary?.trainingDates ?? []);
  const trainedToday = trainedDates.has(today);

  // Monday to Sunday of this week: what was trained, what is still planned.
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - todayIndex + index);
    const state = trainedDates.has(formatLocalDate(date)) ? 'trained' : index >= todayIndex && plan?.days.find(day => day.index === index)?.isWorkoutDay ? 'planned' : 'rest';
    return { index, state, letter: date.toLocaleDateString('en-US', { weekday: 'narrow' }), name: date.toLocaleDateString('en-US', { weekday: 'long' }) };
  });
  const trainedCount = week.filter(day => day.state === 'trained').length, plannedCount = week.filter(day => day.state === 'planned').length;

  const { entries: weights, loading: weightLoading, error: weightError } = useProgress('weight');
  const weightLog = weights.flatMap(entry => entry.unit === profile.weightUnit && entry.measuredAt ? [{ value: entry.value, at: Date.parse(entry.measuredAt) }] : []).sort((a, b) => a.at - b.at);
  const currentWeight = weightLog.at(-1)?.value ?? (Number(profile.weight) || null);
  const weightChange = weightLog.length > 1 ? Number((weightLog.at(-1)!.value - weightLog[0].value).toFixed(1)) : null;

  return <div className="td">
    <header className="td-top">
      <div><h1>Today</h1><p suppressHydrationWarning>{now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</p></div>
      <button type="button" className="td-ask" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('physiquequest:open-phiq'))}>Ask Phiq</button>
      <button type="button" className="td-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={onNotify}><Icon name="bell" size={24} />{unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</button>
      <button type="button" className="td-avatar" aria-label="Open profile" onClick={() => navigate('/me')}><img className={profile.photo ? 'user-photo' : undefined} src={profile.photo || '/logo.jpg'} alt="" /></button>
    </header>

    <section className="td-next" aria-label="Today's session">
      {activeWorkout ? <>
        <p className="td-next-label">Workout in progress</p>
        <h2>{activeWorkout.routineName || 'Your workout'}</h2>
        {setsPlanned > 0 && <><p>{setsLogged} of {setsPlanned} sets logged</p><span className="td-next-bar" aria-hidden="true"><i style={{ width: `${setsLogged / setsPlanned * 100}%` }}/></span></>}
        <button type="button" onClick={() => navigate('/coach')}><Icon name="play" size={16}/>Resume workout</button>
      </> : planError ? <>
        <h2>Your plan did not load</h2><p role="alert">{planError}</p>
        <button type="button" onClick={() => void refreshPlan()}>Try again</button>
      </> : <>
        {!planLoading && todayPlan && (!todayPlan.isWorkoutDay || trainedToday) && <p className="td-next-label">{trainedToday ? 'Trained today' : 'Recovery day'}</p>}
        <h2>{planLoading ? 'Preparing your plan…' : todayPlan?.title || 'Your plan is ready'}</h2>
        {!planLoading && workoutDay && <p>{[`${todayPlan!.exercises.length} ${todayPlan!.exercises.length === 1 ? 'exercise' : 'exercises'}`, `About ${plan?.duration || profile.duration}`].join(' · ')}</p>}
        <button type="button" disabled={planLoading} onClick={() => navigate('/coach')}>{workoutDay && !trainedToday ? <><Icon name="play" size={16}/>Start workout</> : 'View plan'}</button>
      </>}
    </section>

    <section className="td-week" aria-label="This week’s training">
      <ol>{week.map(day => <li key={day.index} className={`is-${day.state}`} aria-current={day.index === todayIndex ? 'date' : undefined}>
        <span aria-hidden="true">{day.letter}</span><i aria-hidden="true">{day.state === 'trained' && <Icon name="check" size={16}/>}</i><span className="visually-hidden">{day.name}: {day.state}</span>
      </li>)}</ol>
      <p>{trainedCount + plannedCount ? `${trainedCount} of ${trainedCount + plannedCount} workouts done this week` : 'No workouts planned this week'}</p>
    </section>

    <section className="td-block" aria-labelledby="td-goal-title">
      <div className="td-head"><h2 id="td-goal-title">Goal and progress</h2></div>
      <button type="button" className="td-weight" onClick={() => navigate('/progress')} aria-label={`Weight ${currentWeight === null ? 'not recorded' : `${currentWeight} ${profile.weightUnit}`}. Open progress`}>
        <span><small>Current weight</small><strong>{currentWeight === null ? 'Not set' : <>{currentWeight}<em> {profile.weightUnit}</em></>}</strong>
          <small>{weightError ? 'Weight history did not load' : weightLoading && !weights.length ? 'Loading weight history…' : weightChange === null ? 'Log your weight to see a trend' : weightChange === 0 ? 'No change since your first entry' : `${weightChange > 0 ? 'Up' : 'Down'} ${Math.abs(weightChange)} ${profile.weightUnit} since ${new Date(weightLog[0].at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}</small></span>
        {weightLog.length > 1 && <Spark values={weightLog.map(entry => entry.value)}/>}
      </button>
      <button type="button" className="td-row" onClick={() => navigate('/goals')}><span><b>{profile.goal || 'Set your goal'}</b><small>{profile.targetWeight ? `Target ${profile.targetWeight} ${profile.weightUnit}` : 'Goals and milestones'}</small></span><Icon name="chevron-right" size={20} /></button>
    </section>

    <div className="td-grid">
      <section className="td-block" aria-labelledby="td-nutrition-title">
        <div className="td-head"><h2 id="td-nutrition-title">Nutrition today</h2><button type="button" className="td-link" onClick={() => navigate('/scan')}>Log food</button></div>
        {nutritionError ? <p role="alert" className="td-note">{nutritionError} <button type="button" onClick={() => void refreshNutrition()}>Try again</button></p> : nutritionLoading ? <p role="status" className="td-note">Loading your nutrition…</p> : <>
          {remaining !== null && <p className="td-figure"><strong>{Math.abs(remaining).toLocaleString()}</strong> kcal {remaining < 0 ? 'over' : 'left'}</p>}
          <CalorieProgress line calories={calories} target={targets.calories} partial={partialCalories}/>
          <p className="td-note">{calories === null ? 'Calories incomplete' : calories === 0 ? 'Nothing logged yet' : `${Math.round(calories).toLocaleString()} of ${targets.calories.toLocaleString()} kcal`}</p>
          <div className="td-macros">
            {(Object.keys(macroTargets) as (keyof typeof macroTargets)[]).map(label => <MacroProgress key={label} label={label} value={totals[label]} known={knownTotals[label]} target={macroTargets[label]} />)}
          </div>
          {incompleteNutrition && <p className="td-note">Some foods have no nutrition values, so totals are low. <button type="button" onClick={() => navigate('/scan')}>Review meals</button></p>}
          {!dietaryPlan && <p className="td-note"><button type="button" onClick={() => navigate('/scan/plan')}>Set your dietary plan</button></p>}

        </>}
      </section>

      <section className="td-block" aria-labelledby="td-quests-title">
        <div className="td-head"><h2 id="td-quests-title">Today’s quests</h2><button type="button" className="td-link" onClick={() => navigate('/quests')}>View all</button></div>
        {activityError ? <p role="alert" className="td-note">{activityError} <button type="button" onClick={() => void refreshActivity()}>Try again</button></p> : activityLoading ? <p role="status" className="td-note">Loading your quests…</p> : <>
          {dailyMissions.length ? <><p className="td-note">{completed} of {required.length} done</p><ul className="td-quests">{dailyMissions.map(mission => <MissionRow key={mission.key} title={mission.title} current={mission.progress} total={mission.target} complete={mission.complete} />)}</ul></> : <p className="td-note">No quests available right now.</p>}
          <p className="td-level"><b>Level {activity.level}</b>{activity.dayStreak > 0 && <span>{activity.dayStreak}-day streak</span>}{activity.earnedPoints > 0 && <span>{activity.earnedPoints.toLocaleString()} points today</span>}</p>
        </>}
      </section>

      {!nutritionLoading && !nutritionError && (() => {
        const insight = weeklyInsight({ today, meals, water: waterLog, trainingDates: workoutSummary?.trainingDates ?? [], recordDates: (workoutSummary?.personalRecords ?? []).flatMap(record => !record.date ? [] : record.date.includes('T') ? [formatLocalDate(new Date(record.date))] /* timestamps count on the user's local day */ : [record.date.slice(0, 10)]), calorieTarget: targets.calories, proteinTarget: targets.protein });
        // A week with nothing in it has nothing to say.
        if (insight.avgCalories === null && insight.avgProtein === null && !insight.trainingDays && !insight.waterGoalDays) return null;
        return <section className="td-block" aria-labelledby="td-average-title">
          <div className="td-head"><h2 id="td-average-title">Last 7 days</h2></div>

          <dl>
            {insight.avgCalories !== null && <div><dt>Average calories</dt><dd>{insight.avgCalories.toLocaleString()}<small> of {insight.calorieTarget.toLocaleString()} kcal</small></dd></div>}
            {insight.avgProtein !== null && <div><dt>Average protein</dt><dd>{insight.avgProtein}<small> of {insight.proteinTarget} g</small></dd></div>}
            <div><dt>Training days</dt><dd>{insight.trainingDays}<small> of 7</small></dd></div>
            <div><dt>Water goal met</dt><dd>{insight.waterGoalDays}<small> of 7 days</small></dd></div>
          </dl>
          {insight.avgCalories !== null && <p className="td-note">Averages use days with logged food.</p>}
        </section>;
      })()}
    </div>
  </div>;
}

function MissionRow({ title, current, total, complete }: { title: string; current: number; total: number; complete: boolean }) {
  const percent = total > 0 ? Math.max(0, Math.min(100, current / total * 100)) : 0;
  return <li className={complete ? 'is-done' : ''}>
    <span className="td-quest-mark" aria-hidden="true">{complete && <Icon name="check" size={16}/>}</span>
    <span className="td-quest-copy"><b>{title}</b><small>{complete ? 'Done' : `${current} of ${total}`}</small>
      {!complete && total > 1 && <span className="td-bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(total, Math.max(0, current))} aria-valuetext={`${current} of ${total}`}><span style={{ width: `${percent}%` }}/></span>}</span>
  </li>;
}

function MacroProgress({ label, value, known, target }: { label: string; value: number | null; known: number | null; target: number }) {
  const shown = value ?? known;
  const tone = label.toLowerCase();
  if (shown === null) return <div><span>{label}</span><b>Unavailable</b></div>;
  const percent = Math.min(100, target > 0 ? shown / target * 100 : 0);
  return <div>
    <span>{label}</span>
    <b>{Math.round(shown)}<small>{value === null ? ' g' : ` / ${target} g`}</small></b>
    <div className={`td-bar is-${tone}`} role="progressbar" aria-label={`${label} intake`} aria-valuemin={0} aria-valuemax={target} {...(value === null ? { 'aria-valuetext': `${Math.round(shown)} grams known; total incomplete` } : { 'aria-valuenow': Math.min(target, Math.round(shown)) })}><span style={{ width: `${percent}%` }} /></div>
  </div>;
}
