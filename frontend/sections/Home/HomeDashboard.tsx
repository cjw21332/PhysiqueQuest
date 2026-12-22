'use client';
import { useEffect, useState } from 'react';
import AdditionalNutrition from '../Scan/AdditionalNutrition';
import { knownNutrientTotal, nutrientTotal } from '../Scan/nutrientTotal';

import { Icon } from './icons';
import CalorieProgress from './CalorieProgress';
import { useActivity } from '../../hooks/useActivity';
import { useNutrition } from '../../hooks/useNutrition';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { useNotifications } from '../../hooks/useNotifications';
import { useRouter } from 'next/navigation';
import { formatLocalDate } from '../../lib/localDate.mjs';
import type { Profile } from './types';
import { nutritionTargets } from '../Scan/types';
import { planTargets } from '../Scan/DietaryPlan';
import { useWorkoutSummary } from '../../hooks/useWorkoutSummary';
import { WATER_GOAL_GLASSES, weeklyInsight } from './weeklyInsight';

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
  const levelPercent = activity.nextLevelExp
    ? Math.min(100, activity.currentExp / activity.nextLevelExp * 100)
    : 0;
  const activityValue = (value: string | number) => activityLoading ? '…' : activityError ? '—' : value;
  const workoutDay = !!todayPlan?.isWorkoutDay && todayPlan.exercises.length > 0;
  const calories = totals.calories ?? knownTotals.calories;
  const partialCalories = totals.calories === null && knownTotals.calories !== null;
  const remaining = calories === null ? null : Math.round(targets.calories - calories);

  const tracked = workoutDay && todayPlan!.exercises.some(exercise => exercise.tracking === 'AI tracked');

  return <div className="hm-page hm-dashboard">
    <header className="hm-topbar">
      <div className="hm-topbar-copy">
        <h1>Hi, {profile.name.trim().split(' ')[0] || 'there'}</h1>
        <small suppressHydrationWarning>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</small>
      </div>
      <div className="hm-topbar-actions">
        <button type="button" className="hm-icon-btn" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={onNotify}><Icon name="bell" size={22} />{unread > 0 && <span className="hm-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</button>
        <button type="button" className="hm-avatar" aria-label="Open profile" onClick={() => navigate('/me')}><img className={profile.photo ? 'user-photo' : undefined} src={profile.photo || '/logo.jpg'} alt="" /></button>
      </div>
    </header>

    <section className="hm-hero" aria-label="Today's session">
      <span className="hm-label">{planLoading || planError || !todayPlan || todayPlan.isWorkoutDay ? 'Today’s session' : 'Recovery day'}</span>
      {planError
        ? <p className="hm-inline-error" role="alert">{planError} <button type="button" onClick={() => void refreshPlan()}>Try again</button></p>
        : <h2>{planLoading ? 'Preparing your plan…' : todayPlan?.isWorkoutDay ? todayPlan.title : todayPlan?.title || 'Your plan is ready'}</h2>}
      {!planLoading && !planError && <ul className="hm-hero-meta">
        {workoutDay && <li>{todayPlan!.exercises.length} {todayPlan!.exercises.length === 1 ? 'exercise' : 'exercises'}</li>}
        {todayPlan?.isWorkoutDay && <li>{plan?.duration || profile.duration}</li>}
        <li>{profile.equipment?.[0] || 'Equipment not set'}</li>
        {tracked && <li>AI form tracking</li>}
      </ul>}
      <button type="button" className="hm-btn hm-btn-primary" onClick={() => navigate('/coach')}>{workoutDay ? 'Start workout' : 'View plan'}</button>
    </section>

    <section className="hm-block" aria-labelledby="hm-nutrition-title">
      <div className="hm-block-head">
        <h2 id="hm-nutrition-title">Nutrition today</h2>
        <button type="button" className="hm-link" onClick={() => navigate('/scan')}><Icon name="scan" size={16} />Scan meal</button>
      </div>
      {nutritionError ? <p role="alert" className="hm-state">{nutritionError} <button type="button" onClick={() => void refreshNutrition()}>Try again</button></p> : nutritionLoading ? <p role="status" className="hm-state">Loading your nutrition…</p> : <>
        <p className="hm-figure"><strong>{remaining === null ? '—' : Math.abs(remaining).toLocaleString()}</strong> <span>kcal {remaining !== null && remaining < 0 ? 'over' : 'left'}</span></p>
        <CalorieProgress line calories={calories} target={targets.calories} partial={partialCalories}/>
        <p className="hm-meta">{calories === null ? 'Calories incomplete' : `${Math.round(calories).toLocaleString()} of ${targets.calories.toLocaleString()} kcal`} · {todayMeals.length ? `${todayMeals.length} ${todayMeals.length === 1 ? 'item' : 'items'} logged` : 'nothing logged yet'}</p>
        <div className="hm-macros">
          {(Object.keys(macroTargets) as (keyof typeof macroTargets)[]).map(label => <MacroProgress key={label} label={label} value={totals[label]} known={knownTotals[label]} target={macroTargets[label]} />)}
        </div>
        {incompleteNutrition && <p className="hm-note">Some foods are missing nutrition details. Totals show known values only. <button type="button" onClick={() => navigate('/scan')}>Review meals</button></p>}
        {!dietaryPlan && <p className="hm-note">Using default targets. <button type="button" onClick={() => navigate('/scan/plan')}>Set your dietary plan</button></p>}
        <div className="hm-extra-nutrients"><AdditionalNutrition entries={todayMeals}/></div>
      </>}
    </section>

    <section className="hm-block" aria-labelledby="hm-missions-title">
      <div className="hm-block-head">
        <h2 id="hm-missions-title">Today’s quests {(activityLoading || dailyMissions.length > 0) && <span className="hm-count">{activityLoading ? '…' : `${completed}/${required.length}`}</span>}</h2>
        <button type="button" className="hm-link" onClick={() => navigate('/quests')}>View all</button>
      </div>
      {activityError ? <p role="alert" className="hm-state">{activityError} <button type="button" onClick={() => void refreshActivity()}>Try again</button></p> : activityLoading ? <p role="status" className="hm-state">Loading your quests…</p> : dailyMissions.length ? <ul className="hm-missions">{dailyMissions.map(mission => <MissionRow key={mission.key} title={mission.title} current={mission.progress} total={mission.target} points={mission.points} complete={mission.complete} />)}</ul> : <p className="hm-state">No quests available right now.</p>}
      <dl className="hm-strip" aria-label="Activity summary">
        <div><dt>Level</dt><dd>{activityValue(activity.level)}</dd></div>
        <div><dt>Day streak</dt><dd>{activityValue(activity.dayStreak)}</dd></div>
        <div><dt>Points today</dt><dd>{activityValue(activity.earnedPoints.toLocaleString())}</dd></div>
      </dl>
      {!activityLoading && !activityError && <div className="hm-xp"><div className="hm-bar"><span style={{ width: `${levelPercent}%` }}/></div><p className="hm-meta">{activity.currentExp.toLocaleString()} of {activity.nextLevelExp.toLocaleString()} XP to the next level</p></div>}
    </section>

    {!nutritionLoading && !nutritionError && (() => {
      const week = weeklyInsight({ today, meals, water: waterLog, trainingDates: workoutSummary?.trainingDates ?? [], recordDates: (workoutSummary?.personalRecords ?? []).flatMap(record => !record.date ? [] : record.date.includes('T') ? [formatLocalDate(new Date(record.date))] /* timestamps count on the user's local day */ : [record.date.slice(0, 10)]), calorieTarget: targets.calories, proteinTarget: targets.protein });
      return <section className="hm-block" aria-labelledby="hm-week-title">
        <div className="hm-block-head"><h2 id="hm-week-title">This week</h2></div>
        <dl className="hm-rows">
          <div><dt>Average calories</dt><dd>{week.avgCalories === null ? '—' : week.avgCalories.toLocaleString()}<small> / {week.calorieTarget.toLocaleString()}</small></dd></div>
          <div><dt>Average protein</dt><dd>{week.avgProtein === null ? '—' : `${week.avgProtein} g`}<small> / {week.proteinTarget} g</small></dd></div>
          <div><dt>Training days</dt><dd>{week.trainingDays}<small> / 7</small></dd></div>
          <div><dt>Water goal hit</dt><dd>{week.waterGoalDays}<small> / 7</small></dd></div>
        </dl>
        <p className="hm-weekly-highlight">{week.highlight}</p>
        <p className="hm-meta">Last 7 days, including today. Averages count only days with logged food. Water goal is {WATER_GOAL_GLASSES}+ glasses.</p>
      </section>;
    })()}

    <section className="hm-block" aria-labelledby="hm-journey-title">
      <div className="hm-block-head"><h2 id="hm-journey-title">Your journey</h2></div>
      <div className="hm-links">
        <button type="button" className="hm-row-card" onClick={() => navigate('/goals')}><span className="hm-row-copy"><b>Goals &amp; milestones</b><span>{profile.goal || 'Set up your goal'}{profile.targetWeight ? ` · ${profile.targetWeight} ${profile.weightUnit} target` : ''}</span></span><Icon name="chevron-right" size={18} /></button>
        <button type="button" className="hm-row-card" onClick={() => navigate('/progress')}><span className="hm-row-copy"><b>Progress</b><span>Review saved measurements</span></span><Icon name="chevron-right" size={18} /></button>
      </div>
    </section>
  </div>;
}

