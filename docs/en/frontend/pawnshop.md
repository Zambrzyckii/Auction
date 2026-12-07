# Pawnshop: premises, clerks and stock

> English version. Polish 1:1 counterpart: [../../pl/frontend/pawnshop.md](../../pl/frontend/pawnshop.md)

The pawnshop is one page where a player buys premises, hires a clerk bot and watches its stock, while a canvas scene plays what the polls report. The clerks are rows driven by the host's `PawnshopKeeper`, not the scripted market bots of [bots/README.md](../bots/README.md). This chapter covers the shop poll and what a 404 on it means, the three prechecks, the bot and stock sections and the scene that stages the changes. The endpoints are described in [backend/pawnshop.md](../backend/pawnshop.md).

## Overview

| Route | Component | Calls |
|---|---|---|
| `pawnshop` | `Pawnshop` | `GET /api/pawnshop`, `GET /api/pawnshop/offers`, `GET /api/wallets/{userId}`, `POST /api/pawnshop`, `POST /api/pawnshop/bot`, `POST /api/pawnshop/stock/{id}/withdraw` |

The page and its two sections live in [`features/pawnshop/`](../../../Frontend/src/app/features/pawnshop), and the route sits behind the guard with the strip text `Pawnshop`, see [navigation.md](navigation.md). The prechecks and the poll rhythm are in [`pawnshop-rules.ts`](../../../Frontend/src/app/features/pawnshop/pawnshop-rules.ts). [`Pawnshop`](../../../Frontend/src/app/features/pawnshop/pawnshop.ts) owns the requests and passes data down. [`BotSection`](../../../Frontend/src/app/features/pawnshop/bot-section.ts) and [`StockSection`](../../../Frontend/src/app/features/pawnshop/stock-section.ts) post their own actions and emit `changed`, which the page turns into a refresh of the shop poller.

## Polling

Three requests feed the page.

| Request | Rhythm | Refreshed early by |
|---|---|---|
| `GET /api/pawnshop` | `pawnshopPollMs`, 2 seconds while the status is `PendingPayment` or a bot purchase is pending, 5 seconds otherwise | `PawnshopChanged` |
| `GET /api/wallets/{userId}` | 5 seconds (`WALLET_POLL_MS`) | `WalletChanged` |
| `GET /api/pawnshop/offers` | once, never polled | |

The faster rhythm follows the two payments that settle through a saga, so the page catches the confirmation within 2 seconds. The shop poller is typed `PawnshopState`, which is the DTO or the string `'none'`. A 404 from the shop endpoint is turned into `'none'` before it reaches the poller, so it means that the player has no shop yet and not a failure. Any other error goes to the poller as usual. The wallet poll has no retry for a 404 while the wallet is provisioned, unlike the wallet page, see [inventory-and-wallet.md](inventory-and-wallet.md). The offers request writes its error message into `offersError` instead, and the template shows it where the tier table would be.

## Buying premises

`showsBuy` draws the Buy premises button for `'none'` and for a `Rejected` shop, so a rejected purchase can be retried. `buyProblem` returns `Loading…` until the offers and the wallet have arrived and then runs `premisesProblem`.

| Order | Check | Message |
|---|---|---|
| 1 | `lifetimeTurnover` is below `premisesRequiredTurnover` | `Needs lifetime turnover X, you have Y` |
| 2 | `premisesPrice` is above `availableFunds` | `Not enough funds on account` |

Both checks mirror the host, and the turnover rule is the slower one because the host rejects it later through the saga. `buyPremises` posts without a body and refreshes the shop poller. The page then shows `Payment pending…` while the status is `PendingPayment`, and a rejected shop prints its `rejectionReason`. The page also passes `canBuy`, which is `buyProblem() === null`, to the scene.

## Bot section

An `Active` shop renders [`BotSection`](../../../Frontend/src/app/features/pawnshop/bot-section.ts). It shows the current bot with its rarity, spawn interval and payout rate, a countdown to `nextSpawnOn` that uses `timeLeft` and the shared `clock`, and `Buying NAME…` while `pendingBotTierName` is set. A `rejectionReason` on an active shop is the reason a bot purchase failed, and the section prints it too.

