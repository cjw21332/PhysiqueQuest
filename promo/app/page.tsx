import Image from 'next/image';
import { Spotlight } from '../components/ui/spotlight-new';
import { BentoGrid, BentoGridItem } from '../components/ui/bento-grid';
import { Icon } from '../components/Icon';
import Reveal from './Reveal';
import Tour from './Tour';
import './site.css';

// shortcut: bump these three on each APK release (the file is a GitHub Release asset, too big for git).
const VERSION = '1.9.2';
const SIZE = '189 MB';
const SHA256 = 'e6532c2243317696c765c93228407574b35178b0f6a81a0b948e68b6e7d47ce6';
const APK_URL = `https://github.com/cjw21332/PhysiqueQuest/releases/download/v${VERSION}/PhysiqueQuest-v${VERSION}.apk`;
// Policies live with the app itself.
const APP_ORIGIN = 'https://physiquequest-web.onrender.com';

const green = 'hsla(142, 70%, 60%, .10)';
const spot = {
  gradientFirst: `radial-gradient(68.54% 68.72% at 55.02% 31.46%, ${green} 0, hsla(142, 70%, 45%, .03) 50%, transparent 80%)`,
  gradientSecond: 'radial-gradient(50% 50% at 50% 50%, hsla(142, 70%, 60%, .07) 0, hsla(142, 70%, 45%, .02) 80%, transparent 100%)',
  gradientThird: 'radial-gradient(50% 50% at 50% 50%, hsla(142, 70%, 60%, .05) 0, hsla(142, 70%, 45%, .02) 80%, transparent 100%)',
};

// Bento cards restyled as glass; the Aceternity source stays untouched.
const card = 'pq-glass rounded-3xl p-5 border-transparent bg-transparent dark:border-transparent dark:bg-transparent [&_.font-bold]:text-[var(--ink)] [&_.font-bold]:text-lg [&_.font-bold]:font-[inherit] [&_.text-xs]:font-[inherit] [&_.text-xs]:text-[var(--muted)] [&_.text-xs]:text-[0.95rem] [&_.text-xs]:leading-relaxed';

function DownloadButton({ label = 'Download for Android' }: { label?: string }) {
  return (
    <a className="pq-cta" href={APK_URL} download>
      <Icon name="smartphone" size={22} />
      <span><small>Free APK · v{VERSION}</small>{label}</span>
    </a>
  );
}

/** Real app screens (captured with demo data by frontend/scripts/capture-landing-shots.mjs). */
function HeroPhones() {
  return (
    <div className="pq-hero-phones">
      <div className="pq-device pq-device-back" aria-hidden="true">
        <Image src="/landing/scan.webp" alt="" width={780} height={1688} priority />
      </div>
      <div className="pq-device pq-device-front">
        <Image src="/landing/home.webp" alt="PhysiqueQuest home screen with level, streak, today's session and daily missions" width={780} height={1688} priority />
      </div>
      <div className="pq-float pq-float-a pq-glass" aria-hidden="true"><Icon name="fire" size={18} /><span><b>12-day</b> streak</span></div>
      <div className="pq-float pq-float-b pq-glass" aria-hidden="true"><Icon name="trophy" size={18} /><span><b>#2</b> this week</span></div>
    </div>
  );
}

const Visual = ({ children }: { children: React.ReactNode }) => <div className="pq-visual">{children}</div>;

const features = [
  {
    title: 'An AI coach that builds your plan',
    description: 'Tell Phiq your goal, schedule and equipment. You get a weekly program that adapts, even catching you up after missed days.',
    icon: 'coach', className: 'md:col-span-2',
    header: <Visual><div className="pq-chat"><p className="me">I have dumbbells and 45 minutes, 4 days a week.</p><p className="ai">Done. Here&apos;s your upper/lower split. Day 1 starts with goblet squats, 4 × 10.</p></div></Visual>,
  },
  {
    title: 'Form guidance',
    description: 'Step-by-step cues and camera rep counting so every rep counts.',
    icon: 'camera', className: '',
    header: <Visual><div className="pq-reps"><b>8</b><span>reps · good depth</span></div></Visual>,
  },
  {
    title: 'Snap your meals',
    description: 'Scan a plate or log it by hand to keep calories and protein on track.',
    icon: 'meal', className: '',
    header: <Visual><div className="pq-macro-chips"><span>Chicken 92</span><span>Rice 85</span><span>Veg 61</span></div></Visual>,
  },
  {
    title: 'Quests, streaks and leaderboards',
    description: 'Daily missions, badges and weekly rankings turn consistency into a game you want to win.',
    icon: 'trophy', className: 'md:col-span-2',
    header: <Visual><div className="pq-podium"><span style={{ height: '55%' }}>2</span><span style={{ height: '85%' }}>1</span><span style={{ height: '40%' }}>3</span></div></Visual>,
  },
];

