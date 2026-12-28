'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import AuthForm from '../../../sections/Auth/AuthForm';
import CalibrationFlow from '../../../sections/Auth/CalibrationFlow';
import GoogleRegistrationPassword from '../../../sections/Auth/GoogleRegistrationPassword';
import AuthOutcomeModal from '../../../sections/Auth/AuthOutcomeModal';
import { register, registerWithGoogle, loginWithGoogle, getCurrentUser } from '../../../lib/auth';
import { calibrationDraftKey, clearCalibrationDraft, pendingCalibrationDraftKey } from '../../../lib/calibrationDraft';
import { ApiRequestError, api, wakeApi } from '../../../lib/api';
import { requestGoogleIdentity } from '../../../lib/googleAuth';
import type { Profile } from '../../../sections/Home/types';
import { useRouter } from 'next/navigation';
import ForgotPasswordFlow from '../../../sections/Forgot Password/ForgotPasswordFlow';

export default function RegisterPage() {
  const { push: navigate } = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  useEffect(wakeApi, []);
  const [calibrating, setCalibrating] = useState(false);
  const creatingAccount = false;
  const [calibrationError, setCalibrationError] = useState('');
  const [authDialog, setAuthDialog] = useState<'email-registered' | 'registration-verified' | null>(null);
  const [verification, setVerification] = useState<{ email: string; name: string; password: string; requestId: string } | null>(null);
  const [googleDraft, setGoogleDraft] = useState<{ idToken: string; email: string; password: string; requestId?: string } | null>(null);
  const [googleVerification, setGoogleVerification] = useState<{ requestId: string } | null>(null);
  const [pendingEmail, setPendingEmail] = useState<{ email: string; name: string; password: string } | null>(null);
  const [pendingProfile, setPendingProfile] = useState<Record<string, unknown> | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const registeredAccount = useRef<{ scope: string | null; sessionKey: number | undefined } | null>(null);
  // Only a saved sign-in needs the "Checking your saved profile" step; signed out, show the form at once.
  const [checkingAccount, setCheckingAccount] = useState(() => Boolean(getCurrentUser()?.token));
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const recover = async () => {
    setCheckingAccount(true); setRecoveryFailed(false);
    const user = getCurrentUser();
    if (!user?.token) { setCheckingAccount(false); return; }
    const owner = calibrationDraftKey();
    const sameAccount = () => owner === calibrationDraftKey() && user.sessionKey === getCurrentUser()?.sessionKey;
    try {
      const profile = await api.getProfile(true);
      if (!sameAccount()) { setRecoveryFailed(true); return; }
      if (profile?.name) { clearCalibrationDraft(); navigate('/home'); return; }
      setName(user.name); setEmail(user.email); setCalibrating(true);
    } catch (err) {
      if (!sameAccount()) { setRecoveryFailed(true); return; }
      if (err instanceof ApiRequestError && err.statusCode === 404) { setName(user.name); setEmail(user.email); setCalibrating(true); }
      else setRecoveryFailed(true);
    } finally { setCheckingAccount(false); }
  };
  useEffect(() => { void recover(); }, []);

  const handleContinue = async (pass: string) => {
    if (!name.trim() || !email.trim() || !consent) {
      setError('Add your name and email, then agree to continue.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }
    if (pass.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError('');
    // Early access: say so now, before the person fills in the whole profile.
    try { await api.checkEarlyAccess(normalizedEmail); }
    catch (err) { setError(err instanceof Error && err.message ? err.message : 'We couldn’t check your early access. Please try again.'); return; }
    setPendingEmail({ email: normalizedEmail, name: name.trim(), password: pass });
    setCalibrating(true);
  };

  const handleGoogleAuth = async () => {
    const idToken = await requestGoogleIdentity('register');
    const identity = await api.checkGoogleAccount(idToken, 'register');
    setName(identity.name || identity.email.split('@')[0]);
    setEmail(identity.email);
    if (identity.needsProfile) {
      await loginWithGoogle(idToken);
      setGoogleDraft(null);
      setCalibrating(true);
      return;
    }
    setGoogleDraft({ idToken, email: identity.email, password: '' });
    setError('');
  };

  const requestGoogleVerification = async (password: string) => {
    if (!googleDraft) throw new Error('Choose your Google account again to continue.');
    setGoogleDraft({ ...googleDraft, password });
    setCalibrating(true);
  };

  const finishGoogleRegistration = async (requestId: string, code: string) => {
    if (!googleDraft) throw new Error('Choose your Google account again to continue.');
    if (!pendingProfile) throw new Error('Please finish your profile first.');
    await registerWithGoogle({
      idToken: googleDraft.idToken,
      password: googleDraft.password,
      requestId,
      code,
      name: name.trim(),
      profile: pendingProfile,
    });
    try { localStorage.removeItem(pendingCalibrationDraftKey(googleDraft.email)); } catch { /* Account is already saved. */ }
    setGoogleVerification(null);
    setGoogleDraft(null);
    navigate('/home');
  };

  const finishCalibration = async (profile: Profile) => {
    setCalibrationError('');
    const owner = calibrationDraftKey(), sessionKey = getCurrentUser()?.sessionKey;
    const sameAccount = () => Boolean(owner && owner === calibrationDraftKey() && sessionKey === getCurrentUser()?.sessionKey);
    try {
      // Prepare profile data for backend - remove fields that aren't in the DTO
      const profileData = {
        name: profile.name,
        age: profile.age,
        height: profile.height,
        heightInches: profile.heightInches || undefined,
        heightUnit: profile.heightUnit,
        weight: profile.weight,
        weightUnit: profile.weightUnit,
        gender: profile.gender,
        chest: profile.chest || undefined,
        waist: profile.waist || undefined,
        arms: profile.arms || undefined,
        chestUnit: profile.chestUnit || 'cm',
        waistUnit: profile.waistUnit || 'cm',
        armsUnit: profile.armsUnit || 'cm',
        activity: profile.activity,
        goal: profile.goal,
        targetWeight: profile.targetWeight || undefined,
        targetDate: profile.targetDate || undefined,
        seriousness: profile.seriousness,
        equipment: profile.equipment,
        days: profile.days,
        split: profile.split || undefined,
        duration: profile.duration,
        conditions: profile.conditions,
        healthNotes: profile.healthNotes || undefined,
        contactName: profile.contactName,
        contactPhone: profile.contactPhone,
      };

      if (pendingEmail || googleDraft) {
        const address = pendingEmail?.email || googleDraft!.email;
        const result = await api.requestRegistrationCode(address);
        setPendingProfile(profileData);
        if (pendingEmail) setVerification({ ...pendingEmail, requestId: result.requestId });
        else setGoogleVerification({ requestId: result.requestId });
        return;
      }
      if (!sameAccount()) throw new Error('Your account or connection changed. Sign in again to continue setup.');

      // Create profile in database (userId comes from JWT token in backend)
      let savedProfile;
      try { savedProfile = await api.createProfile(profileData); }
      catch (err) {
        if (!sameAccount()) throw new Error('Your account or connection changed. Sign in again to check your saved profile.');
        // A lost response may follow a committed create; never create a second profile.
        const existing = await api.getProfile(true).catch(() => null);
        if (!existing?.name) throw err;
        savedProfile = existing;
      }
      if (!sameAccount()) throw new Error('Your account or connection changed. Sign in again to check your saved profile.');

      // Also save to localStorage for now
      try { localStorage.setItem('physiquequest-profile', JSON.stringify({ ...profile, ...savedProfile })); } catch { /* Server profile is saved. */ }
      clearCalibrationDraft();

      navigate('/home');
    } catch (err) {
      setCalibrationError(err instanceof Error ? err.message : 'Could not save your profile. Please try again.');
    }
  };

  if (checkingAccount || recoveryFailed) return <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page">{checkingAccount ? <div className="k-outline" role="status" aria-busy="true" aria-label="Checking your saved profile…">{[0, 1, 2, 3].map(i => <i key={i} className="k-skel" aria-hidden="true"/>)}</div> : <div className="k-message" role="alert"><h1>Continue setup</h1><p>Could not check your profile. What you entered is still saved on this device.</p><button type="button" className="pq-button is-primary" onClick={()=>void recover()}>Try again</button><Link className="pq-button" href="/login">Log in again</Link></div>}</div></div></section></div></main>;

  if (calibrating) {
    return (
      <main className="scene">
        <div className="app-shell">
          <CalibrationFlow
            name={name}
            email={email}
            onComplete={finishCalibration}
            submitError={calibrationError}
            onBack={pendingEmail || googleDraft ? () => { setCalibrating(false); setPendingEmail(null); } : undefined}
            pendingDraftKey={pendingEmail || googleDraft ? pendingCalibrationDraftKey(email) : undefined}
          />
        </div>
        {verification && <ForgotPasswordFlow mode="register" accountEmail={verification.email} initialRequestId={verification.requestId} onClose={() => setVerification(null)} onSuccess={() => {}} onRegister={async (requestId, code) => {
          if (!pendingProfile) throw new Error('Please finish your profile first.');
          await register(verification.name, verification.email, verification.password, requestId, code, pendingProfile);
          try { localStorage.removeItem(pendingCalibrationDraftKey(verification.email)); } catch { /* Account is already saved. */ }
          setVerification(null);
          navigate('/home');
        }} />}
        {googleVerification && googleDraft && <ForgotPasswordFlow mode="register" accountEmail={googleDraft.email} initialRequestId={googleVerification.requestId} onClose={() => setGoogleVerification(null)} onSuccess={() => {}} onRegister={finishGoogleRegistration} />}
      </main>
    );
  }

  return <>
    <main className="scene">
      <div className="app-shell">
        {googleDraft ? (
          <GoogleRegistrationPassword
            email={googleDraft.email}
            error={error}
            onErrorChange={setError}
            busy={creatingAccount}
            onContinue={requestGoogleVerification}
            onCancel={() => { setGoogleDraft(null); setGoogleVerification(null); setPendingEmail(null); setPendingProfile(null); setName(''); setEmail(''); setConsent(false); setError(''); }}
          />
        ) : (
          <AuthForm
            mode="register"
            onModeChange={(mode) => {
              if (mode === 'login') navigate('/login');
            }}
            name={name}
            email={email}
            onNameChange={setName}
            onEmailChange={setEmail}
            onContinue={handleContinue}
            onGoogleAuth={handleGoogleAuth}
            error={error}
            onErrorChange={setError}
            consent={consent}
            onConsentChange={setConsent}
            onForgotPassword={() => {}}
            onBack={() => { if (window.history.length > 1) window.history.back(); else navigate('/launch'); }}
            busy={creatingAccount}
            emailInputRef={emailInputRef}
          />
        )}
      </div>
    </main>
    {authDialog === 'email-registered' && <AuthOutcomeModal
      kind="email-registered"
      onClose={() => setAuthDialog(null)}
      email={email}
      onPrimary={() => navigate('/login')}
      onSecondary={() => {
        setAuthDialog(null);
        setEmail('');
        window.requestAnimationFrame(() => emailInputRef.current?.focus());
      }}
    />}
    {authDialog === 'registration-verified' && <AuthOutcomeModal
      kind="registration-verified"
      name={name}
      onPrimary={() => {
        setAuthDialog(null); setCalibrationError('');
        if (!registeredAccount.current?.scope || registeredAccount.current.scope !== calibrationDraftKey() || registeredAccount.current.sessionKey !== getCurrentUser()?.sessionKey) { void recover(); return; }
        setCalibrating(true);
      }}
    />}
  </>;
}
