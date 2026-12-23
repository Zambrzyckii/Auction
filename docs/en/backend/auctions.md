# Auctions module

> English version. Polish 1:1 counterpart: [../../pl/backend/auctions.md](../../pl/backend/auctions.md)

`AuctionServer.Modules.Auctions` owns auctions and bids. It creates an auction as `Pending`, asks Inventory to lock the item, holds each bid as pending until Wallets confirms the funds, extends the end time with an anti-sniping window, closes expired auctions from a background service and announces the result to Wallets and Inventory. Writes go through EF Core, reads through Dapper, and the module exposes six endpoints under `/api/auctions`.

## Overview

| Area | Files |
|---|---|
| Endpoints | [`Presentation/AuctionEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Presentation/AuctionEndpoints.cs), request records `CreateAuctionRequest`, `PlaceBidRequest` |
| Commands | `Application/Commands/CreateAuction/` and `Application/Commands/PlaceBid/` (command, handler, validator each) |
| Queries | `Application/Queries/GetActiveAuctions/`, `GetAuctionById/`, `GetAuctionBids/` and `GetMyAuctions/` (query, Dapper handler, DTO each); the three anonymous queries implement `ICachedQuery`, the own list does not |
| Read cache | `Application/Caching/` (`IAuctionReadCache`, `ICachedQuery`, `CachingBehavior`), `Infrastructure/Caching/` (`HybridAuctionReadCache`, `PassThroughAuctionReadCache`, `AuctionCacheMetrics`) |
| Event handlers | `Application/Handlers/ItemLockedEventHandler.cs`, `ItemLockRejectedEventHandler.cs`, `FundsLockedEventHandler.cs` and `FundsLockRejectedEventHandler.cs` |
| Domain | [`Domain/Entities/Auction.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Domain/Entities/Auction.cs), `Domain/Enums/AuctionStatus.cs`, [`Domain/Exceptions/AuctionExceptions.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Domain/Exceptions/AuctionExceptions.cs) |
| Infrastructure | `Persistence/` (`AuctionDbContext`, `AuctionRepository`, `SqlConnectionFactory`), `Configurations/` (the entity, bid, outbox and inbox mappings, the inbox one in `ProcessedMessageConfiguration`), `Background/` (`AuctionCloser`), `Infrastructure/Migrations/` plus the top-level `Migrations/` |

[`AuctionModuleExtensions.AddAuctionModule`](../../../Backend/src/AuctionServer.Modules.Auctions/AuctionModuleExtensions.cs) registers `AuctionDbContext` with Npgsql, `ISqlConnectionFactory` as a singleton, `IAuctionRepository` as scoped, the two hosted services `OutboxProcessor<AuctionDbContext>` (through `AddOutboxProcessor`) and `AuctionCloser`, the open-generic `CachingBehavior` and the read-cache seam: `HybridAuctionReadCache` with its metrics when the host enables the cache, `PassThroughAuctionReadCache` otherwise; `MapAuctionEndpoints` maps the route group.

## Running

```bash
# from Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Auctions --startup-project src/AuctionServer.Api --context AuctionDbContext --output-dir Infrastructure/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Auctions --startup-project src/AuctionServer.Api --context AuctionDbContext
dotnet test tests/AuctionServer.Modules.Auctions.Tests                                                    # offline + integration (Docker)
dotnet test tests/AuctionServer.Modules.Auctions.Tests --filter "FullyQualifiedName!~IntegrationTests"   # offline only, as in the CI unit-tests job
```

The migrations are split between two folders. [`Migrations/`](../../../Backend/src/AuctionServer.Modules.Auctions/Migrations) holds `20260707073128_InitialAuctions` and the model snapshot `AppDbContextModelSnapshot.cs`, while [`Infrastructure/Migrations/`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Migrations) holds the fourteen later ones, `Sync_Auctions_Fix`, `Align_Auctions_With_Configuration`, `Add_EndsOn_And_ItemId_Index`, `Add_Auction_Version`, `Add_Outbox_DeadLetter_And_Backoff`, `Add_Auction_Status_And_Item_Snapshot`, `Add_Auctions_Inbox`, `Add_Auction_CreatedOn`, `Add_Auction_Pending_Bid`, `Add_Auctions_Bids`, `Add_Auction_Pending_Bid_Request`, `Add_Outbox_Lease`, `Add_Auction_Seller_Index` and `Tune_Outbox_Autovacuum`. Two of them contain raw SQL. `Add_Auction_Status_And_Item_Snapshot` is hand-edited to backfill `Status` from the old `IsClosed` flag, and `Tune_Outbox_Autovacuum` sets the autovacuum storage parameters of `OutboxMessages` (see [messaging.md](messaging.md)). New migrations must be created with `--output-dir Infrastructure/Migrations` to land next to the others.

## Configuration

The module receives the connection string, the read-cache TTLs and the cache switch from `AddAuctionModule`; everything else that shapes its behaviour is a constant in code:

| Rule | Value | Where |
|---|---|---|
| anti-sniping window | 30 s (`AntiSnipingWindow`) | `Auction.RequestBid` |
| closer interval and batch | every 3 s, up to 20 auctions | `AuctionCloser` |
| pending bid timeout | 1 min (`PendingBidTimeout`) | `AuctionCloser` |
| pending activation timeout | 10 min (`PendingActivationTimeout`) | `AuctionCloser` |
| outbox wakeup, fallback poll and batch | on commit, else every 3 s, up to 20 rows | `OutboxProcessor` |
| `EndsOn` accepted by the validator | at least now + 1 minute (`Auction.MinimumDuration`) and earlier than now + 30 days | `CreateAuctionCommandValidator` |
| `EndsOn` accepted by the entity | at least now + 1 minute (`Auction.MinimumDuration`) | `Auction.Create` |
| `StartingPrice` and bid `Amount` | greater than zero | validators and `Auction` |
| `limit` of `GET /api/auctions` | 1 to 100 | `AuctionEndpoints` |
| rows of `GET /api/auctions/mine` | at most 50 (`MaxRows`) | `GetMyAuctionsQueryHandler` |
| read-cache TTLs (`ListTtl`, `DetailTtl`, `BidsTtl`) | 2 s each by default, validated 1 to 60 s at startup | `Auctions:ReadCache` bound in the host, `ValidateReadCacheOptions` |
| cache on, L1 only or L1 plus Redis L2 | off by default. Compose sets only `Cache__Enabled`, and the Redis connection string (host, port and password) comes from the OpenBao seed `Infrastructure/vault/vault-init.sh` | the host's `Cache` section (`CacheOptions.Load`), passed into `AddAuctionModule` |

## Data model

The diagram shows the four statuses of an auction and the methods that move between them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-auctions-01-auction-status-lifecycle.dark.svg">
  <img alt="Auction status lifecycle diagram" src="../../diagrams/backend-auctions-01-auction-status-lifecycle.svg">
</picture>

`Activate`, `Cancel` and `CloseAuction` call `EnsureStatus` first, and so does `ConfirmPendingBid`, so an unexpected status throws `InvalidAuctionStateTransitionException` (409) instead of silently overwriting data. The bid path never changes the status and has three steps. `RequestBid` runs on `POST /bid`, stores the pending bidder, amount and request id, and extends `EndsOn` by 30 s when it falls inside the anti-sniping window. `ConfirmPendingBid` runs on `FundsLockedEvent`, moves the pending bid into `CurrentWinningUserId` and `CurrentPrice`, and throws `NoPendingBidException` (409) when nothing is pending. `RejectPendingBid` runs on `FundsLockRejectedEvent` or in the closer after one minute, and it has no status check, only the pending one. `RequestBid` has its own guards. A `Pending` auction throws `AuctionNotActiveException`, any other status than `Active` or an `EndsOn` in the past throws `AuctionClosedException`, and then come the price, seller, leader and pending-bid checks. The closer also cancels an auction that stays `Pending` for 10 minutes. The enum values are stored as integers and are part of the filtered unique index `"Status" IN (0, 1)` (`Pending` and `Active`), so renumbering `AuctionStatus` would change which auctions count as open.

| Column | Type | Notes |
|---|---|---|
| `AuctionId` | `integer` | primary key, identity column, never leaves the module |
| `PublicAuctionId` | `uuid` | unique; generated by `Guid.NewGuid()` in the entity; the id used in routes and events |
| `SellerUserId` | `uuid` | the Identity `PublicUserId` taken from the token, indexed (`IX_Auctions_SellerUserId`) for the own list |
| `ItemId` | `uuid` | the Inventory `PublicItemId`; unique while `Status IN (0, 1)` |
| `CurrentWinningUserId` | `uuid`, nullable | null until the first bid |
| `CurrentPrice` | `numeric(18,2)` | starts as `StartingPrice`, then the highest bid |
| `Status` | `integer` | `Pending = 0`, `Active = 1`, `Closed = 2`, `Cancelled = 3` |
| `ItemName`, `ItemRarity`, `ItemOfficialPrice` | `text`, `text`, `numeric(18,2)`, all nullable | the item snapshot copied by `Activate` from `ItemLockedEvent` |
| `CancellationReason` | `text`, nullable | the `Reason` of `ItemLockRejectedEvent`, or `Activation timed out` when the closer cancels the auction |
| `EndsOn` | `timestamptz` | extended by 30 s by late bids |
| `CreatedOn` | `timestamptz` | set on creation, and `AuctionCloser` cancels auctions that stay `Pending` for more than 10 minutes |
| `PendingBidderId`, `PendingBidAmount`, `PendingBidRequestId`, `PendingBidRequestedOn` | `uuid`, `numeric`, `uuid`, `timestamptz`, all nullable | the in-flight bid of the funds-reservation saga with its request id (the `EventId` of `FundsLockRequestedEvent`) and timestamp, cleared on confirm, reject or the closer's timeout. `PendingBidAmount` has no precision, unlike `CurrentPrice` |
| `Version` | `uuid` | concurrency token, regenerated by every mutating method |

The module also owns `AuctionsBids` — the append-only bid history (`Id`, `PublicAuctionId` indexed, `BidderUserId`, `Amount`, `PlacedOn`); a row is appended by `FundsLockedEventHandler` in the same `SaveChangesAsync` as `ConfirmPendingBid`, so only confirmed bids are recorded — plus `OutboxMessages` (its outbox, the only table without a module prefix) and `AuctionsProcessedMessages` (its inbox); the last two are described in [messaging.md](messaging.md).

## API

| Method and route | Auth | Request | Response | Handler |
|---|---|---|---|---|
| `GET /api/auctions?limit=N` | anonymous | `limit` query parameter, required, 1 to 100 | 200 with a list of `ActiveAuctionQueryDto`, `Active` auctions only, ordered by `EndsOn` | `GetActiveAuctionsQueryHandler` |
| `GET /api/auctions/mine` | JWT | — | 200 with a list of `MyAuctionQueryDto`, the caller's auctions in every status, newest `CreatedOn` first, at most 50 rows | `GetMyAuctionsQueryHandler` |
| `GET /api/auctions/{id}` | anonymous | — | 200 with `AuctionByIdQueryDto` for any status, 404 when unknown | `GetAuctionByIdQueryHandler` |
| `GET /api/auctions/{id}/bids` | anonymous | — | 200 with a list of `AuctionBidQueryDto` (`bidderUserId`, `amount`, `placedOn`), confirmed bids only, newest first; 404 when the auction is unknown | `GetAuctionBidsQueryHandler` |
| `POST /api/auctions` | JWT | `{ itemId, startingPrice, endsOn }` (`EndsOn` is a `DateTimeOffset`) | 201 `{ publicAuctionId }` with `Location: /api/auctions/{id}` | `CreateAuctionCommandHandler` |
| `POST /api/auctions/{id}/bid` | JWT | `{ amount }` | 200 with an empty body | `PlaceBidCommandHandler` |

The two anonymous DTOs carry the same ten fields, `PublicAuctionId`, `SellerUserId`, `CurrentWinningUserId`, `Status`, `CurrentPrice`, `EndsOn`, `ItemName`, `ItemRarity`, `ItemOfficialPrice` and `CancellationReason`, as two separate records, and `MyAuctionQueryDto` adds `CreatedOn` as an eleventh field; `Status` is returned by name because enums are serialized as strings, and every field name is camelCase in the JSON (`publicAuctionId`, `currentPrice`). The seller and the bidder are never taken from the body, only from the `NameIdentifier` claim.

| Exception | Status | Message |
|---|---|---|
| `InvalidBidException` | 400 | `Price must be higher than current price` |
| `InvalidStartingPriceException` | 400 | `Starting price must be higher than 0` |
| `AuctionClosedException` | 400 | `This auction is closed` |
| `CannotBidOwnItemException` | 400 | `Cannot bid own item` |
| `AlreadyHighestBidderException` | 400 | `Bidder is already the highest bidder` |
| `InvalidAuctionEndDateException` | 400 | `End date must be at least one minute in the future` |
| `AuctionNotActiveException` | 400 | `Auction is not active, current status: {status}` |
| `AuctionNotFoundException` | 404 | `Auction {id} not found` |
| `BidInProgressException` | 409 | `Another bid is already being processed` |
| `NoPendingBidException` | 409 | `Auction has no pending bid` |
| `AuctionAlreadyExistException` | 409 | `Auction already exist` (unique violation on insert, in practice the open-auction-per-item index) |
| `InvalidAuctionStateTransitionException` | 409 | `Cannot {action} an auction in status {status}` |

## Read path

Reads bypass EF Core. [`SqlConnectionFactory`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Persistence/SqlConnectionFactory.cs) creates an `NpgsqlConnection` from the module's connection string, and the query handlers run raw SQL with Dapper: [`GetActiveAuctionsQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetActiveAuctions/GetActiveAuctionsQueryHandler.cs) selects the ten DTO columns `FROM "Auctions" WHERE "Status" = @Active ORDER BY "EndsOn" LIMIT @Limit`, [`GetAuctionByIdQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetAuctionById/GetAuctionByIdQueryHandler.cs) selects the same columns `WHERE "PublicAuctionId" = @PublicAuctionId` with `QuerySingleOrDefaultAsync`, throwing `AuctionNotFoundException` on null, and [`GetMyAuctionsQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetMyAuctions/GetMyAuctionsQueryHandler.cs) selects the ten columns plus `"CreatedOn"` `WHERE "SellerUserId" = @SellerUserId ORDER BY "CreatedOn" DESC LIMIT @MaxRows` with the constant 50. Identifiers are quoted because EF Core created them in PascalCase; Dapper binds the columns to the DTO constructor position by position, checking that the i-th column name matches the i-th parameter, so the SELECT list must follow the record's parameter order, and the integer `Status` becomes the `AuctionStatus` enum.

