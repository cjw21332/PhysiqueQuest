// Drawing kit for the badge medals: a 400 x 400 board, centre 200,200. art.mjs composes the 62 badges from these parts.
export const K = {
  cream: '#f6ead2', white: '#fffaf0', ink: '#1f2421', pine: '#073b2b', emerald: '#0b5d42', leaf: '#3a9a63', lime: '#c4e84b',
  ember: '#7d2418', vermilion: '#c9452a', coral: '#e8795a', marigold: '#efa22e', butter: '#f9d57c',
  navy: '#15244a', dusk: '#3f5590', sky: '#86bfdc', aqua: '#a9ddd7', teal: '#11697c', deep: '#0a4050',
  slate: '#25323c', steel: '#7f97a4', fog: '#cfd9d9', plum: '#4e213b', wine: '#7c3350', rose: '#dc8a8a', blush: '#f5c9b3',
  ochre: '#c98a1f', sand: '#ead09a', brown: '#6b3d24', umber: '#4b2c18', opal: 'opal', metal: 'metal',
};
const f = n => +n.toFixed(2);
export const at = (cx, cy, r, deg) => { const a = (deg - 90) * Math.PI / 180; return [f(cx + r * Math.cos(a)), f(cy + r * Math.sin(a))]; };
export const poly = pts => 'M' + pts.map(p => p.map(f).join(' ')).join(' L') + ' Z';
export const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
export const ellipse = (cx, cy, rx, ry) => `M${f(cx - rx)} ${f(cy)} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
export const rect = (x, y, w, h, r = 0) => { r = Math.min(r, w / 2, h / 2); return `M${f(x + r)} ${f(y)} h${f(w - 2 * r)} a${r} ${r} 0 0 1 ${r} ${r} v${f(h - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${r} h${f(-(w - 2 * r))} a${r} ${r} 0 0 1 ${-r} ${-r} v${f(-(h - 2 * r))} a${r} ${r} 0 0 1 ${r} ${-r} Z`; };
export const star = (cx, cy, n, R, r, rot = 0) => poly(Array.from({ length: n * 2 }, (_, i) => at(cx, cy, i % 2 ? r : R, rot + i * 180 / n)));
/** Polygon with rounded corners. */
export const soft = (pts, r) => { const n = pts.length; let d = ''; pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; const to = (q, k) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const t = Math.min(k, l / 2) / l; return [f(p[0] + (q[0] - p[0]) * t), f(p[1] + (q[1] - p[1]) * t)]; }; const s = to(a, r), e = to(b, r); d += `${i ? 'L' : 'M'}${s.join(' ')} Q${p.map(f).join(' ')} ${e.join(' ')} `; }); return d + 'Z'; };
/** Tapered rays around a centre. */
export const rays = (cx, cy, n, r1, r2, w1, w2, rot = 0, from = 0, to = 360) => Array.from({ length: n }, (_, i) => { const a = rot + from + (to - from) * i / (to - from === 360 ? n : Math.max(1, n - 1)); return poly([at(cx, cy, r1, a - w1), at(cx, cy, r2, a - w2), at(cx, cy, r2, a + w2), at(cx, cy, r1, a + w1)]); });
/** A flame standing on (cx, by). */
export const flame = (cx, by, h, w, dir = 1) => { const x = k => f(cx + dir * w * k), y = k => f(by - h * k); return `M${x(0)} ${y(0)} C${x(-.62)} ${y(0)} ${x(-.62)} ${y(.4)} ${x(-.26)} ${y(.6)} C${x(-.06)} ${y(.72)} ${x(-.1)} ${y(.88)} ${x(.02)} ${y(1)} C${x(.1)} ${y(.82)} ${x(.52)} ${y(.66)} ${x(.52)} ${y(.33)} C${x(.52)} ${y(.1)} ${x(.3)} ${y(0)} ${x(0)} ${y(0)} Z`; };
export const drop = (cx, top, h, w) => `M${f(cx)} ${f(top)} C${f(cx + w * .2)} ${f(top + h * .28)} ${f(cx + w * .5)} ${f(top + h * .44)} ${f(cx + w * .5)} ${f(top + h * .68)} A${f(w / 2)} ${f(h * .32)} 0 0 1 ${f(cx - w * .5)} ${f(top + h * .68)} C${f(cx - w * .5)} ${f(top + h * .44)} ${f(cx - w * .2)} ${f(top + h * .28)} ${f(cx)} ${f(top)} Z`;
/** Leaf from (x, y), pointing at angle deg. */
export const leaf = (x, y, len, wid, deg) => { const a = (deg - 90) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), p = (u, v) => `${f(x + u * c - v * s)} ${f(y + u * s + v * c)}`; return `M${p(0, 0)} C${p(len * .3, -wid)} ${p(len * .75, -wid * .8)} ${p(len, 0)} C${p(len * .75, wid * .8)} ${p(len * .3, wid)} ${p(0, 0)} Z`; };
/** Two laurel branches meeting at the bottom, open at the top. */
export const laurel = (cx, cy, r, n = 6, len = 36, wid = 10, open = 38) => [1, -1].flatMap(side => Array.from({ length: n }, (_, i) => { const a = 172 - i * (172 - open) / (n - 1), [x, y] = at(cx, cy, r, side * a); return [leaf(x, y, len, wid, side * (a - 90 - 28)), leaf(x, y, len * .82, wid * .9, side * (a - 90 + 34))]; }).flat());
export const arc = (cx, cy, r, a, b) => { const [x1, y1] = at(cx, cy, r, a), [x2, y2] = at(cx, cy, r, b); return `M${x1} ${y1} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2}`; };
export const mirror = d => ({ d, flip: true });
