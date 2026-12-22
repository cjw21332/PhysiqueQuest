import type { Metadata, Viewport } from 'next';
import './globals.css';
import './theme.css';
import './kit.css';
import '../components/sheet.css';
import './forms.css';
import './scrollbars.css';
import SessionBoundary from '../components/SessionBoundary';
import OfflineWorker from '../components/OfflineWorker';
import HardwareBack from '../components/HardwareBack';
import InputModality from '../components/InputModality';

export const metadata: Metadata = {
  title: 'PhysiqueQuest — Training that fits you',
  description: 'Your personal, AI-assisted fitness journey starts here.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/physiquequest-icon.png',
    shortcut: '/physiquequest-icon.png',
    apple: '/physiquequest-icon.png',
  },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'PhysiqueQuest' },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Allow pinch-zoom for accessibility, but let the layout cover the display
  // cutout/notch so env(safe-area-inset-*) resolves to real values.
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
  themeColor: '#faf7f1',
  colorScheme: 'light',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The Expo WebView injects native safe-area CSS variables on <html> before
  // hydration, so its initial style attribute intentionally differs from SSR.
  return <html lang="en" data-theme="light" suppressHydrationWarning><body><OfflineWorker/><HardwareBack/><InputModality/><SessionBoundary>{children}</SessionBoundary></body></html>;
}
