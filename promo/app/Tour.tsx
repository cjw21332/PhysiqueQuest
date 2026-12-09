'use client';
import Image from 'next/image';
import { useState } from 'react';
import { Icon } from '../components/Icon';

const screens = [
  { key: 'home', label: 'Home', icon: 'home', title: 'Your Day at a Glance', body: 'View your level, streak, and points, access today’s workout with a single tap, and complete daily missions to earn rewards.' },
  { key: 'coach', label: 'Coach', icon: 'coach', title: 'A coach that plans every set', body: 'Your week laid out by the AI coach, with sets, reps, suggested weights and rest for each exercise.' },
  { key: 'scan', label: 'Food', icon: 'meal', title: 'Food tracking that keeps up', body: 'Calories and macros for the day, and adding food is one tap: snap your plate, scan a label or search.' },
  { key: 'quests', label: 'Quests', icon: 'fire', title: 'Quests that build the habit', body: 'Daily missions, levels and a streak calendar that make showing up feel like progress.' },
  { key: 'leaderboard', label: 'Ranks', icon: 'trophy', title: 'Compete with friends', body: 'Weekly, monthly and all-time rankings for quest points and strength.' },
  { key: 'me', label: 'Profile', icon: 'user', title: 'Built around you', body: 'Goals, equipment, schedule and health profile shape every plan, plus an emergency contact for safety.' },
] as const;

export default function Tour() {
  const [active, setActive] = useState(0);
  return (
    <div className="pq-tour">
      <div className="pq-tour-list pq-glass" role="tablist" aria-label="App screens">
        {screens.map((s, i) => (
          <button key={s.key} type="button" role="tab" id={`tour-tab-${s.key}`} aria-selected={active === i} aria-controls="tour-panel"
            className={active === i ? 'on' : ''} onClick={() => setActive(i)}>
            <span className="pq-icon"><Icon name={s.icon} size={20} /></span>
            <span className="pq-tour-label">{s.label}</span>
            <span className="pq-tour-text"><b>{s.title}</b><small>{s.body}</small></span>
          </button>
        ))}
      </div>
      <p className="pq-tour-caption" aria-live="polite"><span key={active}><b>{screens[active].title}</b>{screens[active].body}</span></p>
      <div className="pq-tour-stage" id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${screens[active].key}`}>
        <div className="pq-device">
          {screens.map((s, i) => (
            <Image key={s.key} src={`/landing/${s.key}.webp`} alt={i === active ? `PhysiqueQuest ${s.key} screen: ${s.title}` : ''} aria-hidden={i !== active}
              // Eager: stacked, hidden lazy images are never requested, so tab switches showed a blank phone (~20 KB each).
              width={780} height={1688} loading="eager" className={i === active ? 'on' : ''} />
          ))}
        </div>
      </div>
    </div>
  );
}
