'use client';
import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

// This replaces the whole document, stylesheets included, so the app's colors (theme.css) are repeated inline.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { if (process.env.NEXT_PUBLIC_SENTRY_DSN) Sentry.captureException(error); }, [error]);
  return <html lang="en"><head><title>PhysiqueQuest</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/></head>
    <body style={{ margin: 0, background: '#faf7f1', color: '#1f2421', font: '400 17px/1.5 Inter, system-ui, sans-serif' }}>
      <main role="alert" style={{ display: 'grid', alignContent: 'center', gap: 8, boxSizing: 'border-box', maxWidth: 520, minHeight: '80dvh', margin: '0 auto', padding: 20 }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, letterSpacing: '-.035em', lineHeight: 1.1 }}>Something went wrong</h1>
        <p style={{ margin: 0, color: '#5f665f' }}>What you already saved is safe.</p>
        <button type="button" onClick={retry} style={{ minHeight: 52, marginTop: 12, border: 0, borderRadius: 14, background: '#0b5d42', color: '#faf7f1', font: 'inherit', fontWeight: 650, cursor: 'pointer' }}>Try again</button>
      </main>
    </body>
  </html>;
}
