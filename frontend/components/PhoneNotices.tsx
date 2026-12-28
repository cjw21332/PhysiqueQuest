'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { deviceCache } from '../lib/api';
import type { CachedResource } from '../lib/deviceCache.mjs';
import { formatLocalDate } from '../lib/localDate.mjs';
import { PERMISSION_REPLIES, adoptOldDevice, enableAlerts, forgetPushDevice, lookedToday, noticeStatus, onPhone, tellPhone, useNoticeChoice, type NoticeStatus } from '../lib/notices';
import { knownNutrientTotal, nutrientTotal } from '../sections/Scan/nutrientTotal';
import { planTargets } from '../sections/Scan/DietaryPlan';
import { nutritionTargets, type FoodEntry } from '../sections/Scan/types';
import type { DietaryPlan } from '../hooks/useNutrition';
import type { NotificationReminder } from '../hooks/useNotifications';
import { Icon } from '../sections/Home/icons';
import Sheet from './Sheet';
import AppNotice from './AppNotice';

/** Reads what the app has already loaded. It never asks the server, so it adds no traffic to the pages it sits behind. */
const useLoaded = <T,>(key: CachedResource) => useSyncExternalStore(deviceCache.subscribe, () => deviceCache.get<T>(key).data, () => undefined);

/** Keeps the phone's lock screen card and daily reminder in step with the account. `ready` waits for other pop-ups. */
export default function PhoneNotices({ ready }: { ready: boolean }) {
  const pathname = usePathname();
  const nutrition = useLoaded<{ meals: FoodEntry[]; dietaryPlan?: DietaryPlan | null }>('nutrition');
  const inbox = useLoaded<{ reminder?: NotificationReminder | null }>('notifications');
  const [lock, setLock] = useNoticeChoice('lock-nutrition');
  const [alerts] = useNoticeChoice('alerts');
  const loadedOn = useSyncExternalStore(deviceCache.subscribe, () => formatLocalDate(new Date(deviceCache.get('nutrition').savedAt ?? 0)), () => '');
  const [day, setDay] = useState(formatLocalDate);
  const [allowed, setAllowed] = useState(false);
  const [returns, setReturns] = useState(0); // times the app came back to the screen
  const [asking, setAsking] = useState(false); // the offer is due: a row, never a pop-up of its own
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false); // closing is not an answer: it comes back the next time the app opens
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!onPhone()) return;
    const update = () => setDay(formatLocalDate());
    // Notifications can be allowed later, here or in the phone's settings, and that must bring the card and the check-in back.
    const look = () => { update(); if (document.visibilityState === 'visible') { setReturns(count => count + 1); void noticeStatus(); } };
    const heard = (reply: Event) => setAllowed((reply as CustomEvent<NoticeStatus | null>).detail?.granted === true);
    const timer = setInterval(update, 60_000); // midnight with the app open
    try { adoptOldDevice(); } catch { /* Tried again next time. */ }
    for (const reply of PERMISSION_REPLIES) window.addEventListener(reply, heard);
    document.addEventListener('visibilitychange', look);
    look();
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); for (const reply of PERMISSION_REPLIES) window.removeEventListener(reply, heard); };
  }, []);

  // Numbers saved on an earlier day say nothing about today, so until fresh ones arrive the phone keeps showing the targets.
  const card = lock !== 'on' ? JSON.stringify({ type: 'lock-nutrition', on: false }) : allowed && nutrition && loadedOn === day ? JSON.stringify({ type: 'lock-nutrition', on: true, ...today(nutrition, day) }) : '';
  useEffect(() => { if (card) tellPhone(JSON.parse(card)); }, [card]);

  const wanted = alerts === 'on' && inbox?.reminder?.enabled === true;
  const reminder = inbox && (allowed || !wanted) && JSON.stringify({ type: 'daily-check-in', enabled: wanted, hour: inbox.reminder?.hour, minute: inbox.reminder?.minute });
  useEffect(() => { if (reminder) tellPhone(JSON.parse(reminder)); }, [reminder]);

  // Push tokens can change. Look once a day, and only while the phone still allows alerts, so this never opens a prompt.
  useEffect(() => {
    if (alerts !== 'on' || !allowed) return;
    try { if (lookedToday(day)) return; } catch { return; }
    void enableAlerts();
  }, [alerts, allowed, day]);
  // Turned off without a connection: the server has to hear it too, so try again each time the app is back.
  useEffect(() => { if (alerts === 'off') void forgetPushDevice(); }, [alerts, returns]);

  // Asked once, on a calm page, after the numbers are there to show. Android 12 and older has no prompt of its own.
  useEffect(() => {
    if (!ready || closed || lock !== null || !nutrition || !onPhone() || !['/home', '/scan'].includes(pathname)) return;
    const timer = setTimeout(() => { if (!document.querySelector('dialog[open], .badge-celebration, .sn-cam-overlay')) void noticeStatus().then(status => { if (status?.granted || status?.canAsk) setAsking(true); }); }, 1500);
    return () => clearTimeout(timer);
  }, [ready, closed, lock, nutrition, pathname]);
  if (!asking || !nutrition) return null;
  const later = () => { setAsking(false); setOpen(false); setClosed(true); };
  if (!open) return ready && ['/home', '/scan'].includes(pathname) ? <AppNotice text="Show nutrition on your lock screen?" onOpen={() => setOpen(true)} onClose={later} closeLabel="Dismiss lock screen offer"/> : null;
  const answer = async (yes: boolean) => {
    setBusy(true);
    setLock(yes && (await noticeStatus(true))?.granted ? 'on' : 'off');
    setBusy(false); setAsking(false);
  };
  const now = today(nutrition, day);
  return <Sheet title="Nutrition on your lock screen" busy={busy} onClose={later} description="See how your day is going without opening the app. Anyone holding your phone can see it too." footer={<div className="k-pair"><button type="button" className="pq-button" disabled={busy} onClick={() => void answer(false)}>Not now</button><button type="button" className="pq-button is-primary" disabled={busy} onClick={() => void answer(true)}>Show it</button></div>}>
    <CardPreview now={now}/>
    <p className="k-note">You can turn this off in Notifications.</p>
  </Sheet>;
}