/* The row's own hairline fills as the quest progresses. */
function MissionRow({ title, current, total, points, complete }: { title: string; current: number; total: number; points: number; complete: boolean }) {
  const percent = total > 0 ? Math.max(0, Math.min(100, current / total * 100)) : 0;
  return <li className={`hm-mission${complete ? ' is-done' : ''}`}>
    <span className="hm-mission-copy"><b>{title}</b>{points ? <small>+{points} pts</small> : null}</span>
    <strong>{complete ? <><Icon name="check" size={16}/> Done</> : <>{current}<small> / {total}</small></>}</strong>
    <span className="hm-mission-line" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(total, Math.max(0, current))} aria-valuetext={`${current} of ${total}`}><i style={{ width: `${percent}%` }}/></span>
  </li>;
}

function MacroProgress({ label, value, known, target }: { label: string; value: number | null; known: number | null; target: number }) {
  const shown = value ?? known;
  const tone = label.toLowerCase();
  if (shown === null) return <div className="hm-macro"><span className="hm-macro-label">{label}</span><b>Unavailable</b></div>;
  const percent = Math.min(100, target > 0 ? shown / target * 100 : 0);
  return <div className="hm-macro">
    <span className="hm-macro-label">{label}</span>
    <b>{Math.round(shown)}<small>{value === null ? ' g' : ` / ${target} g`}</small></b>
    <div className={`hm-bar hm-tone-${tone}`} role="progressbar" aria-label={`${label} intake`} aria-valuemin={0} aria-valuemax={target} {...(value === null ? { 'aria-valuetext': `${Math.round(shown)} grams known; total incomplete` } : { 'aria-valuenow': Math.min(target, Math.round(shown)) })}><span style={{ width: `${percent}%` }} /></div>
  </div>;
}
