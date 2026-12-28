import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import BadgeCrest from '../sections/Quests Section/BadgeCrest';
import { BADGE_CATEGORIES, TIER_ART, badgeArt, badgeMeta } from '../sections/Quests Section/badgeCatalog';
import { loadImage } from './shareImage';

export type CardFormat = 'story' | 'post';
/** `top` is where the 1350px design starts: a story keeps its first 250px and last 340px free for the app that shows it. */
export const CARD_FORMATS: Record<CardFormat, { label: string; height: number; top: number }> = { story: { label: 'Story', height: 1920, top: 240 }, post: { label: 'Post', height: 1350, top: 0 } };
const WIDTH = 1080, CREAM = '#fffaf0', FONT = 'Inter, system-ui, sans-serif';
export const familyOf = (id: string) => BADGE_CATEGORIES.find(family => family.id === badgeMeta(id).category)!;

const font = (ctx: CanvasRenderingContext2D, weight: number, size: number, tight = -0.03) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.letterSpacing = `${size * tight}px`; };

/** Breaks text into lines no wider than `width`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) { const last = lines.at(-1), next = last ? `${last} ${word}` : word; if (last && ctx.measureText(next).width <= width) lines[lines.length - 1] = next; else lines.push(word); }
  return lines;
}

/** Deep enamel ground, a soft light, and the medal's own outline rippling outwards. */
async function poster(format: CardFormat, { glow, ground, deep }: (typeof BADGE_CATEGORIES)[number], shape: string, x: number, y: number, size: number) {
  await Promise.all([500, 650, 800].map(weight => document.fonts.load(`${weight} 40px Inter`)));
  const { height, top } = CARD_FORMATS[format], canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = height;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Could not create the image.');
  const light = ctx.createRadialGradient(x, y + top, 0, x, y + top, height - y - top); light.addColorStop(0, glow); light.addColorStop(.46, ground); light.addColorStop(1, deep); ctx.fillStyle = light; ctx.fillRect(0, 0, WIDTH, height);
  const outline = new Path2D(shape);
  for (let i = 1; i <= 16; i++) {
    const scale = size / 200 * (.94 + i * .15);
    ctx.save(); ctx.translate(x, y + top); ctx.scale(scale, scale); ctx.translate(-100, -100);
    ctx.strokeStyle = `rgb(255 250 240 / ${(.20 * (1 - i / 17)).toFixed(3)})`; ctx.lineWidth = 2 / scale; ctx.stroke(outline); ctx.restore();
  }
  ctx.translate(0, top); ctx.fillStyle = CREAM; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  return { canvas, ctx };
}

