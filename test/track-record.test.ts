import { expect, test } from "bun:test";
import { type Row, scorecardOf, sinceOf } from "../src/engine/track-record.ts";

const c = (date: string, close: number | null) => ({ date, close, final: true });

test("since starts at the first session after the decision, on dates both series share", () => {
  const stock = [c("2026-01-02", 100), c("2026-01-05", 110), c("2026-01-06", null), c("2026-01-07", 121)];
  const bench = [c("2026-01-02", 50), c("2026-01-05", 50), c("2026-01-07", 55)];
  const s = sinceOf(stock, bench, "2026-01-02");
  expect(s?.from).toBe("2026-01-05");
  expect(s?.raw).toBeCloseTo(0.1, 9);
  expect(s?.alpha).toBeCloseTo(0, 9);
  expect(sinceOf(stock.slice(0, 2), bench, "2026-01-02")).toBeNull();
});

test("a Sell that lagged the benchmark is a hit; Holds and unread rows are not scored", () => {
  const since = (alpha: number) => ({ from: "a", to: "b", raw: alpha, benchmark: 0, alpha });
  const rows: Row[] = [
    { instrument: "A", rating: "Buy", effective: "x", strategy: "sma_cross(50/200)", since: since(0.05) },
    { instrument: "B", rating: "Sell", effective: "x", strategy: "sma_cross(5/20)", since: since(-0.02) },
    { instrument: "C", rating: "Overweight", effective: "x", since: since(-0.03) },
    { instrument: "D", rating: "Hold", effective: "x", since: since(0.1) },
    { instrument: "E", rating: "Buy", effective: "x", since: null },
  ];
  const card = scorecardOf(rows);
  expect(card.overall.scored).toBe(3);
  expect(card.overall.hits).toBe(2);
  expect(card.overall.avgEdge).toBeCloseTo((0.05 + 0.02 - 0.03) / 3, 9);
  expect(card.byStrategy.sma_cross?.hits).toBe(2);
  expect(card.byStrategy["no strategy"]?.calls).toBe(3);
});
