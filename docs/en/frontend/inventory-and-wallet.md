# Inventory and wallet: the player's room

> English version. Polish 1:1 counterpart: [../../pl/frontend/inventory-and-wallet.md](../../pl/frontend/inventory-and-wallet.md)

Inventory and wallet are the two pages of the building the client calls "Your room", see the strip table in [navigation.md](navigation.md). The first lists the player's items and lets the player craft and sell them, the second shows the three numbers of the player's wallet. This chapter covers both pages, the workshop that animates crafting, the wallet desk and the level ladder behind the desk's tape. The endpoints are described in [backend/inventory.md](../backend/inventory.md) and [backend/wallets.md](../backend/wallets.md).

## Overview

| Route | Component | File | Calls |
|---|---|---|---|
| `inventory` | `Inventory` | [`features/inventory/inventory.ts`](../../../Frontend/src/app/features/inventory/inventory.ts) | `GET /api/inventory`, `POST /api/inventory/craft`, `POST /api/inventory/{id}/sell` |
| `wallet` | `Wallet` | [`features/wallet/wallet.ts`](../../../Frontend/src/app/features/wallet/wallet.ts) | `GET /api/wallets/{userId}` |

Both routes sit behind the guard. Neither has a `*-rules.ts` file, the few rules they need sit in the component or in the pixel frame next to the scene they drive.

## Inventory

`Inventory` polls `GET /api/inventory` every 5 seconds (`POLL_MS`) and has no push hook, so a change from another page shows up within one poll. The host filters sold and consumed items out of this list ([backend/inventory.md](../backend/inventory.md)), so the shelf holds `Available` and `LockedForAuction` items. The page keeps a `selection` signal with the ids the player ticked, and `selectedItems` looks them up in the latest poll, so an id that has left the list stops counting.

### Crafting

`canCraft` is the precheck for `POST /api/inventory/craft` and lets the button through only when three conditions hold.

| Condition | Why |
|---|---|
| exactly 3 items are selected | the host requires three ingredients |
| all three have the same rarity | an item is crafted from one tier into the next |
| all three are `Available` and none is `Legendary` | the host rejects locked items and Legendary ingredients |

`craft` sends the ids as `ingredientsIds` through its own `actionState`, `crafting`. On success it clears the selection and sets the notice `Crafted. The new item appears in the list shortly.` The request answers with the new item id, but the page does not use it. The new item reaches the shelf with the next poll.

### Selling

`sell` posts to `POST /api/inventory/{id}/sell` through a second `actionState`, `sale`. The Sell to shop button is enabled only for an `Available` item. On success the id leaves the selection and the notice says `Sold to the shop. The funds arrive in a few seconds.` The money is credited by Wallets after an event, see [backend/inventory.md](../backend/inventory.md), and the wallet page shows it with its next poll.

### Shelf and workshop

The page composes five pieces of the [`pixel/inventory/`](../../../Frontend/src/app/pixel/inventory) layer and keeps the request logic itself.

| Piece | Role |
|---|---|
| `Workshop` | the bench scene, takes `items`, `picked`, `pending` and `ready`, emits `takeOff` with an item id and projects the page's Craft button |
| `ShelfSort` | the sort control with the keys Rarity, Price, Name and Status, each with a natural direction |
| `SortItemsPipe` | sorts the shelf by the key and direction `ShelfSort` exposes |
| `BenchFitPipe` | while the bench is open, says why a card cannot join the belt, `On auction`, `Top rarity`, `Needs {rarity}` or `Belt is full` |
| `DropOnce` | a directive that adds the `dropped` class after the card's `x-drop` animation ends |

The page never tells the workshop whether a craft worked. `Workshop` infers it from the two inputs it already has. In `craftOutcome` of [`craft-watch.ts`](../../../Frontend/src/app/pixel/inventory/craft-watch.ts), `pending` falling from true to false with the selection now empty means success, and falling with the selection still filled means failure. That works because `craft` clears the selection only in its success callback. The name and rarity of the crafted item shown by the workshop are derived locally with `nextRarity`, and `landedId` finds the real new item on the shelf by comparing ids before and after. The workshop loads its scene with a dynamic import in [`workshop.ts`](../../../Frontend/src/app/pixel/inventory/workshop.ts). When the scene cannot run (`canRunScene`) or is off screen, the result is revealed at once with no animation (`viaScene`).

## Wallet

`Wallet` polls `GET /api/wallets/{userId}` every 5 seconds and refreshes early on `WalletChanged`, see [data-flow.md](data-flow.md). The host answers 404 until the wallet is created from the registration event, the provisioning case described there. Here the loader wraps the request in an RxJS `retry` with a `delay` function. A 404 waits `PROVISIONING_RETRY_MS` and tries again until `PROVISIONING_WINDOW_MS` after the page was created, and every other error, or a 404 after the window, goes to the poller. Until the first answer the page says `Setting up your wallet…`.

The template holds the `WalletDesk` and a table with `Available funds`, `Locked funds` and `Lifetime turnover`. The desk host is `aria-hidden`, the table is not.

### Wallet desk

[`WalletDesk`](../../../Frontend/src/app/pixel/wallet/wallet-desk.ts) draws the wallet as five canvas layers, `room`, `tape`, `machine`, `box` and `cash`, through the shared `RoomHost`. The scene code loads by dynamic import. Three of the layers follow one field each.

| Layer | Field | Visible effect |
|---|---|---|
| `cash` | `availableFunds` | flips `data-m` when the value changes, sets the host attribute `data-cash="empty"` at zero |
| `box` | `lockedFunds` | flips `data-m` when the value changes, sets the host attribute `data-open` while nothing is locked |
| `tape` | `lifetimeTurnover` | flips `data-m` when the value changes, prints the level lines |

`changedLayers` compares each new wallet with the previous one and `nextFlip` alternates `data-m` between `a` and `b`, the same pattern as the auction list rows in [auctions.md](auctions.md).

### Level ladder

The tape prints the player's level from the turnover. [`level-ladder.ts`](../../../Frontend/src/app/pixel/wallet/level-ladder.ts) computes it, and `tapeLines` in [`tape-lines.ts`](../../../Frontend/src/app/pixel/wallet/tape-lines.ts) turns it into lines, the current level and its threshold, the next level, the turnover to go, the reward the next level pays and a percent bar, or `TOP LEVEL` at the cap.

| Rule | Value |
|---|---|
| turnover that starts level n | 1000 times n squared (`levelTurnover`) |
| reward for reaching level n | 10 times n squared (`levelReward`) |
| top level | 100 (`MAX_LEVEL`) |

These are the constants of `PlayerLevels` in [backend/wallets.md](../backend/wallets.md), copied into the client. The client has no endpoint for them. The threshold formula exists twice, in `level-ladder.ts` and in `playerXp` of `hub-rules.ts` for the hub progress bar, and the reward formula exists twice, in `level-ladder.ts` and in `rewardBetween` of `meter-rules.ts` for the level-up effect. `MAX_LEVEL` is declared in both `level-ladder.ts` and `hub-rules.ts`. A change of the ladder on the host needs all of these updated by hand.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - polling, provisioning retries and the push refresh of the wallet.
- [navigation.md](navigation.md) - the hub HUD that reads the same wallet.
- [auctions.md](auctions.md) - where the Available items are listed for sale.
- [../backend/inventory.md](../backend/inventory.md) - the item rules, crafting and selling.
- [../backend/wallets.md](../backend/wallets.md) - the wallet fields, turnover and the level ladder.
