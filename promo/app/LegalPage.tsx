import { PolicyDocument, type PolicyKind } from '../components/PolicyDocuments';
import { Footer, Header } from './Frame';

/** Policy pages: the same documents the app shows, in this site's frame. */
export default function LegalPage({ kinds }: { kinds: PolicyKind[] }) {
  return (
    <>
      <Header />
      <main className="legal">{kinds.map(kind => <div key={kind} id={kind}><PolicyDocument kind={kind} /></div>)}</main>
      <Footer />
    </>
  );
}
