'use client';

import { useState } from 'react';
import { Icon } from '../Home/icons';
import Sheet from '../../components/Sheet';
import RulerPicker, { FEET, feetAndInches } from '../../components/RulerPicker';

type Props = { label: string; unit: string; value: string; onChange: (value: string) => void; min: number; max: number; step: number; start: number };

/** A compact row with the value; the ruler opens in a sheet, so scrolling the form never changes a number. */
export default function RulerField(props: Props) {
  const [open, setOpen] = useState(false);
  const { label, unit, value } = props;
  const parts = unit === FEET && value ? feetAndInches(Number(value)) : null;
  return <>
    <button type="button" className="k-row" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="k-grow"><strong>{label}</strong></span>
      <span className="k-end">{!value ? 'Not set' : parts ? `${parts.feet} ft ${parts.inches} in` : `${value} ${unit}`}</span>
      <Icon name="chevron-right" size={20}/>
    </button>
    {open && <RulerSheet {...props} onClose={() => setOpen(false)}/>}
  </>;
}

function RulerSheet({ label, value, onChange, onClose, ...ruler }: Props & { onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const save = () => { if (draft !== value) onChange(draft); onClose(); };
  return <Sheet title={label} onClose={onClose} footer={<div className="k-pair"><button type="button" className="pq-button" onClick={onClose}>Cancel</button><button type="button" className="pq-button is-primary" onClick={save}>Save value</button></div>}>
    <RulerPicker {...ruler} label={label} value={draft} onChange={setDraft}/>
  </Sheet>;
}
