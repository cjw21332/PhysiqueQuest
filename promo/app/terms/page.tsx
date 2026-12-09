import type { Metadata } from 'next';
import LegalPage from '../LegalPage';

export const metadata: Metadata = { title: 'Terms and Conditions | PhysiqueQuest', alternates: { canonical: '/terms' } };

// The Terms point to the privacy and camera notices "below", as in the app's consent dialog.
export default function TermsPage() {
  return <LegalPage kinds={['terms', 'privacy', 'camera']} />;
}
