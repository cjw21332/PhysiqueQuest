export type Point = [x: number, y: number];
const n = (value: number) => Number(value.toFixed(2));

/** A smooth line through every point that never rises above or falls below its neighbours, so it cannot show a value nobody logged. */
export function smoothPath(points: Point[]) {
  if (!points.length) return '';
  const start = `M${n(points[0][0])} ${n(points[0][1])}`;
  if (points.length === 1) return start;
  const slope = points.slice(1).map(([x, y], i) => x === points[i][0] ? 0 : (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    if (!i) return slope[0];
    if (i === slope.length) return slope[i - 1];
    return slope[i - 1] * slope[i] <= 0 ? 0 : 2 / (1 / slope[i - 1] + 1 / slope[i]);
  });
  return start + points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i], third = (x - px) / 3;
    return `C${n(px + third)} ${n(py + tangent[i] * third)} ${n(x - third)} ${n(y - tangent[i + 1] * third)} ${n(x)} ${n(y)}`;
  }).join('');
}

/** A bar with a round top and a flat foot. */
export function barPath(x: number, top: number, width: number, bottom: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, bottom - top));
  return `M${n(x)} ${n(bottom)}V${n(top + r)}Q${n(x)} ${n(top)} ${n(x + r)} ${n(top)}H${n(x + width - r)}Q${n(x + width)} ${n(top)} ${n(x + width)} ${n(top + r)}V${n(bottom)}Z`;
}

/** An axis from zero with three or four whole-number steps. */
export function zeroAxis(max: number) {
  const raw = Math.max(1, max) / 3, power = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, ([1, 2, 2.5, 5, 10].find(factor => factor * power >= raw) ?? 10) * power);
  const count = Math.max(1, Math.ceil(max / step));
  return { low: 0, high: count * step, ticks: Array.from({ length: count + 1 }, (_, index) => (count - index) * step) };
}

export type Zone = 'near' | 'below' | 'over';
/** Food against its daily target. Within a tenth of it counts as near: portions are estimates, so a sharper line would claim too much. */
export const targetZone = (value: number, target: number): Zone => value > target * 1.1 ? 'over' : value < target * 0.9 ? 'below' : 'near';
