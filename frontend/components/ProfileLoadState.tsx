'use client';

import type { ReactNode } from 'react';
import BottomNav from '../sections/Home/BottomNav';

/** A tab before its profile arrives. The tab bar stays put; above it, the page outline or a way to try again. */
export default function ProfileLoadState({ loading, error, onRetry, children }: {
  loading: boolean;
  error: string;
  onRetry: () => void;
  children?: ReactNode;
}) {
  return (
    <main className="scene">
      <div className="app-shell">
        <section className="k-screen">
          <div className="k-scroll"><div className="k-page">
            {loading ? <div className="k-outline" role="status" aria-busy="true" aria-label="Loading content">{[0, 1, 2, 3].map(i => <i key={i} className="k-skel" aria-hidden="true"/>)}</div>
              : <div className="k-message" role="alert">
                <h2>Could not load your profile</h2>
                <p>{error || 'Check your internet connection and try again.'}</p>
                <button type="button" className="pq-button is-primary" onClick={onRetry}>Try again</button>
                {children}
              </div>}
          </div></div>
          <BottomNav/>
        </section>
      </div>
    </main>
  );
}
