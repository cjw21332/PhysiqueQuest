import { BADGE_CATEGORIES, badgeMeta } from '../sections/Quests Section/badgeCatalog';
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
async function poster(format: CardFormat, ground: string, shape: string, x: number, y: number, size: number) {
  await Promise.all([500, 650, 800].map(weight => document.fonts.load(`${weight} 40px Inter`)));
  const { height, top } = CARD_FORMATS[format], canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = height;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Could not create the image.');
  ctx.fillStyle = ground; ctx.fillRect(0, 0, WIDTH, height);
  const light = ctx.createRadialGradient(x, y + top, 0, x, y + top, 900); light.addColorStop(0, 'rgb(255 250 240 / .20)'); light.addColorStop(1, 'rgb(255 250 240 / 0)'); ctx.fillStyle = light; ctx.fillRect(0, 0, WIDTH, height);
  const outline = new Path2D(shape);
  for (let i = 1; i <= 16; i++) {
    const scale = size / 400 * (.94 + i * .15);
    ctx.save(); ctx.translate(x, y + top); ctx.scale(scale, scale); ctx.translate(-200, -200);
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

/** The medal on its family's colour, with its name and what it took. */
export async function badgeCard(id: string, title: string, format: CardFormat) {
  const { ground, shape } = familyOf(id), meta = badgeMeta(id), medal = await loadImage(`/badges/${id}.webp`), size = 800, y = 446;
  const { canvas, ctx } = await poster(format, ground, shape, WIDTH / 2, y, size);
  ctx.drawImage(medal, (WIDTH - size) / 2, y - size / 2, size, size);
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
  const { ground, shape } = BADGE_CATEGORIES.find(family => family.id === 'forge')!, { canvas, ctx } = await poster(format, ground, shape, WIDTH / 2, 330, 520), left = 84, right = WIDTH - 84;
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
