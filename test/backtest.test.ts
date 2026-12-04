import { expect, test } from "bun:test";
import { backtestOf, statsOf } from "../src/compute/backtest.ts";

const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
const barsOf = (closes: number[]) => ({
  dates: closes.map((_, i) => day(i)),
  highs: closes.map(() => null),
  lows: closes.map(() => null),
  closes,
});

test("buy and hold on a steady rise matches the price change, no drawdown", () => {
  const closes = Array.from({ length: 100 }, (_, i) => 100 * 1.01 ** i);
  const s = statsOf(barsOf(closes).dates, closes, Array(100).fill(1), 0, 100, 0);
  expect(s.totalReturn).toBeCloseTo(1.01 ** 99 - 1, 9);
  expect(s.maxDrawdown).toBe(0);
});

test("a signal acts on the next session, never the one it was read on", () => {
  // Price jumps on session 50 only; a rule that turns long at that close must not earn the jump.
  const closes = Array.from({ length: 100 }, (_, i) => (i >= 50 ? 200 : 100));
  const r = backtestOf(barsOf(closes), "momentum", [1], { costBps: 0, split: 0.3 });
  if ("error" in r) throw new Error(r.error);
  expect(r.positions[50]).toBe(0);
  expect(r.outOfSample.totalReturn).toBe(0);
});

test("costs are charged on each change of position", () => {
  const closes = Array(40).fill(100);
  const s = statsOf(
    barsOf(closes).dates,
    closes,
    [0, ...Array(19).fill(1), ...Array(20).fill(0)],
    0,
    40,
    0.01,
  );
  expect(s.trades).toBe(1);
  expect(s.totalReturn).toBeCloseTo(0.99 * 0.99 - 1, 9);
});

test("a trend rule passes on a trend that turns, buy and hold is only the baseline", () => {
  const closes = Array.from({ length: 400 }, (_, i) => 100 + 30 * Math.sin(i / 25) + i * 0.05);
  const r = backtestOf(barsOf(closes), "sma_cross", [5, 20], { costBps: 5, split: 0.7 });
  if ("error" in r) throw new Error(r.error);
  expect(r.passes).toBe(true);
  const b = backtestOf(barsOf(closes), "buy_hold", undefined, { costBps: 5, split: 0.7 });
  if ("error" in b) throw new Error(b.error);
  expect(b.passes).toBe(false);
});

test("too little history is refused", () => {
  const r = backtestOf(barsOf(Array(30).fill(1)), "rsi_reversion", undefined, { costBps: 5, split: 0.7 });
  expect("error" in r).toBe(true);
});
