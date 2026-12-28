'use client';
import { titleCase } from '../../lib/titleCase';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../Home/icons';
import { InactivityCountdown, EmergencyAlarm } from './InactivityViews';
import { api, type CoachExercise } from '../../lib/api';
import { useCameraStream } from '../../hooks/useCameraStream';
import { startAlarm, stopAlarm } from '../../lib/alarmAudio';
import { COUNTDOWN_SECONDS } from '../../lib/inactivityConstants.mjs';

type NativeEvent =
  | { type: 'countdown-started' }
  | { type: 'cancelled'; reason: 'movement' | 'im-okay' }
  | { type: 'alarm-started'; nativeAudio: boolean }
  | { type: 'alarm'; location: { lat: number; lng: number; accuracyMeters: number; capturedAt: string } | null; nativeAudio?: boolean }
  | { type: 'stopped' }
  | { type: 'motion-status'; available: boolean };

type Phase = 'active' | 'countdown' | 'alarm';

type Props = {
  exercise: Pick<CoachExercise, 'exerciseId' | 'name' | 'equipment'>;
  workoutId: string;
  thresholdSeconds: number;
  contactName: string;
  contactPhone: string;
  onEnd: (seconds: number) => Promise<void>;
  onPause: (paused: boolean) => Promise<void>;
  initialSeconds?: number;
  initialPaused?: boolean;
  onCheckpoint?: () => void;
  controlsDisabled?: boolean;
  routineTitle?: ReactNode;
  routineProgress?: ReactNode;
  onMenu?: () => void;
  renderRoutine?: (paused: boolean) => ReactNode;
};

/** Posts a command to the Expo host. Does nothing in a plain browser. */
export function postToHost(message: Record<string, unknown>) {
  const bridge = (window as unknown as { ReactNativeWebView?: { postMessage: (data: string) => void } }).ReactNativeWebView;
  bridge?.postMessage(JSON.stringify(message));
}

