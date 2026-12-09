'use client';
import Image from 'next/image';
import { useState } from 'react';
import { Icon } from '../../sections/Home/icons';

const screens = [
  { key: 'home', label: 'Home', icon: 'home', title: 'Your day at a glance', body: 'Level, streak and points up top, today’s session one tap away, and the missions that earn you points.' },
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
      <div className="pq-tour-list" role="tablist" aria-label="App screens">
        {screens.map((s, i) => (
          <button key={s.key} type="button" role="tab" id={`tour-tab-${s.key}`} aria-selected={active === i} aria-controls="tour-panel"
            className={active === i ? 'on' : ''} onClick={() => setActive(i)}>
            <span className="pq-icon"><Icon name={s.icon} size={20} /></span>
            <span className="pq-tour-label">{s.label}</span>
            <span className="pq-tour-text"><b>{s.title}</b><small>{s.body}</small></span>
          </button>
        ))}
      </div>
      <p className="pq-tour-caption" aria-live="polite"><b>{screens[active].title}</b>{screens[active].body}</p>
      <div className="pq-tour-stage" id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${screens[active].key}`}>
        <div className="pq-device">
          {screens.map((s, i) => (
            <Image key={s.key} src={`/landing/${s.key}.png`} alt={i === active ? `PhysiqueQuest ${s.key} screen: ${s.title}` : ''} aria-hidden={i !== active}
              // Eager: stacked, hidden lazy images are never requested, so tab switches showed a blank phone (~20 KB each).
              width={780} height={1688} sizes="(max-width: 860px) 280px, 340px" loading="eager" className={i === active ? 'on' : ''} />
          ))}
        </div>
      </div>
    </div>
  );
}
