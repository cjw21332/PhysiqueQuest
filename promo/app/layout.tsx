import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
// Promo-only display face for headings and the wordmark; the app itself stays on Inter.
const display = Bricolage_Grotesque({ subsets: ['latin'], display: 'swap', variable: '--font-display' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://physiquequest.vercel.app'),
  title: 'PhysiqueQuest: your AI fitness coach | Early access',
  description: 'An AI coach that plans your training, teaches form, tracks food and keeps you consistent. Sign up for PhysiqueQuest early access on Android.',
  icons: { icon: '/physiquequest-icon.png', apple: '/physiquequest-icon.png' },
  openGraph: {
    title: 'PhysiqueQuest early access: your AI fitness coach',
    description: 'Early access is open: request an invite. Plan workouts, learn proper form, track food and climb the leaderboard on Android.',
    url: '/',
    siteName: 'PhysiqueQuest',
    // Rendered by scripts/make-og.mjs; JPEG because chat apps skip WebP previews.
    images: [{ url: '/og-early-access.jpg', width: 1200, height: 630, alt: 'PhysiqueQuest early access: your AI fitness coach, in your pocket. Invite-only.', type: 'image/jpeg' }],
    type: 'website',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PhysiqueQuest early access: your AI fitness coach',
    description: 'Early access is open: request an invite. Plan workouts, learn proper form, track food and climb the leaderboard on Android.',
    images: ['/og-early-access.jpg'],
  },
};

export const viewport: Viewport = { themeColor: '#0b0f15', colorScheme: 'dark', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${inter.variable} ${display.variable}`}><body>{children}</body></html>;
}
