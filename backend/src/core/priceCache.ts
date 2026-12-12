// core/priceCache.ts — OWNER: Lead. The fast in-memory price cache. One process-local Map today;
// the same interface can sit on Redis when the platform is scaled out to several nodes.
// The trading engine (Agent 3) is the only writer; everyone else reads.

/** RAW feed quote (before any account-type mark-up). */
export interface Quote { symbol: string; bid: number; ask: number; ts: number; seq: number; }

const quotes = new Map<string, Quote>();
const listeners: Array<(q: Quote) => void> = [];

export const priceCache = {
  set(q: Quote): void { quotes.set(q.symbol, q); for (const l of listeners) l(q); },
  get(symbol: string): Quote | undefined { return quotes.get(symbol); },
  all(): Quote[] { return [...quotes.values()]; },
  /** Synchronous tick listener. Keep handlers fast: they run on the pricing hot path. */
  onTick(fn: (q: Quote) => void): void { listeners.push(fn); },
  reset(): void { quotes.clear(); listeners.length = 0; },
};

/**
 * Convert an amount from one currency to another using live mid prices (and fixed pegs from config, passed in).
 * Returns the multiplier: amountTo = amountFrom * rate. Tries direct, inverse, then via USD.
 */
export function fxRate(from: string, to: string, fixed: Record<string, number> = {}): number {
  if (from === to) return 1;
  const direct = (a: string, b: string): number | null => {
    const f = fixed[a + b]; if (f) return f;
    const fi = fixed[b + a]; if (fi) return 1 / fi;
    const q = quotes.get(a + b); if (q) return (q.bid + q.ask) / 2;
    const qi = quotes.get(b + a); if (qi) return 2 / (qi.bid + qi.ask);
    return null;
  };
  const d = direct(from, to); if (d) return d;
  const a = direct(from, 'USD'); const b = direct('USD', to);
  if (a && b) return a * b;
  throw new Error(`No conversion rate ${from}->${to}`);
}
