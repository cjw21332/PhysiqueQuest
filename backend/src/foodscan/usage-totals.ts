import type { TokenUsage } from './foodscan-usage.service.js';

/** Adds up token usage over every provider call in one scan; one call without usage makes the total incomplete. */
export function usageTotals() {
  const add = (a: number | null, b: number | null) => a === null || b === null ? null : a + b;
  const totals = {
    observed: null as TokenUsage | null,
    complete: true,
    add(usage: TokenUsage | null) {
      if (!usage) { totals.complete = false; return; }
      const prior = totals.observed;
      totals.observed = prior ? { input: add(prior.input, usage.input), output: add(prior.output, usage.output), total: add(prior.total, usage.total) } : usage;
    },
  };
  return totals;
}
