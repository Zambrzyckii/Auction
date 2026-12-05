# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Scope

This file covers the .NET backend in `Backend/`. The Angular client lives in `Frontend/`
(`Frontend/CLAUDE.md`); `Bots/` is planned work with no code and may not exist in the tree yet.
`Infrastructure/` holds the nginx gateway, the telemetry
configuration and the k6 scenarios (`docs/en/infrastructure.md`).

The original design note (`AGENTS.md`) was deleted on 2026-08-15; the target architecture now lives in
`docs/en/VISION.md` and `docs/en/ARCHITECTURE.md`. Parts of it are not implemented yet;
see "Aspirational vs. implemented" below before trusting roadmap claims.

## Commands

All commands run from `Backend/`. Solution file is `AuctionServer.slnx` (XML solution format, .NET 10 SDK 10.0.301).
Projects live under `src/` (application code) and `tests/` (test projects).

```bash
dotnet build AuctionServer.slnx
dotnet run --project src/AuctionServer.Api        # http://localhost:5244 (https profile: 7009)
dotnet test AuctionServer.slnx                    # NOTE: starts Docker containers, see below
docker compose up -d                              # from the repo ROOT: nginx gateway on :8080 serving the Angular bundle in front of the API + postgres behind PgBouncer (host port 5436) + redis for the read cache + rabbitmq as the event transport (management UI on 127.0.0.1:15672) + openbao serving the api secrets; run ./Infrastructure/secrets/gen-secrets.sh once first, migrates at startup
```

### Tests

Eleven test projects: one per module (`tests/AuctionServer.Modules.<Module>.Tests`), `tests/AuctionServer.Shared.Infrastructure.Tests` for the shared outbox, inbox and delivery (the entity offline; the couriers, the dispatcher, the apply-once inbox operation and the delivery processor on Testcontainers) plus `tests/AuctionServer.Api.Tests`, which covers the host itself (observability options, the orphan-span sampler, the publisher decorator, outbox metrics, host smoke tests, the `Gateway` options and forwarded headers, the health endpoints, the `Vault` options and the vault configuration provider on a fake `HttpMessageHandler`, the `TestAccount` options, item catalog and registration) and, under `IntegrationTests/Gateway/`, runs the real gateway configuration (`Infrastructure/gateway/`, the dev overlay mounted as in `compose.yaml`) in an nginx container whose image `GatewayFixture` reads from the copied `Frontend/Dockerfile`, so the tests run the shipped gateway's nginx, in front of a traefik/whoami stand-in, so it needs Docker as well, and under `IntegrationTests/Secrets/` it proves the real AppRole login and policy contract on an `openbao/openbao` Testcontainer. Under `IntegrationTests/Sagas/` it also runs the two cross-module saga tests and the test-account seeder test on `SagaStage` (below):

- All nine mix offline unit tests (domain, validators) with Testcontainers integration tests under
  `IntegrationTests/` (repositories, event handlers, command and query handlers), each driven by a
  `<Module>PostgresFixture` collection fixture. **Require a running Docker daemon** and pull the pinned
  `postgres:16-alpine` (the `TestDatabase.Image` constant in `tests/AuctionServer.TestSupport`, the same version the
  Compose stack runs); each fixture applies the module's migrations with `MigrateAsync()` — for Auctions that is the
  first place the two-folder migration chain is applied from scratch. A bare `dotnet test`
  on the solution silently spins these containers up. The CI workflow (`.github/workflows/ci.yml`) keeps a Docker-free `unit-tests` job by
  running `Auctions.Tests` with `--filter "FullyQualifiedName!~IntegrationTests"`; the `~IntegrationTests` half
  runs in `integration-tests` next to the other ten projects. `Wallets.Tests`, `Identity.Tests` and `Profiles.Tests` additionally boot the whole
  host through a `WebApplicationFactory<Program>` fixture (`CustomApi`, in Profiles `ProfilesCustomApi`) that sets `ConnectionStrings__DefaultConnection`,
  `Jwt__Key` (Identity also `Bots__ApiKey`) as process env vars and migrates only its own module — the other modules'
  outbox processors log errors against missing tables; that noise is expected. `Profiles.Tests` also swaps
  `IAvatarStorage` for an in-memory fake via `ConfigureTestServices`, and its `S3AvatarStorageTests` start a real
  `chrislusf/seaweedfs:4.48` container through the generic `ContainerBuilder` (`ProfilesStorageFixture`), the first
  non-PostgreSQL Testcontainer in the suite.

`tests/AuctionServer.TestSupport` is a shared library, not a test project: it holds `TestDatabase.Image` and
`SagaStage<TEntryPoint>`, the fixture behind the saga tests. The stage starts one PostgreSQL container and boots the
host through `WebApplicationFactory` with `UseSetting` (no process-wide environment variables) and
`Database:MigrateOnStartup=true`, so all nine contexts migrate and the background services run against complete
tables. `WaitForOutboxQuietAsync` polls the eight outbox tables until no pending rows remain; with
`fastForwardRetries: true` it keeps pulling future `NextAttemptOn` values back to now, so the five retry attempts and
the dead-lettering of a poisoned row take seconds instead of minutes. The stage never publishes anything itself — all
delivery stays with the real `OutboxProcessor`s, because their bookkeeping is part of what the saga tests assert.

Run one project / one test:

```bash
dotnet test tests/AuctionServer.Modules.Auctions.Tests
dotnet test tests/AuctionServer.Modules.Auctions.Tests \
  --filter "FullyQualifiedName~AuctionTests.ApplyNewBid_WhenAmountIsHigher_ShouldUpdateCurrentPrice"
```

### EF Core migrations

Each module owns its own `DbContext` and its own migrations, so `--project` / `--startup-project` / `--context`
are always required. `dotnet ef` 10.0.9 is installed globally.

```bash
dotnet ef migrations list --project src/AuctionServer.Modules.Wallets \
  --startup-project src/AuctionServer.Api --context WalletDbContext --no-connect

dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Auctions \
  --startup-project src/AuctionServer.Api --context AuctionDbContext \
  --output-dir Infrastructure/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Inventory \
  --startup-project src/AuctionServer.Api --context InventoryDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Wallets \
  --startup-project src/AuctionServer.Api --context WalletDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Warehouses \
  --startup-project src/AuctionServer.Api --context WarehouseDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Banking \
  --startup-project src/AuctionServer.Api --context BankingDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Pawnshop \
  --startup-project src/AuctionServer.Api --context PawnshopDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Casino \
  --startup-project src/AuctionServer.Api --context CasinoDbContext \
  --output-dir Infrastructure/Persistence/Migrations
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Profiles \
  --startup-project src/AuctionServer.Api --context ProfilesDbContext \
  --output-dir Infrastructure/Persistence/Migrations
```

`--output-dir` matters for Auctions: the module has **two** migration folders. `Migrations/` holds the initial
migration plus `AppDbContextModelSnapshot.cs` (legacy name — it is annotated `[DbContext(typeof(AuctionDbContext))]`),
while `Infrastructure/Migrations/` holds every later migration (`Sync_Auctions_Fix` … `Add_Auction_Status_And_Item_Snapshot`,
`Add_Auctions_Inbox`, `Add_Auction_CreatedOn`, `Add_Auction_Pending_Bid`, `Add_Auctions_Bids`, `Add_Auction_Pending_Bid_Request`,
`Add_Outbox_Lease`, `Add_Auction_Seller_Index`) and has no snapshot. EF finds both because it
scans the whole assembly, but the default output dir is `Migrations/`, so new migrations land in the old folder
unless you pass `--output-dir`. Wallets is consistent: everything under `Infrastructure/Persistence/Migrations/`
(`Initial_Wallets`, `Add_Wallets_Inbox`, `Add_Wallets_Outbox`, `Add_Wallets_Funds_Locks`).

