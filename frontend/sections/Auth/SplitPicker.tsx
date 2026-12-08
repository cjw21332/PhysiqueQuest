'use client';
import { Icon } from '../Home/icons';
import { splitSequence, splitsForDays, splitWeekPreview } from '../../lib/trainingSplits';
import { normalizeTrainingDays, TRAINING_DAYS } from '../../lib/trainingDays';

/** Optional split choice. Only splits that fit the selected day count are offered; no choice lets the coach build the plan. */
export default function SplitPicker({ dayCount, value, onChange, days: dayValues = [] }: { dayCount: number; value: string; onChange: (split: string) => void; days?: string[] }) {
  const options = splitsForDays(dayCount);
  const chosen = normalizeTrainingDays(dayValues);
  const weekdays = TRAINING_DAYS.map(day => day.value).filter(day => chosen.includes(day));
  const days = `${dayCount} training ${dayCount === 1 ? 'day' : 'days'}`;
  const hint = !dayCount ? 'Choose your training days first to see the splits that fit your week.'
    : !options.length ? `No preset split is built for ${days} a week, so we'll build a custom program from your goal, schedule and equipment.`
    : `These splits fit ${days} a week. Skip this and we'll build a program from your goal, schedule and equipment.`;
  const card = (id: string, title: string, detail: string, icon: string) => {
    const chosen = value === id;
    return <button type="button" key={id || 'auto'} className={`goal-card split-card ${chosen ? 'chosen' : ''}`} aria-pressed={chosen} onClick={() => onChange(id)}>
      <span className="goal-icon"><Icon name={icon} size={20}/></span>
      <span className="goal-copy"><b>{title}</b><small>{detail}</small></span>
      <span className={`radio ${chosen ? 'checked' : ''}`} aria-hidden="true"/>
    </button>;
  };
  return <div className="choice-group split-picker">
    <div className="group-title"><b>Training split</b><small>Optional</small></div>
    <p className="microcopy split-hint" role="status">{hint}</p>
    {options.length > 0 && <div className="goal-list" role="group" aria-label="Training split">
      {card('', 'Let PhysiqueQuest decide', 'Recommended · built from your goal and data', 'coach-wand')}
      {options.map(template => card(template.id, template.name, [template.athlete ?? template.tag, weekdays.length === dayCount ? splitWeekPreview(template, weekdays) : splitSequence(template)].filter(Boolean).join(' · '), template.athlete ? 'trophy' : template.forConditions ? 'shield' : 'dumbbell'))}
    </div>}
  </div>;
}
