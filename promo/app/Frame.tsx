/* eslint-disable @next/next/no-img-element */
export function Header() {
  return (
    <header className="top">
      <a className="brand" href="/"><img src="/physiquequest-icon.png" alt="" width={36} height={36} /><span>PhysiqueQuest</span></a>
      <nav aria-label="Main">
        <a href="/#app">The app</a>
        <a href="/#badges">Badges</a>
        <a href="/#questions">Questions</a>
      </nav>
      <a className="button small" href="/#early-access">Request <span>early </span>access</a>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <span>© {new Date().getFullYear()} PhysiqueQuest</span>
      <a href="/privacy">Privacy Policy</a>
      <a href="/terms">Terms of Use</a>
    </footer>
  );
}