async function brand(ctx: CanvasRenderingContext2D, y: number) {
  const logo = await loadImage('/phiq-logo-768.png'), name = 'PhysiqueQuest', r = 34; font(ctx, 650, 36, -.02);
  const width = r * 2 + 18 + ctx.measureText(name).width, x = (WIDTH - width) / 2;
  ctx.save(); ctx.beginPath(); ctx.arc(x + r, y, r, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip(); ctx.drawImage(logo, x, y - r, r * 2, r * 2); ctx.restore();
  ctx.textAlign = 'left'; ctx.fillStyle = CREAM; ctx.fillText(name, x + r * 2 + 18, y + 13); ctx.textAlign = 'center';
}

/** The badge as a picture, without its number. */
async function crestImage(id: string, size: number) {
  await null; // flushSync may not run inside the caller's effect.
  const box = document.createElement('div'), root = createRoot(box);
  flushSync(() => root.render(createElement(BadgeCrest, { id, earned: true, size, bare: true })));
  const svg = new XMLSerializer().serializeToString(box.firstChild!);
  root.unmount();
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

/** The badge's number, drawn like the one in BadgeCrest (200 x 200 board). */
function crestNumber(ctx: CanvasRenderingContext2D, id: string, left: number, top: number, size: number) {
  const { num } = badgeArt(id), unit = size / 200;
  if (!num) return;
  ctx.font = `800 ${(num.length > 3 ? 36 : num.length > 2 ? 42 : 50) * (badgeMeta(id).tier === 'legendary' ? .88 : 1) * unit}px ${FONT}`; ctx.letterSpacing = `${-1.5 * unit}px`;
  ctx.fillStyle = 'rgb(0 0 0 / .28)'; ctx.fillText(num, left + size / 2, top + 157 * unit);
  ctx.fillStyle = '#fff'; ctx.fillText(num, left + size / 2, top + 154 * unit);
  ctx.fillStyle = CREAM;
}

/** The badge on its family's colour, with its name and what it took. */
export async function badgeCard(id: string, title: string, format: CardFormat) {
  const meta = badgeMeta(id), size = 800, y = 446, medal = await crestImage(id, size);
  const { canvas, ctx } = await poster(format, familyOf(id), TIER_ART[meta.tier].d, WIDTH / 2, y, size), left = (WIDTH - size) / 2;
  ctx.save(); ctx.shadowColor = 'rgb(0 0 0 / .35)'; ctx.shadowBlur = 56; ctx.shadowOffsetY = 36; ctx.drawImage(medal, left, y - size / 2, size, size); ctx.restore();
  crestNumber(ctx, id, left, y - size / 2, size);
  let px = 104; font(ctx, 800, px, -.045); while (wrap(ctx, title, 940).length > 2 || ctx.measureText(title).width / wrap(ctx, title, 940).length > 940) { px -= 6; font(ctx, 800, px, -.045); }
  const lines = wrap(ctx, title, 940); lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, 960 + i * px * 1.02));
  const below = 960 + (lines.length - 1) * px * 1.02;
  font(ctx, 500, 40, -.015); ctx.globalAlpha = .86; wrap(ctx, meta.feat, 860).forEach((line, i) => ctx.fillText(line, WIDTH / 2, below + 74 + i * 52)); ctx.globalAlpha = 1;
  await brand(ctx, 1262);
  return canvas;
}

export type WorkoutCard = { title: string; date: string; stats: [value: string, label: string][]; sets: [exercise: string, best: string][] };
/** The workout report in the same frame: its name, three figures and the best set of each exercise. */
export async function workoutCard({ title, date, stats, sets }: WorkoutCard, format: CardFormat) {
  const forge = BADGE_CATEGORIES.find(family => family.id === 'forge')!, { canvas, ctx } = await poster(format, forge, TIER_ART.epic.d, WIDTH / 2, 330, 520), left = 84, right = WIDTH - 84;
  ctx.textAlign = 'left'; ctx.globalAlpha = .8; font(ctx, 500, 38, -.015); ctx.fillText(date, left, 128); ctx.globalAlpha = 1;
  let px = 112; font(ctx, 800, px, -.045); while (wrap(ctx, title, right - left).length > 2) { px -= 6; font(ctx, 800, px, -.045); }
  const lines = wrap(ctx, title, right - left); lines.forEach((line, i) => ctx.fillText(line, left, 246 + i * px));
  const top = 246 + (lines.length - 1) * px + 150;
  stats.forEach(([value, label], i) => { const x = left + i * (right - left) / 3; font(ctx, 800, 84, -.045); ctx.fillText(value, x, top); font(ctx, 500, 34, -.01); ctx.globalAlpha = .8; ctx.fillText(label, x, top + 50); ctx.globalAlpha = 1; });
  sets.slice(0, Math.floor((1190 - (top + 130)) / 82)).forEach(([exercise, best], i) => {
    const y = top + 176 + i * 82; ctx.globalAlpha = .28; ctx.fillStyle = CREAM; ctx.fillRect(left, y - 54, right - left, 2); ctx.globalAlpha = 1;
    font(ctx, 650, 38, -.02); ctx.textAlign = 'right'; ctx.fillText(best, right, y); const room = right - left - ctx.measureText(best).width - 40;
    font(ctx, 500, 38, -.015); ctx.textAlign = 'left'; let name = exercise; while (ctx.measureText(name).width > room && name.length > 4) name = `${name.slice(0, -2).trimEnd()}…`; ctx.fillText(name, left, y);
  });
  await brand(ctx, 1262);
  return canvas;
}
