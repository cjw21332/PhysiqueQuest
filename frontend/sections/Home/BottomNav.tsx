'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from './icons';
import './bottomNav.css';

export type HomeTab = 'Home' | 'Coach' | 'Scan' | 'Quests' | 'Me';

const tabs: { label: HomeTab; icon: string; path: string }[] = [
  { label: 'Home', icon: 'tab-home', path: '/home' },
  { label: 'Coach', icon: 'tab-coach', path: '/coach' },
  { label: 'Scan', icon: 'tab-scan', path: '/scan' },
  { label: 'Quests', icon: 'tab-quests', path: '/quests' },
  { label: 'Me', icon: 'tab-me', path: '/me' }
];
const accessibleLabels: Record<HomeTab, string> = { Home: 'Home', Coach: 'Coach', Scan: 'Scan food and nutrition', Quests: 'Quests', Me: 'Profile, account and settings' };

export default function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => { tabs.forEach(tab => router.prefetch(tab.path)); }, [router]);

  const handleNavigation = (path: string) => {
    if (path === pathname) return;
    router.push(path);
  };

  return (
    <nav className="home-bottom-nav tabbar" aria-label="Main navigation">
      {tabs.map(tab => { const active = pathname === tab.path || pathname.startsWith(`${tab.path}/`) || (tab.path === '/home' && ['/goals', '/progress'].includes(pathname)) || (tab.path === '/coach' && pathname === '/exercises'); return (
        <button
          type="button"
          key={tab.label}
          className={active ? 'active' : ''}
          aria-label={accessibleLabels[tab.label]}
          aria-current={active ? 'page' : undefined}
          onClick={() => handleNavigation(tab.path)}
        >
          <span className="nav-icon" aria-hidden="true">
            <Icon name={tab.icon} weight={active ? 'fill' : 'regular'}/>
          </span>
          <small>{tab.label === 'Me' ? 'Profile' : tab.label}</small>
        </button>
      ); })}
    </nav>
  );
}
