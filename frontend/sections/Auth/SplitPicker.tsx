'use client';
import { useId, useState } from 'react';
import { Icon } from '../Home/icons';
import type { ProgramTemplate } from '../../lib/programCatalog';
import { areSuggestedDays, recommendedSplit, sessionMuscles, sessionWord, splitGroups, splitName, splitWeek, splitWeekdays } from '../../lib/trainingSplits';
import { normalizeTrainingDays, TRAINING_DAYS } from '../../lib/trainingDays';
import './split-picker.css';

type Props = {
  dayCount: number;
  value: string;
  onChange: (split: string) => void;
  days?: string[];
  /** The page already asks the question. */
  bare?: boolean;
  /** Setup may still move the days to suit a split; elsewhere the person's own days are shown. */
  movesDays?: boolean;
  goal?: string;
  activity?: string;
  conditions?: string[];
};

/** Optional split choice: only splits built for the selected day count, each with its week and rest days. No choice lets the coach build the plan. */
export default function SplitPicker({ dayCount, value, onChange, days = [], bare = false, movesDays = false, goal, activity, conditions = [] }: Props) {
  const chosenDays = normalizeTrainingDays(days);
  const weekdays = TRAINING_DAYS.flatMap((day, index) => chosenDays.includes(day.value) ? [index] : []);
  const { forYou, main, athletes, gentle } = splitGroups(dayCount, value, conditions);
  const recommended = recommendedSplit(dayCount, { goal, activity });
  const count = `${dayCount} ${dayCount === 1 ? 'day' : 'days'}`;
  const ownDays = weekdays.length === dayCount && !(movesDays && areSuggestedDays(weekdays));
  const card = (template: ProgramTemplate) => <SplitCard key={template.id} template={template} chosen={value === template.id} recommended={template.id === recommended}
    weekdays={ownDays ? weekdays : splitWeekdays(template.id, dayCount)} onChoose={() => onChange(template.id)}/>;
  const fold = (title: string, list: ProgramTemplate[]) => list.length > 0 && <details className="sp-fold" open={list.some(template => template.id === value) || undefined}>
    <summary className="k-row"><span className="k-grow"><strong>{title}</strong></span><span className="k-end">{list.length}</span><Icon name="chevron-down" size={20}/></summary>
    <div className="k-options">{list.map(card)}</div>
  </details>;
  return <div className="f-set">
    {!bare && <div className="f-title"><b>Training split</b><small>Optional</small></div>}
    {!main.length && <p className="k-note" role="status">{dayCount ? `No ready-made split for ${count}. We’ll build your week.` : 'Choose your training days first.'}</p>}
    {dayCount > 0 && <div className="sp-list" role="group" aria-label="Training split">
      <div className="k-options">
        <button type="button" className="k-option" aria-pressed={!main.concat(athletes, forYou, gentle).some(template => template.id === value)} onClick={() => onChange('')}>
          <span className="k-grow"><strong>Let PhysiqueQuest choose</strong><small>Based on your goal and your days.</small></span>
          <span className="k-tick" aria-hidden="true"><Icon name="check" size={16}/></span>
        </button>
      </div>
      {forYou.length > 0 && <><h2>Easier on your body</h2><div className="k-options">{forYou.map(card)}</div><h2>All {dayCount}-day splits</h2></>}
      <div className="k-options">{[...main].sort((a, b) => Number(b.id === recommended) - Number(a.id === recommended)).map(card)}</div>
      {fold('Inspired by athletes', athletes)}
      {fold(forYou.length ? 'For other conditions' : 'Easier on your body', gentle)}
    </div>}
  </div>;
}

/** Seven days, rest days included. Also used by the Programs tab. */
export function WeekStrip({ week }: { week: ReturnType<typeof splitWeek> }) {
  return <span className="sp-week" aria-hidden="true">{week.map((day, index) => <span key={index} className={day ? 'is-on' : ''}><b>{TRAINING_DAYS[index].label}</b><i>{day ? sessionWord(day.title) : 'Rest'}</i></span>)}</span>;
}

function SplitCard({ template, chosen, recommended, weekdays, onChoose }: { template: ProgramTemplate; chosen: boolean; recommended: boolean; weekdays: number[]; onChoose: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const week = splitWeek(template, weekdays);
  const sessions = week.filter((day, index) => day && week.findIndex(other => other?.title === day.title) === index);
  return <div className={`sp-card${chosen ? ' is-on' : ''}`}>
    <button type="button" className="sp-pick" aria-pressed={chosen} aria-labelledby={`${id}-name`} aria-describedby={`${recommended ? `${id}-badge ` : ''}${id}-line ${id}-week`} onClick={onChoose}>
      <span className="sp-head">
        <span className="k-grow"><span className="sp-name"><strong id={`${id}-name`}>{splitName(template)}</strong>{recommended && <span className="sp-badge" id={`${id}-badge`}>Recommended</span>}</span><small id={`${id}-line`}>{template.athlete ?? template.summary}</small></span>
        <span className="k-tick" aria-hidden="true"><Icon name="check" size={16}/></span>
      </span>
      <span className="visually-hidden" id={`${id}-week`}>{TRAINING_DAYS.map((day, index) => `${day.value} ${week[index]?.title ?? 'rest'}`).join(', ')}</span>
      <WeekStrip week={week}/>
    </button>
    <button type="button" className="sp-more" aria-expanded={open} aria-controls={`${id}-more`} aria-label={`Details of ${splitName(template)}`} onClick={() => setOpen(current => !current)}>Details<Icon name="chevron-down" size={18}/></button>
    <div className="sp-detail" id={`${id}-more`} hidden={!open}>
      <dl>{sessions.map(day => <div key={day!.title}><dt>{day!.title}</dt><dd>{sessionMuscles(day!.items)}</dd></div>)}</dl>
      <p>{template.detail}</p>
    </div>
  </div>;
}
