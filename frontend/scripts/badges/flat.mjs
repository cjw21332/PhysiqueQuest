// Builds the SVG layers of a badge: `flat` for a quick look, `albedo` and `metal` for the enamel renderer.
import { ART } from './art.mjs';
import { BADGE_CATEGORIES } from '../../sections/Quests Section/badgeCatalog.ts';
const FAMILY = Object.fromEntries(BADGE_CATEGORIES.map(family => [family.id, family]));
const METAL = { common: ['#f0bd92', '#b06a3c', '#7a4424'], rare: ['#ffffff', '#bcc5cb', '#7d8890'], epic: ['#fff0b8', '#dba63a', '#93650f'], legendary: ['#fff4c9', '#e2b04a', '#9a6a14'] };
const esc = s => s.replace(/&/g, '&amp;');
/** Rarity frame, painted from the widest inset band to the rim: [inset, colour]. */
const FRAME = { common: [[15, 'metal']], rare: [[31, 'metal'], [26, 'band'], [13, 'metal']], epic: [[40, 'metal'], [34, 'band'], [13, 'metal']], legendary: [[46, 'metal'], [40, 'opal'], [14, 'metal']] };
export function layer(id, tier, mode) {
  const { family, cells } = ART[id], { shape: d, ground, band } = FAMILY[family];
  const metal = mode === 'metal' ? '#fff' : mode === 'albedo' ? '#808080' : 'url(#m)', tone = color => color === 'metal' ? metal : mode === 'metal' ? '#000' : color === 'band' ? band : color === 'opal' ? (mode === 'albedo' ? '#ff00ff' : 'url(#o)') : color;
  // Richer frames take more room, so the picture shrinks to fit inside them.
  const inner = FRAME[tier][0][0], fit = +((176 - inner) / 161).toFixed(3), cy = family === 'fuel' ? 236 : 200;
  const paint = cell => { const tf = cell.tf ? ` transform="${cell.tf}"` : '';
    if (cell.text !== undefined) return `<text x="${cell.x}" y="${cell.y}" font-size="${cell.size}" text-anchor="middle" font-family="Inter" font-weight="800" letter-spacing="${-cell.size * .045}" fill="${tone(cell.c)}">${esc(cell.text)}</text>`;
    if (cell.wire) return `<path d="${cell.d}" fill="none" stroke="${metal}" stroke-width="${cell.wire}" stroke-linecap="round" stroke-linejoin="round"${tf}/>`;
    return `<path d="${cell.d}" fill="${tone(cell.c)}"${cell.line ? ` stroke="${metal}" stroke-width="${cell.line}" stroke-linejoin="round"` : ''}${tf}/>`; };
  const beads = tier === 'epic' ? `<path d="${d}" fill="none" stroke="${metal}" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 15" transform="translate(200 200) scale(${1 - 23 / 182}) translate(-200 -200)"/>` : '';
  const [hi, mid, low] = METAL[tier];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><defs><clipPath id="s"><path d="${d}"/></clipPath><clipPath id="i"><path d="${d}" transform="translate(200 200) scale(${1 - (inner - 4) / 178}) translate(-200 -200)"/></clipPath>
<linearGradient id="m" gradientUnits="userSpaceOnUse" x1="60" y1="20" x2="340" y2="380"><stop offset="0" stop-color="${hi}"/><stop offset=".45" stop-color="${mid}"/><stop offset=".62" stop-color="${hi}"/><stop offset="1" stop-color="${low}"/></linearGradient>
<linearGradient id="o" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="380" y2="380"><stop offset="0" stop-color="#f7d7e4"/><stop offset=".3" stop-color="#cfe9e4"/><stop offset=".55" stop-color="#f6ecc9"/><stop offset=".8" stop-color="#cfdcf4"/><stop offset="1" stop-color="#f4cfe0"/></linearGradient></defs>
<g clip-path="url(#s)"><path d="${d}" fill="${tone(ground)}"/><g clip-path="url(#i)"><g transform="translate(200 ${cy}) scale(${fit}) translate(-200 -${cy})">${cells.map(paint).join('')}</g></g>${FRAME[tier].map(([w, color]) => `<path d="${d}" fill="none" stroke="${tone(color)}" stroke-width="${w * 2}"/>`).join('')}${beads}</g></svg>`;
}
