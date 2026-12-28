'use client';
import { useState } from 'react';
import Sheet from './Sheet';
import RulerPicker from './RulerPicker';
import type { Profile } from '../sections/Home/types';
import { api } from '../lib/api';
import { recordWeightChange } from '../lib/weightUpdate';

export default function WeightModal({ profile, onClose, onSaved }: { profile: Profile; onClose: () => void; onSaved: (message: string, weight: string) => void }) {
  const [value, setValue] = useState(profile.weight || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unit = profile.weightUnit || 'kg', pounds = /lb/.test(unit);
  const save = async () => {
    const weight = Number(value), kg = profile.weightUnit === 'lbs' || profile.weightUnit === 'lb' ? weight * 0.45359237 : weight;
    if (!Number.isFinite(kg) || kg < 25 || kg > 350) { setError('Enter a weight between 25 and 350 kg, or its equivalent.'); return; }
    setBusy(true); setError('');
    try {
      const updated = await api.updateProfile({ weight: value });
      try { onSaved(await recordWeightChange({ ...profile, ...updated, weight: value }), value); }
      catch { onSaved('Weight saved to your profile, but history or calorie targets could not be updated. Check your connection.', value); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save your weight.'); }
    finally { setBusy(false); }
  };
  return <Sheet title="Update your weight" busy={busy} onClose={onClose} description="Weigh in the morning, before eating, on the same scale. Daily changes are normal; the trend matters." footer={<div className="k-pair"><button type="button" className="pq-button" onClick={onClose} disabled={busy}>Cancel</button><button type="button" className="pq-button is-primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save weight'}</button></div>}>
    <RulerPicker label="Current weight" unit={unit} value={value} {...(pounds ? { min: 55.2, max: 771.6, step: 0.2 } : { min: 25, max: 350, step: 0.1 })} start={pounds ? 154 : 70} onChange={setValue}/>
    {error && <p className="k-error" role="alert">{error}</p>}
  </Sheet>;
}
