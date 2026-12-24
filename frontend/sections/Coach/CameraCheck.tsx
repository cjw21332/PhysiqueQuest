'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';
import OutcomeDialog from '../../components/OutcomeDialog';
import PageBar from '../../components/PageBar';
import type { Profile } from '../Home/types';
import VideoBreakdown, { type ReviewExercise } from './VideoBreakdown';

const TIPS = [{ icon: 'camera', title: 'Film from the side', text: 'Prop your phone up so it stays still' }, { icon: 'user', title: 'Keep your whole body in view', text: 'Head, feet and the weight' }, { icon: 'clock', title: 'Record one set', text: 'Up to 1 minute' }];

/** Saved height in centimetres, whichever unit the profile uses. */
export function heightInCm(profile: Pick<Profile, 'height' | 'heightUnit' | 'heightInches'>) {
  const cm = profile.heightUnit === 'cm' ? Number(profile.height) : Number(profile.height) * 30.48 + Number(profile.heightInches || 0) * 2.54;
  return cm >= 100 && cm <= 230 ? cm : undefined;
}

/** Review a video: pick a clip, and every rep is measured on this phone. */
export default function CameraCheck({ exercises, profile, onBack, onStart }: { exercises: ReviewExercise[]; profile: Profile; onBack: () => void; onStart: () => void }) {
  const [clip, setClip] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip); }, [clip]);
  const choose = () => input.current?.click();

  return <>
    <PageBar title="Review a video" backLabel="Back to Coach" onBack={onBack}/>
    <section className="ch-stack" aria-label="Review a video">
      <input ref={input} hidden type="file" aria-label="Choose a video of your set" accept="video/*,.mp4,.mov" onChange={event => { const file = event.target.files?.[0]; if (file) { setError(''); setClip(URL.createObjectURL(file)); } event.target.value = ''; }}/>
      {clip ? <>
        <VideoBreakdown key={clip} src={clip} exercises={exercises} heightCm={heightInCm(profile)} onError={setError}/>
        <button type="button" className="pq-button vb-again" onClick={choose}><Icon name="upload" size={20}/>Choose another video</button>
      </> : <div className="vb-start">
        <h2>See what to fix on every rep</h2>
        <button type="button" className="pq-button is-primary" onClick={choose}><Icon name="upload" size={20}/>Choose a video</button>
        <p className="k-note"><Icon name="lock" size={16}/>Your video stays on this phone.</p>
        <section aria-labelledby="vb-film-title">
          <div className="k-head"><h3 id="vb-film-title">How to film it</h3></div>
          <ul className="k-group">{TIPS.map(tip => <li className="k-row" key={tip.title}><Icon name={tip.icon} size={22}/><span className="k-grow"><strong>{tip.title}</strong><small>{tip.text}</small></span></li>)}</ul>
        </section>
        <button type="button" className="k-text" onClick={onStart}>Log this workout instead</button>
      </div>}
    </section>
    {error && <OutcomeDialog kind="error" title="Could not review this video" message={error} actionLabel="Choose another video" onAction={() => { setError(''); choose(); }} secondaryLabel="Go back" onSecondary={() => { setError(''); setClip(''); }} onClose={() => { setError(''); setClip(''); }}/>}
  </>;
}
