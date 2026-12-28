'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';
import type { Profile } from '../Home/types';
import { CERTIFICATIONS, US_FDA_NOTE, supplementAudience, type Supplement, type SupplementCategory } from '../../lib/supplements';
import PageBar from '../../components/PageBar';
import { IconTile, type Tone } from '../../components/Tone';

const LOOK: Record<SupplementCategory, [string, Tone]> = { Performance: ['dumbbell', 'green'], Protein: ['meal', 'amber'], 'Vitamins & minerals': ['dose', 'sky'], 'Health & recovery': ['health', 'red'] };

type Filter = 'For you' | 'All' | SupplementCategory;
const CATEGORIES: SupplementCategory[] = ['Performance', 'Protein', 'Vitamins & minerals', 'Health & recovery'];
export default function SupplementGuide({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const audience = supplementAudience(profile);
  const [filter, setFilter] = useState<Filter>('For you');
  const [selected, setSelected] = useState<Supplement | null>(null);
  const top = useRef<HTMLDivElement>(null);
  // Scroll only Scan's own content area; scrollIntoView also moved the app shell, pushing the header under the status bar.
  useEffect(() => { top.current?.closest('.scan-content')?.scrollTo({ top: 0 }); }, [selected]);

  const forYou = audience.ordered.filter(audience.fits);
  const shown = filter === 'For you' ? (forYou.length ? forYou : audience.ordered) : filter === 'All' ? audience.ordered : audience.ordered.filter(item => item.category === filter);

  if (selected) return <div className="k-page k-enter" ref={top} key="detail">
    <PageBar title={selected.name} onBack={() => setSelected(null)} backLabel="Back to supplement guide"/>
    <SupplementDetail item={selected} minor={audience.minor} fits={audience.fits(selected)}/>
  </div>;

  return <div className="k-page k-enter" ref={top}>
    <PageBar title="Supplement guide" onBack={onBack} backLabel="Back to Nutrition"/>

    <div className="sn-stack">
    {audience.minor && <p className="k-notice sn-note warn" role="note"><Icon name="warning" size={18}/><span><strong>You are under 18.</strong> Performance supplements such as creatine, caffeine and beta-alanine are not suggested for teenagers. Talk to a doctor or parent before taking any supplement.</span></p>}
    {audience.health.length > 0 && <p className="k-notice sn-note warn" role="note"><Icon name="health" size={18}/><span><strong>You listed a health condition.</strong> Check every supplement with your doctor or pharmacist first, especially if you take regular medicine.</span></p>}
    {audience.over50 && <p className="k-notice sn-note" role="note"><Icon name="lightbulb" size={18}/><span>From age 50, vitamin B12, vitamin D and calcium needs often change. Ask your doctor about a blood test.</span></p>}

    <details className="k-group">
      <summary><Icon name="shield" size={18}/><strong className="k-grow">Check a product is safe</strong><Icon name="chevron-down" size={16}/></summary>
      <div><p>{US_FDA_NOTE.text} <a className="k-text sn-ext" href={US_FDA_NOTE.url} target="_blank" rel="noreferrer">FDA guidance<span className="visually-hidden"> (opens in a new tab)</span></a></p>
      <ul className="sn-certs">{CERTIFICATIONS.map(cert => <li key={cert.mark}>
        <strong><Icon name="check-circle" size={16}/>{cert.mark}</strong>
        <p>{cert.meaning}</p>
        <a className="k-text sn-ext" href={cert.check.url} target="_blank" rel="noreferrer">{cert.check.label}<span className="visually-hidden"> (opens in a new tab)</span></a>
      </li>)}</ul></div>
    </details>

    <div className="k-chips is-scroll" role="group" aria-label="Filter supplements">
      {(['For you', 'All', ...CATEGORIES] as Filter[]).map(item => <button type="button" key={item} className="k-chip" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
    </div>
    {filter === 'For you' && !forYou.length && <p className="k-note">No close match for your profile yet, so all supplements are shown.</p>}

    <ul className="k-group sn-supp" aria-label="Supplements">{shown.map(item => <li key={item.id}>
      <button type="button" className="k-row" onClick={() => setSelected(item)}>
        <IconTile name={LOOK[item.category][0]} tone={LOOK[item.category][1]}/>
        <span className="k-grow">
          <strong>{item.name}</strong>
          <span>{item.summary}</span>
          <span className="sn-tags"><span>{item.category} · {item.evidence.toLowerCase()} evidence</span>{filter !== 'For you' && audience.fits(item) && <span className="fit">Fits your profile</span>}{audience.minor && item.adultsOnly && <span className="warn">Not for under 18</span>}</span>
        </span>
        <Icon name="chevron-right" size={18}/>
      </button>
    </li>)}</ul>

    <p className="sn-small">General education, not medical advice. Doses follow the NIH Office of Dietary Supplements. Ask a doctor, pharmacist or dietitian before starting a supplement, especially if you are pregnant, take medicine or have a health condition.</p>
    </div>
  </div>;
}

function SupplementDetail({ item, minor, fits }: { item: Supplement; minor: boolean; fits: boolean }) {
  const rows = (items: string[]) => <ul className="sn-list">{items.map(row => <li key={row}>{row}</li>)}</ul>;
  // Use, amount and every safety note stay open; only the shopping detail folds.
  const fold = (title: string, icon: string, count: number | null, body: React.ReactNode) =>
    <details className="k-group"><summary><Icon name={icon} size={18}/><strong className="k-grow">{title}</strong>{count !== null && <span className="k-note">{count}</span>}<Icon name="chevron-down" size={18}/></summary><div>{body}</div></details>;
  return <>
    <section className="sn-stack">
      <div className="sn-tags"><span>{item.category} · {item.evidence.toLowerCase()} evidence</span>{fits && <span className="fit">Fits your profile</span>}</div>
      {minor && item.adultsOnly && <p className="k-notice sn-note warn" role="note"><Icon name="warning" size={18}/><span>Not suggested for anyone under 18 without a doctor.</span></p>}
    </section>
    <section className="k-block"><div className="k-head"><h2>What it is for</h2></div><p>{item.summary}</p>{rows(item.benefits)}</section>
    <section className="k-block"><div className="k-head"><h2>Usual amount</h2></div>
      <dl className="sn-dose">
        <div><dt><Icon name="dose" size={14}/>How much</dt><dd>{item.dose}</dd></div>
        <div><dt><Icon name="clock" size={14}/>When</dt><dd>{item.timing}</dd></div>
      </dl>
    </section>
    <section className="k-block"><div className="k-head"><h2>Who should be careful</h2></div>{rows(item.cautions)}</section>
    <section className="k-block"><div className="k-head"><h2>Medicine interactions</h2></div>{rows(item.interactions)}</section>
    <section className="k-block"><div className="k-head"><h2>Possible side effects</h2></div>{rows(item.sideEffects)}</section>
    <div className="k-block">
      {fold('Quality marks to look for', 'shield', item.certifications.length, <>
        <div className="sn-tags">{item.certifications.map(mark => <span key={mark}><Icon name="check" size={14}/> {mark}</span>)}</div>
        <p className="sn-small">Check the mark on the label, then confirm it on the certifier&apos;s website. No supplement is &quot;FDA approved&quot;; avoid products that claim to be.</p>
      </>)}
      {fold('Where to buy', 'search', null, <>{rows(item.whereToBuy)}<p className="sn-small">Buy sealed products from official stores, check the expiry date, and avoid sellers with no FDA Philippines registration number.</p></>)}
    </div>
    <footer className="k-block sn-stack">
      <a className="k-text sn-ext" href={item.source.url} target="_blank" rel="noreferrer"><Icon name="book-open" size={18}/><span><small>Source</small> {item.source.label}</span><span className="visually-hidden"> (opens in a new tab)</span></a>
      <p className="sn-small">General education, not medical advice. Ask a doctor or pharmacist before starting, stopping or combining supplements.</p>
    </footer>
  </>;
}
