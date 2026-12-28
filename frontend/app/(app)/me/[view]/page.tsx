import { notFound } from 'next/navigation';
import MePage from '../page';

export function generateStaticParams() {
  return ['personal-data', 'goals', 'training', 'health', 'emergency-contact', 'personal-exercises', 'feedback', 'settings', 'terms'].map(view => ({ view }));
}

export default async function Page({ params }: { params: Promise<{ view: string }> }) {
  if (!['personal-data', 'goals', 'training', 'health', 'emergency-contact', 'personal-exercises', 'feedback', 'settings', 'terms'].includes((await params).view)) notFound();
  return <MePage />;
}
