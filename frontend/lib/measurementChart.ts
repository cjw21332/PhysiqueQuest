/** Calculate a readable axis that includes each recorded measurement. */
export function measurementAxis(values: number[]) {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return null;
  const min = Math.min(...finite), max = Math.max(...finite);
  const raw = Math.max((max - min) / 4, 0.5);
  const power = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 2.5, 5, 10].find(value => value * power >= raw) ?? 10;
  const step = factor * power;
  let low = Math.floor(min / step) * step;
  let high = Math.ceil(max / step) * step;
  if (high === low) { low = Math.max(0, low - step); high += step; }
  const ticks: number[] = [];
  for (let value = high, i = 0; value >= low - step / 1000 && i < 20; value = high - ++i * step) ticks.push(Number(value.toFixed(6)));
  return { low, high, ticks };
}
