'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { isAuthenticated } from '../../lib/auth';
import { api } from '../../lib/api';
import { AUTH_STORAGE_KEY, session } from '../../lib/session';
import { prepareExerciseCatalog } from '../../lib/prepareExerciseCatalog';
import { syncPersonalExercises } from '../../lib/personalExercises';
import { ConnectionContext } from '../../hooks/useBackendConnection';
import CoachChat from '../../components/CoachChat';
import OfflineLeaderboard from '../../sections/Quests Section/OfflineLeaderboard';
import BadgeCelebrations from '../../components/BadgeCelebrations';
import PhoneNotices from '../../components/PhoneNotices';
import WhatsNew from '../../components/WhatsNew';
import AppTour from '../../components/AppTour';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { push: navigate } = useRouter();
  const pathname = usePathname();
  const [isClient, setIsClient] = useState(false);
  // The tour is decided after What's New, so one launch never introduces both.
  const [whatsNewDone, setWhatsNewDone] = useState(false);
  // The tour comes after What's New, and every other pop-up after the tour.
  const [tourSettled, setTourSettled] = useState(false);
  // One quiet row at a time: the phone's offer waits while What's New is showing.
  const [newsRow, setNewsRow] = useState(false);

  const [scanning, setScanning] = useState(false);
  useEffect(() => {
    const busy = (event: Event) => setScanning((event as CustomEvent<boolean>).detail);
    window.addEventListener('physiquequest:scan-busy', busy);
    return () => window.removeEventListener('physiquequest:scan-busy', busy);
  }, []);
  const [connected,setConnected] = useState(true);
  useEffect(() => {
    const lost = () => setConnected(false);
    const restored = () => setConnected(navigator.onLine);
    const native = (event: Event) => setConnected((event as CustomEvent).detail === 'online');
    if (!navigator.onLine || session.current()?.offlineOnly) lost();
    window.addEventListener('offline',lost);
    window.addEventListener('physiquequest:connection-lost',lost);
    window.addEventListener('physiquequest:connection-restored',restored);
    window.addEventListener('physiquequest:backend-status',native);
    return () => {
      window.removeEventListener('offline',lost);
      window.removeEventListener('physiquequest:connection-lost',lost);
      window.removeEventListener('physiquequest:connection-restored',restored);
      window.removeEventListener('physiquequest:backend-status',native);
    };
  },[]);
  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    if (isClient && !isAuthenticated() && pathname !== '/') {
      navigate('/launch');
    }
  }, [isClient, pathname]);

  useEffect(() => {
    const preload = () => {
      if (document.visibilityState === 'visible' && isAuthenticated()) {
        void api.preloadAppData();
        void prepareExerciseCatalog().catch(() => {});
      }
    };
    const endSession = () => { navigate('/launch'); };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== AUTH_STORAGE_KEY && event.key !== 'physiquequest-runtime-api-url') return;
      if (!isAuthenticated()) endSession();
      else preload();
    };
    const sync = () => { if (isAuthenticated() && document.visibilityState === 'visible') void api.syncManualWorkouts().catch(() => {}); };
    // Back online (or reopened): push what was done offline, then refresh every saved screen.
    const catchUp = () => { if (isAuthenticated() && document.visibilityState === 'visible') { sync(); void syncPersonalExercises().catch(() => {}); preload(); } };
    // connection-restored fires after every successful request, so catch up only after a real loss.
    // An offline-only start (no token yet, e.g. a sleeping server) also counts as lost, so the first real connection catches up.
    let lostConnection = !navigator.onLine || Boolean(session.current()?.offlineOnly);
    const markLost = () => { lostConnection = true; };
    const restored = () => { if (lostConnection) { lostConnection = false; catchUp(); } else sync(); };
    window.addEventListener('physiquequest:connection-lost', markLost);
    window.addEventListener('offline', markLost);
    window.addEventListener('physiquequest:connection-restored', restored);
    window.addEventListener('online', catchUp);
    window.addEventListener('focus', catchUp);
    catchUp();
    window.addEventListener('physiquequest:session-ended', endSession);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('physiquequest:connection-lost', markLost);
      window.removeEventListener('offline', markLost);
      window.removeEventListener('physiquequest:connection-restored', restored);
      window.removeEventListener('online', catchUp);
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('physiquequest:session-ended', endSession);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const inSection = (section: string) => pathname === section || pathname.startsWith(`${section}/`);
  const darkPage = ['/home', '/goals', '/progress', '/coach'].some(inSection);
  const theme = inSection('/coach')
    ? 'coach-dark-theme'
    : inSection('/scan')
      ? 'scan-dark-theme'
      : inSection('/quests') || inSection('/me')
        ? 'account-dark-theme'
      : darkPage
        ? 'journey-dark-theme'
        : 'system-dark-theme';
  const offlineLeaderboard = !connected && pathname === '/quests/leaderboard';
  return <ConnectionContext.Provider value={connected}><div className={`${theme} signed-in-layout`}> {isClient && isAuthenticated() && <><WhatsNew onClose={() => setWhatsNewDone(true)} onRow={setNewsRow} /><PhoneNotices ready={tourSettled && !newsRow} /></>}{offlineLeaderboard ? <OfflineLeaderboard /> : children}{isClient && isAuthenticated() && <AppTour ready={whatsNewDone} onSettled={setTourSettled} />}{isClient && isAuthenticated() && <><CoachChat offline={!connected} />{tourSettled && <BadgeCelebrations offline={!connected} hold={scanning || inSection('/coach/session')} />}</>}</div></ConnectionContext.Provider>;
}
