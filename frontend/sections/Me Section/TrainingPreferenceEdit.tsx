'use client';
import { useState } from 'react';
import type { Profile } from '../Home/types';
import MeEditLayout from './MeEditLayout';
import { Icon } from '../Home/icons';
import { formatTrainingDays, normalizeTrainingDays, TRAINING_DAYS } from '../../lib/trainingDays';
import { splitFits } from '../../lib/trainingSplits';
import SplitPicker from '../Auth/SplitPicker';
import { DurationPicker, EquipmentPicker, RestPicker, dayChipLabel } from '../Auth/SetupPickers';

type Props = {
  profile: Profile;
  onBack: () => void;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
  error?: string;
};

export default function TrainingPreferenceEdit({ profile, onBack, onSave, error }: Props) {
  const [data, setData] = useState({
    equipment: profile.equipment || [],
    days: normalizeTrainingDays(profile.days || []),
    duration: profile.duration || '',
    split: profile.split || '',
    restSeconds: profile.restSeconds ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');

  const isDirty = JSON.stringify(data.equipment) !== JSON.stringify(profile.equipment || []) ||
    JSON.stringify(data.days) !== JSON.stringify(normalizeTrainingDays(profile.days || [])) ||
    data.duration !== (profile.duration || '') ||
    data.split !== (profile.split || '') ||
    data.restSeconds !== (profile.restSeconds ?? 0);

  const setDuration = (value: string) => setData(curr => ({ ...curr, duration: value }));

  const toggleDay = (day: string) => {
    setData(curr => {
      const days = curr.days.includes(day) ? curr.days.filter(selected => selected !== day) : [...curr.days, day];
      return { ...curr, days, split: splitFits(curr.split, days.length) ? curr.split : '' };
    });
  };

  const handleSave = async () => {
    setValidationError('');
    if (data.days.length === 0) {
      setValidationError('Choose at least one training day.');
      return;
    }

    setSaving(true);
    try {
      // Send split only when it changed, so other edits still save on a server that predates splits.
      // Same for rest: only sent when changed.
      const { split, restSeconds, ...rest } = data;
      if (await onSave({ ...rest, days: normalizeTrainingDays(data.days), ...(split !== (profile.split || '') && { split }), ...(restSeconds !== (profile.restSeconds ?? 0) && { restSeconds }) })) onBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <MeEditLayout
      title="Training preference"
      description="Your plan is built around what you actually have."
      onBack={onBack}
      onDiscard={onBack}
      onSave={handleSave}
      isDirty={isDirty}
      isSaving={saving}
      error={validationError || error}
    >
      <div className="choice-group training-equipment">
        <div className="group-title"><b>Equipment available</b></div>
        <EquipmentPicker value={data.equipment} onChange={equipment => setData(curr => ({ ...curr, equipment }))} />
      </div>

      <div className="choice-group">
        <div className="group-title"><b>Training days</b><small>{data.days.length} selected<span className="visually-hidden">{formatTrainingDays(data.days) || 'None selected'}</span></small></div>
        <div className="day-grid">
          {TRAINING_DAYS.map(day => {
            const selected = data.days.includes(day.value);
            return <button type="button" key={day.value} className={`day ${selected ? 'active' : ''}`} aria-label={day.value} aria-pressed={selected} onClick={() => toggleDay(day.value)}>{dayChipLabel(day.label)}</button>;
          })}
        </div>
      </div>

      <SplitPicker dayCount={data.days.length} days={data.days} value={data.split} onChange={split => setData(curr => ({ ...curr, split }))} />

      <DurationPicker value={data.duration} onChange={setDuration} />

      <RestPicker value={data.restSeconds} onChange={restSeconds => setData(curr => ({ ...curr, restSeconds }))} />

      <div className="placement-card">
        <span className="phone-icon"><Icon name="phone-device" size={18} /></span>
        <div><b>Phone placement for form tracking</b><p>Prop your phone at waist height, 2.5–3.0 m away, so your full body stays in frame.</p></div>
      </div>
    </MeEditLayout>
  );
}
