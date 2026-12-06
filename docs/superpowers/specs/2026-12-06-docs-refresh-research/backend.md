# Docs refresh research: backend (2026-12-06)

Transcribed report of the backend research agent, run against branch `ui-ux` at `90f0baf`.
Working notes for `../2026-12-06-docs-refresh-design.md`. Re-verify every number and
line reference at write time. Code paths are under `Backend/src/`, docs under `docs/en/`,
diagrams under `docs/diagrams/src/`.

## 1. Divergences (most important first)

### High impact

1. The manual run path cannot build a working schema. `backend/README.md:71-79` lists 8
   `dotnet ef database update` commands, with no Profiles and no `DeliveryDbContext`.
   The host migrates 10 contexts (`AuctionServer.Api/Program.cs:224-233`). Anyone who
   follows the doc gets no `DeliveryMessages` table, so every delivery fails.
   `backend/README.md:57,59,92` also say "nine modules' migrations". `:146` correctly
   says ten contexts.
2. `backend/README.md:96` says `ConnectionStrings:DefaultConnection` has "no startup
   check". `Program.cs:60` throws `InvalidOperationException` at startup when missing.
3. The binding-failure contract is stale. `backend/README.md:130,136,142` say binding
   failures give an empty-body 400 in Production and a 500 in Development.
   `Program.cs:211` sets `ThrowOnBadRequest = true` in every environment.
   `Infrastructure/GlobalExceptionHandler.cs:18-23` returns the exception's own status
   with `{ "error": ... }`. `ARCHITECTURE.md:60` also leaves the
   `BadHttpRequestException` branch out.
4. "Every producer builds its rows with `OutboxMessage.From`" is false
   (`backend/messaging.md:21,144`).
   `Modules.Auctions/Application/Handlers/FundsLockedEventHandler.cs:54-60` builds the
   row by hand. The `Id` and `Type` values match what `From` would produce
   (`Shared.Infrastructure/Outbox/OutboxMessage.cs:19-24`), so behavior is the same and
   only the claim is wrong. It is the only hand-built row in `src`.
5. `Shared.Infrastructure` references contradict each other across docs.
   `ARCHITECTURE.md:32,39` say "the eight publishing modules" reference it.
   `backend/profiles.md:140` says Profiles is "the only module without a reference".
   All nine modules reference it (`Modules.Profiles/AuctionServer.Modules.Profiles.csproj:5`).
   Profiles uses it for the inbox (`ProfilesDbContext.cs:2`). `messaging.md:5,32` are correct.
6. No backend doc describes the rate limiter, and three say it does not exist.
   Added in `ddd3ce2` on 2026-11-04. Wired at `Program.cs:217,241`, after authorization,
   only when `RateLimiting:Enabled` is set (`RateLimitingOptions.cs:17-21`).
   `appsettings.json` has no section, so it is off by default. Global per-user token
   bucket with three classes, `writes`, `hot-writes` and `uploads`. GETs and anonymous
   calls are never limited (`RateLimitingExtensions.cs:28-81`). A rejection is 429 with
   `Retry-After` and `{"error":"Too many requests."}` (`:19-27`). Casino POSTs are
   `hot-writes` (`:73`), contradicting `ARCHITECTURE.md:330` and `backend/casino.md:130`.
   `ARCHITECTURE.md:57` says "five middlewares", missing `UseRateLimiter`.
   `backend/README.md:121-123` also omits `UseForwardedHeaders` and `UseCors`
   (`Program.cs:236-241`). `profiles.md:157` ("No rate limit on friend requests") is
   true only in the sense that there is no friend-specific limit.
7. The `FundsUnlockRequestedEvent` producer lists omit `AuctionCloser`. It emits the
   event for timed-out pending bids
   (`Modules.Auctions/Infrastructure/Background/AuctionCloser.cs:81`). Affected:
   `messaging.md:163`, `ARCHITECTURE.md:86`, and the `auctions.md:121-128` events table.
8. `inventory.md:106` says outbox row `Id` and `EventId` are "two different Guids".
   They are one Guid now (`SellItemToShopCommandHandler.cs:16-17` with `OutboxMessage.cs:21`).
