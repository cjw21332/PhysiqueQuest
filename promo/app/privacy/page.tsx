import type { Metadata } from 'next';
import LegalPage from '../LegalPage';

export const metadata: Metadata = { title: 'Privacy Notice | PhysiqueQuest', alternates: { canonical: '/privacy' } };

export default function PrivacyPage() {
  return <LegalPage kinds={['privacy', 'camera']} />;
}
