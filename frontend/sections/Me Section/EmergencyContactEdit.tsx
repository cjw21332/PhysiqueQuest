'use client';
import { useState } from 'react';
import type { Profile } from '../Home/types';
import MeEditLayout from './MeEditLayout';

// Extend profile type locally if it doesn't have it yet to prevent TS errors.
// It will be saved normally in localStorage/API since it's just JSON.
type ExtendedProfile = Profile & { contactRelationship?: string };

type Props = {
  profile: ExtendedProfile;
  onBack: () => void;
  onSave: (patch: Partial<ExtendedProfile>) => Promise<boolean>;
  error?: string;
};

const relationshipOptions = ['Parent', 'Partner', 'Sibling', 'Friend', 'Other'];

export default function EmergencyContactEdit({ profile, onBack, onSave, error }: Props) {
  const [data, setData] = useState({
    contactName: profile.contactName || '',
    contactPhone: profile.contactPhone || '',
    contactRelationship: profile.contactRelationship || '',
  });
  const [saving, setSaving] = useState(false);

  const isDirty = data.contactName !== (profile.contactName || '') ||
    data.contactPhone !== (profile.contactPhone || '') ||
    data.contactRelationship !== (profile.contactRelationship || '');

  const setField = (key: keyof typeof data, value: string) => setData(curr => ({ ...curr, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    // Blank clears the optional contact; the API rejects empty strings.
    const patch = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value.trim() || null])) as unknown as Partial<ExtendedProfile>;
    try { if (await onSave(patch)) onBack(); } finally { setSaving(false); }
  };

  return (
    <MeEditLayout
      title="Emergency contact"
      description="Optional. Saved privately with your profile."
      onBack={onBack}
      onDiscard={onBack}
      onSave={handleSave}
      isDirty={isDirty}
      isSaving={saving}
      error={error}
    >
      <div className="k-notice">
        <p>During camera tracking on Android, your phone texts this person if you stop moving and don’t answer. The text includes your location if you allow it. It needs signal, load and SMS permission. Nobody is contacted during other workouts. PhysiqueQuest is not an emergency service.</p>
      </div>

      <label className="k-field">
        <span className="k-label">Name</span>
        <div className="f-box">
          <input value={data.contactName} onChange={e => setField('contactName', e.target.value)} autoComplete="name" maxLength={100} />
        </div>
      </label>

      <label className="k-field">
        <span className="k-label">Mobile number</span>
        <div className="f-box">
          <input type="tel" value={data.contactPhone} onChange={e => setField('contactPhone', e.target.value)} autoComplete="tel" maxLength={30} />
        </div>
      </label>

      <small className="k-note">Include the country code, e.g. +63</small>
      <div className="f-set">
        <b>Relationship</b>
        <div className="k-chips">
          {relationshipOptions.map(option => (
            <button type="button" key={option} className="k-chip" aria-pressed={data.contactRelationship === option} onClick={() => setField('contactRelationship', option)}>{option}</button>
          ))}
        </div>
      </div>
    </MeEditLayout>
  );
}
