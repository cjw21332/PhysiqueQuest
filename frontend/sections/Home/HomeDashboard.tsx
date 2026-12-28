'use client';
import { useEffect, useState } from 'react';

import { knownNutrientTotal, nutrientTotal } from '../Scan/nutrientTotal';

import { Icon } from './icons';
import Ring from './Ring';
import TabHeader from '../../components/TabHeader';
import { BodyFigure, trainedRegions } from '../../components/BodyMap';
import { IconTile, StatCard } from '../../components/Tone';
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
import { useBackendConnection } from '../../hooks/useBackendConnection';
import { session } from '../../lib/session';
import { useProgress } from '../../hooks/useProgress';
import { useWorkoutSummary } from '../../hooks/useWorkoutSummary';
import { WATER_GOAL_GLASSES, weeklyInsight } from './weeklyInsight';

export default function HomeDashboard({ profile, onNotify }: {
  profile: Profile;
  onNotify: () => void;
}) {
  const { push: navigate } = useRouter();
  const { activity, rankerQuest, loading: activityLoading, error: activityError, refresh: refreshActivity } = useActivity();
  const { meals, water, waterLog, dietaryPlan, loading: nutritionLoading, error: nutritionError, refresh: refreshNutrition } = useNutrition();
  const targets = dietaryPlan ? planTargets(dietaryPlan) : nutritionTargets;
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
  // The connection row above already says why and retries; parts without a saved copy then only say so.
  const connected = useBackendConnection();
  const unsaved = !connected && (!navigator.onLine || Boolean(window.ReactNativeWebView) || Boolean(session.current()?.offlineOnly)) ? 'Not on this phone yet' : '';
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
  const workoutDay = !!todayPlan?.isWorkoutDay && todayPlan.exercises.length > 0;
  const calories = totals.calories ?? knownTotals.calories;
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
    return { index, state, day: date.getDate(), letter: date.toLocaleDateString('en-US', { weekday: 'narrow' }), name: date.toLocaleDateString('en-US', { weekday: 'long' }) };
  });
  const trainedCount = week.filter(day => day.state === 'trained').length, plannedCount = week.filter(day => day.state === 'planned').length;

  const { entries: weights } = useProgress('weight');
  const currentWeight = weights.flatMap(entry => entry.unit === profile.weightUnit && entry.measuredAt ? [{ value: entry.value, at: Date.parse(entry.measuredAt) }] : []).sort((a, b) => a.at - b.at).at(-1)?.value ?? (Number(profile.weight) || null);

  // The ring fills by calories; the parts are where they came from (4, 4 and 9 kcal per gram). One plain part when a macro is unknown.
  const eaten = calories === null || !targets.calories ? 0 : Math.min(1, calories / targets.calories);
  const energy = [(totals.Protein ?? 0) * 4, (totals.Carbs ?? 0) * 4, (totals.Fats ?? 0) * 9], energySum = energy[0] + energy[1] + energy[2];
  const ring = incompleteNutrition || !energySum ? [{ share: eaten }] : ['var(--green)', 'var(--chart-carbs)', 'var(--chart-fat)'].map((color, index) => ({ share: eaten * energy[index] / energySum, color }));

  const regions = trainedRegions(activeWorkout?.exercises ?? (workoutDay ? todayPlan!.exercises : []));
  const exerciseCount = todayPlan?.exercises.length ?? 0;
  // This week's place, for members with a ranking quest. Home asks the server for nothing more, so anyone else sees a way to the ranking.
  const rank = rankerQuest?.live && rankerQuest.live.points > 0 ? rankerQuest.live.rank : null;

  return <div className="k-page is-wide hm">
    <TabHeader as="h1" title="Today">
      <button type="button" className={`k-icon${unread ? ' has-dot' : ''}`} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={onNotify}><Icon name="bell"/></button>
    </TabHeader>

    <ol className="hm-week" aria-label={trainedCount + plannedCount ? `This week: ${trainedCount} of ${trainedCount + plannedCount} workouts done` : 'This week: no workouts planned'}>{week.map(day => <li key={day.index} className={`is-${day.state}`} aria-current={day.index === todayIndex ? 'date' : undefined}>
      <span aria-hidden="true">{day.letter}</span><b aria-hidden="true" suppressHydrationWarning>{day.day}</b><i aria-hidden="true">{day.state === 'trained' && <Icon name="check" size={14}/>}</i><span className="visually-hidden">{day.name} {day.day}: {day.state}</span>
    </li>)}</ol>

    <div className="hm-grid">
      <section className="hm-hero" aria-label="Today's session">
        {regions.length > 0 && !planError && <div className="hm-figure"><BodyFigure regions={regions} female={profile.gender === 'Female'}/></div>}
        {activeWorkout ? <>
          <div><p>Workout in progress</p><h2>{activeWorkout.routineName || 'Your workout'}</h2>
            {setsPlanned > 0 && <p>{setsLogged} of {setsPlanned} sets logged</p>}</div>
          {setsPlanned > 0 && <span className="k-track" aria-hidden="true"><span style={{ width: `${Math.min(100, setsLogged / setsPlanned * 100)}%` }}/></span>}
          <button type="button" className="pq-button is-light" onClick={() => navigate('/coach')}>Resume workout</button>
        </> : planError && unsaved ? <>
          <div><h2>Today’s plan</h2><p>{unsaved}</p></div>
          <button type="button" className="pq-button is-light" onClick={() => navigate('/coach')}>Open Coach</button>
        </> : planError ? <>
          <div><h2>Your plan did not load</h2><p role="alert">{planError}</p></div>
          <button type="button" className="pq-button is-light" onClick={() => void refreshPlan()}>Try again</button>
        </> : planLoading ? <div role="status"><h2>Loading your plan…</h2></div> : <>
          <div>{trainedToday ? <p>Trained today</p> : todayPlan && !todayPlan.isWorkoutDay && <p>Recovery day</p>}
            <h2>{todayPlan?.title || (plan?.days.length ? 'Your plan is ready' : 'No plan yet')}</h2>
            {workoutDay && <p>{exerciseCount} {exerciseCount === 1 ? 'exercise' : 'exercises'}, {`about ${plan?.duration || profile.duration}`.replaceAll(' ', '\u00a0')}</p>}</div>
          <button type="button" className="pq-button is-light" onClick={() => navigate('/coach')}>{workoutDay && !trainedToday ? 'Start workout' : plan?.days.length ? 'View plan' : 'Open Coach'}</button>
        </>}
      </section>

      <div>
        <section className="hm-food" aria-labelledby="hm-food-title">
          <Ring parts={nutritionError || nutritionLoading ? [] : ring}>{!nutritionError && !nutritionLoading && remaining !== null && <><strong>{Math.abs(remaining).toLocaleString()}</strong><small>{remaining < 0 ? 'kcal over' : 'kcal left'}</small></>}</Ring>
          <div><h2 id="hm-food-title">Food</h2>
            {nutritionError ? unsaved ? <p>{unsaved}</p> : <p role="alert">{nutritionError}</p> : nutritionLoading ? <p role="status">Loading your food…</p>
              : <p>{calories === null ? 'Calories incomplete' : `${Math.round(calories).toLocaleString()} of ${targets.calories.toLocaleString()} kcal`}{!incompleteNutrition && energySum > 0 && <span className="visually-hidden">. Protein {Math.round(totals.Protein!)} g, carbs {Math.round(totals.Carbs!)} g, fat {Math.round(totals.Fats!)} g.</span>}</p>}
            {nutritionError ? !unsaved && <button type="button" className="k-pill" onClick={() => void refreshNutrition()}><Icon name="refresh" size={18}/>Try again</button>
              : <button type="button" className="k-pill" onClick={() => navigate('/scan')}><Icon name="plus" size={18}/>Add food</button>}</div>
        </section>
        {!nutritionError && !nutritionLoading && incompleteNutrition && <p className="k-note">Some foods have no nutrition values, so totals are low. <button type="button" className="k-text" onClick={() => navigate('/scan')}>Review meals</button></p>}
        {!nutritionError && !nutritionLoading && !dietaryPlan && <button type="button" className="k-text hm-plan" onClick={() => navigate('/scan/plan')}>Set your dietary plan</button>}

        <div className="k-stats">
          {activityError ? <StatCard icon="fire" tone="amber" value="Streak" label={unsaved ? 'Not loaded' : 'Try again'} onClick={() => unsaved ? navigate('/quests') : void refreshActivity()}/>
            : <StatCard icon="fire" tone="amber" value={activityLoading ? 'Streak' : `${activity.dayStreak} ${activity.dayStreak === 1 ? 'day' : 'days'}`} label={activityLoading ? 'Loading…' : 'Streak'} onClick={() => navigate('/quests')}/>}
          <StatCard icon="water" tone="sky" value={nutritionLoading || nutritionError ? 'Water' : `${water} of ${WATER_GOAL_GLASSES}`} label={nutritionLoading ? 'Loading…' : nutritionError ? 'Not loaded' : 'Glasses'} onClick={() => navigate('/scan#water-tracker-title')}/>
          <StatCard icon="trophy" tone="violet" value={rank ? `Rank ${rank}` : 'Ranking'} label={rank ? 'This week' : 'See your place'} onClick={() => navigate('/quests/leaderboard')}/>
        </div>

        <div className="k-group hm-links">
          <button type="button" className="k-row td-weight" onClick={() => navigate('/progress')}><IconTile name="trend" tone="green"/><span className="k-grow"><strong>Progress</strong></span>{currentWeight !== null && <span className="k-end">{currentWeight} {profile.weightUnit}</span>}<Icon name="chevron-right" size={20}/></button>
          <button type="button" className="k-row" onClick={() => navigate('/goals')}><IconTile name="goal" tone="amber"/><span className="k-grow"><strong>Goals</strong></span>{profile.goal && <span className="k-end">{profile.goal}</span>}<Icon name="chevron-right" size={20}/></button>
        </div>

        {!nutritionLoading && !nutritionError && (() => {
          const insight = weeklyInsight({ today, meals, water: waterLog, trainingDates: workoutSummary?.trainingDates ?? [], recordDates: (workoutSummary?.personalRecords ?? []).flatMap(record => !record.date ? [] : record.date.includes('T') ? [formatLocalDate(new Date(record.date))] /* timestamps count on the user's local day */ : [record.date.slice(0, 10)]), calorieTarget: targets.calories, proteinTarget: targets.protein });
          // A week with nothing in it has nothing to say.
          if (insight.avgCalories === null && insight.avgProtein === null && !insight.trainingDays && !insight.waterGoalDays) return null;
          return <section className="hm-recent" aria-label="Last 7 days"><details>
            <summary><strong>Last 7 days</strong><Icon name="chevron-down" size={20}/></summary>
            <dl>
              {insight.avgCalories !== null && <div><dt>Average calories</dt><dd>{insight.avgCalories.toLocaleString()}<small> of {insight.calorieTarget.toLocaleString()} kcal</small></dd></div>}
              {insight.avgProtein !== null && <div><dt>Average protein</dt><dd>{insight.avgProtein}<small> of {insight.proteinTarget} g</small></dd></div>}
              <div><dt>Training days</dt><dd>{insight.trainingDays}<small> of 7</small></dd></div>
              <div><dt>Water goal met</dt><dd>{insight.waterGoalDays}<small> of 7 days</small></dd></div>
            </dl>
            {insight.avgCalories !== null && <p className="k-note">Averages use days with logged food.</p>}
          </details></section>;
        })()}
      </div>
    </div>
  </div>;
}