function newKey() {
  return globalThis.crypto?.randomUUID?.() ?? `inactivity-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function LiveSession({ exercise, workoutId, thresholdSeconds, contactName, contactPhone, onEnd, onPause, initialSeconds = 0, initialPaused = false, onCheckpoint, controlsDisabled = false, renderRoutine, routineTitle, routineProgress, onMenu }: Props) {
  const [seconds, setSeconds] = useState(initialSeconds);
  const [paused, setPaused] = useState(initialPaused);
  useEffect(() => { setPaused(initialPaused); }, [initialPaused]);
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<Phase>('active');
  const phaseRef = useRef<Phase>('active');
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [alert, setAlert] = useState<{ id: string; status: 'pending' | 'delivered' | 'failed' | 'cancelled'; errorCode?: string; locationShared: boolean; resolved: boolean } | null>(null);
  const [recordedAt, setRecordedAt] = useState('');
  const [motionAvailable, setMotionAvailable] = useState<boolean | null>(null);
  const [canViewAdmin, setCanViewAdmin] = useState(false);
  const [adminAccessError, setAdminAccessError] = useState('');
  const [stopError, setStopError] = useState('');
  const [stopPending, setStopPending] = useState(false);
  const [finishBusy, setFinishBusy] = useState(false);
  const alarmStopRequested = useRef(false);
  const time = `${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;
  const changePhase = (nextPhase: Phase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  };
  const camera = useCameraStream({
    screen: 'live-session',
    exerciseName: exercise.name,
    equipment: exercise.equipment,
    elapsed: time,
  }, true);

  const secondsRef = useRef(seconds);
  secondsRef.current = seconds;
  useEffect(() => {
    if (paused || phase !== 'active') return;
    // Wall-clock based so a throttled or backgrounded WebView does not lose time.
    const base = Date.now() - secondsRef.current * 1000;
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - base) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [paused, phase]);
  // Checkpoint every 15 s and whenever the app is hidden, instead of writing storage every second.
  useEffect(() => { if (seconds % 15 === 0) onCheckpoint?.(); }, [seconds, onCheckpoint]);
  useEffect(() => {
    const save = () => { if (document.visibilityState === 'hidden') onCheckpoint?.(); };
    // visibilitychange bubbles from document to window.
    window.addEventListener('visibilitychange', save);
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('visibilitychange', save); window.removeEventListener('pagehide', save); };
  }, [onCheckpoint]);
  // Keep the screen on while a session is active (native host, with the browser Wake Lock API as fallback).
  useEffect(() => {
    if (phase !== 'active') return;
    postToHost({ type: 'keep-awake', on: true });
    let lock: { release: () => Promise<void> } | undefined;
    let cancelled = false;
    const request = () => (globalThis.navigator as Navigator | undefined as (Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }) | undefined)?.wakeLock?.request('screen')
      .then(sentinel => { if (cancelled) void sentinel.release(); else lock = sentinel; }).catch(() => undefined);
    void request();
    const reacquire = () => { if (document.visibilityState === 'visible') void request(); };
    window.addEventListener('visibilitychange', reacquire);
    return () => { cancelled = true; window.removeEventListener('visibilitychange', reacquire); void lock?.release().catch(() => undefined); postToHost({ type: 'keep-awake', on: false }); };
  }, [phase]);

  // Countdown ticks down locally once the host reports it started; the host decides when it ends.
  useEffect(() => {
    if (phase !== 'countdown') return;
    const id = window.setInterval(() => setCountdown(c => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (renderRoutine) return;
    let active = true;
    api.getAuthMe()
      .then(user => {
        if (!active) return;
        setCanViewAdmin(user.role === 'admin');
        setAdminAccessError('');
      })
      .catch(() => {
        if (!active) return;
        setCanViewAdmin(false);
        setAdminAccessError('Administrator access could not be verified. The alert log is unavailable.');
      });
    return () => { active = false; };
  }, [Boolean(renderRoutine)]);

  useEffect(() => {
    if (renderRoutine) camera.stop(true);
    else if (paused || phase !== 'active') camera.stop();
    else if (camera.shouldAutoStart && camera.status === 'idle') void camera.start();
  }, [camera.start, camera.status, camera.stop, camera.shouldAutoStart, phase, paused, Boolean(renderRoutine)]);

  // Native host events arrive through the WebView bridge.
  useEffect(() => {
    const onNative = (event: Event) => {
      if (renderRoutine) return;
      const detail = (event as CustomEvent<NativeEvent>).detail;
      if (!detail) return;
      if (detail.type === 'motion-status') setMotionAvailable(detail.available);
      if (detail.type === 'countdown-started' && phaseRef.current === 'active') {
        camera.stop();
        setCountdown(COUNTDOWN_SECONDS);
        changePhase('countdown');
      }
      if (detail.type === 'cancelled') {
        if (phaseRef.current !== 'countdown') return;
        changePhase('active');
        void api.sendInactivityEvent({ idempotencyKey: newKey(), eventType: 'cancelled', workoutSessionId: workoutId }).catch(() => undefined);
      }
      // The host owns the transition: a cancellation tap may arrive after its
      // countdown expires. Always reveal the stop control once sound starts.
      if (detail.type === 'alarm-started' && phaseRef.current !== 'alarm') beginAlarm(detail.nativeAudio);
      if (detail.type === 'alarm') {
        if (phaseRef.current !== 'alarm') beginAlarm(detail.nativeAudio);
        void raiseAlarm(detail.location);
      }
      if (detail.type === 'stopped') stopSound();
    };
    window.addEventListener('physiquequest-inactivity', onNative);
    return () => window.removeEventListener('physiquequest-inactivity', onNative);
    // raiseAlarm and stopSound read refs and stable setters; camera.stop is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.stop, workoutId, Boolean(renderRoutine)]);

  // Start the host's inactivity monitor when the session mounts; stop it on unmount.
  useEffect(() => {
    if (renderRoutine || paused) { postToHost({ type: 'inactivity-stop' }); return; }
    postToHost({ type: 'inactivity-start', thresholdMs: thresholdSeconds * 1000 });
    postToHost({ type: 'inactivity-request-motion-status' });
    return () => {
      postToHost({ type: 'inactivity-stop' });
      stopSound();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thresholdSeconds, paused, Boolean(renderRoutine)]);

  const playSound = () => startAlarm();
  const stopSound = () => stopAlarm();

  function beginAlarm(nativeAudio = false) {
    alarmStopRequested.current = false;
    if (!nativeAudio) playSound();
    changePhase('alarm');
    setRecordedAt(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
  }

  async function raiseAlarm(location: Extract<NativeEvent, { type: 'alarm' }>['location']) {
    const key = newKey();
    try {
      const record = await api.sendInactivityEvent({
        idempotencyKey: key,
        eventType: 'inactivity',
        workoutSessionId: workoutId,
        exerciseId: exerciseRef.current.exerciseId ?? exerciseRef.current.name,
        ...(location ? { location } : {}),
      });
      setAlert({
        id: record._id ?? record.id ?? '',
        status: record.status,
        errorCode: record.errorCode,
        locationShared: Boolean(location),
        resolved: false,
      });
      if (alarmStopRequested.current) await resolveAlert(record._id ?? record.id ?? '');
    } catch {
      setAlert({ id: '', status: 'failed', errorCode: 'DELIVERY_NOT_CONFIRMED', locationShared: Boolean(location), resolved: false });
      if (alarmStopRequested.current) {
        setStopPending(false);
        setStopError('The alert could not be confirmed by the server. Keep this screen open and contact your administrator.');
      }
    }
  }

  const resolveAlert = async (alertId: string) => {
    if (!alertId) {
      setStopPending(false);
      setStopError('The alert could not be confirmed by the server. Keep this screen open and contact your administrator.');
      return;
    }
    try {
      await api.resolveSafetyAlert(alertId);
      setAlert(current => current ? { ...current, resolved: true } : current);
      setStopError('');
    } catch (err) {
      setStopError(err instanceof Error ? err.message : 'Could not record the stop. Hold again to retry.');
    } finally {
      setStopPending(false);
    }
  };

  const holdComplete = async () => {
    postToHost({ type: 'inactivity-hold-stop' });
    stopSound();
    alarmStopRequested.current = true;
    setStopPending(true);
    setStopError('');
    if (alert?.id) await resolveAlert(alert.id);
  };

  const finishSession = async () => {
    setFinishBusy(true);
    setStopError('');
    try {
      await onEnd(seconds);
    } catch (err) {
      setStopError(err instanceof Error ? err.message : 'Could not save the workout.');
    } finally {
      setFinishBusy(false);
    }
  };

  const imOkay = () => {
    postToHost({ type: 'inactivity-im-okay' });
    changePhase('active');
    void api.sendInactivityEvent({ idempotencyKey: newKey(), eventType: 'cancelled', workoutSessionId: workoutId }).catch(() => undefined);
  };

  const togglePause = async () => {
    setBusy(true); setError('');
    try { await onPause(!paused); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update the workout.'); }
    finally { setBusy(false); }
  };
  const end = async () => {
    setBusy(true); setError('');
    try { await onEnd(seconds); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save the workout.'); }
    finally { setBusy(false); }
  };

  if (phase === 'countdown') {
    return <InactivityCountdown remainingSeconds={countdown} thresholdSeconds={thresholdSeconds} exerciseName={titleCase(exercise.name)} contactName={contactName} onImOkay={imOkay} />;
  }
  if (phase === 'alarm') {
    return (
      <EmergencyAlarm
        exerciseName={titleCase(exercise.name)}
        recordedAt={recordedAt}
        contactName={contactName}
        contactPhone={contactPhone}
        status={alert?.status ?? 'pending'}
        errorCode={alert?.errorCode}
        locationShared={alert?.locationShared ?? false}
        resolved={alert?.resolved ?? false}
        canViewAdmin={canViewAdmin}
        adminAccessError={adminAccessError}
        stopError={stopError}
        finishing={finishBusy}
        stopping={stopPending}
        onHoldComplete={() => void holdComplete()}
        onFinishSession={finishSession}
      />
    );
  }

  return (
    <section className={renderRoutine ? 'manual-session' : 'live-session'}>
      {renderRoutine ? <header className="wo-head">
        <h1 className="visually-hidden">{routineTitle}</h1>
        <b className="session-time" role="timer" aria-live="off" aria-label="Elapsed time">{time}</b>
        {routineProgress}
        <button type="button" className={`wo-pause${paused ? ' is-paused' : ''}`} aria-label={paused ? 'Resume workout' : 'Pause workout'} disabled={busy || controlsDisabled} onClick={() => void togglePause()}>{paused ? <Icon name="play" size={16}/> : <Icon name="pause" size={16}/>}<span>{paused ? 'Resume' : 'Pause'}</span></button>
        <button type="button" className="wo-icon" aria-label="Workout menu" aria-haspopup="dialog" onClick={onMenu}><Icon name="more" size={24}/></button>
        {paused && <p className="wo-paused" role="status">Session paused. Resume to log sets.</p>}
        {error && <p className="wo-alert is-error" role="alert">{error}</p>}
      </header> : <header className="live-session-head">
        <div className="session-meta">{titleCase(exercise.name)}</div>
        <b className="session-time" aria-label="Elapsed time">{time}</b>
      </header>}
      {renderRoutine?.(paused)}
      {!renderRoutine && <><div ref={camera.frameRef} className="live-video">
        <video ref={camera.videoRef} className={`live-camera ${camera.facing === 'front' ? 'front-facing' : ''}`} autoPlay muted playsInline style={camera.nativePreview ? { opacity: 0 } : undefined} />
        {camera.status !== 'on' && <div className="live-scene" aria-hidden="true" />}
        {!camera.nativePreview && <>
          <span className="form-score"><Icon name="shield" size={14}/> Form analysis unavailable</span>
          <div className="live-time-card"><small>Elapsed</small><b>{time}</b></div>
          <div className="exercise-label"><small>{exercise.equipment}</small><b>{titleCase(exercise.name)}</b></div>
        </>}
        {camera.status === 'on' && !camera.nativePreview && (
          <button type="button" className="camera-facing-toggle" onClick={camera.switchFacing} aria-label={`Switch to ${camera.facing === 'back' ? 'front' : 'back'} camera`}>
            {camera.facing === 'back' ? 'Front camera' : 'Back camera'}
          </button>
        )}
      </div>
      {camera.status === 'on' && <button type="button" className="secondary" onClick={()=>camera.stop(true)}>Turn camera off</button>}
      {camera.status !== 'on' && (
        <div className="live-camera-action">
          <button type="button" className="secondary" disabled={camera.status === 'starting'} onClick={() => void camera.start()}>
            {camera.status === 'starting' ? 'Starting camera...' : camera.recoveryState.phase === 'failed' ? 'Try again' : 'Enable camera'}
          </button>
          {camera.message && <p role="alert">{camera.message}</p>}
        </div>
      )}
      <p className="live-notice" role="note">Live video is a preview and does not automatically save sets or reps. Keep the app open and the screen on during your workout.</p>
      <div className="session-progress-label"><span>Elapsed time</span><b>{time}</b></div>
      <div className="session-progress-track"><i style={{width: `${Math.min(seconds / 1800 * 100, 100)}%`}}/></div></>}
      {!renderRoutine && motionAvailable === false && <p className="scan-warning" role="status">Movement detection needs the phone app with an accelerometer. Countdown is off on this device.</p>}
      {!renderRoutine && <div className="session-controls">
        <button type="button" className="pause-button" aria-label={paused ? 'Resume workout' : 'Pause workout'} disabled={busy || controlsDisabled} onClick={() => void togglePause()}>{paused ? <Icon name="play" size={16}/> : <Icon name="pause" size={16}/>}{paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="end-button" disabled={busy || controlsDisabled} onClick={() => void end()}>{busy ? 'Saving...' : 'End session'}</button>
      </div>}
      {!renderRoutine && paused && <div className="paused-banner">Session paused</div>}
      {!renderRoutine && error && <p className="scan-warning" role="alert">{error}</p>}
    </section>
  );
}