Since phase four the three queries pass through a TTL cache before Dapper runs. Each query record implements [`ICachedQuery`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Caching/ICachedQuery.cs) with its key (`auctions:list:v1:{limit}`, `auctions:detail:v1:{id}`, `auctions:bids:v1:{id}`; `v1` is bumped when a DTO changes shape) and its TTL pick, the open-generic [`CachingBehavior`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Caching/CachingBehavior.cs) intercepts them in the MediatR pipeline after validation, and [`HybridAuctionReadCache`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Caching/HybridAuctionReadCache.cs) wraps `HybridCache` (in-process L1, Redis L2 when the host configures it, `Expiration == LocalCacheExpiration`, stampede protection built in). The wrapper is fail-open: a cache failure is logged, counted on the `AuctionServer.Auctions.Cache` meter (`auctions.cache.hits`, `.misses`, `.errors`) and answered from the database; a factory exception propagates uncached, so a 404 is never stored; a cancelled request rethrows without touching the database. With `Cache:Enabled=false` (the default outside Compose) the seam resolves to `PassThroughAuctionReadCache` and every read goes straight to Dapper. The own list stays outside the cache on purpose, because its key would have to carry the caller's id and a per-user list polled every 10 s gains nothing from a 2 s TTL, so `GetMyAuctionsQuery` does not implement `ICachedQuery` and `CachedQueryTests` pins that.

