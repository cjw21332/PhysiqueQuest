'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import ForgotPasswordFlow from '../sections/Forgot Password/ForgotPasswordFlow';
import { deviceCache, getApiBaseUrl } from '../lib/api';
import { nativeOfflineAccount, type OfflineAccount } from '../lib/nativeOfflineAccount';
import { tellPhone } from '../lib/notices';
import ConnectionToast from './ConnectionToast';
import { clearAuthSession, session, signedOutByUser } from '../lib/session';
import { DATA_CHANGE_EVENT, DATA_CHANGE_KEY, parseDataChange } from '../lib/dataChanges.mjs';

/** Which account this browser is signed in to: an id, never a credential. The app shell keeps its own copy in secure storage. */
const SAVED_ACCOUNT_KEY = 'physiquequest-saved-account';
const SAVED_ACCOUNT_DAYS = 30; // As long as the server keeps an unused sign-in.
function savedAccount(base: string): OfflineAccount | null {
  try { const saved = JSON.parse(localStorage.getItem(SAVED_ACCOUNT_KEY) ?? 'null'); return saved?.base === base && typeof saved.id === 'string' ? saved : null; } catch { return null; }
}
function saveAccount(id: string | null, base = '') {
  try { if (id) localStorage.setItem(SAVED_ACCOUNT_KEY, JSON.stringify({ base, id, expiresAt: Date.now() + SAVED_ACCOUNT_DAYS * 86_400_000 })); else localStorage.removeItem(SAVED_ACCOUNT_KEY); } catch { /* Without storage there is no saved data to open either. */ }
}
/** Pages that belong to an account (app/(app)). Every other page opens even when the server cannot say who this is. */
const ACCOUNT_PAGE = /^\/(home|goals|coach|scan|quests|progress|me)(\/|$)/;
const WELCOME_PAGES = ['/', '/launch', '/login', '/register'];
/** How long a page waits for a slow server before it opens with what the phone already has. */
const ANSWER_WAIT_MS = 2500;
const watchOnline = (listener: () => void) => { window.addEventListener('online', listener); window.addEventListener('offline', listener); return () => { window.removeEventListener('online', listener); window.removeEventListener('offline', listener); }; };

