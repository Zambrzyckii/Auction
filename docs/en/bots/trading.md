# Trading: personas, valuation and the agent

> English version. Polish 1:1 counterpart: [../../pl/bots/trading.md](../../pl/bots/trading.md)

Each bot is a persona plus a `BotAgent`. The persona fixes how the bot values items and how it behaves, the agent turns market changes into requests, and a few pure policy functions make every decision. This chapter covers the six archetypes and the traits sampled per bot, the valuation, the reaction and the tick of the agent with its gates, the bid decision rule by rule, and the listing, minting and shop policies. The knobs that the policies read are explained in [director.md](director.md).

## Overview

| File | Role |
|---|---|
| [`fleet/persona.py`](../../../Bots/src/auction_bots/fleet/persona.py) | `Persona` and `sample_persona` |
| [`fleet/archetypes.py`](../../../Bots/src/auction_bots/fleet/archetypes.py) | `ArchetypeName` and the pools of first names, surnames, item names and taste words |
| [`fleet/agent.py`](../../../Bots/src/auction_bots/fleet/agent.py) | `BotAgent`, `AuctionGate` and `OpenBid` |
| [`fleet/policies/bidding.py`](../../../Bots/src/auction_bots/fleet/policies/bidding.py) | `decide_bid`, `p_yield`, `BidAction` |
| [`fleet/policies/valuation.py`](../../../Bots/src/auction_bots/fleet/policies/valuation.py) | `value_of` |
| [`fleet/policies/listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py) | `decide_listing` and its constants |
| [`fleet/policies/stock.py`](../../../Bots/src/auction_bots/fleet/policies/stock.py) | `pick_name` and the locked item names |

## Personas

`sample_persona` draws one persona per index from a random generator seeded with `seed + index`, so the same configuration gives the same fleet after every restart. It picks the archetype with `rng.choices` weighted by the shares in `bots.toml`, and the archetype sets the valuation multiplier, the bankroll, the bid step and a few switches.

| Archetype | Share | Multiplier | Bankroll | Bid step | Trait |
|---|---|---|---|---|---|
| Flipper | 0.30 | 0.55 to 0.95 | 2,000 to 20,000 | 3 to 8% | values low, no special rule |
| Hawker | 0.25 | 0.5 to 0.8 | 1,000 to 5,000 | 2 to 5% | mints 2 to 6 items per batch |
| Collector | 0.20 | 0.9 to 1.4 | 5,000 to 50,000 | 5 to 15% | pays more for favourite rarities and taste words |
| Sniper | 0.15 | 0.7 to 1.1 | 2,000 to 30,000 | none | `single_bid`, bids once at its value |
| Whale | 0.05 | 1.2 to 2.0 | 50,000 to 300,000 | 10 to 40% | activity fixed at 0.1 |
| Tourist | 0.05 | 0.4 to 0.8 | 300 to 2,000 | 1 to 5% | activity fixed at 0.3 |

The traits shared by all archetypes come from the `[persona]` table, each drawn uniformly per bot.

| Trait | Range | Used for |
|---|---|---|
| `reaction_delay_s` | 2 to 25 seconds | how long a reaction sleeps before the bot looks at an auction |
| `tick_s` | 20 to 90 seconds | the pause between ticks |
| `activity` | 0.3 to 1.0, or fixed by the archetype | the chance that a tick does its work |
| `yield_bias` | -0.1 to 0.2 | added to the chance of yielding to a human |
| `max_open_bids` | 1 to 4 | bids the bot may have unconfirmed or leading at once |
| `max_listings` | 1 to 6 | live auctions the bot may own |

A Collector also gets one or two favourite rarities and zero to two taste words from a pool of ten (`Tape`, `Chrome`, `Neon`, `Gold`, `Denim`, `Arcade`, `Cassette`, `Vintage`, `Glow`, `Disco`). The name comes from pools of 60 first names and 40 surnames. The fleet also has a pool of 160 item names for minting.

## Valuation

`value_of` returns the bot's private value of an item. It takes the middle of the archetype's multiplier range, draws a log-normal multiplier around it with a sigma of 0.15 and multiplies the official price by it. For every rarity except Legendary, a favourite rarity adds 15% and a taste word contained in the item name adds 10%. The agent calls it once per auction and caches the result, so a bot values one auction the same way every time it looks at it. The `knobs` parameter of `value_of` is not used.

## The agent

`BotAgent.run` starts two loops. `dispatch` reads the bot's queue of market changes, forgets the auction on a `finished` or `cancelled` change and otherwise starts a reaction unless one is already sleeping for that auction. The second loop waits `first_tick_delay_s` once and then calls `tick` every `tick_s`.

A reaction sleeps for the persona's reaction delay and then runs `_consider`, which works through these steps.

1. It reads the auction from `MarketState` and stops when it is gone.
2. When the bot has an unconfirmed bid on the auction and now leads, it marks the bid confirmed, measures the saga latency as the time of the state's `last_confirmed_at` minus the time the bid was sent, reports it to the director and releases the gate with a quiet gap. When the bot does not lead yet, it stops and waits.
3. When the bot had a confirmed bid and no longer leads, it drops the bid and refreshes its wallet.
4. It stops when the official price is unknown, or when a new auction would exceed `max_open_bids`, counting bids in flight.
5. It takes the cached valuation or computes it, and calls `decide_bid` with the wallet.
6. For a `BID`, it claims the auction at the `AuctionGate` and takes a token from the saga bucket. It then reads the state again and decides a second time, because the market moved while it waited, and sends the bid only if the answer is still `BID`.
7. A rejected bid releases the gate and logs a warning, a sent bid increments `bids_placed` and is stored as an open bid.

`AuctionGate` is one object shared by the whole fleet. It allows one request per auction at a time, and after a confirmed bid it keeps the auction quiet for `BID_GAP_S`, 8 seconds, which avoids the host's conflict for a bid that arrives while another is processed. An open bid that stays unconfirmed for `OPEN_BID_TTL_S`, 70 seconds, is dropped at the start of the next tick, even when the tick then skips its work. A confirmed bid is dropped when the auction leaves the state.

A tick runs after that expiry only if a random draw is not above the persona's `activity`. It then refreshes the wallet, tops it up and relists.

| Step | Rule |
|---|---|
| top-up | when the available funds are below `topup_fraction` (0.3) of the bankroll and the last top-up is at least `topup_interval_s` (300 seconds) old, the bot calls `POST /api/wallets/funds` for the missing amount, and the sum is counted in `topups_total` |
| listing allowance | `listing_rate * tick_s / 60 / fleet.size`, whole part guaranteed and the fraction decided by a random draw, so the real rate of the fleet is the knob scaled by the mean activity and by the share of the configured size that is logged in |
| listing | loads the bot's auctions and inventory, reconciles tracked listings, calls `decide_listing` and sends the mints, the listings and the sales to the shop |

The listings and the sales go through the saga bucket, the mints do not. A listing the agent created is tracked until the `GET /api/auctions/mine` answer no longer shows it as `Pending` or `Active`. When the item is then still available, the failure is counted and the start price is remembered, and otherwise the record is cleared.

## The bid decision

The diagram shows `decide_bid` in the order the rules run, and the first rule that matches returns.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-trading-01-bid-decision.dark.svg">
  <img alt="Bid decision flowchart" src="../../diagrams/bots-trading-01-bid-decision.svg">
</picture>

1. When the official price is not known, the answer is `WAIT`.
2. When the bot is the seller or the leader, the answer is `WAIT`.
3. The value is the valuation, multiplied by `sell_bonus` when the seller is a human. The auction is in its final window when its end is unknown or 40 seconds or less remain, and `human_leader` says whether the leader is a human.
4. A human leader in the final window gives `YIELD`.
5. A human leader gives `YIELD` when a random draw falls below `p_yield`, which is `yield_base + 0.3 * (human_bids - 1) + yield_bias` clamped to 0 to 1.
6. A sniper that is not in the final window gives `WAIT`.
7. The bid is the value for a sniper, and otherwise the current price plus a step of the persona's range, at least 1.
8. The opening floor applies when the seller is a human, nobody or a human leads, and the price is not above the official price. When the wallet is below the larger of the official price and the current price plus 1, the answer is `WAIT`, and otherwise both the bid and the value rise to that floor.
9. The cap starts as the value. It drops to `floor(official * buy_cap) - 1` when a human leads outside the opening floor or when the seller is not a human.
10. The amount is the smallest of the bid, the cap and the available wallet. When it is below the current price plus 1, the answer is `WAIT`, and otherwise it is `BID` with that amount.

The code computes the ceiling as `int(round(float(official) * buy_cap, 6))`, which truncates, so the cap is strictly below `buy_cap` times the official price. At the starting generosity of 0.3 the `buy_cap` is 0.815. Three things follow for a human. The first bot bid on a human listing at or below the official price is at least the official price, whatever the bot's own value is, so a seller is paid at least that price when a bot bids at all. Outside that opening floor a bot never outbids a human leader beyond the cap, and it never outbids a human leader in the last 40 seconds. A fleet listing, whose seller is a bot, is always under the cap.

## Listing, minting and the shop

`decide_listing` runs once per tick of an active bot. Its constants sit at the top of [`listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py).

