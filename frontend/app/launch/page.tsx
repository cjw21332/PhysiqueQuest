'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../sections/Home/icons';
import { deviceOsStatus } from '../../lib/deviceReadiness.mjs';
import { session } from '../../lib/session';
import { getApiBaseUrl, wakeApi } from '../../lib/api';
import { useRouter } from 'next/navigation';
import './launch.css';

type CameraPermission = 'granted' | 'denied' | 'prompt' | 'unavailable';
type DeviceReadiness = {
  platform: string;
  osName: string | null;
  osVersion: string | null;
  networkType: string;
  wifiConnected: boolean;
  wifiSpeedMbps: number | null;
  cameraPermission: CameraPermission;
};

type NetworkInformation = { type?: string; effectiveType?: string; downlink?: number };

declare global {
  interface Navigator { connection?: NetworkInformation; }
  interface Window { ReactNativeWebView?: { postMessage: (message: string) => void }; }
}

const emptyReadiness: DeviceReadiness = {
  platform: 'browser',
  osName: null,
  osVersion: null,
  networkType: 'unknown',
  wifiConnected: false,
  wifiSpeedMbps: null,
  cameraPermission: 'prompt',
};

function browserReadiness(): DeviceReadiness {
  const userAgent = navigator.userAgent;
  const android = userAgent.match(/Android\s([\d.]+)/i);
  const connection = navigator.connection;
  const networkType = connection?.type ?? connection?.effectiveType ?? 'unknown';
  return {
    platform: /Android/i.test(userAgent) ? 'android' : /iPhone|iPad|iPod/i.test(userAgent) ? 'ios' : 'browser',
    osName: /Android/i.test(userAgent) ? 'Android' : /iPhone|iPad|iPod/i.test(userAgent) ? 'iOS' : 'Browser',
    osVersion: android?.[1] ?? null,
    networkType,
    wifiConnected: connection?.type === 'wifi',
    wifiSpeedMbps: typeof connection?.downlink === 'number' ? connection.downlink : null,
    cameraPermission: 'prompt',
  };
}

function isNativeBridgeAvailable() { return typeof window !== 'undefined' && Boolean(window.ReactNativeWebView); }

export default function LaunchPage() {
  const router = useRouter();
  const returningUser = Boolean(session.current(getApiBaseUrl()));
  const [readiness, setReadiness] = useState<DeviceReadiness>(emptyReadiness);
  const [notice, setNotice] = useState('');
  const [cameraRequesting, setCameraRequesting] = useState(false);

  useEffect(() => {
    if (returningUser) { router.replace('/home'); return; }
    wakeApi();
    setReadiness(browserReadiness());
    const onReadiness = (event: Event) => {
      const detail = (event as CustomEvent<DeviceReadiness>).detail;
      if (detail) setReadiness(detail);
    };
    window.addEventListener('physiquequest-device-readiness', onReadiness);
    if (isNativeBridgeAvailable()) window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'request-device-readiness' }));
    return () => window.removeEventListener('physiquequest-device-readiness', onReadiness);
  }, [returningUser, router]);

  const osStatus = deviceOsStatus(readiness.platform, readiness.osVersion);
  const readyCount = useMemo(() => [deviceOsStatus(readiness.platform, readiness.osVersion).ready, readiness.wifiConnected, readiness.cameraPermission === 'granted'].filter(Boolean).length, [readiness]);

  const requestCameraPermission = async () => {
    setCameraRequesting(true);
    try {
      if (isNativeBridgeAvailable()) {
        window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'request-camera-permission' }));
        setNotice('Camera access requested for photos and previews. You can continue without it.');
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setReadiness(current => ({ ...current, cameraPermission: 'unavailable' }));
        setNotice('Camera access is unavailable here. You can continue without it or try a secure browser.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach(track => track.stop());
      setReadiness(current => ({ ...current, cameraPermission: 'granted' }));
      setNotice('Camera permission granted.');
    } catch {
      setReadiness(current => ({ ...current, cameraPermission: 'denied' }));
      setNotice('Camera access was not granted. You can continue without it or enable it in browser settings.');
    } finally {
      setCameraRequesting(false);
    }
  };

  const cameraLabel = readiness.cameraPermission === 'granted' ? 'Granted · photos and previews' : readiness.cameraPermission === 'denied' ? 'Blocked · you can continue' : readiness.cameraPermission === 'unavailable' ? 'Unavailable · you can continue' : 'Optional · photos and previews';
  const networkLabel = readiness.wifiConnected ? `Connected${readiness.wifiSpeedMbps == null ? '' : ` · ${isNativeBridgeAvailable() ? '' : 'Estimated · '}${readiness.wifiSpeedMbps} Mbps`}` : readiness.networkType === 'unknown' ? 'Connection details unavailable' : `${readiness.networkType} · Wi-Fi not confirmed`;
  const deviceLabel = readiness.osVersion ? `${readiness.osName ?? readiness.platform} ${readiness.osVersion} detected` : `${readiness.osName ?? readiness.platform} version unavailable`;

  if (returningUser) return null;
  return (
    <main className="scene">
      <div className="app-shell">
        <section className="welcome">
          <div className="welcome-brand"><img src="/phiq-logo-768.png" alt="PhysiqueQuest logo" width={768} height={768} className="brand-logo" />PhysiqueQuest</div>
          <WelcomeTour/>
          <div className="welcome-copy"><h1>Your next workout, already planned.</h1></div>
          <div className="welcome-actions"><Link className="primary" href="/register">Get started</Link><Link className="secondary" href="/login">Log in</Link></div>
          <details className="welcome-device">
            <summary>Check this device<Icon name="chevron-down" size={18}/></summary>
            <p className="welcome-count">{readyCount} of 3 confirmed</p>
            <ReadinessRow ready={osStatus.ready} icon="smartphone" title={osStatus.title} detail={deviceLabel} />
            <ReadinessRow ready={readiness.wifiConnected} icon="pulse" title="Network connection" detail={networkLabel} />
            <ReadinessRow ready={readiness.cameraPermission === 'granted'} icon="camera" title="Camera permission" detail={cameraLabel}>
              {readiness.cameraPermission !== 'granted' && <button type="button" disabled={cameraRequesting} onClick={requestCameraPermission}>{cameraRequesting ? 'Waiting…' : 'Allow'}</button>}
            </ReadinessRow>
          </details>
        </section>
        {notice && <div className="toast" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss"><Icon name="close" size={20}/></button></div>}
      </div>
    </main>
  );
}

