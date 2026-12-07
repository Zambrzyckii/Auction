# Casino: chips, roulette and blackjack

> English version. Polish 1:1 counterpart: [../../pl/frontend/casino.md](../../pl/frontend/casino.md)

The casino building has a cashier page where wallet money becomes chips and back, and two game pages. The host rolls every outcome and the client only presents it, see [backend/casino.md](../backend/casino.md). This chapter covers the chip purchase and cash out, the roulette bet slip, the blackjack hand with its reconciliation against the server and the mechanism that keeps a result back until the scene has played it.

## Overview

The pages live in [`features/casino/`](../../../Frontend/src/app/features/casino), and all three sit behind the guard with the strip text `Card room`, see [navigation.md](navigation.md).

| Route | Component | Calls |
|---|---|---|
| `casino` | `Casino` | `GET /api/casino`, `GET /api/wallets/{userId}`, `POST /api/casino/chips/purchases`, `POST /api/casino/chips/cashouts` |
| `casino/roulette` | `Roulette` | `GET /api/casino`, `GET /api/casino/roulette/spins`, `POST /api/casino/roulette/spins` |
| `casino/blackjack` | `Blackjack` | `GET /api/casino`, `GET /api/casino/blackjack/hands`, `POST /api/casino/blackjack/hands`, `POST /api/casino/blackjack/hands/{id}/actions` |

`GET /api/casino` is the one state endpoint. It carries the chip balance, the two lifetime counters, the latest chip purchase, the active blackjack hand and the limits of both tables. Every page polls it with `casinoPollMs`, which speeds up while the latest purchase is `Pending`, and refreshes it early on `CasinoChanged`, see [data-flow.md](data-flow.md) for the rhythms. The rules are split by concern into `casino-rules.ts`, `roulette-rules.ts` and `blackjack-rules.ts`.

## Chips

[`Casino`](../../../Frontend/src/app/features/casino/casino.ts) also polls the wallet every 5 seconds with a `WalletChanged` refresh. It renders the `CageScene`, the chip balance, the lifetime totals, the available funds and two forms. `buyProblem` runs `purchaseProblem` once the casino and the wallet have loaded and `Loading…` before that.

| Form | Order | Check | Message |
|---|---|---|---|
| Buy | 1 | amount not above zero | `Amount must be above zero.` |
| Buy | 2 | amount not a whole number | `Amount must be a whole number of chips` |
| Buy | 3 | the latest purchase is `Pending` | `Another chip purchase is already in progress` |
| Buy | 4 | amount above `availableFunds` | `Not enough funds on account` |
| Cash out | 1 | amount not above zero | `Amount must be above zero.` |
| Cash out | 2 | more than 2 decimal places | `Amount cannot have more than two decimal places` |
| Cash out | 3 | amount above the chip `balance` | `Not enough chips on account` |

The two forms differ because the host does. A purchase is whole chips and a cash out may carry cents. A purchase is asynchronous, `POST /api/casino/chips/purchases` answers at once and the wallet debit follows through a saga, so `purchaseNotice` reads the status of `latestPurchase` from the poll.

| Status | Notice |
|---|---|
| `Pending` | `Purchase of N chips is pending…` |
| `Completed` | `Bought N chips` |
| `Rejected` | `Purchase of N chips was rejected.` followed by the reason |
| `Expired` | `Purchase of N chips expired, the chips still arrive if your wallet was charged` |

A cash out moves the chips at once and the wallet credit comes later, so the page sets `Funds reach your wallet in a few seconds` and refreshes the casino poller. Both successful requests refresh the casino poller, and the faster rhythm of `casinoPollMs` follows a pending purchase without a reload.

## Roulette

[`Roulette`](../../../Frontend/src/app/features/casino/roulette.ts) polls the casino state as above and the spin history every 10 seconds, and the history has no push hook. The player builds a slip in the `bets` signal and sends it in one request. Two prechecks guard the steps.

- **Adding a bet.** `betProblem` checks the selection against the bet type and the stake against the table limits. `Straight` needs an integer from 0 to 36, `Dozen` and `Column` an integer from 1 to 3, and `Red`, `Black`, `Odd`, `Even`, `Low` and `High` take none. The stake must be a whole number between `minBet` and `maxBet`. The selection field shows only for the three types in `SELECTION_TYPES`.
- **Spinning.** `spinProblem` wants between 1 and `maxBetsPerSpin` bets and a total stake that does not exceed the chip balance.

