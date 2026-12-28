'use client';
import { useState } from 'react';
import { Icon } from '../Home/icons';
import { IconTile } from '../../components/Tone';

export default function WaterTracker({ water, onWater, readOnly = false }: { readOnly?: boolean; water: number; onWater: (value: number) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = async (value: number) => {
    if (busy || value < 0 || value > 30) return;
    setBusy(true); setError('');
    try { await onWater(value); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update water. Try again.'); }
    finally { setBusy(false); }
  };
  return <section className="k-block sn-water" aria-labelledby="water-tracker-title">
    <div className="sn-water-head"><IconTile name="water" tone="sky"/><div className="k-grow"><h3 id="water-tracker-title" tabIndex={-1}>Water intake</h3><strong aria-live="polite">{water}<small> / 8 glasses</small></strong></div></div>
    <div className="sn-glasses" role="progressbar" aria-label="Water intake toward eight glasses" aria-valuemin={0} aria-valuemax={8} aria-valuenow={Math.min(8, water)} aria-valuetext={`${water} of 8 glasses`}>{Array.from({ length: 8 }, (_, index) => <i key={index} className={index < water ? 'is-full' : undefined}/>)}</div>
    {!readOnly && <div className="sn-water-actions"><button type="button" className="pq-button" disabled={busy || water <= 0} aria-label="Remove one glass of water" onClick={() => void change(water - 1)}><Icon name="minus" size={18}/></button><button type="button" className="pq-button sn-water-add" disabled={busy || water >= 30} aria-label="Add one glass of water" onClick={() => void change(water + 1)}><Icon name="plus" size={18}/> {busy ? 'Saving…' : 'Add glass'}</button></div>}
    {error && <p role="alert" className="k-error">{error}</p>}
  </section>;
}
