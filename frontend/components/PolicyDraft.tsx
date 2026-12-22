import Link from 'next/link';
import { PolicyDocument, policyTitles, type PolicyKind } from './PolicyDocuments';

export default function PolicyDraft({ kind }: { kind: PolicyKind }) {
  return <main className="k-screen policy-page"><div className="k-page">
    <h1>{policyTitles[kind]}</h1>
    <PolicyDocument kind={kind}/>
    <Link className="k-text f-flush" href="/register">Back to registration</Link>
  </div></main>;
}
