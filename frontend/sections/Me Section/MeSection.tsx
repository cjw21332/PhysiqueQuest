'use client';

import { useEffect, useState } from 'react';
import { Icon } from '../Home/icons';
import { IconTile, type Tone } from '../../components/Tone';
import BottomNav from '../Home/BottomNav';
import TabHeader from '../../components/TabHeader';
import { api } from '../../lib/api';
import { useBackendConnection } from '../../hooks/useBackendConnection';
import { getCurrentUser, PROFILE_STORAGE_KEY } from '../../lib/auth';
import type { Profile } from '../Home/types';
import PersonalExercises from './PersonalExercises';
import PersonalDataEdit from './PersonalDataEdit';
import GoalsEdit from './GoalsEdit';
import TrainingPreferenceEdit from './TrainingPreferenceEdit';
import HealthProfileEdit from './HealthProfileEdit';
import AppFeedbackForm from './AppFeedbackForm';
import EmergencyContactEdit from './EmergencyContactEdit';
import { useActivity } from '../../hooks/useActivity';
import { buildBadgeCollection } from '../Quests Section/badgeProgress';
import Settings, { TermsAndPrivacy } from './Settings';
import './me.css';
import { normalizeTrainingDays } from '../../lib/trainingDays';
import ForgotPasswordFlow from '../Forgot Password/ForgotPasswordFlow';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import ProfilePhoto from './ProfilePhoto';
import { updateNutritionForProfile } from '../../lib/weightUpdate';
import { useRouter } from 'next/navigation';

type MeView = 'profile' | 'settings' | 'terms' | 'personal-exercises' | 'edit-personal' | 'edit-goals' | 'edit-training' | 'edit-health' | 'edit-emergency' | 'app-feedback';

type Counted = Pick<Parameters<typeof buildBadgeCollection>[0], 'ranking' | 'workouts' | 'summary' | 'nutrition'>;

function Stat({ value, label, failed }: { value: number | null; label: string; failed: boolean }) {
  return <li>{value !== null ? <b>{value.toLocaleString()}</b> : failed ? <b>–<span className="visually-hidden">Not loaded</span></b> : <b className="k-skel"><span className="visually-hidden">Loading</span></b>}<span>{label}</span></li>;
}

function ProfileRow({ icon, tone, title, note, value, onClick }: { icon: string; tone: Tone; title: string; note?: string; value?: string; onClick: () => void }) {
  return <button className="k-row" type="button" onClick={onClick}>
    <IconTile name={icon} tone={tone}/>
    <span className="k-grow"><strong>{title}</strong>{note && <small>{note}</small>}</span>
    {value && <span className="k-end">{value}</span>}
    <Icon name="chevron-right" size={20}/>
  </button>;
}

