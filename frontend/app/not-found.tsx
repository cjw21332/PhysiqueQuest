import Link from 'next/link';

export default function NotFound() {
  return <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page"><div className="k-message">
    <h1>Page not found</h1>
    <p>This link is broken or the page has moved.</p>
    <Link className="pq-button is-primary" href="/">Open PhysiqueQuest</Link>
  </div></div></div></section></div></main>;
}