The consistency promise this buys: the three anonymous reads may be up to one TTL (2 s) behind the database, on top of the two outbox hops and two delivery hops that already delay a bid's visibility (woken by commits, at worst four 3 s fallback polls); writes never read the cache, the response of `POST /bid` stays authoritative, and a dead Redis degrades read latency, never correctness. No other read in the system is cached (Wallets balances and locks, Casino state, Inventory items, loans, the pawnshop, warehouses and profiles stay uncached by decision) and no command path touches `IAuctionReadCache`.

## Background services

[`AuctionCloser`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Background/AuctionCloser.cs) is a `BackgroundService` that runs three sweeps one after another every 3 s, each loading up to 20 auctions and saving once. The first closes auctions with `Status = Active` and `EndsOn` in the past. It calls `CloseAuction()` on each and adds an `AuctionFinishedEvent` outbox row whose `WinnerUserId` and `FinalPrice` are null when nobody bid. The second cancels auctions that stayed `Pending` for more than `PendingActivationTimeout` (10 minutes) because Inventory never answered the lock request. It calls `Cancel` with the reason `Activation timed out` and adds an `AuctionCancelledEvent` row, which lets Inventory release an item that may have been locked after all. The third rejects pending bids older than `PendingBidTimeout` (1 minute). It clears the pending fields with `RejectPendingBid` and adds a `FundsUnlockRequestedEvent` row that releases the funds that may have been locked, and a funds reply arriving later no longer matches the stored `PendingBidRequestId`, so it is answered with another unlock instead of confirming someone else's bid. An exception in one sweep, such as a `DbUpdateConcurrencyException` from a bid saved between the load and the save, fails the cycle. It is logged as `Auction closing cycle failed`, the remaining sweeps of that cycle are skipped, and everything repeats 3 s later with a fresh load. The module's `OutboxProcessor` is the shared implementation described in [messaging.md](messaging.md).