export default function SessionBoundary({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/admin' || pathname?.startsWith('/admin/')) return <>{children}</>;
  return <AppSessionBoundary>{children}</AppSessionBoundary>;
}

function AppSessionBoundary({ children }: { children: React.ReactNode }) {
  const user = useSyncExternalStore(session.subscribe, session.current, () => null);
  const pathname = usePathname();
  const router = useRouter();
  const page = useRef(pathname);
  page.current = pathname;
  const openedAsGuest = useRef(false);
  const deviceOnline = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  const [dismissedUser, setDismissedUser] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // The server gave no answer and this device holds no account, so nobody knows who this is yet.
  const [unreachable, setUnreachable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [connectionLost, setConnectionLost] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [serviceReconnecting, setServiceReconnecting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [onlinePopup, setOnlinePopup] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  // Dismissed connecting/sign-in toasts stay hidden until that state ends and returns.
  const [hidden, setHidden] = useState<{ connecting?: boolean; sync?: boolean; slow?: boolean; welcome?: boolean }>({});
  // Number of API requests running past SLOW_REQUEST_MS (lib/api.ts); a dismissal lasts until they finish.
  const [slowNetwork, setSlowNetwork] = useState(false);
  useEffect(() => {
    const onSlow = (event: Event) => {
      const pending = Number((event as CustomEvent).detail) > 0;
      setSlowNetwork(pending);
      if (!pending) setHidden(current => current.slow ? { ...current, slow: false } : current);
    };
    window.addEventListener('physiquequest:slow-network', onSlow);
    return () => window.removeEventListener('physiquequest:slow-network', onSlow);
  }, []);
  const dismissedOffline = useRef(false);
  const wasOffline = useRef(false);
  const onlineCheckInFlight = useRef(false);
  useEffect(() => { if (!serviceReconnecting) setHidden(current => ({ ...current, connecting: false })); }, [serviceReconnecting]);
  useEffect(() => { if (!sessionExpired) setHidden(current => ({ ...current, sync: false })); }, [sessionExpired]);
  useEffect(() => {
    if (!user) {
      setConnectionLost(false); setSessionExpired(false); setServiceReconnecting(false); setOnlinePopup(false);
      dismissedOffline.current = false; wasOffline.current = false;
      try { sessionStorage.removeItem('pq-was-offline'); sessionStorage.removeItem('pq-offline-dismissed'); } catch { /* Storage may be unavailable. */ }
      return;
    }
    setSessionExpired(Boolean(user.sessionExpired));
    try { dismissedOffline.current = sessionStorage.getItem('pq-offline-dismissed') === '1'; wasOffline.current = sessionStorage.getItem('pq-was-offline') === '1'; } catch { /* Storage may be unavailable. */ }
    const lost = (forceOffline = false) => {
      // Online but the API failed: show "Connecting" and keep checking until the service answers.
      if (!forceOffline && navigator.onLine) { setServiceReconnecting(true); scheduleCheck(); return; }
      setOnlinePopup(false); setServiceReconnecting(false); wasOffline.current = true;
      try { sessionStorage.setItem('pq-was-offline', '1'); } catch {}
      if (!dismissedOffline.current) setConnectionLost(true);
    };
    /** Only after our server really answered: a connection that is merely reported can still be dead. */
    const backOnline = () => {
      if (!wasOffline.current || !navigator.onLine) return;
      setOnlinePopup(true);
      wasOffline.current = false; dismissedOffline.current = false;
      try { sessionStorage.removeItem('pq-was-offline'); sessionStorage.removeItem('pq-offline-dismissed'); } catch {}
    };
    const restored = () => { setServiceReconnecting(false); setConnectionLost(false); setRetryFailed(false); };
    const backendStatus = (event: Event) => {
      const status = (event as CustomEvent).detail;
      if (status === 'offline') { if (navigator.onLine) { setServiceReconnecting(true); setConnectionLost(false); scheduleCheck(); } else lost(true); }
      else if (status === 'online') { restored(); window.dispatchEvent(new Event('physiquequest:connection-restored')); }
    };
    // A reconnect is often reported before the network can reach the server; retry so a
    // session that only looked expired while offline is confirmed without relaunching.
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryAttempts = 0;
    // Quick first retries (a waking server often answers within seconds), backing off to 15s, never giving up.
    const scheduleCheck = () => {
      clearTimeout(retryTimer);
      const delay = Math.min(15_000, 1500 * 1.6 ** retryAttempts++);
      retryTimer = setTimeout(() => online(true), delay);
    };
    const online = (fromNative = false) => {
      // A check planned before the connection dropped must not run without one. The phone can report it just before the page does, so look again.
      if (!navigator.onLine) { if (fromNative) scheduleCheck(); return; }
      if (onlineCheckInFlight.current) return;
      onlineCheckInFlight.current = true;
      // The device reports internet; the hosted service may still need time to wake up.
      if (wasOffline.current) { setConnectionLost(false); setRetryFailed(false); setServiceReconnecting(true); }
      void (async () => {
        try {
          const base = getApiBaseUrl();
          const readyUrl = base.replace(/\/api\/?$/i, '/ready');
          const response = await fetch(readyUrl, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8_000) });
          if (!response.ok || (await response.json())?.status !== 'ready') throw new Error('Service is still waking up.');
          backOnline();
          const active = session.current();
          // Only a server rejection marks the session expired (the session layer sets sessionExpired on 401).
          // A null result can also mean a newer session change superseded this request, which is not expiry.
          if (active) {
            await session.refresh(base);
            const now = session.current();
            setSessionExpired(Boolean(now?.sessionExpired));
            // An answer to an older request leaves the saved account offline; ask again instead of calling it connected.
            if (now?.offlineOnly && !now.sessionExpired) throw new Error('Not signed in again yet.');
          }
          setServiceReconnecting(false);
          setConnectionLost(false);
          retryAttempts = 0;
          clearTimeout(retryTimer);
          window.dispatchEvent(new Event('physiquequest:connection-restored'));
        } catch {
          // Internet is back even if a free hosted service is still waking up.
          setServiceReconnecting(true);
          if (navigator.onLine) scheduleCheck();
        } finally {
          onlineCheckInFlight.current = false;
        }
      })();
    };
    const offline = () => lost(true);
    const apiConnectionLost = () => lost();
    const browserOnline = () => online();
    const onFocus = () => { retryAttempts = 0; online(); };
    const internetStatus = (event: Event) => {
      const status = (event as CustomEvent).detail;
      if (status === 'offline') lost(true);
      else if (status === 'online') online(true);
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', browserOnline);
    window.addEventListener('focus', onFocus);
    window.addEventListener('physiquequest:connection-lost', apiConnectionLost);
    window.addEventListener('physiquequest:connection-restored', restored);
    window.addEventListener('physiquequest:backend-status', backendStatus);
    window.addEventListener('physiquequest:internet-status', internetStatus);
    if (!navigator.onLine) lost(true);
    else online();
    return () => { clearTimeout(retryTimer); window.removeEventListener('offline', offline); window.removeEventListener('online', browserOnline); window.removeEventListener('focus', onFocus); window.removeEventListener('physiquequest:connection-lost', apiConnectionLost); window.removeEventListener('physiquequest:connection-restored', restored); window.removeEventListener('physiquequest:backend-status', backendStatus); window.removeEventListener('physiquequest:internet-status', internetStatus); };
  }, [user]);
  const retryConnection = async () => {
    if (retrying) return;
    setRetrying(true); setRetryFailed(false);
    try {
      const restored = await session.refresh(getApiBaseUrl());
      if (!restored) throw new Error('Please log in again to restore your online session.');
      setConnectionLost(false); setSessionExpired(false); dismissedOffline.current = false;
      window.dispatchEvent(new Event('physiquequest:connection-restored'));
    }
    catch { setRetryFailed(true); }
    finally { setRetrying(false); }
  };
  useEffect(() => { if (!user) setDismissedUser(null); }, [user]);
  useEffect(() => { setHidden(current => ({ ...current, welcome: false })); }, [deviceOnline]);
  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const base = getApiBaseUrl();
    const nativeApp = typeof window !== 'undefined' && Boolean(window.ReactNativeWebView);
    // Do not hold the mobile shell behind a network refresh, only behind the phone's own saved sign-in, which takes a
    // moment. Showing the page before it is read sent a tapped notification to Home instead of the page it names.
    const early = nativeApp ? setTimeout(() => setReady(true), 1500) : undefined;
    const again = () => { if (active && !session.current(base)) setAttempt(value => value + 1); };
    /** No answer from the server, which never means "signed out": open the saved account, or a page that needs none, and keep asking. */
    const openWithoutAnswer = () => {
      if (!active) return;
      const saved = nativeApp ? null : savedAccount(base);
      if (session.current(base) || (saved && session.restoreOffline(saved, base))) { setUnreachable(false); setServiceReconnecting(true); setReady(true); return; }
      setUnreachable(true);
      if (nativeApp || !ACCOUNT_PAGE.test(page.current ?? '')) { openedAsGuest.current = true; setReady(true); }
    };
    let waiting: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      // After an explicit logout nothing restores automatically: drop any credential the shell still
      // holds and show the signed-out screens until the user signs in again.
      if (signedOutByUser()) { void nativeOfflineAccount('forget-offline-account'); saveAccount(null); setReady(true); return; }
      // Open an existing, device-bound offline session before waiting for a
      // potentially sleeping server. A server rejection still ends it.
      const grant = await nativeOfflineAccount('restore-offline-account');
      clearTimeout(early);
      if (!active) return;
      const offline = grant && session.restoreOffline(grant, base);
      if (offline || nativeApp) setReady(true);
      else waiting = setTimeout(openWithoutAnswer, ANSWER_WAIT_MS);
      try {
        const restored = await session.restore(base);
        clearTimeout(waiting);
        if (!active) return;
        const now = session.current(base);
        // Expired only when the server rejected the saved sign-in, not when the restore was superseded.
        if (!restored && now?.sessionExpired) setSessionExpired(true);
        // Also not when someone logged in while this was on its way.
        if (!restored && !now) { void nativeOfflineAccount('forget-offline-account'); saveAccount(null); }
        setUnreachable(false);
        setReady(true);
        // The welcome or login page was already open; this person turned out to be signed in.
        if (restored && openedAsGuest.current && WELCOME_PAGES.includes(page.current ?? '')) router.replace('/home');
      } catch {
        clearTimeout(waiting);
        if (!active) return;
        openWithoutAnswer();
        if (!session.current(base)) retry = setTimeout(again, Math.min(15_000, 2000 * 1.6 ** attempt));
      }
    })();
    window.addEventListener('online', again);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'physiquequest-logout' || event.key === 'physiquequest-runtime-api-url') { clearAuthSession(false); window.location.assign('/launch'); }
      if (event.key === DATA_CHANGE_KEY && event.newValue) {
        const base = getApiBaseUrl(), owner = session.current(base);
        const resources = parseDataChange(event.newValue, owner?.id ? `${base}:${owner.id}` : null);
        if (resources) {
          deviceCache.invalidateExternal(resources);
          window.dispatchEvent(new CustomEvent(DATA_CHANGE_EVENT, { detail: { resources } }));
        }
      }
    };
    const forget = () => saveAccount(null);
    window.addEventListener('storage', onStorage);
    window.addEventListener('physiquequest:session-ended', forget);
    return () => { active = false; clearTimeout(early); clearTimeout(waiting); clearTimeout(retry); window.removeEventListener('online', again); window.removeEventListener('storage', onStorage); window.removeEventListener('physiquequest:session-ended', forget); };
  }, [attempt]);
  // The phone's intro leaves once the page this person will use can be seen. Signed in, that is not the welcome page they pass through.
  const settled = (unreachable && !ready) || (ready && !(user && (pathname === '/' || pathname?.startsWith('/launch'))));
  useEffect(() => { if (settled) requestAnimationFrame(() => requestAnimationFrame(() => tellPhone({ type: 'page-ready' }))); }, [settled]);
  useEffect(() => {
    if (!user?.id || !user.token) return;
    if (!window.ReactNativeWebView) saveAccount(user.id, getApiBaseUrl());
    void nativeOfflineAccount('remember-offline-account',user.token).then(grant => {
      if (grant && session.current(getApiBaseUrl())?.id === grant.id) navigator.serviceWorker?.ready.then(reg => reg.active?.postMessage({type:'PREPARE_OFFLINE_APP'})).catch(()=>{});
    });
  }, [user]);
  // Only a signed-in page on a browser that holds no account: there is nothing to show until the server answers.
  if (!ready) return unreachable ? <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-page"><div className="pq-unknown" role="status">
    <p>{deviceOnline ? 'Connecting to PhysiqueQuest…' : 'You’re offline. Connect to open this page.'}</p>
    <button type="button" className="k-text" onClick={() => setAttempt(value => value + 1)}>Try again</button>
  </div></div></section></div></main> : null;
  const continueOffline = () => { dismissedOffline.current = true; try { sessionStorage.setItem('pq-offline-dismissed', '1'); } catch {} setConnectionLost(false); };
  const nativeApp = typeof window !== 'undefined' && Boolean(window.ReactNativeWebView);
  const inSession = Boolean(pathname?.startsWith('/coach/session'));
  // One toast at a time, in the same priority the separate notices used.
  const connectionToast = () => {
    if (!user) {
      if (hidden.welcome || !WELCOME_PAGES.includes(pathname ?? '') || (deviceOnline && !unreachable)) return null;
      return <ConnectionToast key={deviceOnline ? 'welcome-connecting' : 'welcome-offline'} tone={deviceOnline ? 'connecting' : 'offline'} title={deviceOnline ? 'Connecting to PhysiqueQuest' : 'You’re offline'}
        message={deviceOnline ? 'You can start typing.' : signedOutByUser() ? 'Connect to log in.' : 'Connect to log in for the first time.'} dismissLabel="Dismiss connection message" onDismiss={() => setHidden(current => ({ ...current, welcome: true }))}/>;
    }
    if (onlinePopup) return <ConnectionToast key="online" tone="online" title="Back online" autoHideMs={4000} dismissLabel="Dismiss online message" onDismiss={() => setOnlinePopup(false)}
      message={sessionExpired ? 'Your session expired. Log in again to sync; saved data stays on this device.' : undefined}/>;
    // Without internet a session cannot be confirmed, so it can look expired; telling the user
    // to sign in would be wrong. The device's own connection state decides which notice applies.
    const deviceOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    // Only shown after the server really rejected the login; on-device workouts stay and sync after signing back in.
    if (sessionExpired && (nativeApp || user.offlineOnly) && !hidden.sync && !deviceOffline) return <ConnectionToast key="sync" tone="sync" title="Sign in to sync" message="Your saved content and on-device workouts are available." action={{ label: 'Sign in', onClick: () => { clearAuthSession(); window.location.assign('/login'); } }} dismissLabel="Dismiss sign-in message" onDismiss={() => setHidden(current => ({ ...current, sync: true }))}/>;
    if ((connectionLost || (deviceOffline && !dismissedOffline.current)) && (!sessionExpired || deviceOffline) && !inSession) return <ConnectionToast key="offline" tone="offline" title="You’re offline"
      message={`${retryFailed ? 'Still unable to connect. ' : ''}Workouts save and sync later. Food logging needs a connection.`}
      action={{ label: 'Try again', onClick: () => { void retryConnection(); }, busy: retrying }} dismissLabel="Continue offline" onDismiss={continueOffline}/>;
    if (slowNetwork && !hidden.slow && !deviceOffline) return <ConnectionToast key="slow" tone="connecting" title="Slow connection" message="Keep the app open. Nothing you entered is lost." dismissLabel="Dismiss slow connection message" onDismiss={() => setHidden(current => ({ ...current, slow: true }))}/>;
    if (serviceReconnecting && (nativeApp || user.offlineOnly) && !sessionExpired && !hidden.connecting) return <ConnectionToast key="connecting" tone="connecting" title="Connecting to PhysiqueQuest" message="You can keep using your saved content." dismissLabel="Dismiss connecting message" onDismiss={() => setHidden(current => ({ ...current, connecting: true }))}/>;
    return null;
  };
  return <>{children}{user?.emailVerified === false && dismissedUser !== user.id && pathname !== '/verify-email' && <ForgotPasswordFlow mode="verify-email" accountEmail={user.email} onClose={() => { setDismissedUser(user.id); }} onSuccess={() => { setDismissedUser(user.id); void session.refresh(getApiBaseUrl()).catch(() => {}); }} />}{connectionToast()}</>;
}
