# Warehouses module

> English version. Polish 1:1 counterpart: [../../pl/backend/warehouses.md](../../pl/backend/warehouses.md)

`AuctionServer.Modules.Warehouses` runs the warehouse wars: a server-stocked pool of warehouses with hidden content, limited-entry lobbies (3-5 players), an entry fee that doubles as the bid budget, fast raise windows measured in seconds and a reveal of the manifest only after settlement. Players never see the real value, only deliberately misleading estimates. The winner pays the final price into nothing (a money sink), the losers get their entry fee back, and the items are minted in Inventory at the prices rolled during quoting. Six endpoints live under `/api/warehouses`, all behind JWT.

## Overview

| Area | Files |
|---|---|
| Endpoints | [`Presentation/WarehouseEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Presentation/WarehouseEndpoints.cs), request record `PlaceWarehouseBidRequest` |
| Commands and queries | `Application/Command/JoinWarehouseWar/`, `Application/Command/LeaveWarehouseWar/` and `Application/Command/PlaceWarehouseBid/` (command, handler, validator each), `Application/Queries/GetWarehouses/` (query, handler, `WarehouseSummaryDto`), `Application/Queries/GetWarehouseById/` (query, handler, `WarehouseDetailsDto`, `ManifestItemDto`), `Application/Queries/GetMyWarehouses/` (query, handler, `MyWarehouseDto`) |
| Options and estimates | `Application/Options/` (`WarehousesOptions`, `WarehouseTierDefinition`, `RarityWeight`, `EstimateVariant`), [`Application/Estimates/EstimateGenerator.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs) |
| Event handlers | `Application/Handlers/WarehouseStockedEventHandler.cs`, `WarehouseEntryLockedEventHandler.cs`, `WarehouseEntryLockRejectedEventHandler.cs` |
| Domain | [`Domain/Entities/WarehouseWar.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs), `Domain/Entities/WarehouseParticipant.cs`, `Domain/Entities/StockItem.cs`, `Domain/Enums/` (`WarehouseWarStatus`, `ParticipantState`), [`Domain/Exceptions/WarehouseExceptions.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Exceptions/WarehouseExceptions.cs) |
| Infrastructure | `Persistence/` (`WarehouseDbContext`, `WarehouseRepository`, `Migrations/`), `Configuration/` (the war, stock item, outbox and inbox mappings, the inbox one in `ProcessedMessageConfiguration`), [`Background/WarehouseKeeper.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) |

[`WarehouseModuleExtensions.AddWarehousesModule`](../../../Backend/src/AuctionServer.Modules.Warehouses/WarehouseModuleExtensions.cs) takes the connection string and a `WarehousesOptions` instance and validates it up front: `PoolSize > 0`, `MinPlayers >= 2`, `MaxPlayers >= MinPlayers`, at least one tier and one estimate variant, positive fees, increments and weights, and only known rarities (`Common`, `Rare`, `Epic`, `Legendary`). It registers `WarehouseDbContext`, the shared `OutboxProcessor<WarehouseDbContext>` (through `AddOutboxProcessor`) and `WarehouseKeeper` hosted services, the options singleton and `IWarehouseRepository` as scoped. Like Wallets the module reads and writes through EF Core (no Dapper): queries use `AsNoTracking` repository methods, writes load a tracked war.

## Running

```bash
# from Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Warehouses --startup-project src/AuctionServer.Api --context WarehouseDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Warehouses --startup-project src/AuctionServer.Api --context WarehouseDbContext
dotnet test tests/AuctionServer.Modules.Warehouses.Tests
```

Migrations live in [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Persistence/Migrations). The files are `20261014171153_Initial_Warehouses`, `20261014191955_Add_Warehouses_Lobby`, `20261101131313_Add_Warehouse_Participant_Request`, `20261101143643_Add_Outbox_Lease`, `20261114214818_Add_Warehouse_Participant_User_Index` and `20261205123035_Tune_Outbox_Autovacuum`, which sets the autovacuum storage parameters of `WarehousesOutboxMessages` with raw SQL (see [messaging.md](messaging.md)).

## Configuration

The whole `Warehouses` section of `appsettings.json` binds to `WarehousesOptions`; a missing section stops the host.

| Key | Default | Effect |
|---|---|---|
| `Warehouses:PoolSize` | `3` | how many wars in `Stocking` or `Open` the keeper keeps alive at once |
| `Warehouses:MinPlayers` | `3` | confirmed players needed to start the join countdown |
| `Warehouses:MaxPlayers` | `5` | lobby capacity; a full lobby starts bidding immediately |
| `Warehouses:JoinCountdown` | `00:00:30` | time from reaching the minimum to the start of bidding |
| `Warehouses:RaiseWindow` | `00:00:10` | time the current raise stays open; every raise resets it |
| `Warehouses:LobbyTimeout` | `00:10:00` | after this a lobby that never scheduled a countdown (and a war stuck in `Stocking`) is cancelled with refunds |
| `Warehouses:Tiers` | `Small` (3-5 items, fee 500, increments 10/50/100), `Medium` (4-7, 2500, 50/100/250/500), `Large` (5-10, 15000, 100/250/500/1000) | public parameters of a war: item count range, rarity weights, entry fee and the allowed increments |
| `Warehouses:EstimateVariants` | weight 30: 0.3-0.7x, weight 40: 0.8-1.2x, weight 30: 1.3-2.5x | the deception table: one variant is rolled per war and scales the real value into the public estimate range |

## Data model

`WarehousesWars`:

| Column | Type | Notes |
|---|---|---|
| `Id` | `integer` | primary key, identity |
| `PublicWarehouseId` | `uuid` | unique public identifier, used in routes and events |
| `Tier` | `varchar(32)` | name of the tier the war was rolled from |
| `Status` | `integer` | `Stocking = 0`, `Open = 1`, `Bidding = 2`, `Settled = 3`, `Cancelled = 4` |
| `TotalValue` | `numeric(18,2)` | the real manifest value; never leaves the server, no DTO exposes it |
| `EstimateMin`, `EstimateMax` | `numeric(18,2)` | the public, deliberately misleading estimate |
| `EntryFee` | `numeric(18,2)` | copied from the tier; also the per-player bid budget |
| `CurrentPrice` | `numeric(18,2)` | starts at 0, grows by increments |
| `CurrentLeaderId` | `uuid?` | the player who raised last; the winner after settlement |
| `BiddingStartsOn` | `timestamptz?` | set = the countdown is scheduled; in the past = the lineup is frozen |
| `BiddingEndsOn` | `timestamptz?` | the raise window; reset by every raise |
| `CancellationReason` | `text?` | set by `Cancel`, e.g. `No bids placed`, `Lobby timed out` |
| `CreatedOn` | `timestamptz` | used by the lobby timeout |
| `Version` | `uuid` | concurrency token regenerated by every mutating method; a lost raise race ends as 409 |

The module also owns `WarehousesParticipants`, an EF owned collection of the `WarehouseWar` aggregate (`Id`, `WarehouseWarId` FK with cascade delete, `UserId`, `EntryRequestId` with the `EventId` of the join's entry-lock request (`Guid.Empty` on rows from before the 2026-11-01 migration), `State` with `PendingLock = 0`, `Active = 1`; unique index on `WarehouseWarId, UserId`, plain index on `UserId` for the own list) - unlike `AuctionsBids` the participants take part in the invariants (capacity, who may raise), so they live inside the aggregate and mutate only through its methods. `WarehousesStockItems` (`Id`, indexed `PublicWarehouseId`, `Name(100)`, `Rarity(16)`, `Price`) sits outside the aggregate like `Bid` does: nothing validates against it, it is the hidden manifest written once after quoting. `WarehousesOutboxMessages` and `WarehousesProcessedMessages` are described in [messaging.md](messaging.md).

| Method | Rule | Effect |
|---|---|---|
| `Create(tier, entryFee)` | `entryFee > 0` | new war in `Stocking` |
| `OpenLobby(totalValue, min, max)` | status `Stocking`; `totalValue > 0`, `0 < min <= max` | stores the value and estimates, opens the lobby |
| `Join(userId, maxPlayers, requestId)` | status `Open`, countdown not finished, not a participant yet, below capacity | adds a `PendingLock` participant stamped with the entry-lock request id; the seat is reserved before the fee is confirmed |
| `Leave(userId)` | status `Open`, countdown not finished, is a participant | removes the participant |
| `ConfirmParticipant(userId, min, max, countdown)` | status `Open`, is a participant | activates the participant; at `minPlayers` active schedules `BiddingStartsOn = now + countdown` once, at `maxPlayers` overrides it to `now` |
| `RemoveParticipant(userId)` | is a participant | frees the seat after a rejected fee lock |
| `StartBidding(minPlayers, raiseWindow)` | status `Open`, countdown scheduled, enough active players | `Bidding` plus the first raise window |
| `Raise(userId, increment, allowedIncrements, raiseWindow)` | status `Bidding`, window open, caller active, not the leader, increment in the tier set, `CurrentPrice + increment <= EntryFee` | new leader, higher price, fresh window |
| `Settle()` | status `Bidding`, a leader exists | `Settled` |
| `Cancel(reason)` | not `Settled` or `Cancelled` | `Cancelled` plus the reason |

| Exception | Status |
|---|---|
| `WarehouseNotFoundException` | 404 |
| `ParticipantNotFoundException` | 404 |
| `InvalidEntryFeeException`, `InvalidEstimateException`, `InvalidIncrementException`, `BudgetExceededException` | 400 |
| `WarNotStockingException`, `WarNotOpenException`, `WarNotBiddingException`, `JoinCountdownFinishedException`, `AlreadyParticipantException`, `WarehouseFullException`, `RaiseWindowClosedException`, `ParticipantNotActiveException`, `AlreadyLeadingException`, `CountdownNotStartedException`, `NotEnoughPlayersException`, `NoLeaderException`, `InvalidWarStateTransitionException` | 409 |

## API

All six routes require a JWT. When the rate limiter is enabled (Compose enables it, the default `appsettings.json` does not), the three POST routes count against the per-user `hot-writes` bucket and an empty bucket answers 429, see [infrastructure.md](../infrastructure.md#per-user-rate-limits).

| Method and route | Request | Response | Handler |
|---|---|---|---|
| `GET /api/warehouses?limit=` | `limit` 1-100, required | 200 with `WarehouseSummaryDto` list: `Open` and `Bidding` wars, oldest first - tier, estimates, entry fee, current price, item count, players/max, timers; never `TotalValue` | `GetWarehousesQueryHandler` |
| `GET /api/warehouses/mine` | — | 200 with `MyWarehouseDto` list: every war the caller took part in, any status, newest first, at most 50 rows - tier, status, entry fee, current price (the price paid once `Settled`), item count, players, `BiddingEndsOn`, `IsLeader` (the win once `Settled`), `ParticipantState`, `CancellationReason` | `GetMyWarehousesQueryHandler` |
| `GET /api/warehouses/{id}` | `id` is `PublicWarehouseId` | 200 with `WarehouseDetailsDto`: the summary fields plus the caller's state (`IsParticipant`, `ParticipantState`, `IsLeader`), `CancellationReason`, the tier's raise `Increments` (empty when the tier is no longer configured), and after `Settled` the full `Manifest` (name, rarity, price per item); 404 for an unknown id | `GetWarehouseByIdQueryHandler` |
| `POST /api/warehouses/{id}/join` | empty body; the caller joins | 200 immediately; the fee lock is asynchronous - the client polls GET until `ParticipantState` turns `Active` or the participant disappears; 409 when full, already joined or the countdown finished | `JoinWarehouseWarCommandHandler` |
| `POST /api/warehouses/{id}/leave` | empty body | 200; removes the participant and requests the fee refund; 404 when not a participant, 409 after the countdown | `LeaveWarehouseWarCommandHandler` |
| `POST /api/warehouses/{id}/bids` | `{ increment }` from the tier's set | 200, the raise is applied synchronously with no saga because the budget is the already-locked entry fee. Domain guards answer 400 or 409 (a war whose tier is no longer configured allows no increment, so any raise answers 400 `InvalidIncrementException`), a caller who never joined the war answers 404 (`ParticipantNotFoundException`) and a lost write race answers 409 via the `Version` token | `PlaceWarehouseBidCommandHandler` |

## Events

| Direction | Event | Handler and effect |
|---|---|---|
| published | `WarehouseStockRequestedEvent` | written by `WarehouseKeeper` when it refills the pool: a new `Stocking` war plus the rolled rarity list in one save; consumed by Inventory, which quotes prices without creating items |
| consumed | `WarehouseStockedEvent` | `WarehouseStockedEventHandler` sums the quoted prices, rolls the public estimate through `EstimateGenerator`, opens the lobby and stores the manifest rows plus the inbox row in one save |
| published | `WarehouseEntryLockRequestedEvent` | written by `JoinWarehouseWarCommandHandler` in the same transaction as the new participant, whose `EntryRequestId` stores the request's `EventId`; consumed by Wallets, which locks the entry fee |
| consumed | `WarehouseEntryLockedEvent` | `WarehouseEntryLockedEventHandler` confirms the participant only when the reply's `RequestId` matches the stored `EntryRequestId` (and the countdown logic runs); when the war is no longer `Open`, the player already left or the id does not match, it emits `FundsUnlockRequestedEvent` instead, so an orphaned or stale lock always flows back |
| consumed | `WarehouseEntryLockRejectedEvent` | `WarehouseEntryLockRejectedEventHandler` frees the reserved seat only on a matching `RequestId`; a missing participant or a stale rejection is a valid outcome |
| published | `FundsUnlockRequestedEvent` | the refund path, reused from the auctions saga (its Wallets consumer tolerates a missing lock): on leave, on orphaned locks, for every active participant of a cancelled war and for the losers of a settled one |
| published | `WarehouseWonEvent` | written by the keeper when a war settles, carrying the winner, the final price and the full manifest; consumed by Wallets (`SpendLock`: the final price leaves the economy, the rest of the fee returns), which replies with `WarehouseSettledEvent` in the charging transaction; Inventory mints the manifest from that event via `Item.CreateWithPrice` at quoted prices, so money always moves before items |

Three of the events around a war also have a push route in the host's `PushRoutes`, and each nudge goes out when the event is handed off for delivery, before any consumer has run. `WarehouseWonEvent` (written by the keeper) broadcasts `WarehouseChanged` with the `warehouseId` to every connected player. `WarehouseEntryLockedEvent` and `WarehouseSettledEvent` (both written by Wallets) send `WalletChanged` to the player who paid or won. The stock, rejection and refund events have no route, so a lobby change such as a confirmed join still reaches the client through GET. The push mechanism is described in [messaging.md](messaging.md).

## The keeper

[`WarehouseKeeper`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) is a `BackgroundService` on a 1000 ms loop (the raise windows are 10 s, so the `AuctionCloser`'s 3 s cadence would be too coarse). Each cycle runs four sweeps, each saving its changes and outbox rows in one `SaveChangesAsync`: starts bidding where the countdown elapsed (or cancels a lobby that fell below the minimum), settles or cancels wars whose raise window expired, cancels lobbies and stocking wars older than `LobbyTimeout`, and refills the pool to `PoolSize` with freshly rolled tiers and rarities.

## Decisions

- The entry fee is the bid budget. A funds-lock round trip crosses two outbox hops and two delivery hops. Commits wake them, but the worst case is still four 3 s fallback polls, up to 12 s (see [ARCHITECTURE.md](../ARCHITECTURE.md)), which cannot be relied on inside a 10 s raise window. So the money is locked once, during the calm lobby phase, and every raise is a purely local aggregate operation bounded by `EntryFee`. The `Version` token resolves raise races, and the loser gets 409 and retries.
- Dedicated entry-lock events instead of reusing `FundsLockRequestedEvent`: the `FundsLockedEvent` reply has an in-process consumer in Auctions that would throw `AuctionNotFoundException` for a warehouse id and dead-letter the reply after five attempts. `FundsUnlockRequestedEvent` IS reused for refunds, because its only consumer tolerates a missing lock - which also makes redundant refunds safe, and the module prefers a redundant refund over a stranded fee.
- Anti-leak rule: everything public (entry fee, increments, the starting price of 0) derives only from the tier; only the estimates derive from the real value, and they pass through `EstimateGenerator`, which rolls a weighted deception variant, scales, rounds to tens and floors at 10.
- No pre-minting: Inventory cannot hold "nobody's" items (the unique index on `LockedForAuctionId` allows one item per auction id, there is no house user, `TransferTo` requires a locked item). Instead Inventory quotes prices on transient `Item.Create` results that are never saved, the manifest lives in `WarehousesStockItems`, and the real items are minted only at settlement from the event-carried manifest, idempotently through the inbox.
- The final price is a money sink: no seller exists, so `Wallet.SpendLock` consumes the winner's lock, returns the change and the price itself vanishes. Known limitation: the minted items can be sold to the shop at `OfficialPrice` (a money faucet), so if typical final prices stay below typical manifest values the wars print money; the deception variants and tier tuning are the levers to watch.
- Participants in `PendingLock` reserve a seat before paying, otherwise five concurrent joins could all pass the capacity check. A rejected lock frees the seat; a lock confirmed after the war moved on is refunded by the orphaned-lock branch.
- The own list (`GET /api/warehouses/mine`) is the participant rows themselves: nothing is deleted after settlement and a row disappears only on leave or a rejected fee lock, so no history table is needed. It is capped at 50 rows (`MaxRows` in the handler) like the own lists in Banking and Casino, and the detail carries the tier's increments so the client no longer mirrors the tier table.
- Wallets replies are matched to the participant by `EntryRequestId` (the request's `EventId`, echoed back as a defaulted `RequestId`) since 2026-11-01, the warehouse mirror of the auctions pending-bid correlation. Before it, a reply from a previous join could confirm a rejoined participant whose fee was never locked, or a stale rejection could remove a participant whose new lock had succeeded, stranding the fee forever. A mismatched confirmation is refunded, a mismatched rejection only writes its inbox row, and old payloads deserialize to `Guid.Empty`, which matches the backfilled default, so in-flight sagas kept working across the deploy.

Friends can be invited to a war through Profiles (`POST /api/profiles/warehouse-invites`): the invite is a pointer record in that module, reserves no seat, never touches this one, and the invitee joins through the normal `POST /api/warehouses/{id}/join`. See [profiles.md](profiles.md).

## Related documents

- [README.md](README.md) - backend overview, running, configuration, tests.
- [messaging.md](messaging.md) - outbox, inbox, retry policy.
- [wallets.md](wallets.md) - the entry-fee lock, `SpendLock` and the refunds.
- [inventory.md](inventory.md) - the price quoting and the settlement mint.