function ReadinessRow({ ready, icon, title, detail, children }: { ready: boolean; icon: string; title: string; detail: string; children?: ReactNode }) {
  return <div className={`welcome-check${ready ? ' is-ready' : ''}`}><Icon name={ready ? 'check' : icon} size={20}/><p>{title}<small>{detail}</small></p>{children}</div>;
}

const FEATURES = [
  { icon: 'dumbbell', title: 'Log every set', detail: 'Weight, reps and effort' },
  { icon: 'scan', title: 'Scan meals', detail: 'Estimated calories' },
  { icon: 'trophy', title: 'Earn badges', detail: 'Quests and streaks' },
  { icon: 'chat', title: 'Ask Phiq', detail: 'Your AI coach' },
];

/** One food photo, then real screens on made-up data; recapture when those screens change (DESIGN.md). */
const SCREENS = [
  { file: 'food', title: 'Scan your food', detail: 'Snap a plate or label, then check the estimate.', alt: 'Fried chicken, rice and a fried egg on a hot plate' },
  { file: 'workout', title: 'Log every set', detail: 'Suggested weights are ready to tap.', alt: 'Bench press set with a suggested weight and reps' },
  { file: 'phiq', title: 'Ask Phiq', detail: 'Answers on training and food.', alt: 'Phiq answering a question about a stalled bench press' },
  { file: 'badges', title: 'Earn badges', detail: 'Finish quests and keep your streak.', alt: 'Six earned streak badges, from a match to a torch' },
];
const SLIDES = ['What PhysiqueQuest does', ...SCREENS.map(screen => screen.title)];

const SLIDE_MS = 4000;

/** Two photos and three real screens, each filling the frame. Moves on every 4 seconds, on a tap and on mouse hover, and loops 1 to 5 to 1. */
function WelcomeTour() {
  const strip = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [slide, setSlide] = useState(0);
  const show = (index: number) => strip.current?.scrollTo({ left: index * strip.current.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  const next = () => { if (strip.current) show(Math.round(strip.current.scrollLeft / strip.current.clientWidth) + 1); };
  const hold = () => window.clearTimeout(timer.current);
  // Counts from the moment a slide comes to rest, so each one stays for the same time however it was reached.
  const wait = () => { hold(); timer.current = window.setTimeout(() => { next(); wait(); }, SLIDE_MS); };
  useEffect(() => { wait(); return hold; }, []);
  const onScroll = () => {
    const node = strip.current!;
    // The strip ends with a copy of slide 1. Once it is in place, jump back to the real one unseen.
    if (node.scrollLeft >= SLIDES.length * node.clientWidth - 1) node.scrollTo({ left: 0, behavior: 'instant' });
    setSlide(Math.round(node.scrollLeft / node.clientWidth) % SLIDES.length);
    wait();
  };
  const photo = <>
    <img src="/welcome/gym.webp" alt="Lifter in a rack with a loaded barbell across the back" width={900} height={1147} fetchPriority="high"/>
    <ul className="welcome-caption" aria-label={SLIDES[0]}>{FEATURES.map(({ icon, title, detail }) => <li key={title}><Icon name={icon} size={18}/><span>{title}<small>{detail}</small></span></li>)}</ul>
  </>;
  return <div className="welcome-tour" role="group" aria-label="Feature tour">
    <div className="welcome-strip" ref={strip} tabIndex={0} role="group" aria-label="Swipe or tap to see features" onScroll={onScroll} onClick={next}
      onPointerEnter={event => { if (event.pointerType === 'mouse') next(); }} onTouchStart={hold} onTouchEnd={wait} onTouchCancel={wait}>
      <div className="welcome-art">{photo}</div>
      {SCREENS.map(({ file, title, detail, alt }) => <div className={file === 'food' ? 'welcome-art' : 'welcome-screen'} key={file}>
        <img src={`/welcome/${file}.webp`} alt={alt}/>
        <div className="welcome-caption"><h2>{title}</h2><p>{detail}</p></div>
      </div>)}
      <div className="welcome-art" aria-hidden="true">{photo}</div>
    </div>
    <div className="welcome-dots">
      {SLIDES.map((title, index) => <button type="button" key={title} aria-label={`Show ${title}`} aria-current={slide === index || undefined} onClick={() => show(index)}/>)}
    </div>
  </div>;
}
