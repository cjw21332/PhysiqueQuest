'use client';

import './coach-reference.css';
import './manual-session.css';
import './coach.css';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Profile } from '../Home/types';
import CoachPlan from './CoachPlan';
import ExerciseLibrary from './ExerciseLibrary';
import CameraCheck from './CameraCheck';
import RoutineSession, { readWorkoutDraft } from './RoutineSession';
import { DEFAULT_REST_SECONDS, routineSnapshot } from './workoutRoutine';
import { restWithPreference } from '../../lib/programSuggest';
import WorkoutReport from './WorkoutReport';
import BottomNav from '../Home/BottomNav';
import { useRouter } from 'next/navigation';
import { useSettings } from '../../hooks/useSettings';
import { createRequestKey } from '../../lib/requestKey';
import { api, type WorkoutSessionRecord, type CoachExercise } from '../../lib/api';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import SessionChoice, { readTrainingMode, saveTrainingMode, type TrainingMode } from './SessionChoice';
import OutcomeDialog from '../../components/OutcomeDialog';
import ProgramsHub from './ProgramsHub';
import TabHeader from '../../components/TabHeader';

type View = 'plan' | 'programs' | 'library' | 'review' | 'session' | 'report';
const TABS: { view: View; label: string; name?: string }[] = [{ view: 'plan', label: 'Today' }, { view: 'programs', label: 'Programs' }, { view: 'library', label: 'Library', name: 'Exercise library' }];

