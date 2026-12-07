# Warehouse wars: the watcher

> English version. Polish 1:1 counterpart: [../../pl/bots/warehouse-wars.md](../../pl/bots/warehouse-wars.md)

One object, `WarehouseWatcher`, plays the warehouse wars for the whole fleet. It makes sure a human who opens a lobby is not alone, raises against the human only up to a cap that protects the human, and reports the wars that a human won. This chapter covers the polling loop with the diagram, the state kept per war, the rules for filling a lobby and for raising, the decoding of the hidden value from the estimate band and the war outcome. The war itself, with its lobby, entry fee and raise window, is described in [warehouses.md](../backend/warehouses.md).

## Overview

| File | Role |
|---|---|
| [`warehouses/watcher.py`](../../../Bots/src/auction_bots/warehouses/watcher.py) | `WarehouseWatcher`, `WarState` and the constants `MIN_PLAYERS` and `ESTIMATE_VARIANTS` |
| [`fleet/policies/warehouse.py`](../../../Bots/src/auction_bots/fleet/policies/warehouse.py) | the pure functions `decide_join`, `decide_raise`, `human_cap` and `decode_true_value` |

## The war tracking

The diagram follows one pass of the watcher through the list of wars, the filling of lobbies, the visit of each war and the settlement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-warehouse-wars-01-war-tracking.dark.svg">
  <img alt="Warehouse war tracking sequence diagram" src="../../diagrams/bots-warehouse-wars-01-war-tracking.svg">
</picture>

1. `run` wakes every `detail_poll_s` (1 second) and polls the list again when `list_poll_s` (3 seconds) have passed since the last list call.
2. The list call uses the token of the coordinator, the session with the lowest index, and asks for up to 100 wars. A war with more players than the fleet members the watcher knows has a human in it, which sets `humans_seen`.
3. For each war with the status `Open` the watcher walks the bots that are not in the war and not rejected. The pure function `decide_join` gets the summary, the wallet and the knobs, and a bot that joins calls `join_warehouse` with its own token. A war without humans stops filling at 3 players, and a 409 on a join puts the bot on the war's rejected list.
4. For each war that has fleet members and is not settled, the watcher fetches the details with the token of the first member. A price change that the fleet did not cause counts as a human raise and sets `human_leads`.
5. When the status is `Bidding`, `human_cap` and `decide_raise` choose a step for a random member that was not the last raiser, and the chosen member calls `raise_warehouse`. Raises do not pass the saga bucket, and `human_leads` is cleared after one.
6. When the status is `Settled` and a human was leading, the watcher asks each member whether it leads. When none does, it records a `human_won_war` outcome with the sum of the manifest prices as the official price. The war is then marked settled and is not visited again, and a `Cancelled` war is marked settled the same way without recording an outcome.

The diagram leaves out three details that matter for the rules below. The `third_bot` flag is drawn once per war and the number of other bot-only wars is passed to `decide_join` as `bot_only_wars`. The target `bot_war_target` is drawn once per war at the first visit in the `Bidding` status. The host lists only wars that are `Open` or `Bidding`, so a war reaches `Settled` in this loop only through its details.

## State per war

`WarState` is created the first time a war appears in the list, and the watcher keeps it in a dictionary that nothing prunes.

| Field | Meaning |
|---|---|
| `members` | fleet user ids that joined |
| `rejected` | fleet user ids whose join answered 409 |
| `humans_seen` | a human is or was in the lobby, never reset |
| `human_raises` | price changes counted as human raises |
| `human_leads` | the last price change was a human raise |
| `last_price` | the price the watcher expects, so it can tell its own raises from others |
| `last_own_raiser` | the member who raised last |
| `bot_war_target` | the price at which the fleet stops raising in a war without humans, drawn at the first visit in the `Bidding` status |
| `third_bot` | whether the fleet adds a third bot to a human lobby |
| `settled` | the war is finished and not visited again |

