'use client';
import { Icon } from '../Home/icons';
import { EQUIPMENT_CATEGORIES, EQUIPMENT_CHOICES, FULL_GYM, toggleEquipmentChoice, type EquipmentChoice } from '../../lib/equipment';

/** Shared by onboarding (CalibrationFlow) and Me › Goals / Training preference so both always offer the same choices. */

export const GOAL_OPTIONS = [
  { title: 'Weight loss', detail: 'Calorie deficit + conditioning', icon: 'weight-loss' },
  { title: 'Build muscle', detail: 'Hypertrophy split, higher protein', icon: 'library-dumbbells' },
  { title: 'Strength', detail: 'Low reps, progressive overload', icon: 'strength' },
  { title: 'Endurance', detail: 'Circuit and interval focus', icon: 'pulse' },
  { title: 'General fitness', detail: 'Balanced weekly plan', icon: 'health' },
];

export function GoalPicker({ value, onChange }: { value: string; onChange: (goal: string) => void }) {
  return <div className="goal-list" role="group" aria-label="Training goal">
    {GOAL_OPTIONS.map(option => <button type="button" key={option.title} className={`goal-card ${value === option.title ? 'chosen' : ''}`} aria-pressed={value === option.title} onClick={() => onChange(option.title)}>
      <span className={`goal-icon goal-icon-${option.icon}`}><Icon name={option.icon} size={20}/></span>
      <span className="goal-copy"><b>{option.title}</b><small>{option.detail}</small></span>
      <span className={`radio ${value === option.title ? 'checked' : ''}`} aria-hidden="true"/>
    </button>)}
  </div>;
}

// Mirrors CoachPlanner.filterByEquipment: Full gym uses the whole library; any other choice adds its own exercises, and bodyweight exercises are always included.

export function EquipmentPicker({ value, onChange }: { value: string[]; onChange: (equipment: string[]) => void }) {
  const fullGym = value.includes(FULL_GYM);
  const option = (choice: EquipmentChoice) => {
    const selected = value.includes(choice.value);
    const included = fullGym && !selected;
    return <button type="button" key={choice.value} className={`equipment equipment-detailed ${choice.value === FULL_GYM ? 'equipment-preset' : ''} ${selected ? 'on' : ''} ${included ? 'included' : ''}`} aria-pressed={selected} onClick={() => onChange(toggleEquipmentChoice(value, choice.value))}>
      <span className="checkbox">{(selected || included) && <Icon name="check" size={13}/>}</span>
      <span className="equipment-icon" aria-hidden="true"><Icon name={choice.icon} size={26}/></span>
      <span className="equipment-copy"><b>{choice.label}</b><small>{included ? 'Included in Full Gym' : choice.detail}</small></span>
    </button>;
  };
  return <>
    <p className="microcopy equipment-hint">Pick everything you have. Bodyweight exercises are always included.</p>
    <div className="equipment-grid equipment-grid-detailed">{EQUIPMENT_CHOICES.filter(choice => !choice.category).map(option)}</div>
    {EQUIPMENT_CATEGORIES.map(category => {
      const choices = EQUIPMENT_CHOICES.filter(choice => choice.category === category);
      const picked = choices.filter(choice => fullGym || value.includes(choice.value)).length;
      // Collapsible so long lists can be hidden; selections are kept while closed.
      return <details className="equipment-category" key={category} aria-label={category} open>
        <summary className="equipment-category-title"><span className="equipment-category-name">{category}</span><span>{picked}/{choices.length} selected</span></summary>
        <div className="equipment-grid equipment-grid-detailed">{choices.map(option)}</div>
      </details>;
    })}
  </>;
}

// Mirrors EXERCISES_BY_DURATION in backend/src/coach/coach-planner.ts.
export const EXERCISES_PER_DURATION: Record<string, number> = { '20 min': 3, '30 min': 4, '45 min': 6, '60 min': 8, '60+ min': 10 };

export function DurationPicker({ value, onChange }: { value: string; onChange: (duration: string) => void }) {
  const selected = /^\d+$/.test(value) ? `${value} min` : value;
  return <div className="choice-group duration-picker">
    <b id="duration-picker-label">Session duration</b>
    <div className="chips duration-chips" role="group" aria-labelledby="duration-picker-label">
      {Object.keys(EXERCISES_PER_DURATION).map(option => <button type="button" key={option} className={`chip ${selected === option ? 'active' : ''}`} aria-pressed={selected === option} onClick={() => onChange(option)}>{option}</button>)}
    </div>
    <p className="microcopy" role="status">{EXERCISES_PER_DURATION[selected] ? `About ${EXERCISES_PER_DURATION[selected]} exercises per workout.` : 'Choose how long a typical session can be.'}</p>
  </div>;
}

// Minimum rest between sets, saved on the profile (restSeconds). The next exercise always gets one minute more.
export const REST_OPTIONS = [{ value: 0, label: 'Auto' }, { value: 90, label: '90 s' }, { value: 120, label: '2 min' }, { value: 180, label: '3 min' }];

export function RestPicker({ value, onChange }: { value: number; onChange: (seconds: number) => void }) {
  return <div className="choice-group duration-picker">
    <b id="rest-picker-label">Rest between sets</b>
    <div className="chips duration-chips" role="group" aria-labelledby="rest-picker-label">
      {REST_OPTIONS.map(option => <button type="button" key={option.value} className={`chip ${value === option.value ? 'active' : ''}`} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>
    <p className="microcopy" role="status">{value ? `At least ${value < 120 ? `${value} s` : `${value / 60} min`} between sets and ${(value + 60) / 60} min before the next exercise.` : 'Rest follows your goal and each exercise.'}</p>
  </div>;
}

/** Two letters (Mo, Tu…) so the two T and two S days can be told apart; full names stay in the accessible label. */
export const dayChipLabel = (label: string) => label.slice(0, 2);
