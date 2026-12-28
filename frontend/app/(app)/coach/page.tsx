'use client';

import { useState } from 'react';
import CoachSection from '../../../sections/Coach/CoachSection';
import { useCurrentProfile } from '../../../hooks/useCurrentProfile';
import ProfileLoadState from '../../../components/ProfileLoadState';
import ExerciseLibrary from '../../../sections/Coach/ExerciseLibrary';
import BottomNav from '../../../sections/Home/BottomNav';

export default function CoachPage() {
  const { profile: current, loading, error, retry } = useCurrentProfile();
  const [browseLibrary, setBrowseLibrary] = useState(false);
  // Keep the open screen mounted while a profile change (e.g. new equipment) refetches, so programs update in place.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const profile = current ?? (loading ? last : null);

  if (browseLibrary) return <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page"><ExerciseLibrary onBack={() => setBrowseLibrary(false)}/></div></div><BottomNav/></section></div></main>;
  if (error || !profile) return <ProfileLoadState loading={loading} error={error} onRetry={retry}><button type="button" className="pq-button" onClick={() => setBrowseLibrary(true)}>Browse exercise library</button></ProfileLoadState>;

  return (
    <main className="scene">
      <div className="app-shell">
        <CoachSection profile={profile} />
      </div>
    </main>
  );
}