9. Migration lists miss the `Add_Outbox_Lease` and `Tune_Outbox_Autovacuum` migrations.

   | Doc | Missing |
   |---|---|
   | `auctions.md:31` | `20261205122952_Tune_Outbox_Autovacuum` (doc names 13 of 14 files) |
   | `wallets.md:28` | `20261101143640_Add_Outbox_Lease`, `20261205123003_Tune_Outbox_Autovacuum` |
   | `inventory.md:29` | `20261101143637_Add_Outbox_Lease`, `20261205123024_Tune_Outbox_Autovacuum` |
   | `identity.md:28` | `20261205123013_Tune_Outbox_Autovacuum` |
   | `warehouses.md:29` | `20261205123035_Tune_Outbox_Autovacuum` |
   | `banking.md:31` | `20261101143646_Add_Outbox_Lease`, `20261205123046_Tune_Outbox_Autovacuum` |
   | `pawnshop.md:31` | `20261101143649_Add_Outbox_Lease`, `20261205123057_Tune_Outbox_Autovacuum` |
   | `casino.md:31` | `20261101143652_Add_Outbox_Lease`, `20261205123108_Tune_Outbox_Autovacuum` |

   Because of the Auctions one, `auctions.md`'s claim that
   `Add_Auction_Status_And_Item_Snapshot` is the only migration with raw SQL is also false.

### Medium

10. The Auctions chapter leaves out half the module's messaging. Its event-handler row
    and events table (`auctions.md:15,121-128`) omit `FundsLockedEventHandler`,
    `FundsLockRejectedEventHandler`, and the published `FundsLockRequestedEvent`,
    `FundsUnlockRequestedEvent` and `AuctionCancelledEvent` (`PlaceBidCommandHandler.cs:17`,
    `AuctionCloser.cs:81,104`). The closer's second sweep (`AuctionCloser.cs:88-109`,
    `PendingActivationTimeout` of 10 min at `:15`) is never described.
    `NoPendingBidException` (409, `AuctionExceptions.cs:19`) is missing from the
    exception table. `auctions.md:60` says `RejectPendingBid` has its own checks, but it
    has no status check (`Auction.cs:98-106`). `auctions.md:75` types `PendingBidAmount`
    as `numeric(18,2)`, the snapshot has plain `numeric` (`AppDbContextModelSnapshot.cs:63-64`).
11. `auctions.md:49` says Compose sets `Cache:Redis:ConnectionString`. `compose.yaml:201`
    sets only `Cache__Enabled`. The connection string comes from the OpenBao seed
    (`Infrastructure/vault/vault-init.sh:24`, with a password).
12. `auctions.md:138` says the k6 `visibility_lag` threshold is 8 s.
    `Infrastructure/k6/mixed.js:18` is `p(95)<9000`.
13. Table counts disagree. The code has 39 module tables plus `DeliveryMessages`, 40 in
    all, matching `STATE.md:13` and `ARCHITECTURE.md:21`. `ARCHITECTURE.md:240` says
    "thirty-nine tables" and its table at `:249-282` omits `DeliveryMessages`.
    `ARCHITECTURE.md:247` says "all nine DbContexts", there are ten (`Program.cs:181,224-233`).
14. `ARCHITECTURE.md:318` says `AuctionDbContext` "has no `ToTable`" for the outbox.
    The name is explicit now, `Configurations/OutboxMessageConfiguration.cs:10` passes
    `"OutboxMessages"` to `OutboxMessageModel.Configure`, which calls `ToTable`
    (`Shared.Infrastructure/Outbox/OutboxMessageModel.cs:10`). The missing prefix is
    still a real limitation, but the stated reason is stale.
15. "Inbox: yes, in both" for `AuctionFinishedEvent` is not quite true
    (`ARCHITECTURE.md:89`, `inventory.md:108`, `messaging.md:86-88`). Inventory returns
    before `ApplyOnceAsync` when there is a winner
    (`Modules.Inventory/Application/Handlers/AuctionFinishedEventHandler.cs:11`), and
    Wallets returns early when there is none (`Modules.Wallets/.../AuctionFinishedEventHandler.cs:12`).