/** The closed card as the phone draws it (NutritionCard.kt). */
function CardPreview({ now }: { now: ReturnType<typeof today> }) {
  const share = (key: 'calories' | 'protein' | 'carbs' | 'fats') => now.targets[key] > 0 ? Math.min(100, now[key] / now.targets[key] * 100) : 0;
  return <div className="lock-preview" aria-hidden="true">
    <span className="lock-app"><Icon name="dumbbell" size={16}/></span>
    <span className="lock-dial"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21.5" pathLength={48} strokeWidth="4" strokeDasharray=".35 .65"/><circle cx="24" cy="24" r="21.5" pathLength={100} strokeWidth="5" strokeDasharray={`${share('calories')} 100`} transform="rotate(-90 24 24)"/></svg>kcal</span>
    <p>{now.partial && 'At least'}<b>{now.calories.toLocaleString('en-US')}</b>{!now.partial && `of ${now.targets.calories.toLocaleString('en-US')}`}</p>
    <dl>{([['Protein', 'protein'], ['Carbs', 'carbs'], ['Fats', 'fats']] as const).map(([name, key]) => <div key={key} data-macro={key}><dt><i><i style={{ height: `${share(key)}%` }}/></i>{name}</dt><dd><b>{now[key].toLocaleString('en-US')}{now.partial && '+'}</b> g</dd></div>)}</dl>
  </div>;
}

/** Today's totals. A food without a value makes them "at least", never exact. */
function today({ meals, dietaryPlan }: { meals: FoodEntry[]; dietaryPlan?: DietaryPlan | null }, day: string) {
  const eaten = (meals ?? []).filter(meal => meal.date === day);
  const reads = { calories: (meal: FoodEntry) => meal.calories, protein: (meal: FoodEntry) => meal.protein, carbs: (meal: FoodEntry) => meal.carbs, fats: (meal: FoodEntry) => meal.fat };
  const total = (key: keyof typeof reads) => Math.round(nutrientTotal(eaten, reads[key]) ?? knownNutrientTotal(eaten, reads[key]).total ?? 0);
  return {
    day, targets: dietaryPlan ? planTargets(dietaryPlan) : nutritionTargets,
    partial: Object.values(reads).some(read => nutrientTotal(eaten, read) === null),
    calories: total('calories'), protein: total('protein'), carbs: total('carbs'), fats: total('fats'),
  };
}
