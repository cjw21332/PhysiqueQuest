'use client'; // The icon set needs the browser runtime.
import Link from 'next/link';
import { Icon } from '../sections/Home/icons';
import { PolicyDocument, policyTitles, type PolicyKind } from './PolicyDocuments';

export default function PolicyDraft({ kind }: { kind: PolicyKind }) {
  return <main className="scene policy-page"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page">
    {/* The document opens with its own title, needed where several are shown together; here the bar has it. */}
    <header className="k-bar"><Link className="k-icon" href="/register" aria-label="Back to registration"><Icon name="arrow-left"/></Link><h1>{policyTitles[kind]}</h1></header>
    <PolicyDocument kind={kind}/>
  </div></div></section></div></main>;
}