16. `ARCHITECTURE.md:314` "Polling background services" omits `DeliveryProcessor`
    (`Program.cs:184`), `RabbitDeliveryConsumer` (`Program.cs:193`) and
    `TestAccountSeeder` (`TestAccount/TestAccountExtensions.cs:12`).
17. Docs list an `Inbox/` folder under module `Infrastructure/` that exists in no
    module. Affected: `backend/README.md:46`, `auctions.md:17`, `wallets.md:15`,
    `inventory.md:16`, `warehouses.md:16`, `banking.md:16`, `pawnshop.md:16`,
    `casino.md:16`, `profiles.md:17`. The mapping lives in
    `Infrastructure/Configuration(s)/ProcessedMessageConfiguration.cs`.
18. `backend/README.md` package and folder facts are stale. `:28` says every package is
    a 10.0.x release, but `AuctionServer.Api.csproj` has RabbitMQ.Client 7.2.2 (`:27`),
    OpenTelemetry 1.20.1 (`:18-22`), MediatR 14.2.0 and FluentValidation 12.1.1. `:11`
    omits RabbitMQ.Client, the five OpenTelemetry packages and
    Microsoft.Extensions.Caching.StackExchangeRedis 10.0.13 (`:17`). `:37` lists only
    `Authentication`, `Messaging` and `GlobalExceptionHandler.cs` under
    `Api/Infrastructure/`, omitting Caching, Gateway, Health, Observability, Push,
    RateLimiting, Secrets and TestAccount. `:35,110` describe `Backend/.env.example`,
    which does not exist. `:53` leaves Banking and Pawnshop out of the
    `Application/Command/` list. `:24` describes Api.Tests without its `Caching`,
    `Errors`, `RateLimiting`, `Secrets` and `TestAccount` folders.
19. `backend/README.md:160` says `Api.Tests` has 145 test methods. A grep for
    `[Fact]`/`[Theory]` counts 162. With 162 the total is 1059, matching `STATE.md:14`,
    while the README column sums to 1042. The offline/integration split was not re-measured.
20. `ARCHITECTURE.md:9,16,28` still say the Python bots are "planned" and the repo has
    "no bot code". `Bots/` has existed since 2026-11-19 (`STATE.md:19`).

### Low (from module subagents, spot-checked)

- Column types written as `text(n)` should be `character varying(n)`. Affected:
  `profiles.md:55,58,59,64`, `casino.md:68`, `banking.md:54,67`,
  `pawnshop.md:67,69,84`, `warehouses.md:54`. Also `warehouses.md:61-64` gives
  timestamps as `timestamp`, but they are `timestamp with time zone`.
- Small Profiles gaps. `profiles.md:94` misses the 304 Not Modified response
  (`ProfilesEndpoints.cs:147-156`). `:42` mentions an "endpoint filter" that does not
  exist, the body cap is set inline at `ProfilesEndpoints.cs:58-65`. `:113` and `:147`
  contradict unique usernames (`IdentityConfiguration.cs:12`).
- `identity.md:108` says only Wallets consumes `UserRegisteredEvent`. Wallets,
  Inventory and Profiles all consume it (`Api/Infrastructure/Messaging/IntegrationEventRecipients.cs:29-31`).
- Missing exceptions and status codes. Warehouses: `AlreadyParticipantException`,
  `WarehouseFullException` and `NoLeaderException`, all 409
  (`WarehouseExceptions.cs:23,25,49`), and a bid from a non-participant answers 404,
  not 400/409 (`:27`). Banking: repaying a `PendingApproval` loan answers 409
  (`Loan.cs:79-80`). Casino: 404 when there is no chip account, 409 for an invalid
  hand action.
- `wallets.md:28` says it holds "the only concurrency tests". Pawnshop, Banking,
  Casino, Identity and Profiles tests also use `DbUpdateConcurrencyException`.
- `banking.md:97` says every keeper sweep writes outbox rows. Only the two collection
  sweeps do (`BankKeeper.cs:93-117`).