Identity keeps its migrations under `Infrastructure/Persistence/Migrations/` (same layout as Wallets). Its outbox
rows live in its own `IdentityOutboxMessages` table — table names must be globally unique because all modules
share one schema. Inventory follows the same layout (snapshot `InventoryDbContextModelSnapshot.cs`):
`Initial_Inventory` creates `InventoryItems` and `InventoryOutboxMessages`, `Add_Item_LockedForAuctionId` and
`Add_Inventory_Inbox` (`InventoryProcessedMessages`) follow. Warehouses uses the Wallets layout as well:
`Initial_Warehouses` (wars, stock items, outbox, inbox), `Add_Warehouses_Lobby` (participants table plus
`CancellationReason`) and `Add_Warehouse_Participant_Request` (`EntryRequestId` on participants, backfilled with
`Guid.Empty`), `Add_Outbox_Lease` and `Add_Warehouse_Participant_User_Index` under `Infrastructure/Persistence/Migrations/`. Pawnshop uses the same layout with
`Initial_Pawnshop` (shops, outbox, inbox), `Add_Pawnshop_Bot` (bot snapshot columns), `Add_Pawnshop_Stock` (pending
stock-request columns plus `PawnshopStockItems`) and `Set_Pawnshop_Stock_Rate_Precision` (`numeric(5,4)` for
`PendingStockPayoutRate`). Casino follows the same layout with `Initial_Casino` (chip accounts, purchases, outbox,
inbox), `Add_Casino_Roulette` (spins plus the owned bets table) and `Add_Casino_Blackjack` (hands with `integer[]`
card columns). Profiles follows the same layout with `Initial_Profiles` (profiles, inbox — the module has no
outbox), `Add_Profiles_Socials` (owned social links), `Add_Profiles_Avatars` (avatar columns),
`Add_Profiles_Friendships` (friendships with the unique canonical pair index),
`Add_Profiles_Warehouse_Invites` (invites with the unique triple index) and `Add_Profiles_Privacy` (the `IsPrivate`
column). `Add_Auction_Status_And_Item_Snapshot` is the one
hand-edited migration: it adds `Status`, backfills it from `IsClosed` with raw SQL and only then drops the column,
so pre-existing open auctions stay `Active` instead of falling back to the `Pending` default — keep that order if you
ever regenerate it.

All contexts share **one physical database**: `Program.cs` passes the same connection string to every module,
and `SqlConnectionFactory` uses it too. Module isolation is a discipline, not a schema boundary — and since no
context overrides `MigrationsHistoryTable`, they also share a single `__EFMigrationsHistory` table.

### Configuration

`appsettings.json` has **no** `ConnectionStrings` section. `AuctionServer.Api/Program.cs:51` reads
`DefaultConnection` and fails fast with `InvalidOperationException` when it is missing (until 2026-10-23 the
null went through with `!` and every database call failed later). The connection string comes from User Secrets
(`UserSecretsId` `577a6cdc-…` in `AuctionServer.Api.csproj`), from the
`ConnectionStrings__DefaultConnection` environment variable or, in the Compose stack, from OpenBao: the
fail-fast `Vault` section (default `Enabled=false`, so `dotnet run` and the tests never need a vault) makes
`AddVaultConfiguration` (`Api/Infrastructure/Secrets/`) log in with AppRole and add the secrets as the LAST
configuration source, so vault values win over environment variables (ADR-014). Rotation is restart-only, and
the runbook is `docs/en/operations.md`.

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<npgsql-connection-string>" \
  --project src/AuctionServer.Api
dotnet user-secrets set "Jwt:Key" "<random-string-min-32-chars>" --project src/AuctionServer.Api
dotnet user-secrets set "Bots:ApiKey" "<random-string>" --project src/AuctionServer.Api
```

`Jwt:Key` is equally mandatory and equally absent from `appsettings.json` (only `Jwt:Issuer`/`Jwt:Audience` live
there). Without it the app **starts fine but every request 500s**: `JwtBearerOptions` initialize lazily on the
first request and `Encoding.UTF8.GetBytes(null)` throws (`Program.cs:64`). Supply it via user secrets or the
`Jwt__Key` environment variable. `Wallets:StartingFunds` (not a secret — lives in `appsettings.json`) has a startup fail-fast:
`Program.cs:52` throws `InvalidOperationException` when it is missing and `AddWalletsModule(connectionString, startingFunds)`
throws `ArgumentOutOfRangeException` when it is `<= 0`. The whole `Warehouses` section (tiers, estimates, pool and
timing knobs, bound to `WarehousesOptions`) has the same fail-fast at `Program.cs:54`.
The whole `Banking` section (penalty rate, retry interval, both timeouts and the loan offers, bound to `BankingOptions`)
has the same fail-fast in `Program.cs`; `AddBankingModule` validates the values (offers non-empty and unique, timeouts
`>= 10 min`).
The whole `Pawnshop` section (premises price and turnover threshold, stock sell delay, both timeouts and the bot tiers,
bound to `PawnshopOptions`) has the same fail-fast in `Program.cs`. `AddPawnshopModule` validates the values (tiers
non-empty with unique names and rarities, `PayoutRate` within `[0.01, 1)`, timeouts `>= 10 min`).
The whole `Casino` section (purchase timeout, roulette and blackjack table limits and the hand timeout, bound to
`CasinoOptions`) has the same fail-fast in `Program.cs`. `AddCasinoModule` validates the values (nested `Roulette`
and `Blackjack` sections present, whole-number bet limits with `1 <= MinBet <= MaxBet`, `MaxBetsPerSpin` within
`[1, 50]`, `HandTimeout` within `[30 s, 1 d]`, `PurchaseTimeout >= 10 min`).
The whole `Profiles` section (avatar size limit, invite lifetime and the SeaweedFS storage endpoint, bound to
`ProfilesOptions`) has the same fail-fast in `Program.cs`. `AddProfilesModule` validates the values (all three
subsections present, `MaxBytes` within `[1 KiB, 5 MiB]`, `Lifetime >= 1 min`, `ServiceUrl` an absolute http or
https url — the scheme check matters because `Uri.TryCreate` parses `seaweedfs:8333` as a valid absolute uri —
and a bucket name of 3-63 characters). The compose file overrides `Profiles__Storage__ServiceUrl` to
`http://seaweedfs:8333`; without a reachable SeaweedFS only the avatar endpoints fail (503), the host starts fine.
`Jwt:Key` still has no startup check, and neither has `Bots:ApiKey` (secret — user-secrets or `Bots__ApiKey`):
it is read into the `ApiKey` scheme at `Program.cs:68-69`; when missing the app starts and `POST /api/users/bots` answers 401.
The optional `Gateway` section (`Enabled`, `TrustedNetworks`) is off when absent. Enabled, `GatewayOptions.Load` fails fast
on an empty list and on any entry that is not a canonical CIDR (`172.16.80.1/24` is rejected with the canonical form in the
message), and `AddGateway` (`Program.cs:169`) sets `ForwardedHeadersOptions.KnownIPNetworks` to exactly those networks, so
`app.UseForwardedHeaders()` (`Program.cs:187`, the first middleware) honours `X-Forwarded-For` and `X-Forwarded-Proto`
from them only. The root `compose.yaml` enables it for the `edge` network `172.16.80.0/24`, where the nginx gateway
(`Infrastructure/gateway/nginx.conf`) is the only published service and the API has no port of its own
(`compose.debug.yaml` publishes it on `127.0.0.1:8081`). Health is split by tags in `MapHealthEndpoints`
(`Program.cs:194`), where `/health/live` runs no checks, `/health/ready` runs the checks tagged `ready` (the database
check registered at `Program.cs:163`) and `/health` runs all of them.
The optional `Cache` section is off when absent. `CacheOptions.Load` fails fast when `Enabled` is true and a present
`Cache:Redis` section carries an empty `ConnectionString`; enabled, the host calls `AddHybridCache()` (L1) and, with
Redis configured, `AddStackExchangeRedisCache` (`AbortOnConnectFail=false`, 500/300 ms timeouts, instance name
`auctionserver:`). `Auctions:ReadCache` (three TTLs, default 2 s each) binds without fail-fast — the on/off switch
lives in `Cache` — but `AddAuctionModule` rejects TTLs outside 1-60 s. The root `compose.yaml` sets both keys and
runs `redis:7.2-alpine` without an api dependency, because a missing Redis only degrades read latency (fail-open).
The optional `TestAccount` section is off when absent, and `appsettings.json` has none. Enabled, `TestAccountOptions.Load`
fails fast on an empty `Email`, `Username` or `Password`, on `Funds` at or below zero and on `Copies` outside 1-5.
`AddTestAccount` (`Program.cs:216`) then registers `TestAccountSeeder`, a one-shot `BackgroundService` in
`Api/Infrastructure/TestAccount/`. It sends `GetUserIdByEmailQuery` and registers the player through `RegisterCommand`
when the e-mail is unknown, waits up to two minutes for the wallet that `UserRegisteredEvent` creates, sends
`AddFundsCommand` with `Funds` whenever `AvailableFunds` is below `Funds` and grants through `GrantItemCommand` every
catalog item the player holds fewer than `Copies` times. `AddFunds` counts toward turnover, so the 10,000,000 in
`compose.tester.yaml` lifts the account to level 100 on the first start. `TestAccountCatalog` mirrors the 160 bot item
names with their 20 rarity locks (`Bots/src/auction_bots/fleet/archetypes.py` and `policies/stock.py`), spreads the
other 140 names evenly over the four rarities and adds the eleven `Warehouse`, `Pawned` and `Crafted` family names,
171 items in all. A failed seed is logged, never stops the host and is retried only on the next start.
`RegisterCommandValidator` checks the credentials only at seeding, so invalid ones show up as that log entry rather
than as a startup failure. Only `compose.tester.yaml` enables the section.

