// SPDX-License-Identifier: Apache-2.0
/**
 * Backtesting a rule on daily closes, long or flat. A signal is read at a session's close and the
 * position it sets earns the next session's return, so no rule sees a price it trades on. Each change
 * of position pays a cost. The history is split: the rule is judged on the later part (out of sample)
 * against buying and holding over the same sessions, so a rule that only fits the past does not pass.
 */
import { type Bars, indicatorsOf, type Values } from "./indicators.js";

export const STRATEGIES = [
  "buy_hold",
  "sma_cross",
  "ema_cross",
  "rsi_reversion",
  "macd_trend",
  "bollinger_reversion",
  "momentum",
] as const;
export type StrategyName = (typeof STRATEGIES)[number];

/** What each rule does, and its parameters with their defaults. */
export const RULES: { readonly [S in StrategyName]: { rule: string; defaults: readonly number[] } } = {
  buy_hold: { rule: "always long (the baseline)", defaults: [] },
  sma_cross: { rule: "long while SMA fast > SMA slow; params fast, slow", defaults: [50, 200] },
  ema_cross: { rule: "long while EMA fast > EMA slow; params fast, slow", defaults: [12, 26] },
  rsi_reversion: {
    rule: "buy when RSI < low, sell when RSI > high; params length, low, high",
    defaults: [14, 30, 70],
  },
  macd_trend: { rule: "long while MACD line > signal; params fast, slow, signal", defaults: [12, 26, 9] },
  bollinger_reversion: {
    rule: "buy when close < lower band, sell when close > middle band; params length",
    defaults: [20],
  },
  momentum: { rule: "long while the n-session rate of change > 0; params n", defaults: [63] },
};

export type Stats = {
  sessions: number;
  from: string;
  to: string;
  /** Fractions. */
  totalReturn: number;
  cagr: number;
  volatility: number;
  sharpe: number | null;
  maxDrawdown: number;
  trades: number;
  /** Share of closed round trips that made money; null with none. */
  winRate: number | null;
  /** Share of sessions in the market. */
  exposure: number;
};

export type Backtest = {
  strategy: StrategyName;
  params: number[];
  rule: string;
  costBps: number;
  inSample: Stats;
  outOfSample: Stats;
  buyHoldOutOfSample: Stats;
  /** Out of sample: a better Sharpe than buying and holding, a positive return, and at least one trade. */
  passes: boolean;
  verdict: string;
  /** The position held into each session (1 long, 0 flat), aligned with the dates. */
  positions: number[];
  /** What the rule says to hold after the last close: what a suggestion today acts on. */
  nextPosition: number;
};

const YEAR = 252;

/** The position (0 or 1) to hold after each session's close, from the rule. */
function signals(bars: Bars, strategy: StrategyName, p: number[]): number[] | { error: string } {
  const n = bars.closes.length;
  const col = (name: Parameters<typeof indicatorsOf>[1][number]["name"], periods: number[], key: string) => {
    const { columns, results } = indicatorsOf(bars, [{ name, periods }], 0);
    const failed = results.find((r) => "error" in r);
    if (failed && "error" in failed) return { error: failed.error };
    return columns[key] as Values;
  };
  const both = (a: Values, b: Values) =>
    a.map((x, i) => (x !== null && b[i] !== null && x > (b[i] as number) ? 1 : 0));
  switch (strategy) {
    case "buy_hold":
      return Array(n).fill(1);
    case "sma_cross":
    case "ema_cross": {
      const kind = strategy === "sma_cross" ? "sma" : "ema";
      const [fast, slow] = p as [number, number];
      const f = col(kind, [fast, slow], `${kind}_${fast}`);
      const s = col(kind, [fast, slow], `${kind}_${slow}`);
      if ("error" in f) return f;
      if ("error" in s) return s;
      return both(f, s);
    }
    case "macd_trend": {
      const key = p.join("_");
      const line = col("macd", p, `macd_${key}`);
      const signal = col("macd", p, `macd_signal_${key}`);
      if ("error" in line) return line;
      if ("error" in signal) return signal;
      return both(line, signal);
    }
    case "momentum": {
      const roc = col("roc", p, `roc_${p[0]}`);
      if ("error" in roc) return roc;
      return roc.map((x) => (x !== null && x > 0 ? 1 : 0));
    }
    case "rsi_reversion": {
      const [length, low, high] = p as [number, number, number];
      if (low >= high) return { error: `rsi_reversion needs low below high; ${low} and ${high} given` };
      const rsi = col("rsi", [length], `rsi_${length}`);
      if ("error" in rsi) return rsi;
      return hysteresis(
        rsi.map((x) => x !== null && x < low),
        rsi.map((x) => x !== null && x > high),
      );
    }
    case "bollinger_reversion": {
      const [length] = p as [number];
      const lower = col("bollinger", [length], `bb_lower_${length}`);
      const middle = col("bollinger", [length], `bb_middle_${length}`);
      if ("error" in lower) return lower;
      if ("error" in middle) return middle;
      const c = bars.closes;
      return hysteresis(
        lower.map((x, i) => x !== null && (c[i] as number) < x),
        middle.map((x, i) => x !== null && (c[i] as number) > x),
      );
    }
  }
}

