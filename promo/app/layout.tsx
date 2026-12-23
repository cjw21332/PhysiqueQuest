import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './site.css';

// One family. Stretched wide and heavy it looks like the lettering cast into a plate; at normal width it is the body text.
const archivo = Archivo({ subsets: ['latin'], display: 'swap', variable: '--font', axes: ['wdth'] });

const title = 'PhysiqueQuest early access: your AI coach for training and food';
const description = 'An Android app with an AI coach. It plans your week, logs what you lift and eat, and keeps count of the days you showed up. Request an invitation.';
const image = { url: '/og-it-all-adds-up.jpg', width: 1200, height: 630, alt: 'A loaded barbell with the PhysiqueQuest medal. It all adds up.', type: 'image/jpeg' };

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://physiquequest.vercel.app'),
  title, description,
  alternates: { canonical: './' },
  icons: { icon: '/physiquequest-icon.png', apple: '/physiquequest-icon.png' },
  openGraph: { title, description, url: '/', siteName: 'PhysiqueQuest', images: [image], type: 'website', locale: 'en_US' },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-it-all-adds-up.jpg'] },
};

export const viewport: Viewport = { themeColor: '#faf7f1', colorScheme: 'light', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={archivo.variable}><body>{children}</body></html>;
}