A new war starts with a price of 0 on the host ([`WarehouseWar.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs)), which equals the initial `last_price`, so the first visit is not counted as a human raise. After a raise of its own the watcher sets `last_price` to the old price plus the step. Two human raises inside one second look like one, because the watcher polls the details once a second.

## Filling a lobby

The watcher goes through the agents in the order of their user ids as strings, skips members and rejected bots, and stops when no human was seen and the lobby already has `MIN_PLAYERS`, which is 3. It draws `third_bot` once per war with the chance `THIRD_BOT_P`, 0.5. For each candidate it passes the persona, the wallet hint (the cached wallet or the bankroll), the knobs, the number of fleet members, the number of other bot-only wars and `third_bot` to `decide_join`. The rules run in this order.

| Rule | Answer |
|---|---|
| the wallet is below the entry fee, or the war is full | no |
| a human is in the lobby and fewer than 2 fleet members joined | yes |
| a human is in the lobby, 2 fleet members joined | yes only when `third_bot` is true |
| a human is in the lobby, 3 or more fleet members joined | no |
| no human in the lobby | yes only when no other bot-only war is live |

A bot-only war is one that has fleet members, no human seen and is not settled. The result is that a human opening a lobby gets two bots at once and a third with even odds, and that the fleet keeps at most one war of its own going. A join that answers 409 is remembered for the war, and any other error leaves the bot eligible on the next poll. The persona and the knobs are passed to `decide_join` and not used by it.

## Raising

A raise is considered for each visited war in the `Bidding` status. The raiser is a random fleet member other than the last raiser, because the host rejects a raise by the current leader. The target of a war without humans is drawn once as a share between `bot_war_target_min` (0.4) and `bot_war_target_max` (0.9) of the middle of the estimate band. `decide_raise` then applies these rules in order.

| Rule | Answer |
|---|---|
| a human leads and a random draw falls below `p_yield` | no raise, the same yield rule as in auctions, counted over the human's raises |
| a human is in the war and does not lead, because the fleet raised last or nobody raised yet | no raise |
| no human is in the war and the price has reached the target | no raise |
| otherwise | one of the increments that keep the price within the limit, chosen at random, or no raise when none fits |

The limit is the cap when a human leads and the entry fee otherwise. The host enforces the entry fee as a limit on every raise ([`WarehouseWar.Raise`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs)), so against a human the effective ceiling is the smaller of the cap and the entry fee. In a war with a human the fleet raises only when the human leads, so the price rises only when a human pushes it.

## The decoded value

The cap is `buy_cap` times the hidden value of the warehouse, and the hidden value is decoded from the public estimate band. The host rolls one of three variants per war and rounds both bounds to tens ([`EstimateGenerator.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs)). `decode_true_value` tries each variant. It divides the lower bound by the variant's minimum multiplier, multiplies the result by the maximum multiplier and compares it with the published upper bound within a tolerance of `5 + 5 * max / min`. The value is decoded only when exactly one variant matches.

| Variant | Minimum multiplier | Maximum multiplier |
|---|---|---|
| 1 | 0.3 | 0.7 |
| 2 | 0.8 | 1.2 |
| 3 | 1.3 | 2.5 |

When no variant or more than one matches, `human_cap` falls back to `buy_cap * estimate_min / 1.3`. The multipliers are hard-coded in `ESTIMATE_VARIANTS` and equal those in the host's [`appsettings.json`](../../../Backend/src/AuctionServer.Api/appsettings.json). The host also gives the variants the weights 30, 40 and 30, but the fleet's copy carries a weight of 1 and `decode_true_value` never reads it. The fleet therefore uses a hint that the band reveals the variant, and it uses it only to protect the human.

## The outcome

When a settled war had a human leading, `_record_outcome` calls `get_warehouse` with the token of each member in turn. A member that is the leader means the fleet won and nothing is recorded. An `ApiError` on one member skips that member. Otherwise it takes the official price as the sum of the manifest prices, which the host reveals after settlement, and skips the war when the sum is not positive. It records `Outcome(warehouse_id, "human_won_war", official, current_price, now)`. The margin of such an outcome is how far the final price stayed below the official value, and the director reads it with the others ([director.md](director.md)).

## Related documents

- [README.md](README.md) - the overview of the fleet.
- [trading.md](trading.md) - `p_yield` and the persona traits the watcher reuses.
- [director.md](director.md) - the knobs `buy_cap` and `yield_base` that the watcher reads.
- [market-feed.md](market-feed.md) - the `OutcomeLedger` the watcher writes to.
- [../backend/warehouses.md](../backend/warehouses.md) - the war lifecycle on the host.
