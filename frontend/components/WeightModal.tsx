'use client';
import { useState } from 'react';
import Sheet from './Sheet';
import type { Profile } from '../sections/Home/types';
import { api } from '../lib/api';
import { recordWeightChange } from '../lib/weightUpdate';

export default function WeightModal({ profile, onClose, onSaved }: { profile: Profile; onClose: () => void; onSaved: (message: string, weight: string) => void }) {
  const [value, setValue] = useState(profile.weight || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
  return <Sheet title="Update your weight" busy={busy} onClose={onClose} description={<>Weigh in the morning, before eating, on the same scale. Day-to-day weight can fluctuate; look at the trend over time. <a href="https://elht.nhs.uk/services/dietetics/body-measuring-techniques" target="_blank" rel="noreferrer">Weighing guidance</a></>} footer={<div className="k-pair"><button type="button" className="pq-button" onClick={onClose} disabled={busy}>Cancel</button><button type="button" className="pq-button is-primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save weight'}</button></div>}>
    <label className="k-field"><span className="k-label">Current weight ({profile.weightUnit || 'kg'})</span><input className="k-input" type="number" inputMode="decimal" step="0.1" min="0" value={value} onChange={e => setValue(e.target.value)} autoFocus/></label>
    {error && <p className="k-error" role="alert">{error}</p>}
  </Sheet>;
}
