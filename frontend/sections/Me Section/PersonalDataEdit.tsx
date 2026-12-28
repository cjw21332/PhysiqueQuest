'use client';
import { useState, useMemo } from 'react';
import type { Profile } from '../Home/types';
import MeEditLayout from './MeEditLayout';
import { Icon } from '../Home/icons';
import './me.css';
import { recordWeightChange } from '../../lib/weightUpdate';
import WeightModal from '../../components/WeightModal';
import RulerField from './RulerField';
import { FEET, feetAndInches } from '../../components/RulerPicker';

type Props = {
  profile: Profile;
  onBack: () => void;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
  error?: string;
};

export default function PersonalDataEdit({ profile, onBack, onSave, error }: Props) {
  const [data, setData] = useState({
    name: profile.name || '',
    age: profile.age || '',
    height: profile.height || '',
    heightInches: profile.heightInches || '',
    weight: profile.weight || '',
    gender: profile.gender || '',
    chest: profile.chest || '',
    waist: profile.waist || '',
    arms: profile.arms || '',
    activity: profile.activity || '',
  });
  const [saving, setSaving] = useState(false);
  const [weightError, setWeightError] = useState('');
  const [weightOpen, setWeightOpen] = useState(false);
  const [weightNotice, setWeightNotice] = useState('');

  const isDirty = data.name !== (profile.name || '') ||
    data.age !== (profile.age || '') ||
    data.height !== (profile.height || '') ||
    data.heightInches !== (profile.heightInches || '') ||
    data.weight !== (profile.weight || '') ||
    data.gender !== (profile.gender || '') ||
    data.chest !== (profile.chest || '') ||
    data.waist !== (profile.waist || '') ||
    data.arms !== (profile.arms || '') ||
    data.activity !== (profile.activity || '');

  const bmi = useMemo(() => {
    const h = profile.heightUnit === 'ft & in.' ? (Number(data.height) * 12 + Number(data.heightInches)) * .0254 : Number(data.height) / 100;
    const w = Number(data.weight) * (profile.weightUnit === 'lb' || profile.weightUnit === 'lbs' ? .45359237 : 1);
    return h > 0 && w > 0 ? (w / (h * h)).toFixed(1) : '';
  }, [data.height, data.heightInches, data.weight, profile.heightUnit, profile.weightUnit]);

  const setField = (key: keyof typeof data, value: string) => setData(curr => ({ ...curr, [key]: value }));
  const imperial = profile.heightUnit === 'ft & in.';
  // The ruler works in total inches; the profile keeps feet and inches apart.
  const height = !imperial ? data.height : data.height || data.heightInches ? String(Number((Number(data.height) * 12 + Number(data.heightInches)).toFixed(1))) : '';
  const setHeight = (value: string) => {
    if (!imperial) return setField('height', value);
    const { feet, inches } = feetAndInches(Number(value));
    setData(curr => ({ ...curr, height: value ? String(feet) : '', heightInches: value ? String(inches) : '' }));
  };

  const handleSave = async () => {
    setSaving(true);
    try { if (await onSave(data)) { if (data.weight !== profile.weight) { try { await recordWeightChange({ ...profile, ...data }); } catch { setWeightError('Your profile was saved, but weight history or the calorie target could not be updated.'); return; } } onBack(); } } finally { setSaving(false); }
  };

  const activityOptions = ['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'];

  return (
    <MeEditLayout
      title="Personal data"
      onBack={onBack}
      onDiscard={onBack}
      onSave={handleSave}
      isDirty={isDirty}
      isSaving={saving}
      error={weightError || error}
    >
      <label className="k-field">
        <span className="k-label">Full name</span>
        <div className="f-box">
          <input value={data.name} onChange={e => setField('name', e.target.value)} autoComplete="name" maxLength={100} />
        </div>
      </label>

      <div className="k-group">
        <RulerField label="Age" unit="years" value={data.age} min={13} max={100} step={1} start={25} onChange={value => setField('age', value)}/>
        <RulerField label="Height" unit={imperial ? FEET : 'cm'} value={height} {...(imperial ? { min: 32, max: 98 } : { min: 80, max: 250 })} step={1} start={imperial ? 67 : 170} onChange={setHeight}/>
        <button type="button" className="k-row" aria-haspopup="dialog" onClick={() => setWeightOpen(true)}>
          <span className="k-grow"><strong>Weight</strong></span>
          <span className="k-end">{data.weight ? `${data.weight} ${profile.weightUnit || 'kg'}` : 'Not set'}</span>
          <Icon name="chevron-right" size={20}/>
        </button>
      </div>
      {weightNotice && <p role="status">{weightNotice}</p>}
      {weightOpen && <WeightModal profile={{ ...profile, weight: data.weight }} onClose={() => setWeightOpen(false)} onSaved={(message, weight) => { setWeightOpen(false); setField('weight', weight); setWeightNotice(message); void onSave({ weight }); }}/>}
      {bmi ? <p className="k-note">BMI {bmi}</p> : null}

      <div className="f-set">
        <b>Gender</b>
        <div className="k-chips">
          {['Male', 'Female', 'Other'].map(option => (
            <button type="button" key={option} className="k-chip" aria-pressed={data.gender === option} onClick={() => setField('gender', option)}>{option}</button>
          ))}
        </div>
      </div>

      <details className="me-fold">
        <summary className="k-row"><span className="k-grow"><strong>Body measurements</strong><small>{[['Chest', data.chest], ['Waist', data.waist], ['Arms', data.arms]].filter(([, value]) => value).map(([label, value]) => `${label} ${value}`).join(' · ') || 'Optional'}</small></span><Icon name="chevron-down" size={18}/></summary>
        <div className="f-grid is-three">
          {(['Chest', 'Waist', 'Arms'] as const).map(label => {
            const key = label.toLowerCase() as 'chest' | 'waist' | 'arms';
            return (
              <label className="k-field" key={key}>
                <span className="k-label">{label}</span>
                <div className="f-box">
                  <input type="number" inputMode="decimal" value={data[key]} onChange={e => setField(key, e.target.value)} />
                  <small>{profile[`${key}Unit`] || profile.measurementUnit || 'cm'}</small>
                </div>
              </label>
            );
          })}
        </div>
      </details>

      <div className="f-set">
        <b>Activity level</b>
        <div className="k-chips">
          {activityOptions.map(option => (
            <button type="button" key={option} className="k-chip" aria-pressed={data.activity === option} onClick={() => setField('activity', option)}>{option}</button>
          ))}
        </div>
      </div>
    </MeEditLayout>
  );
}