## Events

| Direction | Event | Where |
|---|---|---|
| published | `ItemLockRequestedEvent` | `CreateAuctionCommandHandler`, in the same `SaveChangesAsync` as the new auction |
| published | `FundsLockRequestedEvent` | `PlaceBidCommandHandler`, in the same `SaveChangesAsync` as the pending bid, with the request id as the `EventId` |
| published | `BidPlacedEvent` | `FundsLockedEventHandler`, once the funds are locked, with the previous winner and price for the unlock |
| published | `FundsUnlockRequestedEvent` | `FundsLockedEventHandler` when the reply does not match the pending bid or the auction is no longer `Active`, and `AuctionCloser` for a timed-out pending bid |
| published | `AuctionActivatedEvent` | `ItemLockedEventHandler`, with no recipient in the delivery map, only a push nudge and the market exchange |
| published | `AuctionFinishedEvent` | `AuctionCloser` |
| published | `AuctionCancelledEvent` | `AuctionCloser`, for an auction that stayed `Pending` too long |
| consumed | `ItemLockedEvent` | `ItemLockedEventHandler`, inbox `AuctionsProcessedMessages`, calls `Activate` |
| consumed | `ItemLockRejectedEvent` | `ItemLockRejectedEventHandler`, inbox `AuctionsProcessedMessages`, calls `Cancel` |
| consumed | `FundsLockedEvent` | `FundsLockedEventHandler`, inbox `AuctionsProcessedMessages`, compares `RequestId` with `PendingBidRequestId`. A mismatch only requests an unlock, an `Active` auction confirms the bid and appends the `AuctionsBids` row, and any other status rejects the pending bid and requests an unlock |
| consumed | `FundsLockRejectedEvent` | `FundsLockRejectedEventHandler`, inbox `AuctionsProcessedMessages`, calls `RejectPendingBid` only when `RequestId` matches |

