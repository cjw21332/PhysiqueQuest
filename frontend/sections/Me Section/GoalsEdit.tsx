'use client';
import { useState } from 'react';
import type { Profile } from '../Home/types';
import MeEditLayout from './MeEditLayout';
import { GoalPicker } from '../Auth/SetupPickers';
import { goalCalorieEstimate, goalPace } from '../../lib/goalProjection';
import { formatLocalDate } from '../../lib/localDate.mjs';

type Props = {
  profile: Profile;
  onBack: () => void;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
  error?: string;
};

export default function GoalsEdit({ profile, onBack, onSave, error }: Props) {
  const [data, setData] = useState({
    goal: profile.goal || '',
    targetWeight: profile.targetWeight || '',
    targetDate: profile.targetDate || '',
  });
  const [saving, setSaving] = useState(false);

  const isDirty = data.goal !== (profile.goal || '') ||
    data.targetWeight !== (profile.targetWeight || '') ||
    data.targetDate !== (profile.targetDate || '');
  const unit = profile.weightUnit || 'kg';
  const current = Number(profile.weight);
  const pace = goalPace(current, Number(data.targetWeight), data.targetDate, formatLocalDate());
  const calories = goalCalorieEstimate(profile, data.goal);

  const setField = (key: keyof typeof data, value: string) => setData(curr => ({ ...curr, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    try { if (await onSave(data)) onBack(); } finally { setSaving(false); }
  };

  return (
    <MeEditLayout
      title="Goals"
      description="Pick one primary goal. Your plan and calorie target follow it."
      onBack={onBack}
      onDiscard={onBack}
      onSave={handleSave}
      isDirty={isDirty}
      isSaving={saving}
      error={error}
    >
      <GoalPicker value={data.goal} onChange={goal => setField('goal', goal)} />
      {calories !== null && <p className="microcopy goal-calories" role="status">With this goal your estimated daily target is about <b>{calories.toLocaleString()} kcal</b>. Fine-tune it in Scan › Dietary plan.</p>}

      <div className="field-grid target-grid">
        <label className="field">
          <span>Target weight</span>
          <div className="input-wrap">
            <input type="number" inputMode="decimal" value={data.targetWeight} min={25} max={350} step="0.1" onChange={e => setField('targetWeight', e.target.value)} />
            <small>{profile.weightUnit || 'kg'}</small>
          </div>
        </label>
        <label className="field">
          <span>Target date</span>
          <div className="input-wrap">
            <input type="date" value={data.targetDate} onChange={e => setField('targetDate', e.target.value)} aria-label="Target date" />
          </div>
        </label>
      </div>

      {current > 0 && Number(data.targetWeight) > 0 && <div className="goal-progress-summary" role="status">
        <div><span>Current</span><b>{current} {unit}</b></div>
        <div><span>Target</span><b>{data.targetWeight} {unit}</b></div>
        <div><span>To go</span><b>{pace ? `${Math.round(pace.remaining * 10) / 10} ${unit}` : `${Math.round(Math.abs(Number(data.targetWeight) - current) * 10) / 10} ${unit}`}</b></div>
        {pace && <p className={pace.fast || pace.past ? 'is-warning' : ''}>{pace.past ? 'This date has passed. Pick a new target date.' : pace.remaining === 0 ? 'You are at your target weight.' : pace.fast && pace.days < 14 ? `This date is only ${pace.days} day${pace.days === 1 ? '' : 's'} away, too soon to change ${Math.round(pace.remaining * 10) / 10} ${unit} safely. Pick a later date.` : `About ${pace.perWeek} ${unit} per week to reach it by this date.${pace.fast ? " That's faster than usually recommended (about 1% of body weight a week); consider a later date." : ''}`}</p>}
      </div>}
    </MeEditLayout>
  );
}
