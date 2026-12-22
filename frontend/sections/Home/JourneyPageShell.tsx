'use client';

import type { ReactNode } from 'react';
import BottomNav from './BottomNav';
import './homeExperience.css';

export default function JourneyPageShell({ children }: { children: ReactNode }) {
  return <section className="k-screen screen-enter">
    <div className="k-scroll">{children}</div>
    <BottomNav />
  </section>;
}
