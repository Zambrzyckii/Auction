# Warehouses: wars, invites and the war yard

> English version. Polish 1:1 counterpart: [../../pl/frontend/warehouses.md](../../pl/frontend/warehouses.md)

A warehouse war is a lobby that fills, a short bidding phase with fixed raise buttons and a settlement that gives the hidden items to the last leader. The client has three pages for it, the list with invites, the detail where a player joins and raises, and the player's own history, and one canvas scene on the detail page. This chapter covers the pages, the prechecks that mirror the host, the way the client notices a rejected entry fee and the war yard. The endpoints are described in [backend/warehouses.md](../backend/warehouses.md) and the invites in [backend/profiles.md](../backend/profiles.md).

## Overview

| Route | Component | Calls |
|---|---|---|
| `warehouses` | `WarehouseList` | `GET /api/warehouses?limit=20`, `GET /api/profiles/warehouse-invites`, `POST /api/profiles/warehouse-invites/{id}/decline` |
| `warehouses/mine` | `WarehouseHistory` | `GET /api/warehouses/mine` |
| `warehouses/:id` | `WarehouseDetail` | `GET /api/warehouses/{id}`, `GET /api/wallets/{userId}`, `GET /api/profiles/me`, `POST /api/warehouses/{id}/join`, `POST /api/warehouses/{id}/leave`, `POST /api/warehouses/{id}/bids`, `POST /api/profiles/warehouse-invites` |

The components live in [`features/warehouses/`](../../../Frontend/src/app/features/warehouses) with the prechecks in [`warehouse-rules.ts`](../../../Frontend/src/app/features/warehouses/warehouse-rules.ts). All three routes sit behind the guard with the strip text `Storage yard`, and `warehouses/mine` is declared before `warehouses/:id`, see [navigation.md](navigation.md).

## List and invites

[`WarehouseList`](../../../Frontend/src/app/features/warehouses/warehouse-list.ts) polls the wars every 5 seconds and the invites every 10 seconds. The wars refresh early on `WarehouseChanged`. The invites poller has no push hook, so a new invite shows up within one poll. The table gives each row the tier, status, estimate, entry fee, current price, item count, players and a timing cell, which counts down to the start of bidding for an `Open` war and to the end of the raise window for a `Bidding` one. The `UnitNumberPipe` of [`pixel/warehouse/`](../../../Frontend/src/app/pixel/warehouse) derives a three digit unit number from the war id for the `data-unit` attribute, which [`_warehouses.scss`](../../../Frontend/src/app/pixel/skin/_warehouses.scss) prints as `UNIT` followed by the number.

The invites poller writes every inviter into the profile name cache with `remember`, see [data-flow.md](data-flow.md). `activeInvites` hides the invites whose `expiresOn` has passed by comparing against the shared `clock`, so an invite disappears when it expires without waiting for the next poll. `decline` posts to the decline endpoint and refreshes the invites poller. Accepting is not a separate call, the link opens the war and the player joins it through the normal join.

## Detail

[`WarehouseDetail`](../../../Frontend/src/app/features/warehouses/warehouse-detail.ts) reads the war id from the route snapshot, see [navigation.md](navigation.md), and runs two pollers and one single request.

| Source | Rhythm | Refreshed early by |
|---|---|---|
| the war | `warehousePollMs`, 1 second while the status is `Bidding`, 2.5 seconds otherwise | `WarehouseChanged`, filtered with `idMatches('warehouseId', id)` |
| the wallet | 5 seconds | `WalletChanged` |
| `GET /api/profiles/me` | once, for the friends that fill the invite list | |

The fast rhythm fits the raise window, which the host sets to 10 seconds by default, see the configuration table in [backend/warehouses.md](../backend/warehouses.md). The id filter keeps another war's push from refreshing this page, and the wallet is not filtered. An effect stops both pollers once the status is `Settled` or `Cancelled`, because nothing changes afterwards. Every action ends in `refreshBoth`, which refreshes the war and the wallet.

### Joining and leaving

`joinProblem` returns `Loading…` until the war and the wallet have arrived and then runs `joinBlockReason`.

| Order | Check | Message |
|---|---|---|
| 1 | the status is not `Open` | `Warehouse war is not open, current status: X` |
| 2 | the bidding countdown has already finished | `Bidding countdown has already finished` |
| 3 | the player already joined | `User already joined this warehouse war` |
| 4 | `players` has reached `maxPlayers` | `Warehouse war lobby is full` |
| 5 | `availableFunds` is below `entryFee` | `Not enough funds on account` |