`AuctionActivatedEvent` has an empty recipient list in `IntegrationEventRecipients`, so no module consumes it, but it is not unused. The host's push routes turn `AuctionActivatedEvent`, `AuctionFinishedEvent`, `BidPlacedEvent` and `AuctionCancelledEvent` into `AuctionChanged` nudges for every connected browser, and the first two also send `AuctionListChanged`. With the Rabbit transport the same four events are also published on the topic exchange `auctionserver.market`, which the market bots read ([messaging.md](messaging.md), [../bots/market-feed.md](../bots/market-feed.md)).

## Decisions

- An auction is created as `Pending` and becomes `Active` only after Inventory confirms the lock, so a listing never refers to an item the seller does not own or has already listed; the filtered unique index on `ItemId` backs the rule at the database level.
- The item name, rarity and official price are copied onto the auction at activation, so the read path never needs Inventory data and the listing survives later changes to the item.
- Reads use Dapper and raw SQL while writes stay on EF Core; the trade-off is recorded in [ADR-004](../adr/004-dapper-read-path-in-auctions.md).
- `Version` is regenerated by every mutating method, so the closer and a late bidder cannot both win: one of them gets `DbUpdateConcurrencyException`, surfaced as 409 or as a repeated closer cycle.
- A funds reply is matched to the pending bid by the request id (the `EventId` of `FundsLockRequestedEvent`, echoed back as `RequestId`), and the closer rejects pending bids older than one minute, so a dead or late funds-lock request can neither freeze the auction until `EndsOn` nor confirm a different bid.
- A bid is held as a pending bid until Wallets confirms the funds, so an uncovered bid never becomes the leader and only one bid per auction can be in flight (`BidInProgressException`). The price is that a bid becomes visible only after the whole saga, described step by step in [../ARCHITECTURE.md](../ARCHITECTURE.md#bidding-and-locking-funds).
- The read cache is TTL-only cache-aside behind the module-owned seam. Nothing invalidates on write, freshness is bounded by the 2 s TTLs, and the k6 `visibility_lag` threshold was raised to 8 s to price the bids TTL in, later to 9 s, and lowered to 3 s after the outbox wakeup (`p(95)<3000` in `Infrastructure/k6/mixed.js`). The alternatives and the off-against-on measurement are recorded in [ADR-009](../adr/009-hybrid-read-cache-in-auctions.md) and [../performance.md](../performance.md).

## Related documents

- [README.md](README.md) - backend overview, running, configuration, tests.
- [messaging.md](messaging.md) - outbox, inbox, retry policy.
- [inventory.md](inventory.md) - the other side of the item-lock saga.
- [wallets.md](wallets.md) - funds locking and settlement.
- [../performance.md](../performance.md) - the cache measured off against on.
- [../ARCHITECTURE.md](../ARCHITECTURE.md) - the three auction flows as sequence diagrams.
