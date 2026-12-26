'use client';
import { useEffect, useRef, type RefObject } from 'react';
import { api } from '../lib/api';

/** What the Android app needs to text the emergency contact by itself: their number, and who the text is about. */
export function emergencyTextDetails(profile: { contactPhone?: unknown; name?: unknown } | null) {
  return {
    ...(typeof profile?.contactPhone === 'string' ? { contactPhone: profile.contactPhone.slice(0, 30) } : {}),
    ...(typeof profile?.name === 'string' ? { personName: profile.name.slice(0, 100) } : {}),
  };
}

/** Records the native tracker's still-body alarm, with how the phone's own text to the contact went, and reports the server's status back. */
export function usePoseSafetyRelay(exerciseId: string, live: RefObject<boolean>, workoutSessionId?: string) {
  const alert = useRef<Promise<string | null> | null>(null);
  useEffect(() => {
    const report = (status: 'pending' | 'delivered' | 'failed') => window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'pose-safety-status', status }));
    const receive = (event: Event) => {
      const { type, phoneText } = (event as CustomEvent<{ type?: string; phoneText?: 'sent' | 'failed' | 'unknown' }>).detail ?? {};
      if (type === 'alarm' && live.current && !alert.current) {
        const idempotencyKey = globalThis.crypto?.randomUUID?.() ?? `pose-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        report('pending');
        alert.current = api.sendInactivityEvent({ idempotencyKey, eventType: 'inactivity', exerciseId, ...(workoutSessionId ? { workoutSessionId } : {}), ...(phoneText ? { phoneText } : {}) })
          .then(record => { report(record.status === 'delivered' ? 'delivered' : 'failed'); return record._id ?? record.id ?? null; })
          .catch(() => { report('failed'); return null; });
      } else if (type === 'stop' && alert.current) {
        void alert.current.then(id => { if (id) return api.resolveSafetyAlert(id).catch(() => {}); });
      }
    };
    window.addEventListener('physiquequest-pose-safety', receive);
    return () => window.removeEventListener('physiquequest-pose-safety', receive);
  }, [exerciseId, live, workoutSessionId]);
  /** Call when a new tracking session starts, so its alarm is sent as a new alert. */
  return () => { alert.current = null; };
}
