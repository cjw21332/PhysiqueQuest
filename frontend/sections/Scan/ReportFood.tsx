'use client';
import { useState } from 'react';
import { api } from '../../lib/api';

/** Asks our team to check one of our own foods. Nothing changes until someone has looked. */
export default function ReportFood({ fdcId }: { fdcId: number }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  if (state === 'sent') return <p className="sn-small" role="status">Thank you. We will check this food.</p>;
  return <><button type="button" className="k-text" disabled={state === 'sending'} onClick={() => { setState('sending'); api.reportFood(fdcId).then(() => setState('sent')).catch(() => setState('failed')); }}>{state === 'sending' ? 'Sending…' : 'Wrong numbers?'}</button>
    {state === 'failed' && <p className="k-error" role="alert">Could not send. Try again.</p>}</>;
}
