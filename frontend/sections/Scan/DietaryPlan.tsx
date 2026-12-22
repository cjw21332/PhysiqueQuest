'use client';
import { Icon } from '../Home/icons';
import { nutrientTotal, nutrientLabel } from '../Scan/nutrientTotal';

import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import type { DietaryPlan as Plan } from '../../hooks/useNutrition';
import type { Profile } from '../Home/types';
import type { FoodEntry } from './types';
import PageBar from '../../components/PageBar';

const initial: Plan = { goal: 'Maintenance', calories: 2300, protein: 30, carbs: 45, fat: 25 };
const goals = ['Clean Bulk', 'Weight Loss', 'Maintenance', 'Hypertrophy'];
const presets = [{ name: 'High protein', values: [30, 45, 25] }, { name: 'Balanced', values: [25, 50, 25] }, { name: 'Low carb', values: [40, 20, 40] }];
const meals = [{ name: 'Breakfast', key: 'Breakfast', time: '07:30 – 08:30', share: .22 }, { name: 'Lunch', key: 'Lunch', time: '12:30 – 13:30', share: .30 }, { name: 'Afternoon snack', key: 'Snack', time: '16:30', share: .16 }, { name: 'Dinner', key: 'Dinner', time: '19:30 – 20:30', share: .32 }];
// Filipino staples; "lean" swaps lower-calorie options in for weight-loss plans.
const LOCAL_FOODS: [string, { base: string; lean: string }][] = [
  ['Protein', { base: 'itlog, chicken (tinola, inasal), bangus, galunggong, tokwa, monggo', lean: 'boiled itlog, skinless chicken tinola, paksiw or grilled isda, tokwa, monggo' }],
  ['Carbs', { base: 'kanin (try half brown rice), kamote, saba, mais, pandesal', lean: '1 cup kanin or less, kamote, boiled saba, mais' }],
  ['Vegetables', { base: 'malunggay, kangkong, pechay, sitaw, ampalaya, kalabasa', lean: 'half your plate: kangkong, pechay, sitaw, ampalaya, pinakbet without bagnet' }],
  ['Fruit', { base: 'saging, papaya, mangga, bayabas, pakwan', lean: 'papaya, bayabas, pakwan; keep mangga to a few slices' }],
];
const activities: Record<string, number> ={ Sedentary: 1.2, Light: 1.375, Moderate: 1.55, Active: 1.725, Athlete: 1.9 };
const offsets: Record<string, number> = { 'Clean Bulk': 300, 'Weight Loss': -450, Maintenance: 0, Hypertrophy: 500 };
export const planTargets = (plan: Plan) => ({ calories: plan.calories, protein: Math.round(plan.calories * plan.protein / 400), carbs: Math.round(plan.calories * plan.carbs / 400), fats: Math.round(plan.calories * plan.fat / 900) });