The list of upgrades is the `upgrades` computed of the page, built by `upgradeOptions`.

| Condition | Why |
|---|---|
| the shop is `Active` with no pending bot | one bot purchase can be in flight at a time |
| the tier's rarity is strictly above the current bot's | the ladder is `Common`, `Rare`, `Epic`, `Legendary` and a shop with no bot starts below `Common`, so every tier qualifies |
| the tier's price is at most `availableFunds` | only affordable tiers are offered |

`buyBot` posts `{ tierName }` with no precheck of its own, because the list is already filtered, and the button is disabled only while the request is pending. The backend describes the replaced bot as a sink in [backend/pawnshop.md](../backend/pawnshop.md).

## Stock section

[`StockSection`](../../../Frontend/src/app/features/pawnshop/stock-section.ts) draws a table of the stock with an `ItemTile` per row, see [inventory-and-wallet.md](inventory-and-wallet.md) for the tile. The Payout column is `stockPayout`, the price times the item's `payoutRate` rounded to two decimals, which mirrors the rounding of the host's own payout. The Sells column counts down to `sellAfter` for items `InStock` and shows `resolvedOn` for the others.

`withdrawBlockReason` guards the Withdraw button in two steps.

| Order | Check | Message |
|---|---|---|
| 1 | the status is not `InStock` | `Stock item is no longer in stock` |
| 2 | `now` is within `WITHDRAW_MARGIN_MS`, 2 seconds, of `sellAfter` or past it | `The withdrawal window for this stock item has closed` |

The margin closes the button shortly before the automatic sale. That it keeps a request from racing the keeper is an assumption, the code only defines the constant. A successful withdrawal sets the notice `The item reaches your inventory in a few seconds`, because the host mints the item through a saga, and refreshes the shop poller.

## Scene

[`PawnshopScene`](../../../Frontend/src/app/pixel/pawnshop/pawnshop-scene.ts) takes the shop poll, the offers, the upgrade list and `canBuy`. It loads the `pawnshop-skin` stylesheet and its canvas room on demand through `RoomHost`, like the bank scene, see [canvas-scenes.md](canvas-scenes.md) and [design-system.md](design-system.md). The scene computes no pawnshop rule. It receives the answers and draws them.

`PawnshopStage` keeps the previous poll and `shopSteps` in [`pawnshop-watch.ts`](../../../Frontend/src/app/pixel/pawnshop/pawnshop-watch.ts) turns the difference into steps.

| Step | Meaning |
|---|---|
| `snap` | the room places the shop with no story, used for the first poll and for plain changes |
| `paying`, `opened`, `rejected` | the premises purchase and its outcome |
| `hiring`, `workerHired`, `workerRejected` | a bot purchase, its arrival or its refusal |
| `itemDelivered`, `itemWithdrawn`, `itemSold` | stock that appeared, left by a withdrawal or was sold with its payout |

The first poll only becomes a snapshot, so reopening the page replays nothing. The kinds in `STAGED_KINDS` (`opened`, `rejected`, `workerHired` and `workerRejected`) are the ones the stage holds the page back for. While one plays, the host class `staging` is set and [`_pawnshop.scss`](../../../Frontend/src/app/pixel/skin/_pawnshop.scss) hides the active and rejection lines, the premises problem, the Buy premises button, the bot section and the stock section with `visibility: hidden`, only when the player has no reduced motion preference. Each `onReveal` from the room takes one entry off the queue and the hold ends when no staged entry is left. A hidden canvas or the room reporting `onIdle` ends it at once, reduced motion never starts it, and a watchdog of `STAGE_WATCHDOG_MS`, 14 seconds, releases it otherwise. Unlike the result hold in [casino.md](casino.md), which keeps the shown values back inside the page, this one hides the text in the skin.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - the pollers, `PawnshopChanged` and `actionState` used here.
- [canvas-scenes.md](canvas-scenes.md) - the boot chain and `RoomHost` behind the scene.
- [../backend/pawnshop.md](../backend/pawnshop.md) - the endpoints, the bot ladder and the keeper.
