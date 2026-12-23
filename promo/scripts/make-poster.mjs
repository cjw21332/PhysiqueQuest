// Renders the early-access promo posters (feed 4:5 and story 9:16) from the real app screens.
// Usage: node scripts/make-poster.mjs  ->  ../artifacts/promo-poster/*.png (2x) + *.jpg
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = new URL('../public/', import.meta.url);
const b64 = (url) => readFileSync(url).toString('base64');
const img = (file, type) => `data:${type};base64,${b64(new URL(file, pub))}`;
const inter = b64(new URL('../../frontend/public/fonts/Inter-Variable.ttf', import.meta.url));
const brico = b64(new URL('./fonts/BricolageGrotesque-latin.woff2', import.meta.url));
const VERSION = JSON.parse(readFileSync(new URL('../../mobile/package.json', import.meta.url))).version;
const S = {
  icon: img('physiquequest-icon.png', 'image/png'),
  home: img('../scripts/poster/home.webp', 'image/webp'),
  scan: img('../scripts/poster/scan.webp', 'image/webp'),
  coach: img('../scripts/poster/coach.webp', 'image/webp'),
  board: img('../scripts/poster/leaderboard.webp', 'image/webp'),
};

const I = { // lucide-style strokes
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  sparkles: '<path d="M9.94 14.06 4 16l5.94 1.94L12 24l2.06-6.06L20 16l-5.94-1.94L12 8z" transform="translate(0 -4)"/><path d="M20 3v4M22 5h-4"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;

const phone = (src, cls) => `<div class="phone ${cls}"><div class="screen">
  <div class="status"><b>9:41</b><i class="island"></i><span class="bars"><i></i><i></i><i></i><i></i></span></div>
  <img src="${src}"><div class="glare"></div></div></div>`;

const seal = `<div class="seal"><svg class="laurel" viewBox="0 0 300 300"><defs>
  <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1f5f9"/><stop offset=".55" stop-color="#a7b4c4"/><stop offset="1" stop-color="#4ade80"/></linearGradient></defs>
  <g id="branch" fill="url(#lg)"></g><use href="#branch" transform="translate(300 0) scale(-1 1)"/></svg>
  <div class="seal-text"><span class="s1">Join the</span><span class="s2">Early Access</span><span class="s3"><i></i>Limited spots</span></div></div>`;

const macro = `<div class="card macro glass"><div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" class="trk"/><circle cx="60" cy="60" r="50" class="val" pathLength="100" stroke-dasharray="71.3 100"/></svg>
  <div><b>1,640</b><small>of 2,300 kcal</small></div></div>
  <div class="bars3">${[['Protein', 112, 140, '#2dd4bf'], ['Carbs', 190, 240, '#fbbf24'], ['Fats', 46, 70, '#a78bfa']].map(([n, v, m, c]) =>
    `<div class="mrow"><span><i style="background:${c}"></i>${n}</span><em>${v} / ${m} g</em><div class="mbar"><u style="width:${(v / m) * 100}%;background:${c}"></u></div></div>`).join('')}</div></div>`;

const streak = `<div class="card chip streak glass"><span class="flame">${ic('flame')}</span><div><b>12-day</b><small>streak</small></div></div>`;
const rank = `<div class="card rank glass"><div class="avatar">A</div><div><small>Your rank · this week</small><b>#2</b><em>2,020 pts</em></div><span class="up">${ic('up')}2</span></div>`;
const form = `<div class="card form glass"><div class="ftop"><span class="ai">${ic('sparkles')}AI tracked</span><span class="rep">Rep 8/8 ${ic('check')}</span></div>
  <b>Bench Press</b><em>4 × 8 · <strong>75 kg</strong></em></div>`;
const xp = `<div class="card xp glass"><div class="lvl">7</div><div class="xpb"><small>Level progress</small><b>640 <span>/ 1,000 XP</span></b><div class="mbar"><u style="width:64%;background:#22c55e"></u></div></div></div>`;

const css = `
@font-face { font-family: Inter; src: url(data:font/ttf;base64,${inter}); font-weight: 100 900; }
@font-face { font-family: Brico; src: url(data:font/woff2;base64,${brico}); font-weight: 200 800; }
* { box-sizing: border-box; margin: 0; padding: 0; }
:root { --g: #22c55e; --g2: #4ade80; --teal: #2dd4bf; --vio: #a78bfa; --night: #07090d; --text: #f8fafc; --steel: #94a3b8; }
body { width: var(--w); height: var(--h); overflow: hidden; font-family: Inter, sans-serif; color: var(--text); background: var(--night); position: relative; font-feature-settings: "tnum"; }
.ic { width: 1em; height: 1em; flex: none; }
.bg { position: absolute; inset: 0; overflow: hidden; }
.orb { position: absolute; border-radius: 50%; filter: blur(90px); }
.o1 { width: 760px; height: 760px; background: #16a34a; opacity: .34; left: -260px; top: -240px; }
.o2 { width: 680px; height: 680px; background: #0d9488; opacity: .30; right: -280px; top: 34%; }
.o3 { width: 560px; height: 560px; background: #7c3aed; opacity: .20; left: 8%; bottom: -260px; }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgb(255 255 255 / .045) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .045) 1px, transparent 1px);
  background-size: 54px 54px; mask-image: radial-gradient(ellipse 70% 60% at 50% 55%, #000 10%, transparent 75%); }
.floor { position: absolute; left: 50%; width: 900px; height: 220px; transform: translateX(-50%); background: radial-gradient(ellipse at center, rgb(34 197 94 / .45), transparent 65%); filter: blur(30px); }
.noise { position: absolute; inset: 0; opacity: .09; mix-blend-mode: overlay; }
.glass { background: linear-gradient(180deg, rgb(30 41 59 / .78), rgb(15 23 42 / .72)); border: 1px solid rgb(255 255 255 / .12);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .16), 0 30px 60px -20px rgb(0 0 0 / .8), 0 0 0 .5px rgb(0 0 0 / .4); backdrop-filter: blur(18px); }

/* header */
.top { position: absolute; left: 64px; right: 64px; top: 56px; display: flex; align-items: center; justify-content: space-between; z-index: 5; }
.brand { display: flex; align-items: center; gap: 16px; font-family: Brico; font-weight: 800; font-size: 34px; letter-spacing: -.02em; }
.brand img { width: 60px; height: 60px; border-radius: 16px; box-shadow: 0 0 0 1px rgb(255 255 255 / .15), 0 10px 30px -8px rgb(34 197 94 / .6); }
.pill { display: flex; align-items: center; gap: 12px; font-size: 20px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #bbf7d0; padding: 13px 22px; border-radius: 999px;
  background: rgb(34 197 94 / .12); border: 1px solid rgb(74 222 128 / .35); }
.dot { width: 11px; height: 11px; border-radius: 50%; background: var(--g2); box-shadow: 0 0 0 5px rgb(74 222 128 / .2), 0 0 18px var(--g2); }

/* headline */
.head { position: absolute; z-index: 5; }
.eyebrow { display: flex; align-items: center; gap: 14px; font-size: 21px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: var(--steel); }
.eyebrow::before { content: ""; width: 34px; height: 2px; background: var(--g); }
h1 { font-family: Brico; font-weight: 780; letter-spacing: -.045em; line-height: .94; margin-top: 22px; text-wrap: balance; }
h1 em { font-style: normal; background: linear-gradient(100deg, #86efac 0%, #22c55e 35%, #2dd4bf 70%, #86efac 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.lede { margin-top: 24px; color: #b6c2d2; font-size: 26px; line-height: 1.45; text-wrap: pretty; }

/* seal */
.seal { position: absolute; z-index: 5; width: 300px; height: 300px; }
.laurel { position: absolute; inset: 0; filter: drop-shadow(0 6px 18px rgb(0 0 0 / .6)); }
.seal-text { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding-bottom: 6px; }
.s1 { font-family: Brico; font-style: italic; font-size: 28px; font-weight: 600; color: #e2e8f0; }
.s2 { font-family: Brico; font-size: 42px; font-weight: 800; letter-spacing: -.03em; line-height: .98; text-transform: uppercase; margin-top: 4px;
  background: linear-gradient(180deg, #fff 30%, #cbd5e1); -webkit-background-clip: text; background-clip: text; color: transparent; width: 180px; }
.s3 { margin-top: 12px; display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #86efac; }
.s3 i { width: 7px; height: 7px; border-radius: 50%; background: var(--g2); }

/* phones */
.stage { position: absolute; left: 0; right: 0; perspective: 2400px; z-index: 2; }
.phone { position: absolute; padding: 11px; border-radius: 58px; transform-style: preserve-3d;
  background: linear-gradient(150deg, #64748b 0%, #1e293b 14%, #0f172a 50%, #334155 92%, #94a3b8 100%);
  box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .22), inset 0 0 0 4px #05070a, 0 60px 120px -30px #000, 0 40px 160px -50px rgb(34 197 94 / .55); }
.screen { position: relative; border-radius: 47px; overflow: hidden; background: #0b0f15; }
.status { height: 46px; display: flex; align-items: center; justify-content: space-between; padding: 6px 30px 0; font-size: 17px; font-weight: 700; color: #f1f5f9; background: #0b0f15; }
.island { width: 104px; height: 30px; border-radius: 20px; background: #000; box-shadow: inset 0 0 0 1px #1a1f29; }
.bars { display: flex; gap: 3px; align-items: flex-end; height: 14px; } .bars i { width: 4px; background: #f1f5f9; border-radius: 1px; }
.bars i:nth-child(1){height:5px}.bars i:nth-child(2){height:8px}.bars i:nth-child(3){height:11px}.bars i:nth-child(4){height:14px}
.screen img { display: block; width: 100%; }
.glare { position: absolute; inset: 0; background: linear-gradient(115deg, rgb(255 255 255 / .13) 0%, rgb(255 255 255 / .03) 28%, transparent 42%); pointer-events: none; }
.phone.side { filter: brightness(.78) saturate(.95); }

/* floating cards */
.card { position: absolute; z-index: 4; border-radius: 26px; }
.macro { display: flex; gap: 22px; align-items: center; padding: 22px 26px; width: 440px; }
.ring { position: relative; width: 128px; height: 128px; flex: none; }
.ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.ring circle { fill: none; stroke-width: 11; stroke-linecap: round; } .trk { stroke: rgb(148 163 184 / .18); } .val { stroke: var(--g); filter: drop-shadow(0 0 6px rgb(34 197 94 / .6)); }
.ring > div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ring b { font-family: Brico; font-size: 30px; font-weight: 800; letter-spacing: -.02em; } .ring small { font-size: 13px; color: var(--steel); font-weight: 600; }
.bars3 { flex: 1; display: grid; gap: 12px; }
.mrow { display: grid; grid-template-columns: 1fr auto; row-gap: 6px; font-size: 16px; }
.mrow span { display: flex; align-items: center; gap: 8px; color: #e2e8f0; font-weight: 600; } .mrow span i { width: 9px; height: 9px; border-radius: 50%; }
.mrow em { font-style: normal; color: var(--steel); font-weight: 600; }
.mbar { grid-column: 1 / -1; height: 7px; border-radius: 9px; background: rgb(148 163 184 / .16); overflow: hidden; } .mbar u { display: block; height: 100%; border-radius: 9px; }
.chip { display: flex; align-items: center; gap: 14px; padding: 16px 24px 16px 16px; border-radius: 999px; }
.flame { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; font-size: 28px; color: #fb923c; background: radial-gradient(circle at 50% 60%, rgb(251 146 60 / .35), rgb(251 146 60 / .08)); box-shadow: inset 0 0 0 1px rgb(251 146 60 / .4); }
.chip b, .rank b { display: block; font-family: Brico; font-size: 30px; font-weight: 800; letter-spacing: -.02em; line-height: 1; }
.chip small { font-size: 16px; color: var(--steel); font-weight: 600; }
.rank { display: flex; align-items: center; gap: 18px; padding: 20px 24px; }
.avatar { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-family: Brico; font-weight: 800; font-size: 28px; color: #4ade80; background: #14301f; box-shadow: 0 0 0 3px var(--g); }
.rank small { display: block; font-size: 13px; letter-spacing: .14em; text-transform: uppercase; color: var(--steel); font-weight: 700; margin-bottom: 4px; }
.rank b { font-size: 44px; display: inline; } .rank em { font-style: normal; margin-left: 10px; color: #cbd5e1; font-size: 18px; font-weight: 600; }
.up { display: flex; align-items: center; gap: 4px; font-size: 20px; font-weight: 800; color: #4ade80; background: rgb(34 197 94 / .16); border-radius: 999px; padding: 8px 14px; margin-left: 4px; }
.form { padding: 20px 24px; width: 330px; }
.ftop { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.ai, .rep { display: flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 700; border-radius: 999px; padding: 6px 12px; }
.ai { color: #4ade80; background: rgb(34 197 94 / .16); } .rep { color: #e2e8f0; background: rgb(148 163 184 / .14); }
.form b { display: block; font-family: Brico; font-size: 28px; font-weight: 780; letter-spacing: -.02em; }
.form em { font-style: normal; color: var(--steel); font-size: 19px; font-weight: 600; } .form strong { color: #4ade80; }
.xp { display: flex; align-items: center; gap: 18px; padding: 18px 24px 18px 18px; width: 360px; }
.lvl { position: relative; isolation: isolate; width: 72px; height: 72px; flex: none; border-radius: 50%; display: grid; place-items: center; font-family: Brico; font-size: 34px; font-weight: 800;
  background: conic-gradient(var(--g) 0 64%, rgb(148 163 184 / .2) 64% 100%); }
.lvl::before { content: ""; position: absolute; inset: 7px; border-radius: 50%; background: #111827; z-index: -1; }
.xpb { flex: 1; } .xpb small { font-size: 13px; letter-spacing: .14em; text-transform: uppercase; color: var(--steel); font-weight: 700; }
.xpb b { display: block; font-family: Brico; font-size: 28px; font-weight: 800; margin: 2px 0 8px; } .xpb b span { font-family: Inter; font-size: 17px; color: var(--steel); font-weight: 600; }

/* cta */
.cta { position: absolute; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 20px 20px 20px 34px; border-radius: 30px;
  background: linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025)); border: 1px solid rgb(255 255 255 / .1); backdrop-filter: blur(18px); }
.cta-copy b { display: block; font-family: Brico; font-size: 32px; font-weight: 780; letter-spacing: -.025em; } .cta-copy small { font-size: 19px; color: var(--steel); }
.btn { display: flex; align-items: center; gap: 14px; font-size: 24px; font-weight: 800; color: #03140a; padding: 22px 32px; border-radius: 20px;
  background: linear-gradient(180deg, #4ade80, #1fb455); box-shadow: inset 0 1px 0 rgb(255 255 255 / .5), 0 18px 50px -12px rgb(34 197 94 / .8); white-space: nowrap; }
.foot { position: absolute; z-index: 5; left: 64px; right: 64px; display: flex; justify-content: space-between; font-size: 16px; color: #64748b; letter-spacing: .04em; }

/* ===== FEED 1080x1350 ===== */
.feed .head { left: 64px; top: 168px; width: 680px; } .feed h1 { font-size: 98px; }
.feed .seal { right: 40px; top: 140px; }
.feed .stage { top: 470px; height: 720px; }
.feed .floor { top: 1000px; }
.feed .p-main { width: 330px; left: 375px; top: 0; transform: rotateY(-14deg) rotateX(6deg) rotateZ(2deg); z-index: 3; }
.feed .p-l { width: 290px; left: 96px; top: 130px; transform: rotateY(24deg) rotateX(6deg) rotateZ(-6deg); }
.feed .p-r { width: 290px; left: 690px; top: 150px; transform: rotateY(-30deg) rotateX(6deg) rotateZ(5deg); }
.feed .macro { left: 40px; top: 900px; transform: rotate(-3deg); }
.feed .streak { left: 70px; top: 500px; transform: rotate(-4deg); }
.feed .rank { right: 44px; top: 640px; transform: rotate(3deg); }
.feed .form { right: 60px; top: 920px; transform: rotate(-2deg); }
.feed .xp { display: none; }
.feed .cta { left: 64px; right: 64px; top: 1158px; }
.feed .foot { top: 1300px; }

/* ===== STORY 1080x1920 ===== */
.story .top { top: 90px; }
.story .seal { left: 50%; margin-left: -150px; top: 170px; }
.story .head { left: 64px; right: 64px; top: 480px; text-align: center; } .story .eyebrow { justify-content: center; } .story .eyebrow::after { content: ""; width: 34px; height: 2px; background: var(--g); }
.story h1 { font-size: 106px; } .story .lede { font-size: 28px; max-width: 760px; margin-left: auto; margin-right: auto; }
.story .stage { top: 990px; height: 760px; }
.story .floor { top: 1480px; }
.story .p-main { width: 340px; left: 370px; top: 0; transform: rotateY(-12deg) rotateX(6deg) rotateZ(2deg); z-index: 3; }
.story .p-l { width: 290px; left: 90px; top: 120px; transform: rotateY(24deg) rotateX(6deg) rotateZ(-6deg); }
.story .p-r { width: 290px; left: 700px; top: 140px; transform: rotateY(-30deg) rotateX(6deg) rotateZ(5deg); }
.story .xp { left: 40px; top: 1060px; transform: rotate(-4deg); }
.story .streak { right: 60px; top: 1030px; transform: rotate(5deg); }
.story .macro { left: 36px; top: 1420px; transform: rotate(-3deg); }
.story .rank { right: 40px; top: 1330px; transform: rotate(3deg); }
.story .form { right: 70px; top: 1540px; transform: rotate(-2deg); }
.story .cta { left: 64px; right: 64px; top: 1712px; }
.story .foot { top: 1860px; }
`;

const laurelJs = `(() => {
  const g = document.getElementById('branch'), ns = 'http://www.w3.org/2000/svg', cx = 150, cy = 150, R = 122;
  const leaf = 'M0,0 C9,-9 10,-25 0,-38 C-10,-25 -9,-9 0,0Z';
  const stem = document.createElementNS(ns, 'path'); let d = '';
  for (let i = 0; i <= 40; i++) { const a = (112 + i * 3.3) * Math.PI / 180; d += (i ? 'L' : 'M') + (cx + R * Math.cos(a)).toFixed(1) + ',' + (cy + R * Math.sin(a)).toFixed(1); }
  stem.setAttribute('d', d); stem.setAttribute('fill', 'none'); stem.setAttribute('stroke', 'url(#lg)'); stem.setAttribute('stroke-width', '3'); g.appendChild(stem);
  for (let i = 0; i < 12; i++) {
    const a = (116 + i * 11.4) * Math.PI / 180, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    const t = Math.atan2(-Math.sin(a), -Math.cos(a)) * 180 / Math.PI; // tangent heading up the branch
    const s = 1 - i * 0.035;
    for (const off of [-38, 34]) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', leaf);
      p.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + (t + off).toFixed(1) + ') scale(' + s.toFixed(2) + ')'); g.appendChild(p); }
  }
})();`;

const noise = `<svg class="noise" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`;

const page = (fmt, w, h) => `<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px}${css}</style></head>
<body class="${fmt}"><div class="bg"><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div><div class="grid"></div><div class="floor"></div>${noise}</div>
<div class="top"><div class="brand"><img src="${S.icon}">PhysiqueQuest</div><div class="pill"><span class="dot"></span>Pre-launch</div></div>
${seal}
<div class="head"><p class="eyebrow">Invite-only · Android</p>
<h1>Your AI fitness coach, <em>in your pocket.</em></h1>
${fmt === 'story' ? '<p class="lede">Plans that adapt, form you can trust, meals logged in a snap, and quests that keep you coming back.</p>' : ''}</div>
<div class="stage">${phone(S.scan, 'p-l side')}${phone(S.board, 'p-r side')}${phone(S.home, 'p-main')}</div>
${macro}${streak}${rank}${form}${xp}
<div class="cta"><div class="cta-copy"><b>Be one of the first.</b><small>Free on Android · physiquequest.vercel.app</small></div><div class="btn">Get early access ${ic('arrow')}</div></div>
<div class="foot"><span>Real app screens · demo account</span><span>v${VERSION} · Early access</span></div>
<script>${laurelJs}</script></body></html>`;

const outDir = new URL('../../artifacts/promo-poster/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
for (const [fmt, w, h] of [['feed', 1080, 1350], ['story', 1080, 1920]]) {
  const tab = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await tab.setContent(page(fmt, w, h), { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  const png = await tab.screenshot();
  const base = fileURLToPath(new URL(`physiquequest-beta-${fmt}`, outDir));
  await sharp(png).png({ compressionLevel: 9 }).toFile(`${base}.png`);
  await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toFile(`${base}.jpg`);
  console.log('saved', base);
  await tab.close();
}
await browser.close();