export default function MeSection({ profile, onLogoutRequest }: { profile: Profile; onLogoutRequest?: () => void }) {
  const router = useRouter();
  const connected = useBackendConnection();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [currentProfile, setCurrentProfile] = useState(profile);
  const accountEmail = currentProfile.email || getCurrentUser()?.email || '';
  const [view, setView] = useScreenRoute<MeView>('/me', { profile: '', settings: '/settings', terms: '/terms', 'personal-exercises': '/personal-exercises', 'edit-personal': '/personal-data', 'edit-goals': '/goals', 'edit-training': '/training', 'edit-health': '/health', 'edit-emergency': '/emergency-contact', 'app-feedback': '/feedback' }, 'profile');
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const backFromJourneyEditor = () => { setSaveError(''); const from = new URLSearchParams(window.location.search).get('from'); if (from === 'goals') router.push('/goals'); else if (from === 'programs') router.push('/coach/programs'); else setView('profile'); };
  const { activity, badges: savedBadges, loading: activityLoading, error: activityError, refresh: refreshActivity } = useActivity();
  const [settled, setSettled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const activityReady = !activityLoading && !activityError;
  const [counted, setCounted] = useState<Counted>({ ranking: null, workouts: null, summary: null, nutrition: null });
  useEffect(() => {
    if (view !== 'profile') return;
    let active = true;
    setSettled(false);
    // The same four reads as Quests, so the badge count matches what it shows.
    Promise.allSettled([api.getLeaderboard('all'), api.getAllWorkouts(), api.getWorkoutSummary(), api.getNutrition()]).then(([rank, workouts, summary, nutrition]) => {
      if (!active) return;
      setSettled(true);
      setCounted({ ranking: rank.status === 'fulfilled' && rank.value?.self && Number.isFinite(rank.value.self.rank) && Number.isFinite(rank.value.self.points) ? rank.value : null, workouts: workouts.status === 'fulfilled' && Array.isArray(workouts.value) ? workouts.value : null, summary: summary.status === 'fulfilled' && Array.isArray(summary.value?.trainingDates) && Array.isArray(summary.value?.personalRecords) ? summary.value : null, nutrition: nutrition.status === 'fulfilled' && Array.isArray(nutrition.value?.water) && Array.isArray(nutrition.value?.meals) ? nutrition.value : null });
    });
    return () => { active = false; };
  }, [view, attempt]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => { if (!connected) { setPhotoOpen(false); setPasswordOpen(false); } }, [connected]);
  useEffect(() => { setCurrentProfile(profile); }, [profile]);

  const equipment = currentProfile.equipment?.length ? currentProfile.equipment.join(', ') : 'Bodyweight';
  const selectedTrainingDays = normalizeTrainingDays(currentProfile.days || []);
  const daysPerWeek = selectedTrainingDays.length;
  const conditionCount = currentProfile.conditions?.includes('None of these') ? 0 : (currentProfile.conditions?.length ?? 0);
  const weightUnit = currentProfile.weightUnit || '';
  const goalWeight = currentProfile.targetWeight ? `${currentProfile.targetWeight} ${weightUnit}`.trim() : '';
  const targetDate = currentProfile.targetDate
    ? new Date(currentProfile.targetDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : '';
  const goalDetail = [goalWeight, targetDate && `by ${targetDate}`].filter(Boolean).join(' ');
  // Sets and imported rows do not count as a workout; the same rule as the badges.
  const workoutCount = counted.workouts?.filter(w => w.status === 'completed' && !!w.endedAt && w.origin !== 'recorded-set' && (!w.sets?.length || w.sets.some(set => set.status === 'completed'))).length ?? null;
  const badgeCount = activityReady && counted.workouts ? buildBadgeCollection({ activity, saved: savedBadges, profile: currentProfile, ...counted }).filter(badge => badge.earned).length : null;
  const initials = (currentProfile.name || '').trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase() ?? '').join('');

  // Persist a partial profile update to the database (MongoDB via the
  // JWT-guarded PUT /api/profile endpoint), then refresh the cached copy
  // so every screen reads the new value without a reload.
  const saveProfile = async (patch: Partial<Profile>, featureName = 'Profile') => {
    if (!connected) return false;
    setSaveError('');
    try {
      const updated = await api.updateProfile(patch);
      const merged = { ...currentProfile, ...patch, ...updated };
      setCurrentProfile(merged);
      try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(merged)); } catch { /* The server-confirmed profile remains saved. */ }
      window.dispatchEvent(new Event('physiquequest-profile-updated'));
      let message = `${featureName} saved`;
      if (patch.goal && patch.goal !== currentProfile.goal) {
        try { message = await updateNutritionForProfile(merged, true); }
        catch { message = 'Goal saved, but the nutrition target could not be updated. Check your connection and review your dietary plan.'; }
      }
      setNotice(message);
      return true;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save. Please try again.');
      return false;
    }
  };

  if (view === 'edit-personal') return <PersonalDataEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('profile'); }} onSave={patch => saveProfile(patch, 'Personal data')} />;
  if (view === 'edit-goals') return <GoalsEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={backFromJourneyEditor} onSave={patch => saveProfile(patch, 'Goals')} />;
  if (view === 'edit-training') return <TrainingPreferenceEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={backFromJourneyEditor} onSave={patch => saveProfile(patch, 'Training preference')} />;
  if (view === 'edit-health') return <HealthProfileEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('profile'); }} onSave={patch => saveProfile(patch, 'Health profile')} />;
  if (view === 'edit-emergency') return <EmergencyContactEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('profile'); }} onSave={patch => saveProfile(patch, 'Emergency contact')} />;

  if (view === 'terms') return <TermsAndPrivacy onBack={() => setView('settings')} />;
  if (view === 'app-feedback') return <AppFeedbackForm onBack={() => setView('settings')} onSent={() => { setView('settings'); setNotice('Thanks! Your feedback was sent to the team.'); }} />;
  if (view === 'personal-exercises') return <PersonalExercises onBack={() => setView('profile')} />;

  const toast = notice && <div className="home-toast me-toast" role="status">{notice}</div>;

  if (view === 'settings') return <>
    <Settings error={saveError} onError={setSaveError} onBack={() => { setSaveError(''); setView('profile'); }} onPassword={() => setPasswordOpen(true)} onFeedback={() => setView('app-feedback')} onTerms={() => setView('terms')} onLogout={onLogoutRequest}/>
    {passwordOpen && <ForgotPasswordFlow mode="change" accountEmail={accountEmail} onClose={() => setPasswordOpen(false)} onSuccess={() => { setPasswordOpen(false); setNotice('Password updated. Sign in again with your new password.'); onLogoutRequest?.(); }}/>}
    {toast}
  </>;

  return <section className="k-screen" aria-label="Profile and account">
    <div className="k-scroll"><div className="k-page me-profile">
      <TabHeader title="Profile" band>
        <button type="button" className="k-icon" aria-label="Settings" onClick={() => { setSaveError(''); setView('settings'); }}><Icon name="settings"/></button>
      </TabHeader>
      <div className="me-person">
        <button type="button" className="me-avatar" aria-label="Change photo" disabled={!connected} onClick={() => setPhotoOpen(true)}>
          <span className="k-avatar is-lime" aria-hidden="true">{currentProfile.photo ? <img src={currentProfile.photo} alt=""/> : initials || <Icon name="user" size={40}/>}</span>
          <i aria-hidden="true"><Icon name="camera" size={18}/></i>
        </button>
        <b className="me-name">{currentProfile.name || 'Your name'}</b>
        {activityReady && <small>Level {activity.level}</small>}
      </div>
      <ul className="me-stats">
        <Stat value={workoutCount} label="Workouts" failed={settled}/>
        <Stat value={activityReady ? activity.dayStreak : null} label="Day streak" failed={!!activityError}/>
        <Stat value={badgeCount} label="Badges" failed={!!activityError || (settled && !counted.workouts)}/>
      </ul>
      {(activityError || (settled && !counted.workouts)) && <p className="k-notice me-retry" role="status">Your numbers did not load. <button type="button" className="k-text" onClick={() => { void refreshActivity(); setAttempt(count => count + 1); }}>Try again</button></p>}
      <button type="button" className="pq-button" onClick={() => { setSaveError(''); setView('edit-personal'); }}>Edit profile</button>
      {saveError && <p className="k-notice is-danger me-gap" role="alert">{saveError}</p>}
      <div className="pf-cols me-rows"><section><div className="k-group">
        <ProfileRow icon="goal" tone="amber" title="My goal" note={goalDetail} value={currentProfile.goal || 'Set your goal'} onClick={() => setView('edit-goals')}/>
        <ProfileRow icon="library-dumbbells" tone="green" title="Training" note={[equipment, currentProfile.duration].filter(Boolean).join(' · ')} value={daysPerWeek ? `${daysPerWeek} day${daysPerWeek === 1 ? '' : 's'} a week` : 'Not set'} onClick={() => { setSaveError(''); setView('edit-training'); }}/>
        <ProfileRow icon="health" tone="red" title="Health" value={conditionCount ? `${conditionCount} condition${conditionCount === 1 ? '' : 's'} logged` : ''} onClick={() => setView('edit-health')}/>
        <ProfileRow icon="phone" tone="sky" title="Emergency contact" value={currentProfile.contactName || 'Not set'} onClick={() => setView('edit-emergency')}/>
        <ProfileRow icon="clipboard" tone="violet" title="My exercises" onClick={() => setView('personal-exercises')}/>
      </div></section></div>
    </div></div>
    <BottomNav />
    {photoOpen && <ProfilePhoto photo={currentProfile.photo} onClose={() => setPhotoOpen(false)} onSaved={saved => { setCurrentProfile(current => ({ ...current, ...saved })); setNotice('Profile photo saved'); }}/>}
    {toast}
  </section>;
}