export default function DietaryPlan({ saved, profile, meals: loggedMeals, onBack, readOnly = false }: { readOnly?: boolean; saved: Plan | null; profile: Profile; meals: FoodEntry[]; onBack: () => void }) {
  const [draft, setDraft] = useState<Plan>(saved ?? initial);
  const [tab, setTab] = useState<'Active Plan' | 'Custom Goals' | 'Meal Schedule'>(saved ? 'Active Plan' : 'Custom Goals');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [activityOpen, setActivityOpen] = useState(false);
  const hydrated = useRef(Boolean(saved));
  useEffect(() => { if (saved && !hydrated.current) { hydrated.current = true; setDraft(saved); setTab('Active Plan'); } }, [saved]);
  const targets = planTargets(draft);
  const total = draft.protein + draft.carbs + draft.fat;
  const activity = draft.activity || profile.activity || 'Moderate';
  const weight = Number(profile.weight) * (profile.weightUnit === 'lbs' ? 0.453592 : 1);
  const height = profile.heightUnit === 'ft & in.' ? (Number(profile.height) * 12 + Number(profile.heightInches || 0)) * 2.54 : Number(profile.height);
  const age = Number(profile.age);
  const baseline = weight > 0 && height > 0 && age >= 18 && (profile.gender === 'Male' || profile.gender === 'Female') ? Math.round((10 * weight + 6.25 * height - 5 * age + (profile.gender === 'Male' ? 5 : -161)) * (activities[activity] || 1.55) / 10) * 10 : null;
  const scanned = loggedMeals.filter(item => item.source === 'Scanned');
  const loggedProtein = nutrientTotal(loggedMeals, item => item.protein);
  const delta = baseline ? draft.calories - baseline : null;
  const days = saved?.startedAt ? Math.max(1, Math.floor((Date.now() - new Date(saved.startedAt).getTime()) / 86400000) + 1) : null;
  const hasUnsavedChanges = !!saved && (['goal', 'calories', 'protein', 'carbs', 'fat', 'activity'] as const).some(key => (draft[key] ?? '') !== (saved[key] ?? ''));
  const recommend = async () => {
    setBusy(true); setMessage('');
    try { const { source, ...proposal } = await api.recommendDietaryPlan(); setDraft({ ...proposal, activity, startedAt: saved?.startedAt }); setTab('Custom Goals'); setMessage(source === 'formula' ? 'AI is unavailable, so this is a formula estimate (Mifflin-St Jeor) from your profile. Review it, then save to apply your targets.' : 'AI recommendation ready to review. Save it to apply your targets.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not generate a recommendation.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setMessage('');
    try { const result = await api.setDietaryPlan(draft); hydrated.current = true; setDraft(result.dietaryPlan); setMessage('Plan saved.'); setTab('Active Plan'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save your plan.'); }
    finally { setBusy(false); }
  };
  return <div className={`k-page k-enter${tab === 'Custom Goals' ? ' sn-has-dock' : ''}`}>
    <PageBar title="My Dietary Plan" onBack={onBack} backLabel="Back to Nutrition"/>
    <div><div className="k-seg" role="group" aria-label="Dietary plan sections">{(['Active Plan', 'Custom Goals', 'Meal Schedule'] as const).map(item => <button type="button" aria-pressed={tab === item} key={item} disabled={readOnly && item === 'Custom Goals'} onClick={() => setTab(item)}>{item}</button>)}</div></div>
    {message && <p role="status" className="k-notice k-block">{message}</p>}
    {tab === 'Active Plan' && <section className="k-block sn-stack">
      <span className="k-note">{hasUnsavedChanges ? 'Unsaved draft' : saved ? `In progress${days ? ` • Day ${days}` : ''}` : 'Draft plan'}</span><div className="sn-row-split"><h2>{draft.goal}</h2><button type="button" className="k-text" disabled={readOnly} onClick={() => setTab('Custom Goals')}>Change</button></div>{hasUnsavedChanges && <p className="k-notice">These draft targets are not active until you save them.</p>}
      <div className="sn-row-split"><span className="k-note">Estimated pace</span><strong>{delta === null ? 'Profile details needed' : `${delta >= 0 ? '+' : ''}${(delta * 7 / 7700).toFixed(2)} kg / week`}</strong></div>
      <div className="sn-row-split"><span className="k-note">Daily energy budget</span>{delta !== null && <span className="k-note">{delta >= 0 ? '+' : ''}{delta} kcal vs maintenance</span>}</div><p className="k-figure">{draft.calories.toLocaleString()} <small>kcal / day</small></p>
      <MacroTrack plan={draft}/><div className="sn-grams">{([['Protein', targets.protein], ['Carbs', targets.carbs], ['Fats', targets.fats]] as const).map(([name, grams]) => <div key={name} data-macro={name.toLowerCase()}><small>{name}</small><strong>{grams}g</strong></div>)}</div>
      <button className="pq-button" type="button" disabled={readOnly} onClick={() => setTab('Custom Goals')}>Edit targets</button><button className="pq-button is-primary" type="button" disabled={readOnly || busy} onClick={() => void recommend()}>{busy ? 'Generating…' : <><Icon name="retake" size={16} /> Regenerate AI</>}</button><p className="sn-small">Your age, measurements, gender, activity, goal and aggregate macros from the past week of confirmed food scans are sent to our AI service to suggest a plan. Review the result before saving.</p>
    </section>}
    {tab === 'Active Plan' && scanned.length > 0 && <section className="k-block sn-stack"><div className="k-head" style={{ marginBottom: -12 }}><h3>Today's scans and your plan</h3></div>
      {loggedProtein !== null ? <p>{nutrientLabel(loggedProtein, 'g')} of {targets.protein} g protein logged today.</p> : <p>Some entries are missing protein values. Review the portions before comparing your intake with your target.</p>}
      {age >= 18 && saved && loggedProtein !== null && loggedProtein < targets.protein && <p>If you often miss your protein target, ask a dietitian whether a supplement fits your diet.</p>}
      <a className="k-text sn-ext" href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-Consumer/" target="_blank" rel="noreferrer">NIH guide to exercise supplements</a>
    </section>}
    {tab === 'Active Plan' && <section className="k-block sn-stack" aria-labelledby="diet-local-heading"><div className="k-head" style={{ marginBottom: -12 }}><h3 id="diet-local-heading">Local food ideas</h3></div>
      <ul className="k-group">{LOCAL_FOODS.map(([label, foods]) => <li key={label} data-group={label.toLowerCase()} className="k-row"><span className="k-grow"><strong>{label}</strong><small>{draft.goal === 'Weight Loss' ? foods.lean : foods.base}</small></span></li>)}</ul>
      <p className="sn-small"><b>Supplements</b> Food first. If you can&apos;t reach your protein target, a whey or soy protein powder can help; creatine monohydrate (3–5 g a day) has the strongest evidence for strength. Check Nutrition › Supplements for evidence ratings, and ask a doctor first if you have a health condition.</p>
    </section>}
    {tab === 'Custom Goals' && <>
      <section className="k-block"><div className="k-head"><h2>Fitness Objective &amp; Target</h2></div><div className="k-group">{goals.map(goal => <button type="button" key={goal} className="k-row" aria-pressed={draft.goal === goal} onClick={() => setDraft({ ...draft, goal, calories: baseline ? Math.max(1000, Math.min(6000, baseline + offsets[goal])) : draft.calories })}><span className="k-grow"><strong>{goal}</strong><small>{offsets[goal] === 0 ? 'Neutral energy' : `${offsets[goal] > 0 ? '+' : ''}${offsets[goal]} kcal/day`}</small></span><Icon name={draft.goal === goal ? "check" : "plus"} size={18} /></button>)}</div><div className="k-group is-pad sn-stack"><div className="sn-row-split"><span className="k-note">Activity multiplier</span><button type="button" className="k-text" aria-expanded={activityOpen} onClick={() => setActivityOpen(!activityOpen)}>Change</button></div>{activityOpen && <label className="k-field">Activity level<select className="k-input" value={activity} onChange={event => { setDraft({ ...draft, activity: event.target.value }); setActivityOpen(false); }}>{Object.keys(activities).map(item => <option key={item}>{item}</option>)}</select></label>}<strong>{activity}</strong><span className="k-note">{baseline ? `${baseline.toLocaleString()} estimated maintenance kcal` : 'Add adult profile measurements to estimate maintenance'}</span></div></section>
      <section className="k-block sn-stack"><div className="k-head" style={{ marginBottom: -12 }}><h2>Daily Energy Target</h2></div><div className="sn-stepper"><button type="button" className="k-icon sn-round" aria-label="Decrease calories" onClick={() => setDraft({ ...draft, calories: Math.max(1000, draft.calories - 100) })}><Icon name="minus" size={18}/></button><p className="k-figure">{draft.calories.toLocaleString()} <small>kcal / day</small></p><button type="button" className="k-icon sn-round" aria-label="Increase calories" onClick={() => setDraft({ ...draft, calories: Math.min(6000, draft.calories + 100) })}><Icon name="plus" size={18}/></button></div><p className="sn-small">{delta === null ? 'Maintenance and pace require an adult profile with height, weight, age and sex-based inputs.' : `Estimated ${delta >= 0 ? 'surplus' : 'deficit'}: ${Math.abs(delta)} kcal/day. Actual needs and weight changes vary.`}</p></section>
      <section className="k-block sn-stack"><div className="k-head" style={{ marginBottom: -12 }}><h2>Macro Distribution Ratio</h2><span>Total: {total}%</span></div><MacroTrack plan={draft}/><div className="k-group">{(['protein', 'carbs', 'fat'] as const).map(key => <div className="sn-macro-row" key={key} data-macro={key}><span><strong>{key === 'fat' ? 'Fats' : key[0].toUpperCase() + key.slice(1)} · {draft[key]}%</strong><small>{key === 'fat' ? targets.fats : targets[key]}g per day</small></span><button type="button" className="k-icon sn-round" aria-label={`Decrease ${key} percentage`} onClick={() => setDraft({ ...draft, [key]: Math.max(1, draft[key] - 1) })}><Icon name="minus" size={18}/></button><input className="k-input" aria-label={`${key} percentage`} type="number" min="1" max="80" value={draft[key]} onChange={event => setDraft({ ...draft, [key]: Number(event.target.value) })}/><button type="button" className="k-icon sn-round" aria-label={`Increase ${key} percentage`} onClick={() => setDraft({ ...draft, [key]: Math.min(80, draft[key] + 1) })}><Icon name="plus" size={18}/></button></div>)}</div><div className="k-chips">{presets.map(preset => <button type="button" className="k-chip" key={preset.name} onClick={() => setDraft({ ...draft, protein: preset.values[0], carbs: preset.values[1], fat: preset.values[2] })}>{preset.name} ({preset.values.join('/')})</button>)}</div></section>
      <p className="sn-small k-block">{total === 100 ? 'This is not a clinical assessment.' : 'Adjust your macros so they total 100%.'}</p><button className="k-text" type="button" disabled={readOnly || busy} onClick={() => void recommend()}><Icon name="retake" size={16} /> Reset to AI recommendation</button><p className="sn-small">Your age, measurements, gender, activity, goal and aggregate macros from the past week of confirmed food scans are sent to our AI service to suggest a plan. Review the result before saving.</p><footer className="k-dock"><button className="pq-button is-primary" type="button" disabled={busy || total !== 100 || [draft.protein, draft.carbs, draft.fat].some(n => !Number.isInteger(n) || n < 1 || n > 80)} onClick={() => void save()}>{busy ? 'Saving…' : <><Icon name="check" size={18} /> Save &amp; recalculate plan</>}</button></footer>
    </>}
    {tab === 'Meal Schedule' && <section className="k-block" aria-labelledby="diet-schedule-title">
      <div className="k-head"><h2 id="diet-schedule-title">Suggested Meal Schedule</h2></div>
      <p className="k-note">Meal allocations and timing are suggestions.</p>
      <div className="k-group">{meals.map(meal => <article className="k-row sn-meal-time" key={meal.name}>
        <Icon name={`meal-${meal.key.toLowerCase()}`} size={20}/><div className="k-grow"><h3>{meal.name}</h3><small>{meal.time}</small><small>{Math.round(targets.protein * meal.share)}g P · {Math.round(targets.carbs * meal.share)}g C · {Math.round(targets.fats * meal.share)}g F</small>
        {loggedMeals.some(item => item.meal === meal.key) && <small>{nutrientLabel(nutrientTotal(loggedMeals.filter(item => item.meal === meal.key), item => item.calories), 'kcal')} logged today.</small>}</div><span className="k-end"><strong>~{Math.round(draft.calories * meal.share)} kcal</strong></span>
      </article>)}</div>
    </section>}
  </div>;
}

function MacroTrack({ plan }: { plan: Plan }) {
  return <div><div className="sn-split" aria-label={`Protein ${plan.protein}%, carbs ${plan.carbs}%, fats ${plan.fat}%`}><i style={{ flex: plan.protein }}/><i style={{ flex: plan.carbs }}/><i style={{ flex: plan.fat }}/></div><div className="sn-legend"><span>Protein {plan.protein}%</span><span>Carbs {plan.carbs}%</span><span>Fats {plan.fat}%</span></div></div>;
}
