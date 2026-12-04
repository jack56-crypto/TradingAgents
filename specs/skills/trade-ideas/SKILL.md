---
name: trade-ideas
description: Trade suggestions that are backtested before they are given: reads the news and price history of a few candidates, backtests rules on each, and suggests only trades whose rule held up out of sample, each recorded for later review. Use it when the user asks for trade ideas, the best trades to make, or what to buy or sell now.
metadata:
  group: Risk
---

A trade idea is a suggestion, never an order: TradingAgents does not place trades, and the answer says so once. Ideas are for paper trading unless the user says otherwise.

Candidates come from the user's list, or else from what is moving: market news and the session's movers (news, markets), and the user's holdings in notes. Three to six candidates are enough. For each, recall_memory first: what was thought before and what was learned.

Each candidate gets five years of daily bars (price_history, period 5y) and a backtest of every rule (backtest), costs included. A rule passes only when, on the out-of-sample part of the history, it made money with a better Sharpe than buying and holding. A rule that fails is not suggested however good its in-sample result looks: that is how a strategy fitted to the past shows itself. Trying many parameter sets until one passes is the same mistake, so the defaults are used unless there is a stated reason.

A passing rule still needs a reason now. Its signal at the last close says whether it is long or flat today; the news since the last earnings, the macro backdrop where it bears (brief Macro Strategy for a broad question), and what could break the trade (brief Risk Analysis, or follow thesis-review for the strongest idea) decide whether the idea stands.

The answer ranks the ideas, at most three, each with: the instrument and direction, the rule and its out-of-sample result next to buying and holding, today's signal, the news that supports or threatens it, the main risk, a stop (a level, from ATR or the rule's exit) and a size as a share of a paper portfolio no larger than 5%. Where nothing passes, the best answer is no trade, and it says which rules failed. Each idea given is kept with record_decision, its `strategy` naming the rule and its out-of-sample Sharpe against buying and holding, so the desk-meeting review can score it.
