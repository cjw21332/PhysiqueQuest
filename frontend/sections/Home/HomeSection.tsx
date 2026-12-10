'use client';

import BottomNav from './BottomNav';
import HomeDashboard from './HomeDashboard';
import Notifications from './Notifications';
import type { Profile } from './types';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import './homeExperience.css';

type View = 'dashboard' | 'notifications';

export default function HomeSection({ profile }: { profile: Profile }) {
  const [view, setView] = useScreenRoute<View>('/home', { dashboard: '', notifications: '/notifications' }, 'dashboard');
  const open = (next: View) => setView(next);
  const goHome = () => open('dashboard');

  return (
    <section className="home-section hm screen-enter">
      <div className="home-content">
        {view === 'dashboard' && <HomeDashboard profile={profile} onNotify={() => open('notifications')}/>}
        {view === 'notifications' && <div className="hm-subview"><Notifications onBack={goHome}/></div>}
      </div>
      <BottomNav />
    </section>
  );
}
