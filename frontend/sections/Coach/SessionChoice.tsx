'use client';
import { useEffect, useState } from 'react';
import { Icon } from '../Home/icons';
import Sheet from '../../components/Sheet';

export default function SessionChoice({ onClose, onChoose, onTrack, onReviewVideo, busy, error }: { onClose: () => void; onChoose: () => void; onTrack: () => void; onReviewVideo: () => void; busy: boolean; error?: string }) {
  // Tracking runs in the phone app's native camera; a browser has no equivalent.
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(Boolean(window.ReactNativeWebView)), []);
  return <Sheet title="Choose how to train" busy={busy} onClose={onClose}>
    <button type="button" className="pq-action" disabled={busy || !inApp} onClick={onTrack}><Icon name="camera" size={22}/><span className="k-grow">Track with camera<small>{inApp ? 'Counts reps and watches form, fatigue and safety. You set the weight.' : 'Needs the PhysiqueQuest phone app.'}</small></span><Icon name="arrow" size={18}/></button>
    <button type="button" className="pq-action" disabled={busy} onClick={onChoose}><Icon name="edit" size={22}/><span className="k-grow">Log manually</span><Icon name="arrow" size={18}/></button>
    <button type="button" className="pq-action" disabled={busy} onClick={onReviewVideo}><Icon name="upload" size={22}/><span className="k-grow">Review a video<small>Speed, range and form on every rep, from a video you already have.</small></span><Icon name="arrow" size={18}/></button>
    {busy && <p className="k-note" role="status">Starting your session…</p>}{error && <p className="k-error" role="alert">{error}</p>}
  </Sheet>;
}
