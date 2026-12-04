// SPDX-License-Identifier: Apache-2.0
/**
 * The desk's track record: every recorded decision, how it has done against the benchmark since it was
 * made, and the scorecard over them by rating and by strategy. A Buy or Overweight is right when it beat
 * the benchmark, a Sell or Underweight when it lagged it; a Hold is scored on neither side.
 */
import type { Close } from "./settlement.js";

export type Row = {
  instrument: string;
  rating: string;
  effective: string;
  strategy?: string | undefined;
  /** Since the first close after the decision to the latest close, as fractions; null if not read. */
  since: { from: string; to: string; raw: number; benchmark: number; alpha: number } | null;
};

const DIRECTION: Record<string, number> = { Buy: 1, Overweight: 1, Hold: 0, Underweight: -1, Sell: -1 };

/** The instrument's and benchmark's move from the first session after `effective` to the latest both share. */
export function sinceOf(stock: readonly Close[], bench: readonly Close[], effective: string): Row["since"] {
  const benchBy = new Map(bench.filter((c) => c.close !== null).map((c) => [c.date, c.close as number]));
  const shared = stock.filter((c) => c.date > effective && c.close !== null && benchBy.has(c.date));
  const first = shared[0];
  const last = shared.at(-1);
  if (!first || !last || first === last) return null;
  const raw = (last.close as number) / (first.close as number) - 1;
  const benchmark = (benchBy.get(last.date) as number) / (benchBy.get(first.date) as number) - 1;
  return { from: first.date, to: last.date, raw, benchmark, alpha: raw - benchmark };
}

type Score = { calls: number; scored: number; hits: number; hitRate: number | null; avgEdge: number | null };

/** Hit rate and average edge (alpha in the call's direction) over directional calls with a read. */
function scoreOf(rows: readonly Row[]): Score {
  const scored = rows.filter((r) => r.since && DIRECTION[r.rating]);
  const edges = scored.map((r) => (DIRECTION[r.rating] as number) * (r.since?.alpha as number));
  const hits = edges.filter((e) => e > 0).length;
  return {
    calls: rows.length,
    scored: scored.length,
    hits,
    hitRate: scored.length ? hits / scored.length : null,
    avgEdge: scored.length ? edges.reduce((a, b) => a + b, 0) / scored.length : null,
  };
}

export type Scorecard = {
  overall: Score;
  byRating: Record<string, Score>;
  byStrategy: Record<string, Score>;
};

export function scorecardOf(rows: readonly Row[]): Scorecard {
  const group = (key: (r: Row) => string) => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
    return Object.fromEntries([...groups].map(([k, v]) => [k, scoreOf(v)]));
  };
  return {
    overall: scoreOf(rows),
    byRating: group((r) => r.rating),
    byStrategy: group((r) => r.strategy?.split("(")[0]?.trim() || "no strategy"),
  };
}

const pct = (x: number | null) => (x === null ? "n/a" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(2)}%`);
const scoreLine = (name: string, s: Score) =>
  `- ${name}: ${s.calls} calls, ${s.scored} scored, hit rate ${s.hitRate === null ? "n/a" : `${Math.round(s.hitRate * 100)}%`}, average edge vs benchmark ${pct(s.avgEdge)}`;

export function scorecardText(card: Scorecard, benchmark: string): string[] {
  return [
    `Scorecard (edge = alpha vs ${benchmark} in the call's direction; Holds are not scored):`,
    scoreLine("overall", card.overall),
    "By rating:",
    ...Object.entries(card.byRating).map(([k, s]) => scoreLine(k, s)),
    "By strategy:",
    ...Object.entries(card.byStrategy).map(([k, s]) => scoreLine(k, s)),
  ];
}

export function rowText(r: Row): string {
  const since = r.since
    ? `since ${r.since.from} to ${r.since.to}: ${pct(r.since.raw)} vs benchmark ${pct(r.since.benchmark)} (alpha ${pct(r.since.alpha)})`
    : "no price read since it";
  return `${r.effective} ${r.instrument} ${r.rating}${r.strategy ? ` [${r.strategy}]` : ""}: ${since}`;
}