- Could not verify: the saga latency figures ("3-9 s", "~6-9 s") in auctions, banking
  and warehouses, and casino's 10M-hand simulation numbers.

## 2. Undocumented backend features

- Rate limiter (see item 6). Only `STATE.md:9` mentions it, in a single phrase.
- Hand-built outbox row in `FundsLockedEventHandler.cs:54-60` (code inconsistency,
  owner's call, not changed).
- `Tune_Outbox_Autovacuum` migrations per module, plus `Tune_Delivery_Autovacuum`
  (`Shared.Infrastructure/Delivery/Migrations/20261205122925_Tune_Delivery_Autovacuum.cs`).
  `messaging.md:51,57` covers them, module chapters do not.
- Push routes per module. Banking, Pawnshop, Warehouses, Auctions and Wallets events
  reach browsers through `PushRoutes.cs:26-55`. Only `messaging.md` and
  `ARCHITECTURE.md` mention push. Module chapters do not.
- Market exchange. `AuctionActivated`, `BidPlaced`, `AuctionFinished` and
  `AuctionCancelled` also go to `auctionserver.market` (`MarketEvents.cs`,
  `RabbitTopology.cs:8`). `auctions.md:125` calls `AuctionActivatedEvent`
  "consumed by nobody".
- Host configuration sections with no row in the `backend/README.md:94-108` table:

  | Section | Defined in |
  |---|---|
  | `Messaging` | `MessagingOptions.cs:9-37`, default `InProcess` |
  | `Cache` | `Program.cs:69,157-170` |
  | `Auctions:ReadCache` | `Program.cs:68` |
  | `RateLimiting` | `RateLimitingOptions.cs` |
  | `Gateway` | `Program.cs:215` |
  | `Vault` | `VaultOptions.cs:5-11` |
  | `Observability` | `ObservabilityOptions.cs:5-9` |
  | `TestAccount` | `Program.cs:216` |

- `GrantItem` is in `inventory.md:11-12`, but the item lifecycle diagram omits it.

## 3. System facts sheet

Host `AuctionServer.Api`.
- Middleware order (`Program.cs:236-241`): ForwardedHeaders, ExceptionHandler, Cors,
  Authentication, Authorization, then RateLimiter (only when enabled).
- Auth: JwtBearer (default) plus the `ApiKey` scheme on `X-Api-Key` (`:73-82`).
  Policies `Bot` and `BotProvisioning` (`:84-92`).
- Non-business routes: `/openapi/v1.json` (`:243`), `/health`, `/health/live`,
  `/health/ready` (`Health/HealthEndpoints.cs:11-13`), `GET /api/push`
  (`Push/PushEndpoints.cs:16`).
- Business endpoints: 58 across the modules, 59 with push (grep of
  `Map(Get|Post|Put|Delete)` per `*Endpoints.cs`).

| Module | Prefix | DbContext | Outbox / inbox | Background services | Endpoints |
|---|---|---|---|---|---|
| Identity | `/api/users` (`IdentityEndpoints.cs:18`) | `IdentityDbContext` | `IdentityOutboxMessages` / none | OutboxProcessor | 5 |
| Wallets | `/api/wallets` (`WalletEndpoints.cs:18`) | `WalletDbContext` | `WalletsOutboxMessages` / `WalletsProcessedMessages` | OutboxProcessor | 4 |
| Auctions | `/api/auctions` (`AuctionEndpoints.cs:20`) | `AuctionDbContext` | `OutboxMessages` / `AuctionsProcessedMessages` | OutboxProcessor, `AuctionCloser` 3 s | 6 |
| Inventory | `/api/inventory` (`InventoryEndpoints.cs:18`) | `InventoryDbContext` | `InventoryOutboxMessages` / `InventoryProcessedMessages` | OutboxProcessor | 4 |
| Warehouses | `/api/warehouses` (`WarehouseEndpoints.cs:20`) | `WarehouseDbContext` | `WarehousesOutboxMessages` / `WarehousesProcessedMessages` | OutboxProcessor, `WarehouseKeeper` 1 s | 6 |
| Banking | `/api/bank` (`BankEndpoints.cs:18`) | `BankingDbContext` | `BankingOutboxMessages` / `BankingProcessedMessages` | OutboxProcessor, `BankKeeper` 5 s | 4 |
| Pawnshop | `/api/pawnshop` (`PawnshopEndpoints.cs:19`) | `PawnshopDbContext` | `PawnshopOutboxMessages` / `PawnshopProcessedMessages` | OutboxProcessor, `PawnshopKeeper` 5 s | 5 |
| Casino | `/api/casino` (`CasinoEndpoints.cs:22`) | `CasinoDbContext` | `CasinoOutboxMessages` / `CasinoProcessedMessages` | OutboxProcessor, `CasinoKeeper` 5 s | 8 |
| Profiles | `/api/profiles` (`ProfilesEndpoints.cs:35`) | `ProfilesDbContext` | none / `ProfilesProcessedMessages` | none | 16 |

- Each OutboxProcessor runs every 3 s, takes 20 rows per cycle and keeps processed
  rows for 7 days (`Shared.Infrastructure/Outbox/OutboxProcessor.cs:15-17,38`).
  There are 8 instances.
- The tenth context is `DeliveryDbContext` with the `DeliveryMessages` table
  (`Program.cs:181`). Total 40 tables plus `__EFMigrationsHistory`.

Host-level background services.
- `DeliveryProcessor`: one instance, 3 s (`Program.cs:184`).
- `RabbitDeliveryConsumer`: only with `Messaging:Transport=Rabbit`
  (`Program.cs:189-196`), prefetch 20 (`RabbitDeliveryConsumer.cs:44`).
- `TestAccountSeeder`: one-shot and opt-in (`TestAccountExtensions.cs:9-12`).

Shared projects.
- `Shared.Integration`: 38 integration events, all implementing
  `IIntegrationEvent : INotification` with `Guid EventId` (`Events/IIntegrationEvent.cs:5-8`).
  38 entries in `Messaging/IntegrationEventTypes.cs`, plus 2 payload records
  (`WarehouseStockItem`, `PawnshopStockItem`). Also `AppException`,
  `IIntegrationEventPublisher`, `TransportUnavailableException`, `OutboxMetrics`,
  `DeliveryMetrics` and `ValidationBehaviour`.
- `Shared.Infrastructure`: `Outbox/` (`OutboxMessage` with `From` at
  `OutboxMessage.cs:19`, `OutboxMessageModel`, `OutboxProcessor<TContext>`,
  `OutboxCourier`, registration), `Inbox/` (`ProcessedMessage`,
  `ProcessedMessageModel`, `InboxOperation`), `Delivery/` (`DeliveryMessage`,
  `DeliveryDbContext` plus 2 migrations, `DeliveryDispatcher`, `DeliveryCourier`,
  `DeliveryProcessor`, recipient registry). Referenced by all 9 modules.

External systems the backend talks to.

| System | Required? | Evidence |
|---|---|---|
| PostgreSQL | required (through PgBouncer in Compose) | `Program.cs:60` |
| RabbitMQ | optional | `Program.cs:189-196`. Direct exchange `auctionserver.events`, topic exchange `auctionserver.market`, queue `auctionserver.deliveries` (`RabbitTopology.cs:7-9`) |
| SeaweedFS over S3 | avatars only, 503 when unreachable | `AWSSDK.S3`, `Profiles:Storage:ServiceUrl`, `S3AvatarStorage.cs` |
| OpenBao | optional, config source at startup | `Program.cs:59`, `Secrets/VaultOptions.cs` |
| Redis | optional, fail-open L2 cache | `Program.cs:157-170` |
| OTLP collector | optional | `Observability/ObservabilityOptions.cs:5-9`, `Program.cs:214` |

Push (SSE).
- `GET /api/push` requires a JWT (`PushEndpoints.cs:16,30`).
- Heartbeat 15 s, buffer 64, 4 streams per user (`PushOptions.cs:5`).
- 18 event types routed (`PushRoutes.cs:26-55`), wired as the outer decorator
  (`Program.cs:257-262`).

## 4. Diagram verdicts

| Diagram | Verdict |
|---|---|
| `backend-01-request-pipeline` | Stale. No ForwardedHeaders, Cors or RateLimiter (`Program.cs:236-241`), routes only 4 of 9 modules, omits push and health. |
| `backend-auctions-01-auction-status-lifecycle` | Stale. `ApplyNewBid` no longer exists, bids go through `RequestBid`, `ConfirmPendingBid`, `RejectPendingBid` (`Auction.cs:66,84,98`), `EndsOn` extension happens at `RequestBid`. The closer's `Pending` to `Cancelled` transition (`AuctionCloser.cs:15-17,88-109`) is missing. |
| `backend-identity-01-authentication` | Stale. Shows `GET /api/wallets/{id}` as anonymous, but the route needs a JWT and returns `Forbid` for anyone but the owner (`WalletEndpoints.cs:20-26`). Leaves out anonymous `GET /api/auctions/{id}/bids` and `GET /api/profiles/{id}/avatar`, `/api/auctions/mine`, and every route of Warehouses, Banking, Pawnshop, Casino and Profiles. The claims (Name = Email, NameIdentifier, Role) are still right (`JwtTokenFactory.cs:28-30`). |
| `backend-inventory-01-item-status-lifecycle` | Stale. Missing `UnlockItem` on `AuctionCancelledEvent` (`AuctionCancelledEventHandler.cs:14`) and three creation paths: `CreateWithPrice` from Warehouse/Pawnshop events (`Item.cs:25`), the starter pack (`UserRegisteredEventHandler.cs:19`), `GrantItem` (`GrantItemCommandHandler.cs:11`). |
| `backend-messaging-01-outbox-to-inbox` | Mostly accurate. 18/38 push counts, queue name, prefetch 20 and 5 s requeue match. Two fixes: `Wallet.SpendLockedFunds` does not exist (use `SpendLock` or `ConsumeLock`, `Wallet.cs:126`), and the market exchange is still styled planned. |
| `backend-messaging-02-outbox-message-lifecycle` | Accurate. Backoff 20/40/80/160 s, dead above 5 attempts and the 30 s lease match `OutboxMessage.cs:28-37` and the courier. |
| `architecture-02-module-layering` | Stale. "37 records" should be 38. Profiles-to-SharedInfra edge missing. SharedInfra box lacks `Inbox/` and `Delivery/`. ApiInfra lacks Push, Rabbit, RateLimiting, Secrets and the rest. |
| `architecture-03-auction-creation-saga` | Stale. "MediatR Publish" straight to the handler, no `DeliveryDispatcher`/`DeliveryMessages`/`DeliveryProcessor` hop (ADR-011, `Program.cs:181-184`). Timing note counts outbox polls only. Closer's activation-timeout cancel missing. |
| `architecture-04-bid-and-funds-lock` | Stale. Same missing delivery hop. Also lacks `PendingBidRequestId`/`RequestId` matching (the mismatch path sends only the unlock), the `AuctionsBids` append on confirm, and the closer's 1-minute pending-bid timeout. |
| `architecture-05-close-and-settlement` | Stale. Same missing delivery hop. Ordering now comes from the recipient map and the return arrows point at AOP instead of the delivery processor. Settlement logic itself still correct. |
| `architecture-06-data-model` | Stale. 39 entities, no `DeliveryMessages`. Missing columns: `Auctions.PendingBidRequestId`/`PendingBidRequestedOn` (`AppDbContextModelSnapshot.cs:66`), `Wallets.RewardedLevel` (`WalletDbContextModelSnapshot.cs:77`), `ProfilesUserProfiles.IsPrivate` (`ProfilesDbContextModelSnapshot.cs:81`), `WarehousesParticipants.EntryRequestId` (`WarehouseDbContextModelSnapshot.cs:193`). `Users.Username` drawn without its unique index (`IdentityDbContextModelSnapshot.cs:117-118`). |

The agent did not audit `architecture-01-system-context` (outside its range, covered by
the top-level report).
