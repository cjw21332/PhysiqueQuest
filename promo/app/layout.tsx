import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://physiquequest.vercel.app'),
  title: 'PhysiqueQuest: your AI fitness coach | Download for Android',
  description: 'An AI coach that plans your training, teaches form, tracks food and keeps you consistent. Download PhysiqueQuest for Android.',
  icons: { icon: '/physiquequest-icon.png', apple: '/physiquequest-icon.png' },
  openGraph: {
    title: 'PhysiqueQuest: your AI fitness coach',
    description: 'Plan, train, track and level up. Download for Android.',
    images: ['/landing/home.webp'],
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#0b0f15', colorScheme: 'dark', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={inter.variable}><body>{children}</body></html>;
}
