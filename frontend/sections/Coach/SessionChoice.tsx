'use client';
import { useEffect, useState } from 'react';
import { Icon } from '../Home/icons';
import { IconTile } from '../../components/Tone';
import Sheet from '../../components/Sheet';

export type TrainingMode = 'camera' | 'manual';
const MODE_KEY = 'physiquequest-training-mode';
/** How this phone trained last. A browser has no tracking camera, so it always logs by hand; null means never asked. */
export function readTrainingMode(): TrainingMode | null {
  if (!window.ReactNativeWebView) return 'manual';
  try { const saved = localStorage.getItem(MODE_KEY); return saved === 'camera' || saved === 'manual' ? saved : null; } catch { return null; }
}
export function saveTrainingMode(mode: TrainingMode) { try { localStorage.setItem(MODE_KEY, mode); } catch { /* Asked again next time. */ } }

/** Says how Start will run, beside the button it belongs to. */
export function TrainingModeLine({ mode, onChange }: { mode?: TrainingMode | null; onChange?: () => void }) {
  if (!mode || !onChange) return null;
  return <p className="ch-mode"><Icon name={mode === 'camera' ? 'camera' : 'edit'} size={18}/>{mode === 'camera' ? 'Tracking with camera' : 'Logging by hand'}<button type="button" className="k-text" aria-label="Change how to train" aria-haspopup="dialog" onClick={onChange}>Change</button></p>;
}

export default function SessionChoice({ onClose, onChoose, onTrack, onReviewVideo, busy, error }: { onClose: () => void; onChoose: () => void; onTrack: () => void; onReviewVideo: () => void; busy: boolean; error?: string }) {
  // Tracking runs in the phone app's native camera; a browser has no equivalent.
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(Boolean(window.ReactNativeWebView)), []);
  return <Sheet title="Choose how to train" busy={busy} onClose={onClose}>
    <button type="button" className="pq-action" disabled={busy || !inApp} onClick={onTrack}><IconTile name="camera" tone="green"/><span className="k-grow">Track with camera<small>{inApp ? 'Counts reps and watches form, fatigue and safety. You set the weight.' : 'Needs the PhysiqueQuest phone app.'}</small></span><Icon name="chevron-right" size={20}/></button>
    <button type="button" className="pq-action" disabled={busy} onClick={onChoose}><IconTile name="edit" tone="green"/><span className="k-grow">Log manually</span><Icon name="chevron-right" size={20}/></button>
    <button type="button" className="pq-action" disabled={busy} onClick={onReviewVideo}><IconTile name="upload" tone="green"/><span className="k-grow">Review a video<small>Speed, range and form on every rep, from a video you already have.</small></span><Icon name="chevron-right" size={20}/></button>
    {busy && <p className="k-note" role="status">Starting your session…</p>}{error && <p className="k-error" role="alert">{error}</p>}
  </Sheet>;
}
