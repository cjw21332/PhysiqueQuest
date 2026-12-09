import Image from 'next/image';
import { Spotlight } from '../components/ui/spotlight-new';
import { BentoGrid, BentoGridItem } from '../components/ui/bento-grid';
import { Icon } from '../components/Icon';
import Reveal from './Reveal';
import Tour from './Tour';
import Nav from './Nav';
import { EarlyAccessButton, EarlyAccessDialog } from './EarlyAccess';
import './site.css';

// shortcut: bump these three on each APK release (the file is a GitHub Release asset, too big for git).
const VERSION = '1.9.2';
const SIZE = '189 MB';
const SHA256 = '5c24a82706b5b5acd27261a66d926de678636e9436a301f9b168f25dc7f7c965';
const APK_URL = `https://github.com/cjw21332/PhysiqueQuest/releases/download/v${VERSION}/PhysiqueQuest-v${VERSION}.apk`;

const green = 'hsla(142, 70%, 60%, .10)';
const spot = {
  gradientFirst: `radial-gradient(68.54% 68.72% at 55.02% 31.46%, ${green} 0, hsla(142, 70%, 45%, .03) 50%, transparent 80%)`,
  gradientSecond: 'radial-gradient(50% 50% at 50% 50%, hsla(142, 70%, 60%, .07) 0, hsla(142, 70%, 45%, .02) 80%, transparent 100%)',
  gradientThird: 'radial-gradient(50% 50% at 50% 50%, hsla(142, 70%, 60%, .05) 0, hsla(142, 70%, 45%, .02) 80%, transparent 100%)',
};

// Bento cards restyled as glass; the Aceternity source stays untouched.
const card = 'pq-rise pq-card pq-glass rounded-3xl p-5 border-transparent bg-transparent dark:border-transparent dark:bg-transparent [&_.font-bold]:text-[var(--ink)] [&_.font-bold]:text-lg [&_.font-bold]:font-[inherit] [&_.text-xs]:font-[inherit] [&_.text-xs]:text-[var(--muted)] [&_.text-xs]:text-[0.95rem] [&_.text-xs]:leading-relaxed';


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
      <div className="pq-float pq-float-a pq-glass" aria-hidden="true"><Icon name="fire" size={18} /><span><b>12-Day</b> Streak</span></div>
      <div className="pq-float pq-float-b pq-glass" aria-hidden="true"><Icon name="trophy" size={18} /><span><b>#2</b> This Week</span></div>
    </div>
  );
}

const Visual = ({ children }: { children: React.ReactNode }) => <div className="pq-visual">{children}</div>;

const features = [
  {
    title: 'An AI Coach That Builds Your Plan',
    description: 'Tell Phiq your fitness goals, schedule, and available equipment. Get a personalized weekly workout plan that adapts to your routine, even when you miss a session.',
    icon: 'coach', className: 'md:col-span-2',
    header: <Visual><div className="pq-chat"><p className="me">I have dumbbells and can train for 45 minutes, 4 days a week.</p><p className="ai">Got it! Here&apos;s your upper/lower body split. Day 1 starts with goblet squats: 4 sets of 10 reps.</p></div></Visual>,
  },
  {
    title: 'Form Guidance',
    description: 'Improve your technique with step-by-step guidance and camera-based rep counting.',
    icon: 'camera', className: '',
    header: <Visual><div className="pq-reps"><b>8</b><span>Reps · Good Depth</span></div></Visual>,
  },
  {
    title: 'Snap Your Meals',
    description: 'Scan your meals or log them manually to stay on track with your calorie and protein goals.',
    icon: 'meal', className: '',
    header: <Visual><div className="pq-macro-chips"><span>Chicken 92</span><span>Rice 85</span><span>Vegetables 61</span></div></Visual>,
  },
  {
    title: 'Quests, Streaks, and Leaderboards',
    description: 'Complete daily missions, earn badges, and climb the weekly rankings while building consistent fitness habits.',
    icon: 'trophy', className: 'md:col-span-2',
    header: <Visual><div className="pq-podium"><span style={{ height: '55%' }}>2</span><span style={{ height: '85%' }}>1</span><span style={{ height: '40%' }}>3</span></div></Visual>,
  },
];

const steps = [
  ['Sign Up', 'Tap Get early access and leave your first name, last name, and email. It takes ten seconds.'],
  ['Get Your Invite', 'We invite testers in small waves and reach out by email when your spot opens. Only invited emails can create an account before launch.'],
  ['Install & Start', `Download the app below on your Android device (${SIZE}, Wi-Fi recommended), then create your account with your invited email.`],
];