export default function CoachSection({ profile }: { profile: Profile }) {
  const { push: navigate } = useRouter();
  const [view, setView] = useScreenRoute<View>('/coach', { plan: '', programs: '/programs', library: '/library', review: '/review', session: '/session', report: '/report' }, 'plan');
  const [sessionExercises, setSessionExercises] = useState<CoachExercise[]>([]);
  const [sessionTitle, setSessionTitle] = useState('Workout session');
  // 'start' asks and then starts; 'change' only sets how the next workout runs.
  const [choice, setChoice] = useState<'start' | 'change' | null>(null);
  const [mode, setMode] = useState<TrainingMode | null>(null);
  useEffect(() => setMode(readTrainingMode()), []);
  const [sessionMode, setSessionMode] = useState<'manual'>('manual');
  const [tracked, setTracked] = useState(false);
  const [startingSession, setStartingSession] = useState(false);
  const [workout, setWorkout] = useState<WorkoutSessionRecord | null>(null);
  const [actionError, setActionError] = useState('');
  const [recoverable, setRecoverable] = useState<WorkoutSessionRecord | null>(null);
  const [checking, setChecking] = useState(true);
  const [checkFailed, setCheckFailed] = useState(false);
  const starting = useRef(false);
  const startAttempt = useRef<{ requestKey: string; startedAt: string } | null>(null);
  const recoveryRequest = useRef(0);
  useEffect(() => { document.querySelector('.k-scroll')?.scrollTo({ top: 0 }); }, [view]);
  useEffect(() => {
    if (view === 'session' && workout?.status === 'completed') { window.history.replaceState(null, '', '/coach/report'); return; }
    if ((view !== 'session' && view !== 'report') || workout) return;
    let active = true;
    let id: string | null = null;
    try { if (view === 'report') id = sessionStorage.getItem('physiquequest-last-workout-report'); } catch { /* Storage may be unavailable. */ }
    const request = id ? api.getWorkout(id) : view === 'session' ? api.getActiveWorkout() : api.latestLocalReport();
    void request.then(saved => {
      if (!active) return;
      if (saved && saved.status === (view === 'report' ? 'completed' : 'active')) { setSessionMode('manual'); setWorkout(saved); setSessionTitle(saved.routineName || 'Workout session'); }
      else window.history.replaceState(null, '', '/coach');
    }).catch(() => { if (active) { setActionError('Could not load your workout. Please try again.'); window.history.replaceState(null, '', '/coach'); } });
    return () => { active = false; };
  }, [view, workout, sessionExercises.length]);
  /** What the server said about an open workout. `quiet` leaves the Start button as it is. */
  const refreshRecovery = useCallback(async (quiet = false) => {
    const request = ++recoveryRequest.current;
    if (!quiet) setChecking(true);
    try {
      const candidate = await api.getActiveWorkout(true); // A workout may have been started on another device a moment ago.
      const saved = candidate?._id && candidate.status === 'active' ? await api.getWorkout(candidate._id) : null;
      if (request !== recoveryRequest.current) return 'failed';
      const open = saved?.status === 'active' ? saved : null;
      setRecoverable(open); setCheckFailed(false);
      return open ? 'open' : 'none';
    } catch {
      if (request === recoveryRequest.current) { setRecoverable(null); setCheckFailed(true); }
      return 'failed';
    } finally { if (request === recoveryRequest.current) setChecking(false); }
  }, []);
  useEffect(() => {
    if (view !== 'plan' && view !== 'programs' && view !== 'library' && view !== 'review') return;
    void refreshRecovery();
    const refresh = () => { if (document.visibilityState === 'visible') void refreshRecovery(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      recoveryRequest.current++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [view, refreshRecovery]);
  // A failed check is not shown: it repeats by itself, and Start checks again before it opens anything.
  useEffect(() => {
    if (!checkFailed || view !== 'plan' && view !== 'programs' && view !== 'library' && view !== 'review') return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refreshRecovery(true); }, 15_000);
    return () => clearInterval(timer);
  }, [checkFailed, view, refreshRecovery]);
  const { settings } = useSettings();
  const [toast, setToast] = useState('');
  const goHome = () => navigate('/home');
  const startSession = async (selected = sessionExercises, title = sessionTitle, withCamera = false) => {
    if (starting.current) return;
    starting.current = true; setStartingSession(true); setActionError('');
    try {
      if (!selected.length) throw new Error('Select a program with available exercises first.');
      // The account's minimum rest (Me › Training preference) applies to every session, whichever screen started it.
      if (profile.restSeconds) selected = selected.map(row => { const rest = restWithPreference(row.restBetweenSets ?? DEFAULT_REST_SECONDS, row.restAfterExercise ?? DEFAULT_REST_SECONDS, profile.restSeconds); return { ...row, restBetweenSets: rest.restSets, restAfterExercise: rest.restNext }; });
      startAttempt.current ??= { requestKey: createRequestKey(), startedAt: new Date().toISOString() };
      let created = await api.startManualWorkout({kind:'create',data:{...startAttempt.current, exerciseIds:selected.map(row => row.exerciseId), exercises:routineSnapshot(selected),routineName:title,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}});
      // Program rest timers go through the routine update the session already uses; defaults apply if it fails.
      if (selected.some(row => row.restBetweenSets !== undefined)) {
        try { created = await api.updateWorkoutRoutine(created._id, created.revision ?? 0, routineSnapshot(selected).map((row, index) => ({ ...row, restBetweenSets: selected[index].restBetweenSets ?? DEFAULT_REST_SECONDS, restAfterExercise: selected[index].restAfterExercise ?? DEFAULT_REST_SECONDS })), title); }
        catch { /* Rests stay editable in the session. */ }
      }
      setTracked(withCamera); setSessionMode('manual'); setWorkout(created); setChoice(null); setView('session');
    } catch (err) { setActionError(err instanceof Error ? err.message : 'Could not start workout.'); }
    finally { starting.current = false; setStartingSession(false); }
  };
  const resume = async () => {
    if (starting.current || !recoverable) return;
    starting.current = true; setStartingSession(true); setActionError('');
    try {
      let saved = await api.getWorkout(recoverable._id);
      if (saved.status !== 'active') { setRecoverable(null); return; }
      if (!saved.pausedAt) {
        const checkpoint = readWorkoutDraft(saved._id).checkpoint;
        const pauseTime = Math.min(Date.now(), Math.max(Date.parse(saved.startedAt), checkpoint ? Date.parse(checkpoint) : Date.now()));
        saved = await api.pauseWorkout(saved._id, { paused: true, occurredAt: new Date(pauseTime).toISOString(), expectedRevision: saved.revision ?? 0 });
      }
      setTracked(false); setSessionMode('manual');
      setWorkout(saved); setView('session'); setSessionTitle(saved.routineName || 'Workout session');
    } catch (err) { setActionError(err instanceof Error ? err.message : 'Could not restore workout. Try again.'); }
    finally { starting.current = false; setStartingSession(false); }
  };
  const chooseMode = (next: TrainingMode) => {
    saveTrainingMode(next); setMode(next);
    if (choice === 'start') void startSession(sessionExercises, sessionTitle, next === 'camera'); else setChoice(null);
  };
  const ready = async () => {
    if (checking || recoverable) { setActionError(recoverable ? 'Finish your open workout before starting another.' : 'Still checking for an open workout. Try again in a moment.'); return false; }
    if (checkFailed) {
      const found = await refreshRecovery();
      if (found === 'failed') setActionError('Could not start yet. Check your connection and try again.');
      // An open workout is now on the page itself, with its Resume button.
      if (found !== 'none') return false;
    }
    return !starting.current;
  };
  const openSession = async (selected: CoachExercise[], title = 'Workout session') => {
    if (!await ready()) return;
    startAttempt.current = null; setSessionExercises(selected); setSessionTitle(title);
    const last = readTrainingMode();
    if (last) void startSession(selected, title, last === 'camera'); else setChoice('start');
  };
  const changeMode = async (selected: CoachExercise[], title = 'Workout session') => {
    if (!await ready()) return;
    startAttempt.current = null; setSessionExercises(selected); setSessionTitle(title); setChoice('change');
  };
  const hub = view === 'plan' || view === 'programs' || view === 'library';

  return (
    <section className={view === 'session' ? 'coach-section coach-view-session' : 'k-screen'}>
      <div className={view === 'session' ? 'coach-scroll' : 'k-scroll'}><div className={view === 'session' ? 'ch-session' : 'k-page'}>
        {hub && <TabHeader title="Coach"/>}
        {hub && <nav className="k-tabs" aria-label="Coach sections">{TABS.map(tab => <button type="button" key={tab.view} aria-label={tab.name} aria-current={view === tab.view ? 'page' : undefined} onClick={() => setView(tab.view)}>{tab.label}</button>)}</nav>}
        {view === 'plan' && <>
          <CoachPlan profile={profile} checking={checking} open={recoverable} openCamera={!!recoverable && !!readWorkoutDraft(recoverable._id).camera} onResume={() => void resume()} starting={startingSession} mode={mode} onChangeMode={changeMode} onStart={openSession} onBrowse={() => setView('programs')} onReport={saved => { setWorkout(saved); try { sessionStorage.setItem('physiquequest-last-workout-report', saved._id); } catch { /* A reload then opens the latest report. */ } setView('report'); }}/>
        </>}
        {view === 'programs' && <ProgramsHub profile={profile} mode={mode} onChangeMode={changeMode} onStart={openSession} onOpenPlan={() => setView('plan')}/>}
        {view === 'library' && <>
          <ExerciseLibrary embedded selectedEquipment={profile.equipment ?? []} onBack={() => setView('plan')} onStartPersonal={async (item, mode) => { if (!await ready()) return; startAttempt.current=null; const selected: CoachExercise[] = [{ exerciseId:item._id, name:item.name, group:item.targetMuscle, targetMuscle:item.targetMuscle, equipment:item.equipment, tracking:'Manual', prescription:'1 × 10' }]; setSessionExercises(selected); setSessionTitle(item.name); if (mode === 'upload') setView('review'); else void startSession(selected, item.name); }}/>
        </>}
        {view === 'review' && <CameraCheck exercises={sessionExercises} profile={profile} onBack={() => setView('plan')} onStart={() => void startSession()}/>}
        {(view === 'session' || view === 'report') && !workout && <div className="k-outline" role="status" aria-label="Loading your workout"><span className="k-skel"/><span className="k-skel"/><span className="k-skel"/></div>}
        {view === 'session' && workout?.status === 'active' && <RoutineSession tracked={tracked} title={sessionTitle} onCancel={() => { setWorkout(null); setRecoverable(null); setView('plan'); }} mode={sessionMode} workout={workout} thresholdSeconds={settings.threshold} contactName={profile.contactName??''} contactPhone={profile.contactPhone??''} onSaved={setWorkout} onComplete={saved=>{setWorkout(saved);setRecoverable(null);try { sessionStorage.setItem('physiquequest-last-workout-report', saved._id); } catch {} setView('report');}}/>}
        {view === 'report' && workout?.status === 'completed' && <WorkoutReport workout={workout} title={workout.routineName || sessionTitle} exercises={sessionExercises} onBack={() => setView('plan')} onHome={goHome}/>}
      </div></div>
      {hub && <BottomNav/>}
      {choice && <SessionChoice busy={startingSession} error={actionError} onClose={() => { setChoice(null); setActionError(''); }} onChoose={() => chooseMode('manual')} onTrack={() => chooseMode('camera')} onReviewVideo={() => { setChoice(null); setView('review'); }} />}
      {actionError && !choice && <OutcomeDialog kind="error" title="Workout unavailable" message={actionError} onClose={() => setActionError('')} actionLabel="OK"/>}
      {toast && <OutcomeDialog kind="info" title="Sharing unavailable" message={toast} onClose={() => setToast('')}/>}
    </section>
  );
}