The legacy `Backend/.env` / `.env.example` pair (`DB_USER`, `DB_PASSWORD`) was deleted in phase six: nothing
ever read it. Secrets for the Compose services now come from the gitignored `Infrastructure/secrets/` files
(generated by `gen-secrets.sh`), and `compose.yaml` holds no secret values, only references (ADR-014).

The root `compose.yaml` runs the host with `Database__MigrateOnStartup=true`: `Program.cs` then applies all nine
contexts' migrations between `Build()` and `Run()`, before the outbox processors start, through PgBouncer like
every other query. The flag defaults to `false` in `appsettings.json`, so `dotnet run` and the test fixtures
keep migrating explicitly.

No `.editorconfig`, `Directory.Build.props` or `global.json` exists, and no formatter/linter is configured.
`AuctionServer.sln.DotSettings.user` is per-user Rider state, not a shared standard.

## Architecture

Modular monolith on .NET 10 + PostgreSQL. One module = one `.csproj`, internally split into
`Presentation` / `Application` / `Domain` / `Infrastructure`.

```
AuctionServer.Api                  host: DI wiring, endpoint mapping, GlobalExceptionHandler, JWT + ApiKey schemes
AuctionServer.Modules.Auctions     auctions & bidding, item-lock and funds-lock sagas; CQRS — EF Core writes, Dapper reads
AuctionServer.Modules.Wallets      virtual funds with a per-bid lock ledger and player transfers with an append-only history, settlement inbox + outbox; CQS — EF Core for both
AuctionServer.Modules.Identity     register/login/refresh/logout/bot provisioning (BCrypt, JWT with name/id/role claims, rotated refresh tokens, 24 h bot tokens)
AuctionServer.Modules.Inventory    items/crafting/shop + bot-only mint and a config-driven starter pack on registration; locks items for auctions, transfers them to the winner
AuctionServer.Modules.Warehouses   warehouse wars: server-stocked pool, hidden manifest, entry-fee lock saga, 10 s raise windows, settlement burns the final price; CQS — EF Core for both
AuctionServer.Modules.Banking      bank loans: fixed offers gated by lifetime wallet turnover, grant and collection sagas with Wallets, one repayment at maturity pulled by BankKeeper, one-time overdue penalty with retries; CQS — EF Core for both
AuctionServer.Modules.Pawnshop     pawnshop: turnover-gated premises, one bot slot on an upgrade-only ladder, goods spawned through Inventory quotes, auto-sold for a share of the price by PawnshopKeeper or withdrawn to Inventory at full price, CQS with EF Core for both
AuctionServer.Modules.Casino       casino: wallet money exchanged 1:1 for chips through a purchase saga, european roulette and blackjack played synchronously on the chip balance, cash-outs excluded from turnover, CQS with EF Core for both
AuctionServer.Modules.Profiles     player profiles: username snapshot + turnover-driven level mirrored from Wallets events, avatars in SeaweedFS behind IAvatarStorage, social links, friends, warehouse invites; the first consume-only module (inbox, no outbox, no background services)
AuctionServer.Shared.Integration   shared contracts: integration events + AppException, the only contact surface between modules
AuctionServer.Shared.Infrastructure shared messaging implementation: outbox (OutboxMessage, OutboxProcessor<TContext>, OutboxCourier), inbox (ProcessedMessage, InboxOperation.ApplyOnceAsync) and delivery (DeliveryDispatcher, DeliveryProcessor)
```

### Module wiring pattern

Each module exposes two static extension classes; the host calls both, and beyond them it still knows each
module's options types, MediatR assembly and `DbContext` (the per-module registrations below and the startup
migration loop):

- `<Module>ModuleExtensions.Add<Module>Module(services, connectionString)` — registers the `DbContext` and
  repositories (`AuctionModuleExtensions.cs:12`, `WalletModuleExtensions.cs:10`). Auctions additionally takes the
  read-cache options and the cache switch, Wallets the starting funds, Inventory the starter-item list and Warehouses
  its whole options section; each lands in a singleton options record.
- `<Module>Endpoints.Map<Module>Endpoints(app)` — minimal-API `MapGroup("/api/<module>")` with handlers that only
  build a MediatR message and `sender.Send(...)`, no logic in the endpoint
  (`Presentation/WalletEndpoints.cs:13`, `Presentation/AuctionEndpoints.cs:13`) — with two known exceptions, the
  inline `limit` range guards in `AuctionEndpoints.cs:24` and `WarehouseEndpoints.cs:24` sitting outside the
  FluentValidation pipeline.

MediatR and FluentValidation are registered per module assembly in `Program.cs:81-142` — each module gets its own
`AddValidatorsFromAssembly(...)` plus an `AddMediatR(...)` block that also re-adds the shared
`ValidationBehaviour<,>` open behavior (MediatR 14 deduplicates repeated `AddOpenBehavior` registrations, so this
is safe). Adding a module means adding both lines — assembly scanning is not automatic. MediatR 14 is commercial
(Lucky Penny): no `LicenseKey` is configured, so the host logs a license warning at startup, which the vendor
explicitly allows for development and testing; production use requires a key (config `LicenseKey` or the
`MEDIATR_LICENSE_KEY` env var).

### Cross-module communication

Modules never join across each other's tables. A publishing module writes the event into its own outbox table in
the same `SaveChangesAsync` as the state change (e.g. `PlaceBidCommandHandler` → `OutboxMessages`,
Identity's `RegisterCommandHandler` → `IdentityOutboxMessages`). Each publishing module runs its own instance of
the shared `OutboxProcessor<TContext>` (`Shared.Infrastructure`, registered through `AddOutboxProcessor<TContext>(moduleName)`,
3 s cycle), which claims up to 20 due rows with a 30 s lease (`OutboxCourier.ClaimAsync`: one `UPDATE ... FOR UPDATE
SKIP LOCKED ... RETURNING *` statement, safe behind PgBouncer), hands them — raw `Type` + JSON `Content` — to
`IIntegrationEventPublisher` (`Shared.Integration/Messaging/`) and once an hour deletes rows processed more than
7 days ago. Every outbox table and `DeliveryMessages` pin `autovacuum_vacuum_scale_factor = 0.0,
autovacuum_vacuum_threshold = 1000` through the `Tune_*_Autovacuum` migrations, because the processed-update
leaves dead entries at the front of the pending index and the default 20 % threshold grows with the retained
rows (issue #17, measured in `docs/en/performance.md`). The processors know nothing about the transport.
The host picks the transport from the fail-fast `Messaging` section (`MessagingOptions`, default `InProcess`, the
compose stack runs `Rabbit`) and registers `InProcessEventPublisher` or `RabbitEventPublisher`
(`AuctionServer.Api/Infrastructure/Messaging/`) behind two decorators built once by the `Decorate` local function at
the end of `Program.cs`: the outer `PushEventPublisher` (`Infrastructure/Push/`, ADR-016) forwards a browser nudge after
a successful hand-off, the inner `InstrumentedEventPublisher` measures each hand-off. The Rabbit publisher sends a persistent message per outbox row to the durable exchange
`auctionserver.events` (metadata in the AMQP `MessageId`/`Type` properties, body = the raw event JSON) and awaits the
publisher confirm, so the outbox row is marked processed only once the broker has it on disk; `RabbitDeliveryConsumer`
(manual acks, prefetch 20, nack+requeue after a 5 s cooldown) then feeds the same dispatcher, and the four public
auction events additionally go out on the topic exchange `auctionserver.market` (`MarketEvents` allowlist) for the
future bots (ADR-013). Whatever the transport, delivery converges on `DeliveryDispatcher.AcceptAsync`
(`Shared.Infrastructure/Delivery/`), which writes one `DeliveryMessages` row per recipient taken, order included, from
the host's explicit `IntegrationEventRecipients` map. The outbox row is marked processed when `PublishAsync` returns,
which on the in-process transport is that hand-off and on Rabbit the broker confirm. The
single `DeliveryProcessor` (3 s cycle, leased claims like the outbox courier) resolves the CLR type through the
`IntegrationEventTypes` registry and invokes that one recipient's `INotificationHandler<>` implementation in the
module's Application layer; retries and dead letters live per recipient on the delivery row.

**Adding an integration event means registering it in `IntegrationEventTypes` and in the host's
`IntegrationEventRecipients` map** — a type missing from either throws `NotSupportedException`, so the row retries
and dead-letters instead of being delivered.
The outbox row `Id` and the event's `EventId` are the same Guid by convention (`AuctionCloser.cs`,
`PlaceBidCommandHandler.cs`, `CreateAuctionCommandHandler.cs`, `RegisterCommandHandler.cs`). The reply handlers mint
a fresh Guid for the reply they emit and use it as both the reply row `Id` and the reply's `EventId` (all 14 reply
sites, for example `var replyId = Guid.NewGuid()` in `ItemLockRequestedEventHandler.cs`), and the reply is correlated
with its request through the dedicated `RequestId` fields, as ADR-012 has described since `82d0e00`.

