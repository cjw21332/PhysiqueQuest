'use client';

import { useEffect, useState } from 'react';
import { Icon } from '../Home/icons';
import BottomNav from '../Home/BottomNav';
import TabHeader from '../../components/TabHeader';
import { api, deviceCache } from '../../lib/api';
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
import { useSettings } from '../../hooks/useSettings';
import { normalizeTrainingDays } from '../../lib/trainingDays';
import ForgotPasswordFlow from '../Forgot Password/ForgotPasswordFlow';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import ProfilePhoto from './ProfilePhoto';
import { updateNutritionForProfile } from '../../lib/weightUpdate';
import { useRouter } from 'next/navigation';
import styles from './MeSection.module.css';

type MeView = 'settings' | 'personal-exercises' | 'edit-personal' | 'edit-goals' | 'edit-training' | 'edit-health' | 'edit-emergency' | 'app-feedback';

function Switch({ label, checked, onChange, disabled = false, tone = 'green' }: { label: string; checked: boolean; onChange: () => void; disabled?: boolean; tone?: 'green' | 'red' }) {
  return <button className={`me-switch ${tone} ${checked ? 'on' : ''}`} type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={onChange}><i/></button>;
}

function SettingRow({ icon, title, detail, onClick, danger = false, disabled = false }: { icon: string; title: string; detail: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return <button className={`me-row ${danger ? 'danger' : ''}`} data-icon={icon} type="button" disabled={disabled} onClick={onClick}>
    <span className="me-row-icon"><Icon name={icon} size={14}/></span>
    <span className="me-row-copy"><b>{title}</b><small>{detail}</small></span>
    <Icon name="arrow" size={14}/>
  </button>;
}

export default function MeSection({ profile, onLogoutRequest }: { profile: Profile; onLogoutRequest?: () => void }) {
  const router = useRouter();
  const connected = useBackendConnection();
  const { settings, loading: settingsLoading, error: settingsError, updateSettings, retry: retrySettings } = useSettings();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [currentProfile, setCurrentProfile] = useState(profile);
  const accountEmail = currentProfile.email || getCurrentUser()?.email || '';
  const [view, setView] = useScreenRoute<MeView>('/me', { settings: '', 'personal-exercises': '/personal-exercises', 'edit-personal': '/personal-data', 'edit-goals': '/goals', 'edit-training': '/training', 'edit-health': '/health', 'edit-emergency': '/emergency-contact', 'app-feedback': '/feedback' }, 'settings');
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const backFromJourneyEditor = () => { setSaveError(''); const from = new URLSearchParams(window.location.search).get('from'); if (from === 'goals') router.push('/goals'); else if (from === 'programs') router.push('/coach/programs'); else setView('settings'); };
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => { let active = true; const saved = deviceCache.get<any>('activity').data; if (Number.isFinite(saved?.state?.level)) setLevel(saved.state.level); api.getActivity().then(result => { if (active && Number.isFinite(result.state?.level)) setLevel(result.state.level); }).catch(() => {}); return () => { active = false; }; }, []);
  useEffect(() => { if (!connected) { setPhotoOpen(false); setPasswordOpen(false); } }, [connected]);
  useEffect(() => { setCurrentProfile(profile); }, [profile]);

  const toggle = async (key: 'inactivity' | 'alarmVolume' | 'showLeaderboard') => { setSaveError(''); try { await updateSettings({ [key]: !settings[key] }); } catch (error) { setSaveError(error instanceof Error ? error.message : 'Could not save settings.'); } };
  const equipment = currentProfile.equipment?.length ? currentProfile.equipment.join(', ') : '—';
  const selectedTrainingDays = normalizeTrainingDays(currentProfile.days || []);
  const daysPerWeek = selectedTrainingDays.length;
  const conditionCount = currentProfile.conditions?.includes('None of these') ? 0 : (currentProfile.conditions?.length ?? 0);
  const weightUnit = currentProfile.weightUnit || '';
  const goalWeight = currentProfile.targetWeight ? `${currentProfile.targetWeight} ${weightUnit}`.trim() : '—';
  const memberSince = currentProfile.createdAt
    ? new Date(currentProfile.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : '—';
  const targetDate = currentProfile.targetDate
    ? new Date(currentProfile.targetDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : '—';
  const goalDetail = [currentProfile.goal || 'Set your goal', currentProfile.targetWeight ? goalWeight : '', currentProfile.targetDate ? `by ${targetDate}` : ''].filter(Boolean).join(' · ');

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

  if (view === 'edit-personal') return <PersonalDataEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('settings'); }} onSave={patch => saveProfile(patch, 'Personal data edit')} />;
  if (view === 'edit-goals') return <GoalsEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={backFromJourneyEditor} onSave={patch => saveProfile(patch, 'Goals edit')} />;
  if (view === 'edit-training') return <TrainingPreferenceEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={backFromJourneyEditor} onSave={patch => saveProfile(patch, 'Training preference edit')} />;
  if (view === 'edit-health') return <HealthProfileEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('settings'); }} onSave={patch => saveProfile(patch, 'Health profile edit')} />;
  if (view === 'edit-emergency') return <EmergencyContactEdit key={String(connected)} profile={currentProfile} error={saveError} onBack={() => { setSaveError(''); setView('settings'); }} onSave={patch => saveProfile(patch, 'Emergency contact edit')} />;

  if (view === 'app-feedback') return <AppFeedbackForm onBack={() => setView('settings')} onSent={() => { setView('settings'); setNotice('Thanks! Your feedback was sent to the team.'); }} />;
  if (view === 'personal-exercises') return <PersonalExercises onBack={() => setView('settings')} />;

  return <section className={`me-section me-reference ${styles.settings}`} aria-label="Account and settings">
    <TabHeader className="me-header" eyebrow="Profile & preferences" title="Account & settings"/>
    <div className="me-scroll">
      <div className="me-profile-summary">
        <span className="me-avatar me-reference-avatar" aria-hidden="true">{currentProfile.photo ? <img src={currentProfile.photo} alt=""/> : <Icon name="user" size={28}/>}</span>
        <div className="me-profile-name"><b>{currentProfile.name || '—'}</b><small>{level !== null && <span className="me-level">Level {level}</span>}<span>Member since {memberSince}</span></small><button type="button" className="me-photo-link" disabled={!connected} onClick={() => setPhotoOpen(true)}>Change photo</button></div>
        <button type="button" className="me-edit" onClick={() => setView('edit-personal')}>Edit</button>
      </div>

      <h3 className="me-group-title">Profile</h3>
      <div className="me-list">
        <SettingRow icon="clipboard" title="My exercises" detail="Works offline · syncs to your account" onClick={() => setView('personal-exercises')}/>
        <SettingRow icon="user" title="Personal data" detail="Age, height, weight, measurements" onClick={() => setView('edit-personal')}/>
        <SettingRow icon="flag" title="Goals" detail={goalDetail} onClick={() => setView('edit-goals')}/>
        <SettingRow icon="library-dumbbells" title="Training preference" detail={`${equipment} · ${daysPerWeek} day${daysPerWeek === 1 ? '' : 's'} · ${currentProfile.duration || '—'}`} onClick={() => { setSaveError(''); setView('edit-training'); }}/>
        <SettingRow icon="health" title="Health profile" detail={`${conditionCount} condition${conditionCount === 1 ? '' : 's'} logged`} onClick={() => setView('edit-health')}/>
      </div>

      <h3 className="me-group-title safety">Safety</h3>
      <div className="me-list">
        <SettingRow icon="phone" title="Emergency contact" detail={currentProfile.contactName || '—'} onClick={() => setView('edit-emergency')} danger/>
      </div>
      {connected && (settingsError || saveError) && <p className="error" role="alert">{settingsError || saveError}</p>}
      {settingsLoading ? <p className="hint" role="status">Loading saved settings…</p> : settingsError ? (connected ? <button type="button" className="secondary" onClick={() => void retrySettings()}>Retry settings</button> : <p role="status">Settings are not saved on this device yet.</p>) : <><div className="me-setting-row"><span><b>Inactivity monitoring</b><small>Armed during every session</small></span><Switch label="Inactivity monitoring" checked={settings.inactivity} disabled={!connected} onChange={() => void toggle('inactivity')}/></div>

      <div className="me-divider"/>
      <section className="me-setting-block">
        <h3 className="me-group-title">Inactivity threshold</h3>
        <p>Time without movement before we check on you</p>
        <div className="me-threshold" role="group" aria-label="Inactivity threshold">
          {([30, 45, 60] as const).map(value => <button type="button" key={value} disabled={!connected} aria-pressed={settings.threshold === value} className={settings.threshold === value ? 'selected' : ''} onClick={() => { setSaveError(''); void updateSettings({ threshold: value }).catch(error => setSaveError(error instanceof Error ? error.message : 'Could not save threshold.')); }}>{value} s</button>)}
        </div>
      </section>
      <div className="me-setting-row"><span><b>Emergency alarm volume</b><small>Android uses maximum available volume. On other devices, your volume settings apply; system restrictions may limit sound.</small></span></div>

      <h3 className="me-group-title me-privacy-title">Privacy</h3>
      <div className="me-setting-row"><span><b>Show me on leaderboard</b><small>Friends can see your rank and points</small></span><Switch label="Show me on leaderboard" checked={settings.showLeaderboard} disabled={!connected} onChange={() => void toggle('showLeaderboard')}/></div></>}

      <h3 className="me-group-title">Support</h3><div className="me-list"><SettingRow icon="star" title="Send feedback" detail="Rate the app, report a problem or suggest a feature" disabled={!connected} onClick={() => setView('app-feedback')}/></div>
      <h3 className="me-group-title">Security</h3><div className="me-list"><SettingRow icon="key" title="Change password" detail={accountEmail ? `Verified with a code sent to ${accountEmail}` : 'Verified with a code sent to your account email'} disabled={!connected} onClick={() => setPasswordOpen(true)}/></div>
      <button type="button" className="me-logout" onClick={() => onLogoutRequest?.()}><Icon name="logout" size={17}/>Log out</button>
    </div>
    <BottomNav />
    {photoOpen && <ProfilePhoto photo={currentProfile.photo} onClose={() => setPhotoOpen(false)} onSaved={saved => { setCurrentProfile(current => ({ ...current, ...saved })); setNotice('Profile photo saved'); }}/>}
    {passwordOpen && <ForgotPasswordFlow mode="change" accountEmail={accountEmail} onClose={() => setPasswordOpen(false)} onSuccess={() => { setPasswordOpen(false); setNotice('Password updated. Sign in again with your new password.'); onLogoutRequest?.(); }}/>}
    {notice && <div className="home-toast me-toast" role="status">{notice}</div>}
  </section>;
}
