---
name: desk-meeting
description: A trading desk's performance review of its own past calls: the scorecard by rating and strategy, the winners and losers and why, what the lessons say, and the changes to make next. Use it when the user asks for a performance review, a desk meeting, how past suggestions did, or a weekly or monthly review.
metadata:
  group: Risk
---

A desk meeting looks back before it looks forward. It is run like a Wall Street morning or weekly meeting: the head of desk opens with the numbers, each seat speaks to its part, risk pushes back, and it ends with decisions that change what the desk does next.

The numbers come first, from track_record over the period asked (the last month by default; `since` sets it). It gives every recorded call, how it has done against SPY since it was made, its one-week observation and lesson, and a scorecard by rating and by strategy. Every figure is cited; a call the prices could not be read for is named, not dropped.

The meeting then works through it:

1. **Head of desk: the scorecard.** Calls made, hit rate, average edge against the benchmark, against what doing nothing would have earned. A small sample is said to be one: under ten scored calls, no conclusion about skill is drawn.
2. **Winners and losers.** The two or three best and worst calls: what the thesis said, what happened, and whether the result came from the reason given or from luck (the market moving everything). Price action since the call (price_history) and the news in between (news) show which.
3. **Strategy review.** Which backtested rules have earned their place live and which have not. A rule whose live edge is far below its out-of-sample backtest is flagged as possibly overfitted, and it can be backtested again on the latest bars (backtest) to see whether its edge has faded.
4. **Risk's challenge.** Risk Analysis is briefed with the open calls by id: concentration, correlation between them (correlation), drawdown so far, and which open call it would cut first.
5. **Lessons.** The lessons recorded on past calls, grouped: the same mistake twice is a pattern, and a pattern becomes a rule.

It ends with decisions: calls to keep, cut or revisit (with the reason), rules to retire or keep, and at most three changes to the process for the next period, each one concrete enough to check at the next meeting. The answer is laid out as meeting minutes, ready for /export pdf.