Active event flows:

- `UserRegisteredEvent` → Wallets creates the wallet credited with `WalletsOptions.StartingFunds` (`UserRegisteredEventHandler.cs:14`), Inventory grants the starter pack and Profiles creates the profile with the `Username` snapshot (the event's `Username` is a defaulted parameter, so pre-field payloads deserialize to null and Profiles falls back to `Player`).
- **Player levels** (Wallets → Profiles): the counting branch of `Wallet.Credit` calls `AwardLevelRewards` (`PlayerLevels`: level `n` at `1000*n^2` turnover, reward `10*n^2` added straight to `AvailableFunds`, cap 100), and the overridden `WalletDbContext.SaveChangesAsync` drains each tracked wallet's pending level-ups into one coalesced `PlayerLevelledUpEvent` outbox row (fresh Guid as both row `Id` and `EventId`) before the base save. Profiles' `PlayerLevelledUpEventHandler` applies the absolute level monotonically, so reordered retries cannot regress a profile. Profiles publishes nothing back.
- **Funds-reservation saga** (choreography, mirror of the item-lock saga): `PlaceBidCommandHandler` stores the bid
  via `Auction.RequestBid` as `PendingBidderId`/`PendingBidAmount` plus `PendingBidRequestId`/`PendingBidRequestedOn`
  (the request's `EventId` and timestamp; one pending bid per auction, 409
  `BidInProgressException`; `EndsOn` extended by the anti-sniping window at request time) and writes
  `FundsLockRequestedEvent` → Wallets' `FundsLockRequestedEventHandler` calls `Wallet.LockFunds(auctionId, amount)`,
  adding an `Active` row to the per-bid `FundsLock` ledger (owned collection, table `WalletsFundsLocks`), and
  replies `FundsLockedEvent` or, on insufficient funds / duplicate lock, `FundsLockRejectedEvent`, both echoing the
  request's `EventId` as a defaulted `RequestId` → Auctions' `FundsLockedEventHandler` matches the reply against
  `PendingBidRequestId`: on a match it runs `ConfirmPendingBid` and emits `BidPlacedEvent` (now meaning "bid
  confirmed", carrying the previous leader), or, when the auction stopped being `Active`, runs `RejectPendingBid`
  and emits `FundsUnlockRequestedEvent`; an unmatched (stale) reply only emits the unlock and leaves the pending bid
  alone, and `FundsLockRejectedEventHandler` clears the pending bid only on a matching `RequestId`. `BidPlacedEvent` →
  Wallets releases the previous leader's lock (`ReleaseLock`, amount from the ledger); `FundsUnlockRequestedEvent`
  → Wallets releases the late lock, treating a missing lock as a valid outcome. `AuctionCloser` rejects pending bids
  older than `PendingBidTimeout` (1 min) with the same unlock, so a dead lock request cannot freeze the auction.
  A bid becomes visible after ~3-9 s (two outbox polls).
- **Auction creation saga** (choreography, no orchestrator): `CreateAuctionCommandHandler` stores the auction as
  `Pending` and `ItemLockRequestedEvent` in one transaction → Inventory's `ItemLockRequestedEventHandler` loads the
  item through `GetUserItemAsync` (ownership + existence), calls `Item.LockForAuction(publicAuctionId)` and replies
  from its outbox with `ItemLockedEvent` (name, rarity as string, official price) — or, when the item is missing,
  foreign or not `Available`, with `ItemLockRejectedEvent` whose `Reason` is the domain exception message. Exactly
  one reply per request: the inbox row and the reply row are saved together. `ItemLockedEvent` → Auctions
  `Auction.Activate(...)` copies the snapshot onto the row, flips `Pending → Active` and emits
  `AuctionActivatedEvent` (no consumer today — the outbox row is marked processed after MediatR publishes into the
  void); `ItemLockRejectedEvent` → `Auction.Cancel(reason)` stores `CancellationReason`. `AuctionCloser` also cancels
  auctions stuck in `Pending` longer than 10 minutes (`PendingActivationTimeout` from `CreatedOn`) and emits
  `AuctionCancelledEvent`. Inventory's `AuctionCancelledEventHandler` unlocks the item when one is still locked
  for that auction and treats a missing lock as a valid outcome, writing the inbox row either way. `Activate`
  after `EndsOn` still activates. `AuctionCloser` then closes such an auction without a winner and Inventory
  unlocks the item. Creation-to-activation
  takes ~6–9 s (two outbox polls); bids on a `Pending` auction get 400 `AuctionNotActiveException`.
- `AuctionFinishedEvent` (emitted by the `AuctionCloser` background service, which closes expired auctions in the
  same transaction) has **two consumers**: Wallets consumes the winner's `FundsLock` for the auction (`ConsumeLock`) and credits the seller with that amount, and in the same `SaveChangesAsync`,
  writes `AuctionSettledEvent` to `WalletsOutboxMessages`; Inventory's `AuctionFinishedEventHandler` unlocks the
  item (`Item.UnlockItem`) only when there is no winner. The delivery map lists Wallets before Inventory, and each
  consumer retries on its own delivery row, so an exception in Inventory no longer touches Wallets' delivery.
  `WarehouseWonEvent` no longer leans on order at all: Wallets charges and replies with `WarehouseSettledEvent`,
  and Inventory mints from that event, so money is spent before items are minted by construction.
- `AuctionSettledEvent` → Inventory's `AuctionSettledEventHandler` finds the item by `LockedForAuctionId`
  (`GetItemLockedForAuctionAsync`, 404 when nothing is locked for that auction) and `Item.TransferTo(winner)`.
  The item moves only after the money did.
- `ItemSoldToShopEvent` (Inventory's `SellItemToShopCommandHandler`, outbox `InventoryOutboxMessages`) → Wallets
  credits the seller with the item's `OfficialPrice` (`ItemSoldToShopEventHandler`, inbox-protected).
- **Warehouse sagas** (three, all driven by the Warehouses module): stock quoting — `WarehouseStockRequestedEvent`
  → Inventory prices a manifest without saving any item (`WarehouseStockRequestedEventHandler`) → `WarehouseStockedEvent`;
  entry lock — `WarehouseEntryLockRequestedEvent` → Wallets `LockFunds` → `WarehouseEntryLockedEvent` /
  `WarehouseEntryLockRejectedEvent`, both echoing the request's `EventId` as a defaulted `RequestId` that the
  handlers match against the participant's `EntryRequestId`: a mismatched confirmation is refunded, a mismatched
  rejection only writes its inbox row (dedicated events on purpose: a `FundsLockedEvent` reply would also hit the
  Auctions handler in process and dead-letter); settlement — `WarehouseWonEvent` → Wallets `Wallet.SpendLock` burns
  the final price (no seller to credit) and replies `WarehouseSettledEvent`, from which Inventory mints the
  manifest through `Item.CreateWithPrice`. All
  warehouse refunds reuse `FundsUnlockRequestedEvent`; its missing-lock tolerance makes redundant refunds safe.
  Timers (lobby countdown, raise windows, pool refill) live in `WarehouseKeeper` (1 s loop). Details with the full
  event table: `docs/en/backend/warehouses.md`.
- **Bank sagas** (two, both request/reply with Wallets): loan grant — `POST /api/bank/loans` stores a `PendingApproval`
  loan plus `LoanRequestedEvent` in one save → Wallets' `LoanRequestedEventHandler` calls
  `Wallet.DisburseLoan(principal, requiredTurnover)` (turnover gate and credit atomic; the disbursement counts toward
  `LifetimeTurnover`) and replies `LoanApprovedEvent` (`Approve(now)` sets `DueOn = now + Term`) or `LoanRejectedEvent`
  (`Reject(reason)` frees the one-open-loan index slot); collection — `BankKeeper` (5 s loop, four sweeps: reject stale
  approvals, abort stuck collections, collect matured, retry overdue) or `RepayLoanCommandHandler` calls
  `Loan.RequestCollection(now)` and emits `LoanRepaymentRequestedEvent(Amount = Outstanding)` → Wallets'
  `LoanRepaymentRequestedEventHandler` answers with `Wallet.CollectUpTo` (best effort, locked funds untouchable, zero
  legal) → `LoanRepaymentCollectedEventHandler` runs `ApplyCollection`: full → `Repaid`, partial before `DueOn` →
  `Active` without penalty, partial at/past `DueOn` → `Overdue` with a one-time penalty keyed on `OverdueSince == null`.
  Timeouts are validated `>= 10 min` (the dead-letter horizon). Details: `docs/en/backend/banking.md`.
- **Pawnshop sagas** (three, all driven by the Pawnshop module). Payment covers premises and bots with one trio,
  `PawnshopPaymentRequestedEvent` to Wallets' `PawnshopPaymentRequestedEventHandler`, which calls
  `Wallet.PayForPawnshop(amount, requiredTurnover)` (turnover gate, then an all-or-nothing debit that leaves
  `LifetimeTurnover` untouched) and replies `PawnshopPaymentCompletedEvent` or `PawnshopPaymentRejectedEvent`. Premises
  carry the configured threshold, bot purchases carry 0. Replies are matched on `Shop.PendingPaymentId`, a mismatch
  throws and dead-letters. Stocking mirrors the warehouse quote. `PawnshopKeeper` emits `PawnshopStockRequestedEvent`
  with outbox id, event id and `PendingStockRequestId` equal, Inventory prices transient items and replies
  `PawnshopStockedEvent` echoing `RequestId`. To resolve stock the keeper sells due items through `StockItem.SellDue` and
  writes one `PawnshopPayoutEvent` per pawnshop (Wallets credits via `AddFunds`, so payouts build turnover), while
  `POST /api/pawnshop/stock/{id}/withdraw` writes `PawnshopItemWithdrawnEvent` (Inventory mints the item through
  `Item.CreateWithPrice`). The window closes at `SellAfter` and the item's `Version` token settles a withdrawal racing
  the sale. Details: `docs/en/backend/pawnshop.md`.
- **Casino chip saga** (request/reply with Wallets): `PurchaseChipsCommandHandler` stores a `Pending` `ChipPurchase`
  (filtered unique index, one purchase in flight per player; the `ChipAccount` is created with the first purchase)
  plus `CasinoChipPurchaseRequestedEvent` in one save → Wallets debits through `Wallet.Withdraw` (no turnover gate)
  and replies `CasinoChipPurchaseCompletedEvent` or `CasinoChipPurchaseRejectedEvent` → Casino credits the chips or
  stores the reason. `ChipPurchase.Complete` is legal from `Pending` and from `Expired`, so a completion arriving
  after `CasinoKeeper` (5 s loop, two sweeps: expire stale purchases, auto-stand abandoned blackjack hands) expired
  the purchase still credits the chips — a deliberate departure from the pawnshop late-reply rule — and a reject on
  `Expired` is a silent no-op. Gameplay (roulette spins, blackjack hands) is synchronous on `ChipAccount.Balance`
  under its `Version` token and publishes nothing; `POST /api/casino/chips/cashouts` debits the chips and writes
  `CasinoCashOutEvent` in one save, and Wallets credits through `Wallet.ReceiveCasinoCashOut`, which never builds
  `LifetimeTurnover`. Details: `docs/en/backend/casino.md`.

Delivery is at-least-once, so every cross-module consumer is idempotent via an **inbox** — one table per consuming
module (`WalletsProcessedMessages`, `AuctionsProcessedMessages`, `InventoryProcessedMessages`,
`WarehousesProcessedMessages`, `BankingProcessedMessages`, `PawnshopProcessedMessages`,
`CasinoProcessedMessages`, `ProfilesProcessedMessages`), event id as PK. The `ProcessedMessage` entity lives once in
`Shared.Infrastructure/Inbox/`; each module maps its own table (`ProcessedMessageConfiguration` →
`ProcessedMessageModel.Configure(builder, tableName)`). The handler hands the event id and a change delegate to its
repository's `ApplyOnceAsync`, a one-line forward to the shared `InboxOperation` DbContext extension (ADR-012): it
returns early on a replay, runs the delegate (which may return one reply `OutboxMessage`), saves everything in one
`SaveChangesAsync(CancellationToken.None)` and, when that save fails, re-reads the inbox, swallowing the failure only
when the `EventId` turns out recorded — the backstop for the race where two deliveries pass the check concurrently,
whichever statement of the losing batch failed first. Any other failure propagates and retries, dead-lettering when
it persists, instead of being mistaken for a replay. All consumers follow this shape (Wallets: `BidPlacedEventHandler`,
`AuctionFinishedEventHandler`, `ItemSoldToShopEventHandler`, `FundsLockRequestedEventHandler`,
`FundsUnlockRequestedEventHandler`, `WarehouseEntryLockRequestedEventHandler`, `WarehouseWonEventHandler`,
`LoanRequestedEventHandler`, `LoanRepaymentRequestedEventHandler`, `PawnshopPaymentRequestedEventHandler`,
`PawnshopPayoutEventHandler`, `CasinoChipPurchaseRequestedEventHandler`, `CasinoCashOutEventHandler`;
Auctions: `ItemLockedEventHandler`, `ItemLockRejectedEventHandler`,
`FundsLockedEventHandler`, `FundsLockRejectedEventHandler`; Inventory: `ItemLockRequestedEventHandler`,
`AuctionFinishedEventHandler`, `AuctionSettledEventHandler`, `AuctionCancelledEventHandler`,
`WarehouseStockRequestedEventHandler`, `WarehouseSettledEventHandler`, `PawnshopStockRequestedEventHandler`,
`PawnshopItemWithdrawnEventHandler`; Warehouses: `WarehouseStockedEventHandler`,
`WarehouseEntryLockedEventHandler`, `WarehouseEntryLockRejectedEventHandler`; Banking: `LoanApprovedEventHandler`,
`LoanRejectedEventHandler`, `LoanRepaymentCollectedEventHandler`; Pawnshop: `PawnshopPaymentCompletedEventHandler`,
`PawnshopPaymentRejectedEventHandler`, `PawnshopStockedEventHandler`; Casino:
`CasinoChipPurchaseCompletedEventHandler`, `CasinoChipPurchaseRejectedEventHandler`; Profiles:
`UserRegisteredEventHandler`, `PlayerLevelledUpEventHandler`); Wallets' `UserRegisteredEventHandler` relies on the wallet
unique index instead. Handlers deliberately do **not** catch illegal state transitions —
`InvalidAuctionStateTransitionException` (409), `ItemNotLockedException`, the 404 from `GetItemLockedForAuctionAsync`
— so no inbox row is written, the delivery row retries and finally dead-letters with the reason in `Errors`. A visible
failure beats a silent skip.

Outbox and delivery messages that keep failing are **dead-lettered**: `AttemptCount`/`Errors`/`NextAttemptOn`/`IsDead` columns,
exponential backoff (`2^attempt * 5 s`), parked after 5 failed attempts and skipped by the claim query. The
outbox entity and processor live once in `AuctionServer.Shared.Infrastructure`: each publishing module maps its
own table (`OutboxMessageConfiguration` → `OutboxMessageModel.Configure(builder, tableName)`, plus the partial
index `IX_{table}_Pending`) and runs its own instance. Profiles is the only module without an outbox: it consumes
without publishing, so it carries just the inbox, no outbox table and no `OutboxProcessor`.

Events live in `AuctionServer.Shared.Integration/Events/`, grouped by subject into `Auctions/`, `Banking/`, `Casino/`, `Funds/`,
`Items/`, `Pawnshop/`, `Players/`, `Users/` and `Warehouses/` (one namespace segment each), and are plain records carrying an `EventId`. The outbox
`Type` column and the `IntegrationEventTypes` registry use the simple type name, so the folders are purely for
readability — moving an event never touches stored rows.

### Push

`GET /api/push` (`Infrastructure/Push/PushEndpoints.cs`, mapped right after the health endpoints) is the host's only
long-lived response: a Server-Sent Events stream behind the JWT, returned through `TypedResults.ServerSentEvents` over
an `IAsyncEnumerable<SseItem<string>>` (ADR-016). The handler re-reads `AuthenticateAsync().Properties.ExpiresUtc` and
answers 401 when the remaining lifetime is not positive, because the default `ClockSkew` would otherwise admit a token
the stream cannot outlive. The iterator subscribes to `PushConnections` inside itself (so the subscription is disposed
with the response), yields `event: connected` at once (that first item flushes the headers), then waits on the channel
with the heartbeat as a timeout and yields `event: ping` or the message; the wait lives in a helper that returns null
on cancellation, because C# forbids `yield` inside `try` with `catch`, and the iterator ends with `yield break`, so a
cancelled stream closes cleanly instead of tearing the chunked response. The stop token links `RequestAborted`,
`IHostApplicationLifetime.ApplicationStopping` (otherwise one open tab holds every `restart api` for the full
`stop_grace_period`) and `CancelAfter` on the token's remaining lifetime. `PushConnections` keeps one bounded channel
per stream (`PushOptions.Default`: heartbeat 15 s, buffer 64 with `DropOldest`, 4 streams per user, the fifth closes
the oldest); a nudge is idempotent, so a dropped older message loses nothing. `PushRoutes.Build()` maps 18 of the 38
event types by `nameof` like `IntegrationEventRecipients`: auction events broadcast `AuctionChanged(auctionId)` (plus
`AuctionListChanged` for activated and finished), `WarehouseWonEvent` broadcasts `WarehouseChanged(warehouseId)`, the
rest go to the event's `*UserId` as `WalletChanged`, `LoanChanged`, `CasinoChanged` or `PawnshopChanged`; the rule is
"nudge the module that published, because only its state is saved", so rejections, requests and `UserRegisteredEvent`
send nothing. **An event a browser should learn about needs a row in `PushRoutes.Build()` as well.** `PushMessage.Data`
is a pre-serialized camelCase JSON string (`{"auctionId":"..."}` or `{}`) fed to `SseItem<string>`, which the result
writes raw. The gateway proxies `= /api/push` with `proxy_buffering off`. Tests live in `Api.Tests/Push/`: offline
routing, connections and decorator tests, and `PushEndpointTests`, which boots the host on an unreachable database
with a no-op `IIntegrationEventDispatcher` and a 300 ms heartbeat from `ConfigureTestServices`.

### Read path (Auctions)

Queries bypass EF Core: `ISqlConnectionFactory` (a singleton wrapping the connection string,
`Infrastructure/Persistence/SqlConnectionFactory.cs:7`) hands out an `NpgsqlConnection`, and the handlers run raw
SQL through Dapper into flat DTOs. Four queries: `GetActiveAuctions` (`WHERE "Status" = @Active ORDER BY "EndsOn"
LIMIT @Limit`, `GetActiveAuctionsQueryHandler.cs:11`), `GetAuctionById` (`QuerySingleOrDefaultAsync`, `null` →
`AuctionNotFoundException` 404, any status — the seller sees `Pending` / `Cancelled` + `CancellationReason`,
`GetAuctionByIdQueryHandler.cs:11`), `GetAuctionBids` (the confirmed bid history of one auction, newest first) and `GetMyAuctions` (JWT only, `WHERE "SellerUserId" = @SellerUserId ORDER BY "CreatedOn" DESC LIMIT @MaxRows` with a constant 50, every status, the one uncached query). Each query owns its DTO in its own folder (`ActiveAuctionQueryDto`,
`AuctionByIdQueryDto`, `MyAuctionQueryDto` with `CreatedOn` as an eleventh field) — the first two identical ten fields today, kept separate on purpose so they can diverge. Dapper binds the
record constructor **position by position**, checking that the i-th column name matches the i-th parameter, so the
SELECT list must follow the record's parameter order and each parameter must be spelled like its column; `Status` is an
`integer` column that Dapper maps to `AuctionStatus` and the host serializes as a string (`Program.cs:166-167`).
Writes go through `IAuctionRepository` + EF Core. Wallets does not do this — it reads through EF with `AsNoTracking()`
(`Infrastructure/Persistence/WalletRepository.cs:24`).

Since phase four (2026-11-01) the three anonymous queries run behind the module's TTL read cache, while `GetMyAuctionsQuery` (per user) stays uncached. Each query record implements
`ICachedQuery` (`Application/Caching/`) with its key (`auctions:list:v1:{limit}`, `auctions:detail:v1:{id}`,
`auctions:bids:v1:{id}`) and TTL pick, the open-generic `CachingBehavior` intercepts them in the MediatR pipeline, and
`HybridAuctionReadCache` (`Infrastructure/Caching/`) wraps `HybridCache` fail-open: a cache failure logs, counts on the
`AuctionServer.Auctions.Cache` meter and falls back to the database, while a factory exception propagates uncached, so
a 404 is never stored. `AddAuctionModule(connectionString, readCacheOptions, readCacheEnabled)` picks the seam
implementation: `PassThroughAuctionReadCache` when the host's `Cache:Enabled` is false (the default, so `dotnet run`
and the test fixtures see no cache), the hybrid wrapper when true. TTLs come from `Auctions:ReadCache` (default 2 s
each, validated 1-60 s). No command path touches `IAuctionReadCache`, and writes never invalidate entries; freshness
is the TTL alone, priced into the k6 `visibility_lag` threshold (8 s since 2026-11-01).

Caveat when touching that SQL: EF creates PascalCase, quoted identifiers (`"Auctions"`, `"Status"`), and the
query quotes them accordingly. Keep every identifier double-quoted in raw SQL — an unquoted name is folded to
lowercase by PostgreSQL and will not match the schema. All four queries are covered by
`GetActiveAuctionsQueryHandlerTests`, `GetAuctionByIdQueryHandlerTests`, `GetAuctionBidsQueryHandlerTests` and
`GetMyAuctionsQueryHandlerTests`, which build a real
`SqlConnectionFactory(fixture.ConnectionString)` against the Testcontainers database.

### Financial-write conventions (Wallets)

- **Optimistic concurrency**: `Wallet.Version` is a `Guid` regenerated by every mutating domain method and mapped
  as a concurrency token (`Infrastructure/Persistence/WalletDbContext.cs:16`). Concurrent updates throw
  `DbUpdateConcurrencyException`. `Auction.Version` and Inventory's `Item.Version` follow the same pattern —
  regenerate the token in every mutating method you add.
- **CancellationToken**: passed through to reads, but deliberately dropped on critical financial saves —
  `InboxOperation.ApplyOnceAsync` saves with `CancellationToken.None` by construction, so a dropped client connection
  cannot abort a half-applied money transfer. Keep this asymmetry when adding financial writes.
- Invariants live in the entity, not the handler: `Wallet.LockFunds` / `ReleaseLock` / `ConsumeLock` / `SpendLock` / `AddFunds`
  validate and throw (`Domain/Entities/Wallet.cs`), and `FundsLock` rows are mutated only through the `Wallet`
  aggregate root (the child mutators are `internal`). Handlers orchestrate, they do not check balances.

### Error handling

Domain exceptions derive from `AppException(message, statusCode)` (`Shared.Integration/Exceptions/AppException.cs:3`)
and are grouped as nested classes in a per-module static container (`WalletExceptions`, `AuctionExceptions`,
`IdentityException`). `GlobalExceptionHandler` (`AuctionServer.Api/Infrastructure/GlobalExceptionHandler.cs:9`)
maps `AppException` → its own status code, `DbUpdateConcurrencyException` → 409, everything else → 500, and always
writes `{ "error": "..." }` (camelCase on the wire). Binding failures (a missing or unparsable handler parameter, a
malformed JSON body) reach the same handler as `BadHttpRequestException` in every environment, because `Program.cs`
sets `RouteHandlerOptions.ThrowOnBadRequest`. Without it Production answered an empty 400 (issue #13, fixed
2026-11-14). Endpoints therefore contain no try/catch. The handler only runs because
`app.UseExceptionHandler()` is called in `Program.cs` — `AddExceptionHandler` alone registers it in DI but does
not put the middleware in the pipeline (this was once missing and every `AppException` surfaced as 500).

New domain error ⇒ add a nested exception type with the right status code; no handler change needed.

### Request validation

Commands are validated by FluentValidation validators living next to each command
(`<Command>Validator : AbstractValidator<Command>`), executed by the shared
`ValidationBehaviour<,>` (`Shared.Integration/Validators/ValidationBehaviour.cs`) before any handler runs.
Failures are joined into one message and thrown as `RequestValidationException : AppException(400)`
(`Shared.Integration/Exceptions/AppException.cs`), so the global handler needs no special case. Validator
messages are forced to English via `ValidatorOptions.Global.LanguageManager.Culture` in `Program.cs`.
Time-dependent rules must use the lambda overloads (`GreaterThan(_ => DateTimeOffset.UtcNow)`) — validators are
scoped, but a constant captured in the constructor freezes at validator construction.

### Partial-unique-index idiom

Wallets enforces "one active row per business key" with a filtered unique index rather than a plain unique
constraint: `HasIndex(...).IsUnique().HasFilter(...)` on `IsSuspendedWallet` (`WalletDbContext.cs:14-15`).
Suspended rows are kept, not deleted. Auctions uses the same idiom for "one open auction per item":
`HasIndex(x => x.ItemId).IsUnique().HasFilter("\"Status\" IN (0, 1)")` (`AuctionConfiguration.cs:15`) — a
cancelled or closed auction frees the item. The filter is raw SQL over the enum's integer values, and the
`Add_Auction_Status_And_Item_Snapshot` data migration uses the same numbers, so `AuctionStatus`
(`Pending=0, Active=1, Closed=2, Cancelled=3`) must never be renumbered. Inventory's unique index on
`Item.LockedForAuctionId` (`ItemConfiguration.cs:13`) needs no filter: PostgreSQL treats NULLs as distinct, so it
only constrains locked items and doubles as the lookup key for `GetItemLockedForAuctionAsync`. Wallets' `FundsLock` ledger uses the same idiom:
a unique index on (`WalletUserId`, `PublicAuctionId`) filtered on `"Status" = 0` enforces one active lock per
auction per wallet, so `FundsLockStatus.Active` must stay `0`. Banking enforces one open loan per player with
`HasIndex(UserId).IsUnique().HasFilter("\"Status\" IN (0, 1, 2, 3)")`, so the `LoanStatus` integers
(`PendingApproval=0, Active=1, CollectionPending=2, Overdue=3, Repaid=4, Rejected=5`) must never be renumbered;
the repository translates the unique violation into `LoanAlreadyActiveException` (409).
Pawnshop enforces one live pawnshop per player with `HasIndex(UserId).IsUnique().HasFilter("\"Status\" IN (0, 1)")`,
so `ShopStatus` (`PendingPayment=0, Active=1, Rejected=2`) must never be renumbered, and the repository translates the
violation into `PawnshopAlreadyOwnedException` (409).
Casino uses the idiom twice: one chip purchase in flight and one active blackjack hand per player, both
`HasIndex(UserId).IsUnique().HasFilter("\"Status\" = 0")`, so `ChipPurchaseStatus.Pending` and
`BlackjackHandStatus.InProgress` must stay `0`, and the repository translates the violations into
`PurchaseInProgressException` and `HandInProgressException` (409).
Profiles uses plain (unfiltered) unique indexes with the same translation habit: one on the canonical friendship
pair (`UserLowId`, `UserHighId`), normalized by `FriendshipPair.Normalize` in .NET because .NET `Guid` ordering
differs from PostgreSQL `uuid` ordering (hence no SQL CHECK), one on the warehouse-invite triple
(`InviterId`, `InviteeId`, `PublicWarehouseId`), translated into `FriendshipAlreadyExistsException` and
`DuplicateWarehouseInviteException` (409). `SocialPlatform` (`Twitch=0 ... Website=7`) and `FriendshipStatus`
(`Pending=0, Accepted=1`) are stored as integers and must never be renumbered.

### Entity configuration

All nine contexts call `ApplyConfigurationsFromAssembly` (`AuctionDbContext.cs:17`, `WalletDbContext.cs:20`,
`IdentityDbContext.cs:15`, `InventoryDbContext.cs:18`, `WarehouseDbContext.cs:18`, `BankingDbContext.cs`,
`PawnshopDbContext.cs:17`, `CasinoDbContext.cs`, `ProfilesDbContext.cs`), so every `IEntityTypeConfiguration<T>` in a module assembly is live
(Auctions keeps them in `Infrastructure/Configurations/`, the other modules in `Infrastructure/Configuration/`).

Auctions keys: the primary key is the `int AuctionId` identity column (`AuctionConfiguration.cs:11`), and
`PublicAuctionId` is a unique-indexed public identifier (`AuctionConfiguration.cs:12`) — the same
surrogate-key-plus-public-Guid shape as `User.Id` / `User.PublicUserId` in Identity. External API surface uses
the Guid; the int stays internal.

Soft-delete: `User` is filtered globally by `HasQueryFilter(x => !x.IsDeleted)` (`IdentityConfiguration.cs:16`
— in the configuration class, not the context). Any Identity query silently excludes deleted users;
`IgnoreQueryFilters()` is required to see them.

## Aspirational vs. implemented

Where the documentation, the README roadmap and the code disagree, the code wins. Current state:

**Implemented** (register → wallet via outbox → login/JWT → funds → create auction as `Pending` → item locked
in Inventory → auction activated with item snapshot → pessimistic bid confirmed by a funds lock (anti-sniping) → background auto-close →
exactly-once settlement via inbox → `AuctionSettledEvent` → item transferred to the winner, or unlocked when
nobody bid): all nine modules are fully wired — authentication, eight outbox processors (Profiles runs none), the delivery processor, `AuctionCloser`,
`WarehouseKeeper`, `BankKeeper`, `PawnshopKeeper`, `CasinoKeeper`, validation pipeline and the global exception handler are all live in `Program.cs`. The whole chain — both sagas
included — was verified manually end-to-end on 2026-10-14 against the compose stack: insufficient-funds rejection,
409 on a second in-flight bid, confirm, release of the previous leader's lock, close, settlement by consuming the
winner's lock and the item transfer, with zero dead or pending outbox rows afterwards.

Also on 2026-10-14 the first gameplay batch landed: a starter item pack granted by Inventory's own
`UserRegisteredEventHandler` (inbox-idempotent because items have no natural unique key; configured through
`Inventory:StarterItems`, default three `Common` items, empty list disables it) and player-to-player transfers
(`Wallet.Withdraw` spends only `AvailableFunds`; append-only `WalletsTransfers` row saved in the same transaction
as both balance changes; `POST /api/wallets/transfers` + owner-only `GET /api/wallets/{id}/transfers`). Both were
probed live against the rebuilt compose stack the same day (11 checks: pack granted on register, balances moved,
history row, 400 self-transfer and insufficient funds, 403 foreign history), all four outboxes clean afterwards.

On 2026-10-15 the fifth module, Warehouses, landed: warehouse wars with a server-stocked pool (`WarehouseKeeper`,
1 s loop), a hidden manifest quoted by Inventory, misleading public estimates, an entry fee locked through a
dedicated Wallets saga that doubles as the bid budget, 5-10 s raise windows with tier-fixed increments, and a
settlement that burns the final price (`Wallet.SpendLock`) and mints the manifest (`Item.CreateWithPrice`).
Six endpoints under `/api/warehouses`, six events, five tables. Chapter: `docs/en/backend/warehouses.md`.

Also on 2026-10-15 the sixth module, Banking, landed: loans from fixed configured offers gated by the new
`Wallet.LifetimeTurnover` counter (economy credits only — `AddFunds` counts, `ReceiveTransfer` and
`GrantStartingFunds` do not; single choke point in the private `Credit(amount, countsTowardTurnover)`), an
asynchronous grant saga (`Wallet.DisburseLoan` checks the gate and credits atomically), one repayment at maturity
collected by `BankKeeper` through `Wallet.CollectUpTo` (best effort, locked funds untouchable), a one-time overdue
penalty (`OverdueSince == null` marker) with automatic retries, early manual repayment (202), one open loan per
player via a filtered unique index, and timeouts validated at or above the 10-minute dead-letter horizon. Four
endpoints under `/api/bank`, five events, three tables. Chapter: `docs/en/backend/banking.md`.
Probed live against the compose stack on 2026-10-15 (20 checks: three players funded and joined, entry locks
confirmed, guarded raises — 409 for the leading raiser, 400 for an increment outside the tier — settlement after
the window, manifest revealed only once `Settled`, exact winner and loser balances, items minted at the quoted
prices, zero pending and zero dead rows across all five outboxes).

Also on 2026-10-15 the seventh module, Pawnshop, landed. A player whose `LifetimeTurnover` reaches the configured
threshold buys premises through a payment saga with Wallets (`Wallet.PayForPawnshop` checks the gate and debits
atomically without touching turnover). One bot slot takes a strictly higher tier each time, without a refund.
`PawnshopKeeper` (5 s loop, four sweeps) requests goods priced by Inventory and sells each one after
`StockSellDelay` for `Round(Price * PayoutRate, 2, AwayFromZero)`, credited through `AddFunds`, and the owner can
withdraw an item before `SellAfter` into Inventory at its full price. Five endpoints under `/api/pawnshop`, seven
events, four tables. The chapter is `docs/en/backend/pawnshop.md`. It was probed live against the compose stack the
same day with 33 checks (premises debit with turnover untouched, rejection for a fresh player, 409 on a second
pawnshop and on a same-tier bot, spawns with the configured window, 404 for a foreign withdrawal, the withdrawn item
in Inventory at the stock price, the automatic payout with wallet and turnover grown by the same sum) and zero dead
or stale pending rows across all seven outboxes.

On 2026-10-17 the eighth module, Casino, landed. Wallet money is exchanged 1:1 for casino chips through an
asynchronous purchase saga with Wallets (`Wallet.Withdraw`, no turnover gate; one purchase in flight per player;
stale purchases expired by `CasinoKeeper`, and a late completion still credits the chips). Gameplay is synchronous
on the chip balance: european roulette (up to `MaxBetsPerSpin` bets, payout `stake * 36 / covered pockets`, zero
loses outside bets, pocket drawn through `ICasinoRandom`) and blackjack (Hit/Stand/Double, 3:2 naturals, dealer
stands on soft 17 and peeks, fresh six-deck shoe drawn by `ShoeCardSource` without persisting card order, abandoned
hands auto-stood by the keeper). Cash-outs flow through the new `Wallet.ReceiveCasinoCashOut`, which never builds
`LifetimeTurnover`. Eight endpoints under `/api/casino`, four events, seven tables; the measured blackjack edge is
1.084 % of the initial stake (10M seeded hands anchored by the 4608/97032 natural probability). The chapter is
`docs/en/backend/casino.md`. It was probed live against the compose stack on 2026-10-17 with 34 checks (free entry,
purchase saga with a rejection, hedged spin, hidden hole card in the raw JSON, keeper auto-stand of an abandoned
hand, cash-out without turnover) and zero dead or stale pending rows across all eight outboxes.

On 2026-10-22 the ninth module, Profiles, landed — the first consume-only module (inbox `ProfilesProcessedMessages`,
no outbox, no background services). Player levels are computed in Wallets (`PlayerLevels` constants, `RewardedLevel`
high-water mark, rewards paid straight into `AvailableFunds` and excluded from turnover, the level-up drain in the
overridden `WalletDbContext.SaveChangesAsync`) and mirrored monotonically from `PlayerLevelledUpEvent`;
`UserRegisteredEvent` gained a defaulted `Username` for the profile snapshot. Avatars live in SeaweedFS
(`chrislusf/seaweedfs:4.48` in compose, no published ports) behind `IAvatarStorage`/`S3AvatarStorage`
(AWSSDK.S3 4.0.104.6, path style, checksums `WHEN_REQUIRED`, anonymous credentials, lazy bucket creation); the
upload endpoint caps the body through `IHttpMaxRequestBodySizeFeature` **before** reading the form itself — minimal-API
endpoint filters run after `IFormFile` binding has already read the body, which the E2E probe caught as a 400 where a
413 belonged — and `AvatarImage.Sniff` decides the type by magic bytes (jpeg/png/webp, SVG rejected). Social links
are capped at 6 and validated by `SocialLinkPolicy` (https, no user info, host equal to or a subdomain of the
platform's domain). Friends use request/accept with auto-accept on a cross request; warehouse invites are pointer
records with read-time expiry (`Profiles:Invites:Lifetime`, exposed as `expiresOn` since 2026-11-14), an opportunistic
purge before insert and, since 2026-11-14, an invitee-only `decline` route (404 for anyone else). The
private-profile option followed the same day: `UserProfile.IsPrivate` (migration `Add_Profiles_Privacy`) is flipped
by `PUT /api/profiles/me/privacy`, and `GetProfileQueryHandler` applies the rule at read time — the owner and
accepted friends (checked through the canonical pair lookup) see the full profile, a stranger gets only the
username, the `isPrivate` flag and the `avatarUrl`, and the avatar route stays open; since 2026-11-15 it needs
no JWT at all and answers `Cache-Control: public`. The same day added `GET /api/profiles?ids=` (1 to 50 summaries,
unknown ids skipped) and `GET /api/profiles/search?q=` (case-insensitive username prefix with the wildcards
escaped, at most 20 rows, deliberately without an index), the first queries with FluentValidation validators, and
`AvatarLinks.For` as the single `avatarUrl` formula. Sixteen
endpoints under `/api/profiles` (59 total, `GET /api/push`, `POST /api/users/refresh` and `POST /api/users/logout` included), event registry at 38, tables at 40. The chain was probed live against a
fresh compose stack the same day with 53 checks, all passed, zero dead and zero stale rows across all eight outboxes.

Roles are wired end-to-end: `Role { Admin, User, Bot }` (`Identity/Domain/Entities/Role.cs`, stored as an `integer`
column, so adding members needs no migration), a `ClaimTypes.Role` claim issued in `Application/Tokens/JwtTokenFactory.cs`, the
`"Bot"` policy registered in `Program.cs:71-79`, and two bot-only endpoints — `POST /api/wallets/funds`
(`WalletEndpoints.cs:29`) and `POST /api/inventory/items` (`InventoryEndpoints.cs:41-46`, `GrantItemCommand` →
`Item.Create`). The policy name is a plain string repeated in the host and both modules — keep it `"Bot"`.
`WalletApiSmokeTests` proves the claim → JWT → `RequireRole` chain (200 for `Bot`, 403 for `User`) and the
owner-only rule on `GET /api/wallets/{id}` (401 anonymous, 403 for someone else's wallet). `HostSmokeTests` covers
`/health` (a `SELECT 1` through `DatabaseHealthCheck` in the host), the OpenAPI document at `/openapi/v1.json`
(`AddOpenApi`/`MapOpenApi`) and the CORS preflight for `Cors:AllowedOrigins` (default `http://localhost:4200`).
`/health/live` and `/health/ready` are covered separately by `HealthEndpointsTests` in `AuctionServer.Api.Tests`.
Both classes share one `CustomApi` through the `HostIntegration` xUnit collection — the fixture sets process-wide
environment variables, so a second parallel instance corrupts the first; never attach it via `IClassFixture`.

Bot provisioning: `POST /api/users/bots` (`IdentityEndpoints.cs:31-36`; `RegisterBotCommand` → `RegisterBotCommandHandler` =
`/register` + `User.ChangeRole(Role.Bot)`, returns `PublicUserId`) sits behind the `"BotProvisioning"` policy, bound to the
`ApiKey` scheme only (`Program.cs:60-79`; `Api/Infrastructure/Authentication/ApiKeyAuthenticationHandler.cs` — header
`X-Api-Key`, secret `Bots:ApiKey`, constant-time compare, `Scheme.Name` as the identity's authentication type). A JWT
alone never satisfies it and the API-key principal never satisfies `"Bot"`; `BotProvisioningApiTests` proves both.
Bot JWTs live 24 h, player JWTs 15 min (`JwtTokenFactory.cs`). A player login also stores a refresh token hash in
`IdentityRefreshTokens` and returns the raw value next to the JWT (`SessionTokensDto`), a bot login returns `refreshToken: null`.
`POST /api/users/refresh` rotates the pair (the presented token is revoked, a successor joins its `FamilyId`, a revoked token
presented again revokes the whole family and answers 400 `Invalid refresh token`) and `POST /api/users/logout` revokes only the
presented token, quietly for an unknown or dead one. Both are anonymous routes, covered by `SessionApiTests` through the shared
`HostIntegration` collection. Policy literals:
`"Bot"` (host, Wallets, Inventory) and `"BotProvisioning"` (host, Identity). Bots also receive `Wallets:StartingFunds`
— `UserRegisteredEvent` carries no role — which is harmless because they top themselves up through `/funds`.

Still aspirational — verify before building on them:

- **Auctions created before the saga** (any `ItemId`, no locked item) dead-letter in Inventory with a 404 when
  they close; Wallets still settles them correctly. Clean the dev database rather than special-casing them.
- **AI bots do not exist** in this repository — no code. The Angular frontend exists in `Frontend/` with the MVP views since 2026-11-10 (see `Frontend/CLAUDE.md`). RabbitMQ exists since 2026-11-04
  (phase five, ADR-013): `RabbitMQ.Client` 7.2.2 in the Api project only, the `Messaging` transport switch defaults
  to `InProcess`, so tests and `dotnet run` never need a broker, and the consume-only market exchange
  `auctionserver.market` is what the future bots will subscribe to.

Known debt worth keeping in mind: `AuctionActivatedEvent` has no module recipient (since 2026-11-04 it at least reaches the market exchange);
`SellItemToShopCommandHandler.cs` breaks the "outbox `Id` == `EventId`" convention with two separate Guids.