const faqs = [
  ['Is PhysiqueQuest free?', 'Yes! PhysiqueQuest is free to use, including during early access.'],
  ['How does early access work?', 'Sign up with your name and email. We pick testers in small waves and contact you when your spot opens. Anyone can install the app, but only invited emails can create an account until launch.'],
  ['Why isn’t PhysiqueQuest available on Google Play?', 'PhysiqueQuest is currently distributed directly through our website. As a result, Android may require additional installation permissions. The APK is digitally signed by our development team.'],
  ['Is PhysiqueQuest available on iOS?', 'Not yet. PhysiqueQuest is currently available exclusively on Android.'],
  ['How do I update PhysiqueQuest?', 'Download the latest version from this website and install it over your existing version. Your account and fitness progress will be retained.'],
];

export default function Home() {
  return (
    <div className="pq-site">
      <div className="pq-orbs" aria-hidden="true"><i /><i /><i /></div>
      <div className="pq-progress" aria-hidden="true" />
      <Nav />
      <EarlyAccessDialog />

      <main>
        <section className="pq-hero relative overflow-hidden">
          <Spotlight {...spot} />
          <div className="pq-hero-inner">
            <Reveal className="pq-hero-copy">
              <span className="t-stagger-line t-stagger-line--1 pq-pill pq-glass"><i className="pq-dot" aria-hidden="true" />Early access is open · Limited spots</span>
              <h1 className="t-stagger-line t-stagger-line--2">Your AI fitness coach, <em>in your pocket.</em></h1>
              <p className="t-stagger-line t-stagger-line--3 pq-lede">PhysiqueQuest personalizes your workouts, guides you toward proper form, tracks your nutrition, and helps you see your progress with every session.</p>
              <div className="t-stagger-line t-stagger-line--4"><div className="pq-cta-row"><EarlyAccessButton /></div></div>
              <div className="t-stagger-line t-stagger-line--5">
              <ul className="pq-facts" aria-label="At a glance">
                <li><b>Free</b><span>to use</span></li>
                <li><b>5-in-1</b><span>fitness companion</span></li>
                <li><b>Invite-only</b><span>early access</span></li>
              </ul>
              </div>
            </Reveal>
            <HeroPhones />
          </div>
        </section>

        <section className="pq-strip" aria-label="Highlights">
          {[['coach', 'AI Coach'], ['camera', 'Form Tracking'], ['meal', 'Food Scan'], ['trophy', 'Quests & Ranks']].map(([i, t]) => <span key={t} className="pq-glass"><Icon name={i} size={18} />{t}</span>)}
        </section>

        <section id="tour" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">See it in action</p>
            <h2 className="t-stagger-line t-stagger-line--2">One app. Every workout, meal, and win.</h2>
            <p className="t-stagger-line t-stagger-line--3 pq-sub">Explore actual app screens. Tap any feature to learn more.</p>
          </Reveal>
          <Tour />
        </section>

        <section id="features" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">Everything in one app</p>
            <h2 className="t-stagger-line t-stagger-line--2">Train smarter. Eat better. Stay consistent.</h2>
          </Reveal>
          <Reveal>
          <BentoGrid className="max-w-none md:auto-rows-[minmax(19rem,auto)]">
            {features.map(f => (
              <BentoGridItem key={f.title} title={f.title} description={f.description} header={f.header}
                icon={<span className="pq-icon"><Icon name={f.icon} size={20} /></span>} className={`${card} ${f.className}`} />
            ))}
          </BentoGrid>
          </Reveal>
        </section>

        <section id="install" className="pq-section">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">Three quick steps</p>
            <h2 className="t-stagger-line t-stagger-line--2">How early access works</h2>
          </Reveal>
          <Reveal>
          <ol className="pq-steps">
            {steps.map(([t, b], i) => <li key={t} className="pq-rise pq-glass"><span className="pq-num">{i + 1}</span><h3>{t}</h3><p>{b}</p></li>)}
          </ol>
          </Reveal>
          <p className="pq-invited">Already invited? <a href={APK_URL} download><Icon name="smartphone" size={16} />Download v{VERSION} for Android</a></p>
          <details className="pq-check">
            <summary>Verify Your Download (Optional)</summary>
            <p>SHA-256 of PhysiqueQuest-v{VERSION}.apk</p>
            <code>{SHA256}</code>
          </details>
        </section>

        <section id="faq" className="pq-section pq-faq">
          <Reveal className="pq-head">
            <p className="t-stagger-line t-stagger-line--1 pq-eyebrow">Good to know</p>
            <h2 className="t-stagger-line t-stagger-line--2">Frequently asked questions</h2>
          </Reveal>
          <Reveal className="pq-glass pq-faq-list pq-rise-self">
            {faqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </Reveal>
        </section>

        <Reveal className="pq-final pq-glass">
          <h2 className="t-stagger-line t-stagger-line--1">Your next personal record starts here.</h2>
          <p className="t-stagger-line t-stagger-line--2">Join early access and help shape PhysiqueQuest before launch.</p>
          <div className="t-stagger-line t-stagger-line--3"><EarlyAccessButton /></div>
        </Reveal>
      </main>

      <footer className="pq-footer">
        <span>© {new Date().getFullYear()} PhysiqueQuest. All rights reserved.</span>
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms of Use</a>
      </footer>
    </div>
  );
}
