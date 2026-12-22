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
  const hint = !dayCount ? 'Choose your training days first.'
    : !options.length ? `No preset split fits ${days} a week; we'll build a custom program.`
    : `Splits that fit ${days} a week.`;
  const card = (id: string, title: string, detail: string) => <button type="button" key={id || 'auto'} className="k-row f-pick" aria-pressed={value === id} onClick={() => onChange(id)}>
    <span className="k-grow"><strong>{title}</strong><small>{detail}</small></span>
    <span className="f-mark" aria-hidden="true"><Icon name="check" size={14}/></span>
  </button>;
  return <div className="f-set">
    <div className="f-title"><b>Training split</b><small>Optional</small></div>
    <p className="k-note" role="status">{hint}</p>
    {options.length > 0 && <div className="k-group" role="group" aria-label="Training split">
      {card('', 'Let PhysiqueQuest decide', 'Recommended · built from your goal and data')}
      {options.map(template => card(template.id, template.name, [template.athlete ?? template.tag, weekdays.length === dayCount ? splitWeekPreview(template, weekdays) : splitSequence(template)].filter(Boolean).join(' · ')))}
    </div>}
  </div>;
}
