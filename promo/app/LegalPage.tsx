import Link from 'next/link';
import { PolicyDocument, type PolicyKind } from '../components/PolicyDocuments';
import { Icon } from '../components/Icon';
import './site.css';

/** Policy pages: the same documents the app shows, in the promo site's frame. */
export default function LegalPage({ kinds }: { kinds: PolicyKind[] }) {
  return (
    <div className="pq-site">
      <div className="pq-orbs" aria-hidden="true"><i /><i /><i /></div>
      <header className="pq-nav-wrap is-scrolled">
        <nav className="pq-nav pq-glass" aria-label="Main">
          <a href="/" className="pq-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/physiquequest-icon.png" alt="" width={32} height={32} />
            <span>PhysiqueQuest</span>
          </a>
          <div className="pq-legal-links">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </div>
        </nav>
      </header>
      <main className="pq-legal">
        <a className="pq-legal-back" href="/">
          <span className="pq-legal-back-icon"><Icon name="arrow-left" size={18} /></span>
          Return to homepage
        </a>
        {kinds.map(k => <div key={k} id={k} className="pq-legal-doc pq-glass"><PolicyDocument kind={k} /></div>)}
      </main>
      <footer className="pq-footer">
        <span>© {new Date().getFullYear()} PhysiqueQuest. All rights reserved.</span>
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Use</Link>
      </footer>
    </div>
  );
}
