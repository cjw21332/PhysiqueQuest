// Talks to the phone shell (mobile/phoneNotices.ts) about alerts and the lock screen card. In a browser every call does nothing.
import { useCallback, useSyncExternalStore } from 'react';
import { api } from './api';
import { session } from './session';

type Bridge = { postMessage(message: string): void };
const bridge = () => typeof window === 'undefined' ? undefined : (window as unknown as { ReactNativeWebView?: Bridge }).ReactNativeWebView;
export const onPhone = () => Boolean(bridge());
export const tellPhone = (message: object) => { try { bridge()?.postMessage(JSON.stringify(message)); } catch { /* The next change is sent again. */ } };

/** Sends a question and waits for the shell's event. Null means the shell did not answer. */
const askPhone = <T,>(message: object, event: string, wait: number) => new Promise<T | null>(resolve => {
  if (!onPhone()) { resolve(null); return; }
  const heard = (reply: Event) => done((reply as CustomEvent<T>).detail);
  const done = (value: T | null) => { clearTimeout(timer); window.removeEventListener(event, heard); resolve(value); };
  const timer = setTimeout(() => done(null), wait);
  window.addEventListener(event, heard);
  tellPhone(message);
});

export type NoticeStatus = { granted: boolean; canAsk: boolean };
const STATUS = 'physiquequest:notice-status', REGISTERED = 'physiquequest-push-registration';
/** Both answers say whether the phone allows notifications. */
export const PERMISSION_REPLIES = [STATUS, REGISTERED];
/** Whether the phone lets the app show notifications. `ask` opens the phone's own prompt while it still may, so it waits for the person. */
export const noticeStatus = (ask = false) => askPhone<NoticeStatus>({ type: 'notice-status', ask }, STATUS, ask ? 120_000 : 8_000);

const keyOf = (kind: string) => { const id = session.current()?.id; return id ? `pq-${kind}:${id}` : null; };
/** This phone's registration, kept per account: the next person on the phone must not inherit it. */
const device = () => { const key = keyOf('push-device'); return key && localStorage.getItem(key); };
/** Before 1.9.7 the registration had no name and meant "alerts are on". The account that is signed in takes it over, once. */
export function adoptOldDevice() {
  const old = localStorage.getItem('physiquequest-push-device'), key = keyOf('push-device'), alerts = keyOf('alerts');
  if (!old || !key || !alerts) return;
  localStorage.removeItem('physiquequest-push-device');
  localStorage.setItem(key, old);
  if (localStorage.getItem(alerts) === null) localStorage.setItem(alerts, 'on');
  window.dispatchEvent(new Event(CHANGED));
}
/** True when today's look was done and this phone is still registered. Signing out removes the registration. */
export function lookedToday(day: string) {
  const looked = localStorage.getItem('pq-alerts-checked') === day && Boolean(device());
  localStorage.setItem('pq-alerts-checked', day);
  return looked;
}

/** Asks for permission, then registers this phone for alerts the server sends. The daily check-in needs only the permission. */
export async function enableAlerts() {
  const phone = await askPhone<NoticeStatus & { token?: string }>({ type: 'request-push-permission' }, REGISTERED, 120_000);
  let serverSends = false;
  const key = keyOf('push-device');
  if (phone?.token && key) try {
    const id = device() || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, id);
    serverSends = (await api.registerPushDevice(id, phone.token)).mode === 'expo';
  } catch { /* The check-in still works; registering is tried again another day. */ }
  return phone && { ...phone, serverSends };
}

/** Sends this phone's registration away. A sleeping server must not hold up the person, so this gives up after a while. */
export async function forgetPushDevice() {
  const id = device(), key = keyOf('push-device');
  if (!id || !key) return;
  await Promise.race([
    api.revokePushDevice(id).then(() => localStorage.removeItem(key)),
    new Promise(resolve => setTimeout(resolve, 8_000)),
  ]).catch(() => undefined);
}

type Choice = 'on' | 'off';
const CHANGED = 'physiquequest:notice-choice';
const listen = (changed: () => void) => { window.addEventListener(CHANGED, changed); window.addEventListener('storage', changed); return () => { window.removeEventListener(CHANGED, changed); window.removeEventListener('storage', changed); }; };

/** This account's choice on this phone; null until it has been made. */
export function useNoticeChoice(kind: 'alerts' | 'lock-nutrition') {
  const choice = useSyncExternalStore(listen, () => {
    const key = keyOf(kind);
    try { return key && localStorage.getItem(key) as Choice | null; } catch { return null; }
  }, () => null);
  const choose = useCallback((value: Choice) => {
    const key = keyOf(kind);
    try { if (key) localStorage.setItem(key, value); } catch { /* Asked again next time. */ }
    window.dispatchEvent(new Event(CHANGED));
  }, [kind]);
  return [choice as Choice | null, choose] as const;
}
