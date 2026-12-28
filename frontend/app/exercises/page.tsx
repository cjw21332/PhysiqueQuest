'use client';

import { useRouter } from 'next/navigation';
import ExerciseLibrary from '../../sections/Coach/ExerciseLibrary';
import BottomNav from '../../sections/Home/BottomNav';

export default function ExerciseLibraryPage() {
  const router = useRouter();
  return <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page"><ExerciseLibrary onBack={() => { router.push('/coach'); }}/></div></div><BottomNav/></section></div></main>;
}
