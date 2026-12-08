/** "Show weights in" preference for Coach displays. Saved loads stay in kg on the server; this only changes what is shown on this device. */
export type WeightDisplay = 'logged' | 'kg' | 'lbs';

const KEY = 'pq-weight-display';

export const readWeightDisplay = (): WeightDisplay => {
  try { const value = localStorage.getItem(KEY); return value === 'kg' || value === 'lbs' ? value : 'logged'; } catch { return 'logged'; }
};

export const saveWeightDisplay = (value: WeightDisplay) => { try { localStorage.setItem(KEY, value); } catch { /* the choice still applies until reload */ } };

/** Rewrites every "88 lbs" / "32.5 kg" in a text into the chosen unit: kg rounds to 0.5, lbs to whole pounds. */
export function convertWeightsInText(text: string, to: WeightDisplay): string {
  if (to === 'logged' || !text) return text;
  return text.replace(/(\d+(?:\.\d+)?)\s*(kg|lbs?)\b/gi, (_match, amount: string, unit: string) => {
    const from = unit.toLowerCase().startsWith('lb') ? 'lbs' : 'kg';
    if (from === to) return `${amount} ${to}`;
    const value = from === 'kg' ? Number(amount) * 2.20462 : Number(amount) * 0.453592;
    return `${to === 'kg' ? Math.round(value * 2) / 2 : Math.round(value)} ${to}`;
  });
}