The Join button is drawn only for a player who has not joined. `canLeave` allows Leave for a participant of an `Open` war whose countdown has not finished. The page shows `Confirming your entry fee…` while `participantState` is `PendingLock`, because a joined player holds a seat before the host has confirmed the fee. The head count reads `players/maxPlayers including unconfirmed` for the same reason.

### A rejected entry fee

The host removes a participant whose fee lock is rejected, and the detail has no field that says so. The client infers it from its own timeline. `join` stores `Date.now()` in `joinedAt`, and the war poll stores the time of every load in `warLoadedAt`. `rejectedEntry` is true when a load came after the join, the war is still `Open` and the player is not a participant, which is the `entryRejected` rule. The page then prints `Your entry was not confirmed, most likely not enough funds`. The text says most likely because the client cannot see the reason. The time comparison keeps a load that finished before the join response from triggering the notice. `leave` clears `joinedAt`.

### Raising

During `Bidding` the page draws one button per entry of `increments`, which the war carries from its tier. `raiseBlockReason` guards each button in order.

| Order | Check | Message |
|---|---|---|
| 1 | the status is not `Bidding` | `Warehouse war is not in bidding, current status: X` |
| 2 | `biddingEndsOn` has passed | `Raise window has already closed` |
| 3 | the player is not a participant | `User is not a participant of this warehouse war` |
| 4 | `participantState` is not `Active` | `Entry fee is not confirmed yet` |
| 5 | the player is the leader | `Current leader cannot raise own bid` |
| 6 | the increment is not in `increments` | `Increment is not allowed for this tier` |
| 7 | `currentPrice` plus the increment exceeds `entryFee` | `Raise would exceed the entry fee budget` |

Each button is disabled on its own result, but the reason text under the row is computed for the first increment only, so it can explain a disabled first button and stay silent about a later one. A budget bar shows `currentPrice` against `entryFee`, since the entry fee is the player's budget for the war. The page also tells the player `You are leading` or `Someone else leads`.

### Inviting

When the friends list is not empty, an open war shows a select of friends and an Invite button that posts `{ friendUserId, publicWarehouseId }` and sets the notice `Invite sent`. The friends come from the single `GET /api/profiles/me` call and a failure leaves the list empty. The select is a Signal Forms field.

### Settlement

A `Settled` war tells the leader `You won, the items reach your inventory in a few seconds` and another participant `Your entry fee is being refunded`, because the items and the refunds travel through sagas. The detail then carries the `manifest`, and the page lists it with an `ItemTile` per row. Any war with a `cancellationReason` prints it.

## History

[`WarehouseHistory`](../../../Frontend/src/app/features/warehouses/warehouse-history.ts) polls `GET /api/warehouses/mine` every 10 seconds and refreshes early on a `WarehouseChanged` whose `warehouseId` is one of the listed wars (`idIn`). `warOutcome` turns a row into one word.

| Status | Outcome |
|---|---|
| `Settled` and the player is the leader | `won` |
| `Settled` otherwise | `lost` |
| `Cancelled` | `cancelled` |
| any other | `running` |

The row also shows the `cancellationReason`, and the Detail link leads back to the war page.

## War yard

[`WarScene`](../../../Frontend/src/app/pixel/warehouse/war-scene.ts) takes the status, players, leader flag, price, estimate range and manifest of the detail. Its `warMove` in [`war-watch.ts`](../../../Frontend/src/app/pixel/warehouse/war-watch.ts) compares each snapshot with the previous one and names two moves, a `raise` while the status stays `Bidding` and the price grows, and a `settle` when the status becomes `Settled`. The yard answers a raise with a shout of the added amount and a settlement with a door that opens, and `warPhase` maps the status and the leader flag to `open`, `bidding`, `won` or `lost`.

The scene boots through `bootStreet` directly with its own observers, not through `RoomHost`, see [canvas-scenes.md](canvas-scenes.md). The rows of the manifest table stay hidden until the scene sets its `lit` host class, in [`_war.scss`](../../../Frontend/src/app/pixel/skin/_war.scss), so the player sees the items after the door opens. A watchdog of `LIT_WATCHDOG_MS`, 4 seconds, sets it when the door never reports, and a hidden canvas, reduced motion or a page that opens on an already settled war sets it at once.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - the pollers, the filtered `WarehouseChanged` refresh and the profile name cache.
- [profiles.md](profiles.md) - the friends the invite select lists.
- [canvas-scenes.md](canvas-scenes.md) - how the war yard boots.
- [../backend/warehouses.md](../backend/warehouses.md) - the war lifecycle, the participant states and the keeper.
