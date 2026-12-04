// SPDX-License-Identifier: Apache-2.0
/**
 * Backtesting rules on one instrument's daily bars, from a price_history result referenced whole: each
 * rule's in-sample and out-of-sample results against buying and holding, and whether it passes.
 */
import { z } from "zod";
import { type Backtest, backtestOf, RULES, STRATEGIES, type Stats } from "../compute/backtest.js";
import { BARS } from "./price-history.js";
import { referenceTo } from "./references.js";
import { basisNotes, fromBars, labelOf } from "./series.js";
import { defineTool, ToolRefusalError, wholeResult } from "./tool.js";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const stat = (s: Stats) =>
  `${s.from} to ${s.to} (${s.sessions} sessions): return ${pct(s.totalReturn)}, CAGR ${pct(s.cagr)}, Sharpe ${s.sharpe?.toFixed(2) ?? "n/a"}, max drawdown ${pct(s.maxDrawdown)}, ${s.trades} trades, win rate ${s.winRate === null ? "n/a" : pct(s.winRate)}, in market ${pct(s.exposure)}`;

export function backtestTool() {
  return defineTool({
    name: "backtest",
    description:
      `Backtest 1 to ${STRATEGIES.length} long-or-flat trading rules on one instrument's daily price_history result referenced whole (${referenceTo("e7")}). ` +
      `Rules: ${STRATEGIES.map((s) => `${s} (${RULES[s].rule}${RULES[s].defaults.length ? `; default ${RULES[s].defaults.join("/")}` : ""})`).join("; ")}. ` +
      "Signals act on the next session, each position change pays cost_bps, and the history is split: a rule passes only if, on the later out-of-sample part, " +
      "it made money with a better Sharpe than buying and holding. Ask price_history for 5y of daily bars so long rules have room. Backtest before suggesting a trade, and never suggest one whose rule fails.",
    kind: "compute",
    parallelSafe: true,
    input: z.object({
      series: wholeResult("A price_history result of daily bars"),
      strategies: z
        .array(
          z.object({
            name: z.enum(STRATEGIES),
            params: z.array(z.number().int().min(1).max(400)).max(3).optional(),
          }),
        )
        .min(1)
        .max(STRATEGIES.length),
      cost_bps: z.number().min(0).max(100).default(5).describe("Cost per position change, in basis points"),
      split: z.number().min(0.5).max(0.9).default(0.7).describe("Share of sessions in sample"),
    }),
    output: z.object({
      symbol: z.string(),
      notes: z.array(z.string()),
      dates: z.array(z.string()),
      results: z.array(
        z.union([
          z.custom<Backtest>((v) => !!v && typeof v === "object" && "verdict" in v),
          z.object({ label: z.string(), error: z.string() }),
        ]),
      ),
    }),
    label: ({ series, strategies }) => `${labelOf(series)} ${strategies.map((s) => s.name).join(", ")}`,
    async run({ series, strategies, cost_bps, split }) {
      const parsed = BARS.safeParse(series);
      if (!parsed.success) {
        throw new ToolRefusalError(
          `backtest reads a price_history result of daily bars referenced whole (${referenceTo("e7")})`,
        );
      }
      const bars = parsed.data;
      if (bars.quoted_as === "rate")
        throw new ToolRefusalError(`${bars.symbol} is quoted as a rate, not a price`);
      const prepared = fromBars(bars);
      const kept = bars.closes.flatMap((close, i) => (close === null ? [] : [i]));
      const dates = kept.map((i) => bars.dates[i] as string);
      const input = {
        dates,
        highs: kept.map((i) => bars.highs[i] ?? null),
        lows: kept.map((i) => bars.lows[i] ?? null),
        closes: kept.map((i) => bars.closes[i] as number),
      };
      const to = dates.at(-1);
      if (!to) throw new ToolRefusalError(`${bars.symbol}: the result has no closes`);
      const results = strategies.map((s) => {
        const out = backtestOf(input, s.name, s.params, { costBps: cost_bps, split });
        return "error" in out ? { label: s.name, error: out.error } : out;
      });
      if (results.every((r) => "error" in r)) {
        throw new ToolRefusalError(results.map((r) => (r as { error: string }).error).join("; "));
      }
      const passed = results.filter((r): r is Backtest => "passes" in r && r.passes);
      return {
        payload: {
          symbol: bars.symbol,
          notes: [
            ...prepared.notes,
            ...basisNotes([prepared]),
            "past results do not predict future ones; out-of-sample is one window, not a guarantee",
          ],
          dates,
          results,
        },
        provenance: { source: "computed", syncs: true, as_of: to },
        summary: `${bars.symbol}: ${passed.length} of ${results.length} rules pass${passed.length ? ` (${passed.map((r) => r.strategy).join(", ")})` : ""}`,
      };
    },
    render(payload) {
      const { symbol, dates, notes, results } = payload;
      return [
        `${symbol}: ${dates.length} daily sessions, ${dates[0]} to ${dates.at(-1)}`,
        ...results.flatMap((r) =>
          "error" in r
            ? [`${r.label}: not run (${r.error})`]
            : [
                `${r.strategy}(${r.params.join("/")}): ${r.rule}; cost ${r.costBps} bps a change. ${r.verdict}`,
                `- in sample: ${stat(r.inSample)}`,
                `- out of sample: ${stat(r.outOfSample)}`,
                `- buy and hold, out of sample: ${stat(r.buyHoldOutOfSample)}`,
                `- signal at the last close: ${r.nextPosition ? "long" : "flat"}`,
              ],
        ),
        ...notes.map((note) => `- note: ${note}`),
      ];
    },
  });
}
