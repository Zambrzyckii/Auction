# The director: knobs and control laws

> English version. Polish 1:1 counterpart: [../../pl/bots/director.md](../../pl/bots/director.md)

The director is the only part of the fleet that changes its behaviour at run time. Once a minute it looks at how humans fared against the bots, how many auctions are live and how slowly bids are confirmed, and it moves a few numbers that the policies read. This chapter covers the generosity and the knobs derived from it, the three control laws, the loop as a whole, the two saga medians that look alike and the test that shows the generosity converging.

## Overview

| File | Role |
|---|---|
| [`director/controller.py`](../../../Bots/src/auction_bots/director/controller.py) | `Director`, `control_step`, `liveness_step` and `saga_rate_step` |
| [`director/knobs.py`](../../../Bots/src/auction_bots/director/knobs.py) | `Knobs` and `Knobs.from_generosity` |

## The control loop

The diagram shows what `Director.step()` reads, the three steps it runs, the knobs it publishes and the bucket it steers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-director-01-control-loop.dark.svg">
  <img alt="Director control loop diagram" src="../../diagrams/bots-director-01-control-loop.svg">
</picture>

1. Three inputs feed the step. The ledger gives the last 50 human outcomes with their margins, the market state gives the live auctions, and a fleet-wide deque gives the saga latencies collected since the last step.
2. `control_step` needs at least 5 outcomes. It takes the error as the target margin 0.15 minus the median margin, leaves the generosity alone when the error is within the dead zone of 0.03, and otherwise adds half of the error and keeps the result between 0 and 1.
3. `liveness_step` multiplies the listing rate by 1.25 when fewer than 20 auctions are live and by 0.75 when more than 30 are, and keeps the rate between 1.0 and 10.0.
4. `saga_rate_step` halves the rate of the saga bucket when the median latency is over 12 seconds, but never below 0.05 requests per second, restores 0.5 when it is under 9 seconds and changes nothing in between or without new latencies.
5. `Knobs.from_generosity` turns the generosity into `buy_cap`, `sell_bonus` and `yield_base` and passes the listing rate through. The agents get all four values, and the watcher gets `buy_cap` and `yield_base`. The new rate goes to the saga bucket through `set_rate`.
6. The dashed edges close the loop through the backend and the event feed. The bids and listings of the agents change the prices, which become new outcomes, each confirmed bid yields a saga latency, and the watcher adds `human_won_war` outcomes to the ledger.

`Director.run` calls `step` every `interval_s` (60 seconds) and logs a crash of a step without stopping the loop. After each step it logs the line `knobs` with the generosity, the listing rate, the saga rate, the number of live auctions and the number of outcomes read.

## The knobs

`Knobs` is a frozen dataclass, and `from_generosity` clamps the generosity to 0 and 1 first.

| Knob | Formula | At 0.3 (start) | At 0 | At 1 |
|---|---|---|---|---|
| `buy_cap` | `0.95 - 0.45 * g` | 0.815 | 0.95 | 0.5 |
| `sell_bonus` | `1.0 + 0.6 * g` | 1.18 | 1.0 | 1.6 |
| `yield_base` | `0.3 + 0.5 * g` | 0.45 | 0.3 | 0.8 |
| `listing_rate` | passed through | the current rate | the current rate | the current rate |

A higher generosity is better for humans in all three formulas. A lower `buy_cap` makes bots stop bidding against a human earlier, a higher `sell_bonus` makes them value a human's item higher, and a higher `yield_base` makes them give way to a human more often. Where each knob enters a decision is described in [trading.md](trading.md) and [warehouse-wars.md](warehouse-wars.md). The `Director` builds a fresh `Knobs` on every read of `director.knobs`, and the agents and the watcher read that property at the moment of each decision.

## The three control laws

`control_step` is a pure function of the generosity, the outcomes and the `[director]` settings. A median margin below 0.15 means humans did worse than the target, so the error is positive and the generosity rises. The settings are `window` 50, `min_outcomes` 5, `target_margin` 0.15, `gain` 0.5, `dead_zone` 0.03 and `generosity_start` 0.3. A quiet market with fewer than 5 outcomes leaves the starting knobs unchanged.

`liveness_step` aims to keep the number of live auctions between `active_listings_min` (20) and `active_listings_max` (30). The count is `len(state.active())`, which is every view in the market state, so it includes the auctions of human players and any views not yet pruned. The listing rate is a number of listings per minute for the whole fleet, starting at `listing_rate_start` 6.0 and bounded by `listing_rate_min` and `listing_rate_max`. The factors 1.25 and 0.75 are constants in the function.

`saga_rate_step` protects the host's delivery pipeline. The saga bucket starts at `saga_rate_per_s` (0.5) with a burst of 5. A median latency above `saga_slow_p50_s` (12 seconds) halves the current rate down to `saga_rate_min_per_s` (0.05), and one below `saga_fast_p50_s` (9 seconds) puts back the configured rate. The step clears the latencies it has read, so an old slow spell counts once, and a minute without a confirmed bid leaves the rate alone. Near the floor a step may see only one or two latencies, so a single slow bid can halve the rate and a single fast one restores it. Both rules follow from 2026-12-19, when a stalled fleet halved the rate every minute on a frozen median until it reached 0.

## Two saga medians

The fleet reports a saga median in two places, and they are not the same number.

| Where | Window | Used for |
|---|---|---|
| `Director._latencies` | the latencies of the whole fleet since the last step, at most 200 | `saga_rate_step` |
| `saga_p50_s` in the `fleet summary` line | the last 20 latencies of each agent, pooled | the log line only |

Each agent reports the latency of a confirmed bid to the director through `on_saga_latency`, and also keeps its own list. The latency is the time from just before the bid request, after the saga bucket, to the moment the state saw the confirming `BidPlaced` event. A reader who compares the summary with the director's decisions should keep the two windows in mind.

## The convergence test

[`test_director_converges_within_twenty_steps`](../../../Bots/tests/sim/test_guarantees.py) runs `control_step` for 25 steps from a generosity of 0 and of 1. It models the margin of the outcomes as 0.02 plus 0.30 times the generosity plus noise, and it checks that the generosity stays between 0 and 1, that from step 20 on the median margin is within 0.04 of the target and that the sign of the change flips at most twice. The test is a numeric loop over `control_step` and does not use the simulator.

## Related documents

- [README.md](README.md) - the overview of the fleet and its known gaps.
- [market-feed.md](market-feed.md) - the ledger and the state the director reads.
- [trading.md](trading.md) - how the policies use `buy_cap`, `sell_bonus`, `yield_base` and `listing_rate`.
- [warehouse-wars.md](warehouse-wars.md) - the watcher, which reads `buy_cap` and `yield_base`.
- [operations.md](operations.md) - the `[director]`, `[listing]` and `[budget]` settings.