const steps = [
  ['Download', `Tap the button on your Android phone. It's ${SIZE}, so Wi-Fi is best.`],
  ['Allow & install', 'Open the file. If asked, allow “Install unknown apps”. If Play Protect asks, tap “Install anyway”.'],
  ['Start your quest', 'Create your account, set your goal and get your first plan.'],
];

const faqs = [
  ['Is PhysiqueQuest free?', 'Yes. Download and use it at no cost.'],
  ['Why isn’t it on the Play Store?', 'We distribute it directly for now, which is why Android asks you to allow the install. It is the same app, signed by us.'],
  ['Do you have an iPhone app?', 'Not yet. PhysiqueQuest is an Android app for now.'],
  ['How do I update?', 'Download the newest version from this page and install it over the old one. Your account and progress stay.'],
];

export default function Home() {
  return (
    <div className="pq-site">
      <div className="pq-orbs" aria-hidden="true"><i /><i /><i /></div>
      <header className="pq-nav-wrap">
        <nav className="pq-nav pq-glass" aria-label="Main">
          <a href="#top" className="pq-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/physiquequest-icon.png" alt="" width={30} height={30} />PhysiqueQuest
          </a>
          <div className="pq-nav-links">
            <a href="#tour">App tour</a>
            <a href="#features">Features</a>
            <a href="#install">Install</a>
            <a href="#faq">FAQ</a>
          </div>
          <a className="pq-nav-cta" href={APK_URL} download>Download</a>
        </nav>
      </header>

      <main id="top">
        <section className="pq-hero relative overflow-hidden">
          <Spotlight {...spot} />
          <div className="pq-hero-inner">
            <Reveal className="pq-hero-copy">
              <span className="t-stagger-line t-stagger-line--1 pq-pill pq-glass">New in {VERSION}: catch-up plans for missed days</span>
              <h1 className="t-stagger-line t-stagger-line--2">Your AI fitness coach, <em>in your pocket.</em></h1>
              <p className="t-stagger-line t-stagger-line--3 pq-lede">PhysiqueQuest plans your workouts, teaches proper form, tracks your food and turns every session into progress you can see.</p>
              <div className="t-stagger-line t-stagger-line--4 pq-cta-row"><DownloadButton /></div>
              <ul className="t-stagger-line t-stagger-line--5 pq-facts" aria-label="At a glance">
                <li><b>Free</b><span>to download</span></li>
                <li><b>5-in-1</b><span>tools in one app</span></li>
                <li><b>Android</b><span>{SIZE} · v{VERSION}</span></li>
              </ul>
            </Reveal>
            <HeroPhones />
          </div>
        </section>

        <section className="pq-strip" aria-label="Highlights">
          {[['coach', 'AI coach'], ['camera', 'Form tracking'], ['meal', 'Food scan'], ['trophy', 'Quests & ranks']].map(([i, t]) => <span key={t} className="pq-glass"><Icon name={i} size={18} />{t}</span>)}
        </section>

        <section id="tour" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">See it in action</p>
            <h2 className="t-stagger-line t-stagger-line--2">One app. Every workout, meal and win.</h2>
            <p className="t-stagger-line t-stagger-line--3 pq-sub">Real screens from the app. Tap a feature to see it.</p>
          </Reveal>
          <Tour />
        </section>

        <section id="features" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">Everything in one app</p>
            <h2 className="t-stagger-line t-stagger-line--2">Train smarter. Eat better. Stay consistent.</h2>
          </Reveal>
          <BentoGrid className="md:auto-rows-[20rem]">
            {features.map(f => (
              <BentoGridItem key={f.title} title={f.title} description={f.description} header={f.header}
                icon={<span className="pq-icon"><Icon name={f.icon} size={20} /></span>} className={`${card} ${f.className}`} />
            ))}
          </BentoGrid>
        </section>

        <section id="install" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">Three quick steps</p>
            <h2 className="t-stagger-line t-stagger-line--2">How to install</h2>
          </Reveal>
          <ol className="pq-steps">
            {steps.map(([t, b], i) => <li key={t} className="pq-glass"><span className="pq-num">{i + 1}</span><h3>{t}</h3><p>{b}</p></li>)}
          </ol>
          <details className="pq-check">
            <summary>Verify your download (optional)</summary>
            <p>SHA-256 of PhysiqueQuest-v{VERSION}.apk</p>
            <code>{SHA256}</code>
          </details>
        </section>

        <section id="faq" className="pq-section pq-faq">
          <h2>Questions</h2>
          <div className="pq-glass pq-faq-list">
            {faqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>

        <section className="pq-final pq-glass">
          <h2>Your next personal record starts today.</h2>
          <p>Download PhysiqueQuest and get your first plan.</p>
          <DownloadButton label="Get the app" />
        </section>
      </main>

      <footer className="pq-footer">
        <span>© {new Date().getFullYear()} PhysiqueQuest</span>
        <a href={`${APP_ORIGIN}/privacy`}>Privacy</a>
        <a href={`${APP_ORIGIN}/terms`}>Terms</a>
      </footer>
    </div>
  );
}