/** Enter on `enter`, stay until `exit`. */
function hysteresis(enter: boolean[], exit: boolean[]): number[] {
  let pos = 0;
  return enter.map((e, i) => {
    if (pos === 0 && e) pos = 1;
    else if (pos === 1 && exit[i]) pos = 0;
    return pos;
  });
}

/**
 * Stats of holding `held[i]` through session i (the return from close i-1 to close i), over sessions
 * [start, end). Entering or leaving pays `cost` (a fraction) on that session.
 */
export function statsOf(
  dates: readonly string[],
  closes: readonly number[],
  held: readonly number[],
  start: number,
  end: number,
  cost: number,
): Stats {
  let equity = 1;
  let peak = 1;
  let maxDrawdown = 0;
  let trades = 0;
  let wins = 0;
  let closed = 0;
  let tradeStart = 1;
  let inMarket = 0;
  const daily: number[] = [];
  const first = Math.max(start, 1);
  let prev = start >= 1 ? (held[start - 1] ?? 0) : 0;
  // A position carried in from the earlier segment is not a new trade.
  for (let i = first; i < end; i++) {
    const pos = held[i] as number;
    let r = pos * ((closes[i] as number) / (closes[i - 1] as number) - 1);
    if (pos !== prev) {
      r -= cost;
      if (pos === 1) {
        trades++;
        tradeStart = equity;
      }
    }
    equity *= 1 + r;
    if (pos !== prev && pos === 0) {
      closed++;
      if (equity > tradeStart) wins++;
    }
    inMarket += pos;
    daily.push(r);
    prev = pos;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.min(maxDrawdown, equity / peak - 1);
  }
  if (prev === 1 && trades > 0) {
    closed++;
    if (equity > tradeStart) wins++;
  }
  const sessions = daily.length;
  const mean = daily.reduce((a, b) => a + b, 0) / (sessions || 1);
  const sd = Math.sqrt(daily.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(sessions - 1, 1));
  return {
    sessions,
    from: dates[first] ?? "",
    to: dates[end - 1] ?? "",
    totalReturn: equity - 1,
    cagr: sessions ? equity ** (YEAR / sessions) - 1 : 0,
    volatility: sd * Math.sqrt(YEAR),
    sharpe: sd > 0 ? (mean / sd) * Math.sqrt(YEAR) : null,
    maxDrawdown,
    trades,
    winRate: closed ? wins / closed : null,
    exposure: sessions ? inMarket / sessions : 0,
  };
}

/** Backtests one rule; `split` is the share of sessions in sample (the rest is out of sample). */
export function backtestOf(
  bars: Bars,
  strategy: StrategyName,
  params: number[] | undefined,
  opts: { costBps: number; split: number },
): Backtest | { error: string } {
  const p = params?.length ? params : [...RULES[strategy].defaults];
  if (p.length !== RULES[strategy].defaults.length) {
    return { error: `${strategy} takes ${RULES[strategy].defaults.length} params; ${p.length} given` };
  }
  const n = bars.closes.length;
  const cut = Math.floor(n * opts.split);
  if (cut < 20 || n - cut < 20) {
    return { error: `${n} sessions is too short to split into in- and out-of-sample parts of 20+ each` };
  }
  const sig = signals(bars, strategy, p);
  if ("error" in sig) return sig;
  // The position held through session i is the signal at close i-1.
  const held = [0, ...sig.slice(0, -1)];
  const cost = opts.costBps / 10_000;
  const always = Array(n).fill(1);
  const inSample = statsOf(bars.dates, bars.closes, held, 0, cut, cost);
  const outOfSample = statsOf(bars.dates, bars.closes, held, cut, n, cost);
  const buyHoldOutOfSample = statsOf(bars.dates, bars.closes, always, cut, n, 0);
  const passes =
    strategy !== "buy_hold" &&
    outOfSample.exposure > 0 &&
    outOfSample.totalReturn > 0 &&
    (outOfSample.sharpe ?? -Infinity) > (buyHoldOutOfSample.sharpe ?? -Infinity);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const verdict =
    strategy === "buy_hold"
      ? "baseline"
      : passes
        ? `passes: out of sample ${pct(outOfSample.totalReturn)} at Sharpe ${outOfSample.sharpe?.toFixed(2)} vs buy-and-hold ${pct(buyHoldOutOfSample.totalReturn)} at ${buyHoldOutOfSample.sharpe?.toFixed(2)}`
        : `fails: out of sample ${pct(outOfSample.totalReturn)} at Sharpe ${outOfSample.sharpe?.toFixed(2) ?? "n/a"} does not beat buy-and-hold ${pct(buyHoldOutOfSample.totalReturn)} at ${buyHoldOutOfSample.sharpe?.toFixed(2) ?? "n/a"}`;
  return {
    strategy,
    params: p,
    rule: RULES[strategy].rule,
    costBps: opts.costBps,
    inSample,
    outOfSample,
    buyHoldOutOfSample,
    passes,
    verdict,
    positions: held,
    nextPosition: sig.at(-1) ?? 0,
  };
}