`POST /api/casino/roulette/spins` is synchronous. Its answer holds the pocket, the color, the payout of each bet and the new balance, and the page stores it as `lastSpin`, which feeds the `RouletteScene` and the Last spin table with its net result. The scene also gets the bets for the felt, the history pockets and the chip balance. It emits `settled` with the spin once the wheel stops.

## Blackjack

[`Blackjack`](../../../Frontend/src/app/features/casino/blackjack.ts) polls the casino state as above and the hand history every 10 seconds, and again the history has no push hook. `dealProblem` requires a whole stake between `minBet` and `maxBet` that the balance covers. `act` sends `Hit`, `Stand` or `Double` to the hand id in the request path, and `canDouble` allows a double only for an `InProgress` hand of two cards that is not doubled yet and whose stake the balance covers. `cardLabel` turns a card code into text, with the rank from the code modulo 13 and the suit from the code divided by 13 in the order clubs, diamonds, hearts, spades. A hand in progress shows the countdown `Auto-stand in`, computed from `autoStandOn` with `timeLeft`, because the keeper stands an abandoned hand for the player.

The page keeps one `HandView` and fills it from three sources.

| Source | Mapper | When |
|---|---|---|
| the answer of a deal or an action | `fromHand` | the player's own request, the dealer's hole card stays hidden while the hand is `InProgress` |
| `activeBlackjackHand` of `GET /api/casino` | `fromActive` | the page opens with a hand already running, or another tab dealt it |
| a row of `GET /api/casino/blackjack/hands` | `fromHistory` | the hand ended without a request from this page |

An effect reconciles the local hand with every new casino poll through `reconcileHand`. It skips the snapshot that was current when the last action finished (`staleCasino`) and any moment an action is pending. A server hand the page does not know, or knows under another id, is adopted. When the server has no active hand but the local hand is `InProgress`, the hand has ended elsewhere, for example through the auto-stand or a click in another tab. The page then holds the old balance, remembers the id in `lostHandId` and refreshes the history. A second effect waits for that id to appear in the history and replaces the local hand with `fromHistory`, so the player sees the final cards and the outcome instead of an empty table.

## Holding a result

A game answer can name its winner before the scene has dealt the cards or stopped the wheel. Three mechanisms keep the result back.

1. **The page hold.** `spin` and `request` call `hold()` before posting. The `held` signal stores what was on screen, the balance, the game history with its error and, for roulette, the last spin and, for blackjack, the hand. While it is set, `shownBalance`, `shownHistory` and `shownHistoryError` return the stored values, as do `shownLastSpin` in roulette and `shownHand` in blackjack, and `holding()` disables Spin, Deal, Hit, Stand and Double. In blackjack `shownHistory` also drops the rows of the held hand and of any hand still in progress, so a history poll cannot reveal a result the table has not played. The hold ends in `release()`, which the page calls when the scene emits `settled` for the spin or the hand it is showing, when the request fails, or when the timer of `RESULT_HOLD_MS`, 10 seconds, runs out. The timer starts with the hold and restarts when the answer arrives. While the request is still pending the timer re-arms itself instead of releasing, up to `PENDING_HOLD_CAP_MS`, 60 seconds, counted from the start of the hold ([`casino-rules.ts`](../../../Frontend/src/app/features/casino/casino-rules.ts)).
2. **The stale snapshot.** After a successful action the casino poller still holds a value from before it. The page stores that object as `staleCasino` and the balance from the answer as `actionBalance`, and `balance` uses `actionBalance` until a poll delivers a different object. The scene receives this unheld `balance` as `chips`.
3. **The host classes.** `RouletteScene` sets the host class `rolling` and `BlackjackScene` sets `dealing` while a staged animation runs. No skin rule uses them now, because the page keeps the result back through the hold above and the left column stays on screen for the whole round.

The stages decide whether to animate at all. `SpinStage` and `DealStage` stage a result only when the scene is on screen and motion is allowed, and otherwise report it done at once, so a hidden tab or a reduced motion setting ends the hold without waiting. Each stage also has a watchdog, `ROLL_WATCHDOG_MS` of 8 seconds for the wheel and `DEAL_WATCHDOG_MS` of 6 seconds for the deal. `BlackjackScene` and `RouletteScene` run on the shared `RoomHost` with a lazily loaded scene, the same host the bank and wallet scenes use, see [bank.md](bank.md).

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - the pollers and the `CasinoChanged` refresh these pages use.
- [bank.md](bank.md) - the other pages that pass polled data to a `RoomHost` scene.
- [../backend/casino.md](../backend/casino.md) - the endpoints, the chip saga, the games and the keeper.