| Constant | Value | Meaning |
|---|---|---|
| `HOLDINGS_LIMIT` | 20 | the most items a bot keeps |
| `SHOP_AFTER_FAILURES` | 2 | failed listings after which an item goes to the shop |
| `START_PRICE_RANGE` | 0.3 to 0.8 | start price as a share of the official price |
| `DURATION_MINUTES` | 2 to 15 | auction length |
| `RARITY_WEIGHTS` | 60, 30, 9, 1 | Common, Rare, Epic and Legendary shares of a mint |

The function works in this order. Items with two failed listings go to the shop, and items beyond the holdings limit go to the shop as surplus. The count of new listings is the smallest of the allowance, the room left under `max_listings` and the number of candidates. A candidate that failed once is listed again at 0.8 of its last start price, and any other at the official price times a draw from the start range, for a random duration. A bot mints only when it has no candidate and fewer than 20 items, a batch of the archetype's `list_batch` size with rarities drawn by the weights. The inventory is read before the mint, so a minted item is listed on a later tick.

`pick_name` chooses the name of a mint. Twenty of the 160 item names are locked to one rarity in `ITEM_LOCKS`, 8 Legendary, 6 Epic and 6 Common, and the remaining 140 are open. `LOCK_SHARE` gives the chance of drawing a locked name of the minted rarity, 0.5 for Epic and Legendary, 0.1 for Common and 0.0 for Rare, and otherwise the name comes from the open ones. A locked name is therefore minted only at its own rarity.

## Related documents

- [README.md](README.md) - the overview of the fleet.
- [market-feed.md](market-feed.md) - the state and the changes the agent reacts to.
- [accounts-and-gateway.md](accounts-and-gateway.md) - the client, the saga bucket and the re-login.
- [director.md](director.md) - the knobs `buy_cap`, `sell_bonus`, `yield_base` and `listing_rate`.
- [warehouse-wars.md](warehouse-wars.md) - the second place where `p_yield` and `buy_cap` are used.
- [../backend/auctions.md](../backend/auctions.md) - the module whose auctions the bots trade.
