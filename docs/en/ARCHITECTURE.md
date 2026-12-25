# AuctionServer — architecture

> English version. Polish 1:1 counterpart: [../pl/ARCHITECTURE.md](../pl/ARCHITECTURE.md)

AuctionServer is a .NET 10 modular monolith for a gamified auction house. Nine modules (Identity, Wallets, Auctions, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles) run in one ASP.NET Core process and share one PostgreSQL database. They talk to each other only through integration events, which a transactional outbox hands to a per-recipient delivery store and which each recipient consumes through an inbox. Around the host sit an nginx gateway that also serves the Angular client, a fleet of scripted market bots, RabbitMQ, PgBouncer, Redis, OpenBao, Keycloak as the issuer of tokens and a SeaweedFS object store for avatars. This page covers the system context, the module layering, request handling, cross-module messaging, the eight flows (three auction flows, then the warehouse war, bank loan, pawnshop, casino and profiles flows), the data model, the CI pipeline, the design patterns in use and the known limitations. Module-level detail lives in the [backend chapters](backend/README.md).

## System context

The diagram shows the whole system as a player and the market bots meet it, with the nine modules collapsed into one host box.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-01-system-context.dark.svg">
  <img alt="System context diagram" src="../diagrams/architecture-01-system-context.svg">
</picture>

1. The player's browser talks to the nginx gateway, over HTTP on port 8080 in the dev stack and over HTTPS in production, where the host's edge Caddy (outside this repository) terminates TLS and proxies to the gateway on `127.0.0.1:8080`. The gateway image is built from [`Frontend/Dockerfile`](../../Frontend/Dockerfile), so the same nginx serves the Angular bundle and proxies `/api` and Keycloak's token endpoint with per-address rate limits ([infrastructure.md](infrastructure.md#gateway)).
2. The gateway forwards `/api/` to [`AuctionServer.Api`](../../Backend/src/AuctionServer.Api/Program.cs), one ASP.NET Core process that hosts the nine modules together with the outbox processors, the delivery processor and the push channel. Without Compose it listens on `http://localhost:5244` ([`launchSettings.json`](../../Backend/src/AuctionServer.Api/Properties/launchSettings.json)).
3. The dotted edge back to the browser is the Server-Sent Events stream `GET /api/push`, which the gateway proxies unbuffered and which nudges the client to refetch ([ADR-016](adr/016-server-sent-events-push.md)).
4. The market bot fleet is a separate Python process. It provisions its accounts with an `X-Api-Key` header, logs them in at Keycloak's token endpoint through the gateway, then calls the gateway with those JWTs like any player, and it listens to the market feed on RabbitMQ ([bots/README.md](bots/README.md)).
5. Keycloak is the only issuer of tokens. From outside, the gateway routes only its token endpoint, which is where the bots log in. The api reaches it inside the Compose network for the signing keys of the realm, for the tokens of the players who log in at `POST /api/users/login` and for the admin API that creates the accounts of players and bots. Keycloak keeps its data in its own `keycloak` database of the same PostgreSQL and connects to it directly, without PgBouncer ([infrastructure.md](infrastructure.md#oidc-provider)).
6. RabbitMQ carries events in both directions. The host publishes outbox rows with publisher confirms to the exchange `auctionserver.events`, the queue `auctionserver.deliveries` brings them back to `RabbitDeliveryConsumer`, and the topic exchange `auctionserver.market` feeds four public auction events to the bots ([ADR-013](adr/013-rabbitmq-transport.md)).
7. In Compose all ten `DbContext`s reach PostgreSQL through PgBouncer in transaction pooling mode, startup migrations included, and together they hold 40 tables ([Data model](#data-model)).
8. Redis is the L2 of the auctions read cache and fails open, SeaweedFS stores avatars behind the `IAvatarStorage` seam over S3, and OpenBao hands the host six secrets at startup through an AppRole ([ADR-009](adr/009-hybrid-read-cache-in-auctions.md), [ADR-014](adr/014-openbao-secrets.md)).
9. The telemetry edge (OTLP to the OpenTelemetry collector, Prometheus, Tempo and Grafana) exists in the dev stack only. Production sets `Observability__Enabled` to `false` ([`compose.production.yaml`](../../compose.production.yaml)) and the four telemetry services start only under the `observability` profile.

Four parts of the stack are left out of the picture to keep it readable. `pgbackup` dumps PostgreSQL straight from the database, bypassing PgBouncer, `restic` copies the dumps and the avatar volume to Backblaze B2 in production only, the k6 load generator (profile `loadtest`) calls the api directly instead of through the gateway, and CI/CD with the production host is described in [Build and CI](#build-and-ci) and [deployment.md](deployment.md). In the dev stack the gateway is the only published entry to the application, but PostgreSQL (port 5436), Grafana and the RabbitMQ management UI (both on the loopback interface) are published as well, and production drops the PostgreSQL port, publishes the gateway on `127.0.0.1:8080` and still publishes the RabbitMQ management UI on `127.0.0.1:15672`, plus Grafana on `127.0.0.1:3000` when the `observability` profile is on.

To read the rest in order, continue with [Modules and layering](#modules-and-layering), which opens the host box, then [backend/messaging.md](backend/messaging.md) for how modules talk, the eight flows for single features and the [Data model](#data-model). Operators continue with [Build and CI](#build-and-ci) and [deployment.md](deployment.md), and the bot fleet has its own folder, [bots/README.md](bots/README.md). What is still only a target, a Kubernetes deployment and the cleanup after the move to Keycloak, lives in [VISION.md](VISION.md).

| Component | Runs in | Talks to | Documented in |
|---|---|---|---|
| Player's browser (Angular client) | the browser, bundle served by the gateway | gateway over HTTP or HTTPS, push stream from the api | [frontend/README.md](frontend/README.md) |
| nginx gateway | Compose service `gateway`, built from `Frontend/Dockerfile` | api and Keycloak, with the edge Caddy in front of it in production | [infrastructure.md](infrastructure.md#gateway) |
| `AuctionServer.Api` host with the nine modules | Compose service `api`, built from `Backend/` | PgBouncer, RabbitMQ, Redis, SeaweedFS, OpenBao, Keycloak for its signing keys, its token endpoint and its admin API, the telemetry collector in the dev stack | [backend/README.md](backend/README.md) |
| Market bots (Python) | Compose service `bots`, behind the `bots` profile in dev and always on in production | gateway, RabbitMQ market exchange | [bots/README.md](bots/README.md) |
| PgBouncer | Compose service `pgbouncer` | PostgreSQL | [infrastructure.md](infrastructure.md#connection-pooling) |
| PostgreSQL, the application database with 40 tables and Keycloak's `keycloak` database | Compose service `postgres` | none, it only answers | [Data model](#data-model) |
| Redis (read cache L2) | Compose service `redis` | none, the api calls it | [ADR-009](adr/009-hybrid-read-cache-in-auctions.md) |
| SeaweedFS object storage for avatars | Compose service `seaweedfs`, no published ports | none, the api calls it | [backend/profiles.md](backend/profiles.md) |
| RabbitMQ | Compose service `rabbitmq` | api and bots as clients | [backend/messaging.md](backend/messaging.md), [ADR-013](adr/013-rabbitmq-transport.md) |
| OpenBao with `vault-init` and `vault-reseeder` | Compose services `vault`, `vault-init` and `vault-reseeder` | the api reads its secrets at startup | [ADR-014](adr/014-openbao-secrets.md) |
| Keycloak with `keycloak-db-init` | Compose services `keycloak` and `keycloak-db-init` | PostgreSQL directly, without PgBouncer | [infrastructure.md](infrastructure.md#oidc-provider) |
| Telemetry (OTel collector, Prometheus, Tempo, Grafana) | Compose services, on in the dev stack and off in production | the api sends OTLP to the collector | [ADR-005](adr/005-observability-and-k6.md) |
| `pgbackup` and `restic` | Compose services, `restic` only with the production override | PostgreSQL, the avatar volume, Backblaze B2 | [operations.md](operations.md#database-backups) |
| k6 load generator | Compose service `k6`, behind the `loadtest` profile | api directly | [performance.md](performance.md) |
| GitHub Actions CI and CD | GitHub | GHCR, the production host over SSH | [Build and CI](#build-and-ci), [deployment.md](deployment.md) |
| Production host with its edge Caddy | a server outside this repository | pulls images from GHCR, proxies to the gateway | [deployment.md](deployment.md) |

## Modules and layering

The diagram shows the project references: the host references the nine modules, every module references both `AuctionServer.Shared.Integration` and `AuctionServer.Shared.Infrastructure`, and no module references another module.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-02-module-layering.dark.svg">
  <img alt="Modules and layering diagram" src="../diagrams/architecture-02-module-layering.svg">
</picture>

Each module is one `.csproj` split into `Presentation/` (minimal-API endpoints and request records), `Application/` (MediatR commands, queries and validators, event handlers, repository interfaces), `Domain/` (entities, enums, exceptions) and `Infrastructure/` (DbContext, repositories, EF configurations, outbox, inbox, background services, migrations). The module project files declare a `ProjectReference` to [`AuctionServer.Shared.Integration`](../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj), which holds the thirty-eight event records, `AppException`, `IIntegrationEventPublisher`, `IntegrationEventTypes` and `ValidationBehaviour`, and all nine of them a second one, to [`AuctionServer.Shared.Infrastructure`](../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj), the shared outbox, apply-once inbox and delivery implementation described in [backend/messaging.md](backend/messaging.md). Profiles has no outbox and references it for the inbox only. The host wires a module with one extension method per module (`AddAuctionModule`, `AddWalletsModule`, `AddIdentityModule`, `AddInventoryModule`, `AddWarehousesModule`, `AddBankingModule`, `AddPawnshopModule`, `AddCasinoModule`, `AddProfilesModule`) and maps its endpoints with `Map*Endpoints`. Both calls sit in [`ModulesExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs), which `Program.cs` reaches through `AddModules` and `MapModuleEndpoints`. Identity also writes its accounts to Keycloak through its port `IUserDirectory`, implemented by the Keycloak adapter or, when `Oidc:Enabled` is false, by a no-op ([backend/identity.md](backend/identity.md), [ADR-019](adr/019-identity-writes-accounts-to-keycloak.md)).

| Module | Route prefix | DbContext | Tables | Background services | Tests |
|---|---|---|---|---|---|
| [Identity](backend/identity.md) | `/api/users` | `IdentityDbContext` | `Users`, `IdentityRefreshTokens`, `IdentityOutboxMessages` | `OutboxProcessor` | `AuctionServer.Modules.Identity.Tests` |
| [Wallets](backend/wallets.md) | `/api/wallets` | `WalletDbContext` | `Wallets`, `WalletsFundsLocks`, `WalletsTransfers`, `WalletsOutboxMessages`, `WalletsProcessedMessages` | `OutboxProcessor` | `AuctionServer.Modules.Wallets.Tests` |
| [Auctions](backend/auctions.md) | `/api/auctions` | `AuctionDbContext` | `Auctions`, `AuctionsBids`, `OutboxMessages`, `AuctionsProcessedMessages` | `OutboxProcessor`, `AuctionCloser` | `AuctionServer.Modules.Auctions.Tests` |
| [Inventory](backend/inventory.md) | `/api/inventory` | `InventoryDbContext` | `InventoryItems`, `InventoryOutboxMessages`, `InventoryProcessedMessages` | `OutboxProcessor` | `AuctionServer.Modules.Inventory.Tests` |
| [Warehouses](backend/warehouses.md) | `/api/warehouses` | `WarehouseDbContext` | `WarehousesWars`, `WarehousesParticipants`, `WarehousesStockItems`, `WarehousesOutboxMessages`, `WarehousesProcessedMessages` | `OutboxProcessor`, `WarehouseKeeper` | `AuctionServer.Modules.Warehouses.Tests` |
| [Banking](backend/banking.md) | `/api/bank` | `BankingDbContext` | `BankingLoans`, `BankingOutboxMessages`, `BankingProcessedMessages` | `OutboxProcessor`, `BankKeeper` | `AuctionServer.Modules.Banking.Tests` |
| [Pawnshop](backend/pawnshop.md) | `/api/pawnshop` | `PawnshopDbContext` | `PawnshopShops`, `PawnshopStockItems`, `PawnshopOutboxMessages`, `PawnshopProcessedMessages` | `OutboxProcessor`, `PawnshopKeeper` | `AuctionServer.Modules.Pawnshop.Tests` |
| [Casino](backend/casino.md) | `/api/casino` | `CasinoDbContext` | `CasinoAccounts`, `CasinoChipPurchases`, `CasinoRouletteSpins`, `CasinoRouletteBets`, `CasinoBlackjackHands`, `CasinoOutboxMessages`, `CasinoProcessedMessages` | `OutboxProcessor`, `CasinoKeeper` | `AuctionServer.Modules.Casino.Tests` |
| [Profiles](backend/profiles.md) | `/api/profiles` | `ProfilesDbContext` | `ProfilesUserProfiles`, `ProfilesSocialLinks`, `ProfilesFriendships`, `ProfilesWarehouseInvites`, `ProfilesProcessedMessages` | none; the first consume-only module | `AuctionServer.Modules.Profiles.Tests` |

One context belongs to no module. `DeliveryDbContext` lives in `Shared.Infrastructure` and owns the `DeliveryMessages` table, and the host registers it next to the nine module contexts and migrates all ten at startup when `Database:MigrateOnStartup` is true, as Compose sets it ([`ModulesExtensions.MigrateDatabasesAsync`](../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs)).

The module rules are enforced by convention, not by tooling: no cross-module project reference, no cross-module database query, and `Domain/` and `Application/` free of ASP.NET Core types. The last rule holds for ASP.NET Core itself, but `Application/` handlers do reference the shared `Shared.Infrastructure` types to build reply outbox rows and to call the apply-once inbox operation through their repository.

## Request handling

Every request passes through five middlewares registered in [`Program.cs`](../../Backend/src/AuctionServer.Api/Program.cs), namely `UseForwardedHeaders` (a no-op unless the `Gateway` section is enabled, then it trusts `X-Forwarded-For` and `X-Forwarded-Proto` from the listed networks only), `UseExceptionHandler` (backed by [`GlobalExceptionHandler`](../../Backend/src/AuctionServer.Api/Infrastructure/GlobalExceptionHandler.cs)), `UseCors` (origins from `Cors:AllowedOrigins`, by default `http://localhost:4200`), `UseAuthentication` and `UseAuthorization`. A sixth, `UseRateLimiter`, follows them only when `RateLimiting:Enabled` is true, which Compose and the production stack set and the default `appsettings.json` does not. The nine modules map 58 endpoints, and outside them the host serves the OpenAPI document at `/openapi/v1.json`, three health routes (`/health/live` without checks, `/health/ready` with the checks tagged `ready` and `/health` with all of them) and the Server-Sent Events stream `GET /api/push`, which requires a JWT. The only check today runs a `SELECT 1` against the database through [`DatabaseHealthCheck`](../../Backend/src/AuctionServer.Api/Infrastructure/Health/DatabaseHealthCheck.cs). Endpoints read the caller's id from the `ClaimTypes.NameIdentifier` claim, build a MediatR command or query and call `ISender.Send`, and they contain no business logic and no try/catch. The request pipeline diagram and the authentication details are in [backend/README.md](backend/README.md).

- **Validation.** [`ValidationBehaviour<,>`](../../Backend/src/AuctionServer.Shared.Integration/Validators/ValidationBehaviour.cs) is registered as a MediatR open behavior for every module assembly; it runs all FluentValidation validators of the request and throws `RequestValidationException` (400) with the messages joined by `; `.
- **Errors.** `AppException` carries its own HTTP status, so the handler returns that status with `{ "error": "<message>" }`. `ThrowOnBadRequest` is on in every environment, so a binding failure raises `BadHttpRequestException` and gets the exception's own status and message in the same shape. `DbUpdateConcurrencyException` becomes 409 `Data corrupted, try again`, and anything else is logged and returned as 500 `Unhandled error occurred`.
- **Authentication.** The default `Bearer` scheme is one JWT bearer scheme ([`AuthenticationExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs)). It validates a token against Keycloak's signing keys and expects the issuer `Oidc:Authority` and the audience `Oidc:Audience`. Since 2026-12-25 Keycloak is the only issuer, and the scheme for the tokens Identity signed itself is gone. A further scheme named `ApiKey` reads the `X-Api-Key` header. Two policies exist: `Bot` (`RequireRole("Bot")`) and `BotProvisioning` (the `ApiKey` scheme plus an authenticated user).
- **Rate limiting.** When enabled, one global limiter gives every signed-in user a token bucket per request class. Only POST, PUT and DELETE are classified. `hot-writes` covers casino POSTs, wallet transfers, auction bids and the warehouse join, leave and raise calls, `uploads` covers the avatar `PUT`, and every other write is `writes`. GETs and anonymous calls are never limited. A rejection is 429 with `Retry-After` and `{ "error": "Too many requests." }`. Compose sets 40 tokens refilled at 20 per second for `writes`, 10 at 5 per second for `hot-writes` and 3 at 1 per 10 seconds for `uploads`. The gateway limits per address on top of this ([infrastructure.md](infrastructure.md#gateway)).
- **JSON.** The host keeps the ASP.NET Core web defaults, so response property names are camelCase (`publicAuctionId`, `error`) and request bodies are matched without regard to case; enums are serialized as strings (`JsonStringEnumConverter`), so `Status` and `Rarity` values appear by name.

## Cross-module communication

Modules never call each other. A module that needs another module to react writes an integration event into its own outbox table in the same `SaveChangesAsync` as the state change. That commit wakes the module's outbox processor, which publishes the event, the host stores one delivery row per recipient and wakes the delivery processor, which calls each recipient, and the consuming module records the event id in its inbox table so that a redelivery changes nothing. Both processors also poll their tables every 3 s, as the fallback and the path of the retries. The mechanics, the outbox columns and the retry policy are described in [backend/messaging.md](backend/messaging.md), and the path of one event is:

1. The producer adds an `OutboxMessage` row (`Id` equal to the event's `EventId`, `Type` equal to the event class name, `Content` with the JSON payload) to the same transaction as its entity change.
2. The module's instance of the shared `OutboxProcessor<TContext>` (a `BackgroundService` from `Shared.Infrastructure`, one instance per module) claims up to 20 unprocessed, not dead and due rows as soon as a commit that added outbox rows wakes it, or after the 3 s fallback poll, ordered by `CreatedOn`, leasing them for 30 s through `FOR UPDATE SKIP LOCKED`.
3. It calls [`IIntegrationEventPublisher.PublishAsync`](../../Backend/src/AuctionServer.Shared.Integration/Messaging/IIntegrationEventPublisher.cs); the host resolves it to a chain of two decorators: [`PushEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Push/PushEventPublisher.cs) ([ADR-016](adr/016-server-sent-events-push.md)), which after a successful hand-off forwards a nudge to the open `GET /api/push` streams (18 event types are routed in [`PushRoutes`](../../Backend/src/AuctionServer.Api/Infrastructure/Push/PushRoutes.cs)), around the [`InstrumentedEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InstrumentedEventPublisher.cs) decorator, which measures the hand-off and delegates to the configured transport. The default, [`InProcessEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InProcessEventPublisher.cs), calls `DeliveryDispatcher.AcceptAsync` directly. [`RabbitEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs), which Compose runs ([ADR-013](adr/013-rabbitmq-transport.md)), publishes with confirms to the exchange `auctionserver.events` and, for the four public auction events (`AuctionActivatedEvent`, `BidPlacedEvent`, `AuctionFinishedEvent` and `AuctionCancelledEvent`), also to the topic exchange `auctionserver.market` that feeds the bots. The queue `auctionserver.deliveries` brings the message back, and [`RabbitDeliveryConsumer`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitDeliveryConsumer.cs) (prefetch 20) calls `AcceptAsync`. `AcceptAsync` looks the recipients and their order up in the host's explicit [`IntegrationEventRecipients`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs) map and stores one `DeliveryMessages` row per recipient. The outbox row is marked processed when the transport call returns, which with RabbitMQ is the broker's confirm.
4. The host's single `DeliveryProcessor` claims due delivery rows as soon as the dispatcher has stored new ones, or after the 3 s fallback poll (leased, ordered by `CreatedOn, Position`), deserializes the payload through [`IntegrationEventTypes`](../../Backend/src/AuctionServer.Shared.Integration/Messaging/IntegrationEventTypes.cs) and invokes that one recipient's `INotificationHandler`.
5. A consumer hands the event id and a change delegate to its repository's `ApplyOnceAsync` (the shared `InboxOperation`, ADR-012): it returns early on a recorded `EventId`, runs the change, and saves it together with the `ProcessedMessage` row (and a reply outbox row, when it replies) in one `SaveChangesAsync`, swallowing a failed save only when a re-read shows the `EventId` already recorded; any other database error retries on the delivery row.
6. Any other exception stays on that recipient's delivery row: the `DeliveryProcessor` records it and schedules a retry, and after the fifth failure the row is marked dead, without touching the producer's outbox or the other recipients.

| Event | Payload (besides `EventId`) | Producer | Consumers | Inbox |
|---|---|---|---|---|
| `UserRegisteredEvent` | `PublicUserId`, `Email`, `Username` (defaulted) | Identity `RegisterCommandHandler`, `RegisterBotCommandHandler` | Wallets, Inventory and Profiles `UserRegisteredEventHandler`s | Inventory and Profiles yes; Wallets no, a duplicate hits the wallet primary key and `WalletAlreadyExistException` is swallowed |
| `PlayerLevelledUpEvent` | `UserId`, `PreviousLevel`, `NewLevel`, `RewardAmount` | Wallets `WalletDbContext.SaveChangesAsync` (coalesced level-up drain) | Profiles `PlayerLevelledUpEventHandler` | yes |
| `ItemLockRequestedEvent` | `PublicAuctionId`, `PublicItemId`, `SellerUserId` | Auctions `CreateAuctionCommandHandler` | Inventory `ItemLockRequestedEventHandler` | yes |
| `ItemLockedEvent` | `PublicAuctionId`, `PublicItemId`, `ItemName`, `ItemRarity`, `OfficialPrice` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockedEventHandler` | yes |
| `ItemLockRejectedEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockRejectedEventHandler` | yes |
| `AuctionCancelledEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Auctions `AuctionCloser` | Inventory `AuctionCancelledEventHandler` | yes |
| `FundsLockRequestedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount` | Auctions `PlaceBidCommandHandler` | Wallets `FundsLockRequestedEventHandler` | yes |
| `FundsLockedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount`, `RequestId` (the request's `EventId`, defaulted) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockedEventHandler` | yes |
| `FundsLockRejectedEvent` | `PublicAuctionId`, `BidderUserId`, `Reason`, `RequestId` (the request's `EventId`, defaulted) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockRejectedEventHandler` | yes |
| `FundsUnlockRequestedEvent` | `PublicAuctionId`, `BidderUserId`; warehouse refunds put the warehouse id in `PublicAuctionId` | Auctions `FundsLockedEventHandler`, `AuctionCloser`; Warehouses `LeaveWarehouseWarCommandHandler`, `WarehouseEntryLockedEventHandler`, `WarehouseKeeper` | Wallets `FundsUnlockRequestedEventHandler` | yes |
| `AuctionActivatedEvent` | auction and seller ids, item snapshot, `CurrentPrice`, `EndsOn` | Auctions `ItemLockedEventHandler` | no module handler, the market exchange and the push channel carry it | — |
| `BidPlacedEvent` | `PublicAuctionId`, `NewWinningUserId`, `PreviousWinningUserId?`, `NewPrice`, `PreviousPrice?` | Auctions `FundsLockedEventHandler` | Wallets `BidPlacedEventHandler` | yes |
| `AuctionFinishedEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId?`, `FinalPrice?` | Auctions `AuctionCloser` | Wallets `AuctionFinishedEventHandler`, Inventory `AuctionFinishedEventHandler` | yes, but each handler records it only in its own branch, Wallets with a winner and Inventory without one |
| `AuctionSettledEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId`, `FinalPrice` | Wallets `AuctionFinishedEventHandler` | Inventory `AuctionSettledEventHandler` | yes |
| `ItemSoldToShopEvent` | `PublicItemId`, `OwnerUserId`, `Price` | Inventory `SellItemToShopCommandHandler` | Wallets `ItemSoldToShopEventHandler` | yes |
| `WarehouseStockRequestedEvent` | `PublicWarehouseId`, `Rarities` | Warehouses `WarehouseKeeper` | Inventory `WarehouseStockRequestedEventHandler` | yes |
| `WarehouseStockedEvent` | `PublicWarehouseId`, `Stock` | Inventory `WarehouseStockRequestedEventHandler` | Warehouses `WarehouseStockedEventHandler` | yes |
| `WarehouseEntryLockRequestedEvent` | `PublicWarehouseId`, `UserId`, `Amount` | Warehouses `JoinWarehouseWarCommandHandler` | Wallets `WarehouseEntryLockRequestedEventHandler` | yes |
| `WarehouseEntryLockedEvent` | `PublicWarehouseId`, `UserId`, `RequestId` (the request's `EventId`, defaulted) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockedEventHandler` | yes |
| `WarehouseEntryLockRejectedEvent` | `PublicWarehouseId`, `UserId`, `Reason`, `RequestId` (the request's `EventId`, defaulted) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockRejectedEventHandler` | yes |
| `WarehouseWonEvent` | `PublicWarehouseId`, `WinnerUserId`, `FinalPrice`, `Stock` | Warehouses `WarehouseKeeper` | Wallets `WarehouseWonEventHandler` | yes |
| `WarehouseSettledEvent` | `PublicWarehouseId`, `WinnerUserId`, `Stock` | Wallets `WarehouseWonEventHandler` | Inventory `WarehouseSettledEventHandler` | yes |
| `LoanRequestedEvent` | `PublicLoanId`, `UserId`, `Principal`, `RequiredTurnover` | Banking `CreateLoanCommandHandler` | Wallets `LoanRequestedEventHandler` | yes |
| `LoanApprovedEvent` | `PublicLoanId`, `UserId` | Wallets `LoanRequestedEventHandler` | Banking `LoanApprovedEventHandler` | yes |
| `LoanRejectedEvent` | `PublicLoanId`, `UserId`, `Reason` | Wallets `LoanRequestedEventHandler` | Banking `LoanRejectedEventHandler` | yes |
| `LoanRepaymentRequestedEvent` | `PublicLoanId`, `UserId`, `Amount` | Banking `BankKeeper`, `RepayLoanCommandHandler` | Wallets `LoanRepaymentRequestedEventHandler` | yes |
| `LoanRepaymentCollectedEvent` | `PublicLoanId`, `UserId`, `AmountCollected` | Wallets `LoanRepaymentRequestedEventHandler` | Banking `LoanRepaymentCollectedEventHandler` | yes |
| `PawnshopPaymentRequestedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Amount`, `RequiredTurnover` | Pawnshop `OpenPawnshopCommandHandler`, `BuyBotCommandHandler` | Wallets `PawnshopPaymentRequestedEventHandler` | yes |
| `PawnshopPaymentCompletedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentCompletedEventHandler` | yes |
| `PawnshopPaymentRejectedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Reason` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentRejectedEventHandler` | yes |
| `PawnshopStockRequestedEvent` | `PublicPawnshopId`, `Rarities` | Pawnshop `PawnshopKeeper` | Inventory `PawnshopStockRequestedEventHandler` | yes |
| `PawnshopStockedEvent` | `PublicPawnshopId`, `RequestId`, `Stock` | Inventory `PawnshopStockRequestedEventHandler` | Pawnshop `PawnshopStockedEventHandler` | yes |
| `PawnshopPayoutEvent` | `PublicPawnshopId`, `UserId`, `Amount` | Pawnshop `PawnshopKeeper` | Wallets `PawnshopPayoutEventHandler` | yes |
| `PawnshopItemWithdrawnEvent` | `PublicPawnshopId`, `PublicStockItemId`, `UserId`, `Name`, `Rarity`, `Price` | Pawnshop `WithdrawStockItemCommandHandler` | Inventory `PawnshopItemWithdrawnEventHandler` | yes |
| `CasinoChipPurchaseRequestedEvent` | `PublicPurchaseId`, `UserId`, `Amount` | Casino `PurchaseChipsCommandHandler` | Wallets `CasinoChipPurchaseRequestedEventHandler` | yes |
| `CasinoChipPurchaseCompletedEvent` | `PublicPurchaseId`, `UserId` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseCompletedEventHandler` | yes |
| `CasinoChipPurchaseRejectedEvent` | `PublicPurchaseId`, `UserId`, `Reason` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseRejectedEventHandler` | yes |
| `CasinoCashOutEvent` | `UserId`, `Amount` | Casino `CashOutChipsCommandHandler` | Wallets `CasinoCashOutEventHandler` | yes |

The records live in [`Shared.Integration/Events/`](../../Backend/src/AuctionServer.Shared.Integration/Events), grouped by subject into `Auctions/`, `Banking/`, `Casino/`, `Funds/`, `Items/`, `Pawnshop/`, `Players/`, `Users/` and `Warehouses/`, and the handlers in each module's `Application/Handlers/` folder. Adding an event means adding a record, registering it in `IntegrationEventTypes` and listing its recipients in the host's `IntegrationEventRecipients` map. A type missing from either throws `NotSupportedException`, so the row fails and eventually dead-letters.

## Auction flows

### Creating an auction (item-lock saga)

The sequence below shows how a new auction is stored as `Pending`, how Inventory locks the item and how Auctions activates or cancels the auction when the reply arrives.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-03-auction-creation-saga.dark.svg">
  <img alt="Creating an auction diagram" src="../diagrams/architecture-03-auction-creation-saga.svg">
</picture>

1. The client calls `POST /api/auctions` with `{ itemId, startingPrice, endsOn }` and a JWT; [`AuctionEndpoints`](../../Backend/src/AuctionServer.Modules.Auctions/Presentation/AuctionEndpoints.cs) takes the seller id from the token and sends `CreateAuctionCommand`.
2. `CreateAuctionCommandValidator` requires a positive `StartingPrice` and an `EndsOn` from one minute to 30 days ahead, the same minimum `Auction.Create` checks (`Auction.MinimumDuration`); `Auction.Create` creates the auction with `Status = Pending` and `CurrentPrice = StartingPrice` ([`Auction.cs`](../../Backend/src/AuctionServer.Modules.Auctions/Domain/Entities/Auction.cs)).
3. [`AuctionRepository.CreateAuctionAsync`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Persistence/AuctionRepository.cs) inserts the `Auctions` row and an `OutboxMessages` row carrying `ItemLockRequestedEvent` in one `SaveChangesAsync`; a unique violation on the filtered `ItemId` index (one open auction per item) becomes `AuctionAlreadyExistException` (409).
4. The endpoint returns `201 Created` with `{ publicAuctionId }` before Inventory has seen the request.
5. The Auctions `OutboxProcessor` publishes the event and the dispatcher stores a `DeliveryMessages` row for Inventory, which wakes the `DeliveryProcessor` to claim it and hand it to Inventory, where [`ItemLockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/ItemLockRequestedEventHandler.cs) checks its inbox, loads the item with `GetUserItemAsync(SellerUserId, PublicItemId)` and calls `Item.LockForAuction(PublicAuctionId)`. It replies with `ItemLockedEvent` (name, rarity, official price) or, when the item does not belong to the seller (`UserOrItemDoesntExistException`) or is not `Available` (`ItemNotAvailableException`), with `ItemLockRejectedEvent` carrying the exception message as `Reason`; the item update, the inbox row and the reply are one `SaveChangesAsync`.
6. The Inventory `OutboxProcessor` publishes the reply, the same delivery hop follows with Auctions as the recipient, and [`ItemLockedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/ItemLockedEventHandler.cs) calls `Auction.Activate(itemName, itemRarity, officialPrice)`, which copies the item snapshot onto the auction and switches it to `Active`, and writes `AuctionActivatedEvent` to the outbox; [`ItemLockRejectedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/ItemLockRejectedEventHandler.cs) calls `Auction.Cancel(reason)`.
7. While the auction is `Pending`, a bid fails with 400 `Auction is not active, current status: Pending`; `GET /api/auctions` lists only `Active` auctions, `GET /api/auctions/{id}` returns any status together with `CancellationReason`, and `GET /api/auctions/mine` lists the caller's own auctions in every status. An auction stuck in `Pending` for over 10 minutes (`CreatedOn` plus `PendingActivationTimeout`) is cancelled by `AuctionCloser` with reason `Activation timed out`, and `AuctionCancelledEvent` lets Inventory unlock an already locked item. When nothing is locked for the auction, the handler only records the inbox row.
8. `AuctionActivatedEvent` is registered and published, but no module handles it, so it creates no delivery row. The market exchange carries it to the bots, and since 2026-11-15 the host's push channel forwards it to connected browsers as an `AuctionChanged` plus `AuctionListChanged` nudge ([ADR-016](adr/016-server-sent-events-push.md)).
9. Creation to activation therefore crosses two outbox hops and two delivery hops. Each hop is woken by the commit that feeds it, and the worst case stays four 3 s fallback polls.

### Bidding and locking funds

The sequence below shows the funds-reservation saga: a bid becomes a pending bid, Wallets locks the money, and only the confirmation promotes the leader.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-04-bid-and-funds-lock.dark.svg">
  <img alt="Bidding and locking funds diagram" src="../diagrams/architecture-04-bid-and-funds-lock.svg">
</picture>

1. The client calls `POST /api/auctions/{id}/bid` with `{ amount }`; `PlaceBidCommandValidator` only requires non-empty ids and a positive amount.
2. [`PlaceBidCommandHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Commands/PlaceBid/PlaceBidCommandHandler.cs) loads the tracked auction (404 `AuctionNotFoundException` when missing) and calls `Auction.RequestBid`, which checks in this order: not `Pending` (400 `AuctionNotActiveException`), `Active` and not past `EndsOn` (400 `AuctionClosedException`), amount above `CurrentPrice` (400 `InvalidBidException`), bidder is not the seller (400 `CannotBidOwnItemException`), bidder is not already the winner (400 `AlreadyHighestBidderException`), no other bid in flight (409 `BidInProgressException`). The bid is stored as `PendingBidderId`/`PendingBidAmount` together with `PendingBidRequestId`/`PendingBidRequestedOn` (the request's `EventId` and timestamp), `EndsOn` is extended by `AntiSnipingWindow` (30 s) when less than the window remains, and `SaveChangesWithOutboxAsync` writes the auction and a `FundsLockRequestedEvent` row in one transaction; the endpoint returns 200 with an empty body while the leader is still unchanged.
3. Once the Auctions outbox hop and the delivery hop have carried `FundsLockRequestedEvent` over, Wallets' [`FundsLockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/FundsLockRequestedEventHandler.cs) checks its inbox, loads the bidder's wallet (a missing wallet dead-letters) and calls `Wallet.LockFunds(PublicAuctionId, Amount)`, which adds an `Active` row to the per-bid `FundsLock` ledger and moves the amount from available to locked; it replies with `FundsLockedEvent`, or with `FundsLockRejectedEvent` when the funds are insufficient or an active lock for that auction already exists. Both replies echo the request's `EventId` as `RequestId`. The reply and the inbox row are saved together.
4. The Wallets outbox and the delivery store carry the reply back, and Auctions' [`FundsLockedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockedEventHandler.cs) confirms the bid on an `Active` auction when the reply's `RequestId` matches `PendingBidRequestId`: `ConfirmPendingBid` promotes the pending bid to `CurrentWinningUserId`/`CurrentPrice` and the handler appends a row to the `AuctionsBids` history and emits `BidPlacedEvent` carrying the previous leader and price, all in one `SaveChangesAsync`. When the id matches but the auction is no longer `Active`, it calls `RejectPendingBid` and emits `FundsUnlockRequestedEvent` instead; a reply that does not match the stored request id only emits the unlock and leaves the pending bid untouched. [`FundsLockRejectedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockRejectedEventHandler.cs) clears the pending bid only on a matching `RequestId`; a rejected bidder sees no state change. A pending bid older than `PendingBidTimeout` (1 minute) is rejected by `AuctionCloser`, which emits the same unlock.
5. `BidPlacedEvent` and `FundsUnlockRequestedEvent` travel the same outbox and delivery hops to Wallets, where [`BidPlacedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/BidPlacedEventHandler.cs) releases the previous leader's lock for that auction (`ReleaseLock`; the amount comes from the ledger, not from the event); [`FundsUnlockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/FundsUnlockRequestedEventHandler.cs) releases a lock confirmed too late and treats a missing lock as a valid outcome. All money saves use `CancellationToken.None`.
6. A bid therefore crosses two outbox hops and two delivery hops, each woken by the commit that feeds it, with four 3 s fallback polls as the worst case. The wakeup cut the median `visibility_lag` in the load test from about 6.5 s to 1.5 s ([performance.md](performance.md)). Until the saga settles, another bidder gets 409 `BidInProgressException`, and concurrent writes on one auction are serialized by the `Version` concurrency token (409).

### Closing and settlement

The sequence below shows the background closer ending an auction and the settlement chain that pays the seller and transfers the item.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-05-close-and-settlement.dark.svg">
  <img alt="Closing and settlement diagram" src="../diagrams/architecture-05-close-and-settlement.svg">
</picture>

1. [`AuctionCloser`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Background/AuctionCloser.cs) runs every 3 s, loads up to 20 auctions with `Status = Active` and `EndsOn` in the past, calls `CloseAuction()` on each and adds an `AuctionFinishedEvent` row (`WinnerUserId` from `CurrentWinningUserId`, `FinalPrice` from `CurrentPrice`, both null without a bid); the batch is saved in one `SaveChangesAsync`, and a failure (for example a `Version` conflict with a bid) fails the whole cycle, is logged as `Auction closing cycle failed` and is retried on the next tick.
2. The Auctions `OutboxProcessor` hands the event to the delivery store; the recipient map lists Wallets before Inventory, so the delivery processor visits them in that order.
3. Wallets' [`AuctionFinishedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/AuctionFinishedEventHandler.cs) returns immediately without a winner; otherwise it checks the inbox, consumes the winner's funds lock for that auction (`winner.ConsumeLock(PublicAuctionId)`, 404 `LockNotFoundException` when no active lock exists) and credits the seller with the consumed amount (`seller.AddFunds`), and saves both wallets, the inbox row and an `AuctionSettledEvent` outbox row in one `SaveChangesAsync`.
4. Inventory's [`AuctionFinishedEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/AuctionFinishedEventHandler.cs) acts only without a winner: it finds the item by `LockedForAuctionId` and calls `Item.UnlockItem()`, which returns the item to `Available`.
5. The Wallets `OutboxProcessor` publishes `AuctionSettledEvent`, a delivery row for Inventory follows, and Inventory's [`AuctionSettledEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/AuctionSettledEventHandler.cs) finds the locked item and calls `Item.TransferTo(WinnerUserId)`, which changes the owner, clears the lock and sets `Available`.
6. The 404 and 409 exceptions inside these handlers are deliberately not caught: the message is retried and, after five failures, parked as dead with its error history instead of being skipped silently.

### Warehouse wars (stocking, entry lock, fast bidding, settlement)

The sequence below shows the life of one warehouse war: the keeper stocks it through an Inventory quote, players stake their entry fee through Wallets, the raise windows run locally, and the settlement pays, refunds and mints.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-08-warehouse-war.dark.svg">
  <img alt="Warehouse war diagram" src="../diagrams/architecture-08-warehouse-war.svg">
</picture>

1. [`WarehouseKeeper`](../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) (a 1 s loop) keeps `Warehouses:PoolSize` wars alive: it creates a `Stocking` war from a random tier and asks Inventory for a quote with `WarehouseStockRequestedEvent` carrying rolled rarities. Inventory prices them on transient `Item.Create` results (nothing is saved) and replies with the manifest; `WarehouseStockedEventHandler` stores it in `WarehousesStockItems`, rolls the deliberately misleading public estimate through [`EstimateGenerator`](../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs) and opens the lobby.
2. `POST /api/warehouses/{id}/join` adds a `PendingLock` participant stamped with the request's `EventId` (`EntryRequestId`) and emits `WarehouseEntryLockRequestedEvent`; Wallets locks the tier's entry fee with the generic `FundsLock` ledger and replies, echoing that id as `RequestId`. A matching confirmation activates the participant: at `MinPlayers` active the countdown starts, at `MaxPlayers` bidding starts immediately. A matching rejection frees the seat; a lock that arrives after the war moved on or no longer matches the participant's request id is refunded (`FundsUnlockRequestedEvent`), so no fee can stay stranded and no stale reply can touch a rejoined participant.
3. When the countdown elapses the keeper calls `StartBidding`; raises (`POST /bids`) are local aggregate calls guarded by status, window, participant state, leadership, the tier's increment set and the `EntryFee` budget, racing on the `Version` token. Every raise resets the `RaiseWindow`.
4. When the window expires the keeper settles: with a leader it emits `WarehouseWonEvent` (winner, final price, manifest) plus refunds for the losers; without one it cancels and refunds everybody. Wallets consumes the winner's lock with `Wallet.SpendLock` (the price leaves the economy, the change returns) and emits `WarehouseSettledEvent` in the same transaction; Inventory mints the manifest from that event with `Item.CreateWithPrice`, so money always moves before items; after `Settled` the GET detail reveals the manifest. Full detail in [backend/warehouses.md](backend/warehouses.md).
5. Every event in steps 1, 2 and 4 travels the outbox and delivery hops, so each request and each reply waits for two wakeups, at worst for two 3 s fallback polls (an outbox poll and a delivery poll), while a raise is a local write and skips both.

### Bank loans (turnover gate, maturity collection, overdue retries)

The state diagram shows the life of one loan, and the two sagas behind it (grant and collection) are both request/reply pairs with Wallets.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-09-loan-lifecycle.dark.svg">
  <img alt="Loan lifecycle diagram" src="../diagrams/architecture-09-loan-lifecycle.svg">
</picture>

1. `POST /api/bank/loans` snapshots the configured offer into a `PendingApproval` loan (a filtered unique index allows one open loan per player) and emits `LoanRequestedEvent`. Wallets checks the lifetime-turnover gate and credits the principal in one entity call (`Wallet.DisburseLoan`; the disbursement itself counts toward turnover), replying with `LoanApprovedEvent` or `LoanRejectedEvent`; approval sets `DueOn = now + Term`, rejection frees the slot immediately. The client sees 201 at once and the outcome in `GET /api/bank/loans` once the saga settles, at worst after four 3 s fallback polls.
2. [`BankKeeper`](../../Backend/src/AuctionServer.Modules.Banking/Infrastructure/Background/BankKeeper.cs) (a 5 s loop) requests collection for `Active` loans past `DueOn` (and `POST /api/bank/loans/{id}/repayments` lets the player do it early); `Loan.RequestCollection` moves the loan to `CollectionPending` and emits `LoanRepaymentRequestedEvent` with `Amount = Outstanding`. Wallets answers with whatever `Wallet.CollectUpTo` could take from `AvailableFunds` (locked funds are untouchable, zero is legal).
3. `Loan.ApplyCollection` settles the reply: full coverage destroys the money and ends in `Repaid`; a partial collection requested before `DueOn` returns to `Active` without penalty; a partial collection at or past `DueOn` moves to `Overdue` and charges the one-time penalty on the remainder. The keeper retries `Overdue` loans every `CollectionRetryInterval`, rejects stale approvals and aborts stuck collections after their timeouts (both validated at or above the 10-minute dead-letter horizon). Full detail in [backend/banking.md](backend/banking.md).

### Pawnshop (premises, bot, spawn, withdrawal or automatic sale)

The state diagram shows the two state machines of the module, the pawnshop and the stock item, and a pawnshop bot is an in-game purchase that spawns stock, not one of the market bots. The premises and bot payments are request/reply pairs with Wallets, and every spawn is a request/reply pair with Inventory.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-10-pawnshop-lifecycle.dark.svg">
  <img alt="Pawnshop lifecycle diagram" src="../diagrams/architecture-10-pawnshop-lifecycle.svg">
</picture>

1. `POST /api/pawnshop` stores a `PendingPayment` pawnshop (a filtered unique index allows one live pawnshop per player) and emits `PawnshopPaymentRequestedEvent` with the premises price and the turnover threshold. Wallets checks the gate and debits in one entity call (`Wallet.PayForPawnshop`, which never touches turnover) and replies with `PawnshopPaymentCompletedEvent` or `PawnshopPaymentRejectedEvent`. Completion makes the pawnshop `Active`, rejection frees the slot at once. `POST /api/pawnshop/bot` accepts only a tier strictly higher than the installed bot (409 otherwise) and runs the same payment with a threshold of 0 for a snapshot of that tier, and completion installs the bot.
2. [`PawnshopKeeper`](../../Backend/src/AuctionServer.Modules.Pawnshop/Infrastructure/Background/PawnshopKeeper.cs) (a 5 s loop) requests a spawn when `NextSpawnOn` has passed, with `PawnshopStockRequestedEvent` carrying the bot's rarity. Inventory prices the goods on a transient `Item.Create` result and saves nothing. It replies with `PawnshopStockedEvent`, which echoes the request id, and the pawnshop stores the goods as `InStock` items with `SellAfter = now + StockSellDelay` and the payout rate frozen per item.
3. Within the window `POST /api/pawnshop/stock/{id}/withdraw` marks the item `Withdrawn` and emits `PawnshopItemWithdrawnEvent`, and Inventory mints an `Available` item at the full stock price. At `SellAfter` the keeper sells the due items and emits one `PawnshopPayoutEvent` per pawnshop, and Wallets credits the sum with `AddFunds`, so payouts count toward turnover.
4. The same keeper expires payments and unanswered spawn requests after `PaymentTimeout` and `StockRequestTimeout` (both validated at or above the 10-minute dead-letter horizon). A reply that no longer matches the pending id throws and dead-letters instead of being skipped. Full detail in [backend/pawnshop.md](backend/pawnshop.md).

### Casino (chips, roulette, blackjack, abandoned-hand sweep)

The diagram shows the chip saga around the synchronous games: money enters and leaves the casino through Wallets events, while every spin and every blackjack action is a local write on the chip account.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-11-casino.dark.svg">
  <img alt="Casino diagram" src="../diagrams/architecture-11-casino.svg">
</picture>

1. `POST /api/casino/chips/purchases` stores a `Pending` `ChipPurchase` (a filtered unique index allows one purchase in flight per player; the chip account is created with the first purchase) and emits `CasinoChipPurchaseRequestedEvent`. Wallets debits through `Wallet.Withdraw` (no turnover gate) and replies with `CasinoChipPurchaseCompletedEvent` or `CasinoChipPurchaseRejectedEvent`; completion credits the chips 1:1. A purchase unanswered for `PurchaseTimeout` is expired by [`CasinoKeeper`](../../Backend/src/AuctionServer.Modules.Casino/Infrastructure/Background/CasinoKeeper.cs) (5 s loop), and a completion arriving after the expiry still credits the chips, a deliberate departure from the pawnshop's late-reply rule, because the wallet was already debited.
2. Gameplay is synchronous and publishes nothing. A roulette spin validates the bets, draws the pocket through `ICasinoRandom.Next(37)` and settles every bet at `stake * 36 / covered pockets` (zero loses all outside bets, so the edge is exactly 1/37); a blackjack hand deals from a fresh six-deck shoe (`ShoeCardSource` draws uniformly from the shoe minus the dealt cards, so no card order is persisted), pays 3:2 for a natural and stands on soft 17. Both debit and credit `ChipAccount.Balance` under its `Version` token in one save with the game row.
3. The keeper's second sweep auto-stands blackjack hands abandoned for `HandTimeout`: the dealer plays, the hand settles with `AutoStood` set and any payout is credited in the same cycle.
4. `POST /api/casino/chips/cashouts` debits the chips and writes `CasinoCashOutEvent` in one save; Wallets credits through `Wallet.ReceiveCasinoCashOut`, which never builds `LifetimeTurnover`, so hedged casino play cannot farm the bank or pawnshop gates. Full detail in [backend/casino.md](backend/casino.md).

### Profiles (registration snapshot, level mirror, avatars in SeaweedFS)

Profiles has no saga and publishes nothing, so it is the first consume-only module. The diagram shows the two inbound event flows and the storage seam.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-12-profiles.dark.svg">
  <img alt="Profiles diagram" src="../diagrams/architecture-12-profiles.svg">
</picture>

1. `UserRegisteredEvent` creates the profile with the username snapshot (legacy payloads without the field fall back to `Player`), through the inbox like every consumer.
2. Every counting credit in Wallets may award levels: `AwardLevelRewards` pays `10 * n^2` per level straight into the balance and the overridden `WalletDbContext.SaveChangesAsync` emits one coalesced `PlayerLevelledUpEvent` with absolute levels, which Profiles applies monotonically, so reordered retries cannot regress the mirror.
3. Avatars, social links, friends and warehouse invites are synchronous writes inside the module. Avatar bytes go to SeaweedFS through the `IAvatarStorage` seam under the stable key `avatars/{userId}`; the queryable facts (sniffed type, SHA-256 hash, date) stay as profile columns, and the download proxy streams the object back with `nosniff` and an ETag. Full detail in [backend/profiles.md](backend/profiles.md).

## Data model

The diagram shows the forty tables grouped by owner. The prefix in each entity name is the module, `DELIVERY` marks the host's delivery store, and every relationship between owners is dotted because no foreign key crosses a boundary.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-06-data-model.dark.svg">
  <img alt="Data model diagram" src="../diagrams/architecture-06-data-model.svg">
</picture>

All ten `DbContext`s (the nine module contexts and `DeliveryDbContext`) point at the same database and share the default `__EFMigrationsHistory` table (no context overrides the history table), so isolation rests on discipline and on distinct table names. Identifiers cross module boundaries as copied Guids: `Wallets.UserId` and `Auctions.SellerUserId` hold `Users.PublicUserId`, `Auctions.ItemId` holds `InventoryItems.PublicItemId`, and `InventoryItems.LockedForAuctionId` holds `Auctions.PublicAuctionId`. Column types come from the EF model snapshots in each module's migrations folder.

| Table | Module | Purpose |
|---|---|---|
| `Users` | Identity | accounts; unique `Email`, soft delete through a global query filter on `IsDeleted`, `UserRoles` stored as an integer |
| `IdentityOutboxMessages` | Identity | outbox for `UserRegisteredEvent` |
| `IdentityRefreshTokens` | Identity | one row per issued refresh token, SHA-256 hash only, `FamilyId` shared by a login and its rotations, `RevokedOn` and a `Version` concurrency token. Unused since 2026-12-25, when Keycloak took over the sessions |
| `Wallets` | Wallets | one row per user keyed by `PublicUserId`; `AvailableFunds`, `LockedFunds`, `LifetimeTurnover` (economy credits only, gates the bank offers and the pawnshop premises), `Version` |
| `WalletsFundsLocks` | Wallets | per-bid funds-lock ledger owned by the `Wallet` aggregate; unique (`WalletUserId`, `PublicAuctionId`) while `Status = 0` |
| `WalletsTransfers` | Wallets | append-only player-to-player transfer history, one row per transfer, written with the two balance changes |
| `WalletsOutboxMessages`, `WalletsProcessedMessages` | Wallets | outbox for the saga replies and `AuctionSettledEvent`, inbox |
| `Auctions` | Auctions | auctions with the item snapshot; unique `PublicAuctionId`, unique `ItemId` while `Status IN (0, 1)`, `Version` |
| `AuctionsBids` | Auctions | append-only bid history, one row per confirmed bid, written together with the confirmation |
| `OutboxMessages` | Auctions | outbox; the only table without a module prefix |
| `AuctionsProcessedMessages` | Auctions | inbox |
| `InventoryItems` | Inventory | items; unique `PublicItemId`, unique nullable `LockedForAuctionId`, `Version` |
| `InventoryOutboxMessages`, `InventoryProcessedMessages` | Inventory | outbox, inbox |
| `WarehousesWars` | Warehouses | warehouse wars; unique `PublicWarehouseId`, the hidden `TotalValue`, the public estimates, `EntryFee`, `CurrentPrice`, the timers, `Version` |
| `WarehousesParticipants` | Warehouses | lobby lineup owned by the `WarehouseWar` aggregate; unique (`WarehouseWarId`, `UserId`), `State` (`PendingLock`/`Active`) |
| `WarehousesStockItems` | Warehouses | the hidden manifest, one row per item quoted by Inventory, revealed only after settlement |
| `WarehousesOutboxMessages`, `WarehousesProcessedMessages` | Warehouses | outbox, inbox |
| `BankingLoans` | Banking | loans with the offer snapshot and the frozen `TotalDue`; unique `PublicLoanId`, unique `UserId` while `Status IN (0, 1, 2, 3)`, `Version` |
| `BankingOutboxMessages`, `BankingProcessedMessages` | Banking | outbox, inbox |
| `PawnshopShops` | Pawnshop | pawnshops with the installed and pending bot snapshots and the spawn schedule, with a unique `PublicPawnshopId`, a unique `UserId` while `Status IN (0, 1)` and a `Version` token |
| `PawnshopStockItems` | Pawnshop | goods spawned by the bots with the frozen price and payout rate, with a unique `PublicStockItemId`, a `Status` (`InStock`/`Withdrawn`/`Sold`), `SellAfter` and a `Version` token |
| `PawnshopOutboxMessages`, `PawnshopProcessedMessages` | Pawnshop | outbox, inbox |
| `CasinoAccounts` | Casino | one chip account per player with `Balance`, both lifetime counters and a `Version` token; created on the first purchase |
| `CasinoChipPurchases` | Casino | chip purchases with a unique `PublicPurchaseId`, a unique `UserId` while `Status = 0` and a `Version` token |
| `CasinoRouletteSpins`, `CasinoRouletteBets` | Casino | immutable spin history with the owned bets collection, indexed (`UserId`, `PlacedOn`) |
| `CasinoBlackjackHands` | Casino | blackjack hands with the cards as `integer[]`, a unique `UserId` while `Status = 0` and a `Version` token |
| `CasinoOutboxMessages`, `CasinoProcessedMessages` | Casino | outbox, inbox |
| `ProfilesUserProfiles` | Profiles | one profile per player keyed by `PublicUserId`: the username snapshot, the mirrored level, the `IsPrivate` flag, the avatar type, hash and date, a `Version` token |
| `ProfilesSocialLinks` | Profiles | owned social links, composite key (`ProfileUserId`, `Platform`), at most six per profile |
| `ProfilesFriendships` | Profiles | one row per pair with the canonical (`UserLowId`, `UserHighId`) unique index, `Status` `Pending`/`Accepted` |
| `ProfilesWarehouseInvites` | Profiles | pointer invites to warehouse wars, unique (`InviterId`, `InviteeId`, `PublicWarehouseId`), read-time expiry |
| `ProfilesProcessedMessages` | Profiles | inbox; the module has no outbox |
| `DeliveryMessages` | Delivery, in `Shared.Infrastructure` | the per-recipient delivery queue; one row per event and recipient with the composite key (`MessageId`, `Recipient`), `Position` orders the recipients of one event, the claim order is (`CreatedOn`, `Position`) |

Every outbox table has the same ten columns (`Id`, `Type`, `Content`, `CreatedOn`, `ProcessedOn`, `AttemptCount`, `Errors`, `IsDead`, `NextAttemptOn`, `LeasedUntil`) plus the partial index `IX_{table}_Pending`, and every inbox table has `EventId` and `ProcessedOn`, see [backend/messaging.md](backend/messaging.md). `DeliveryMessages` has the same retry columns as an outbox row and the partial index `IX_DeliveryMessages_Pending`.

## Build and CI

The diagram shows the eleven jobs of the GitHub Actions workflow defined in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-07-ci-pipeline.dark.svg">
  <img alt="Build and CI diagram" src="../diagrams/architecture-07-ci-pipeline.svg">
</picture>

- Every job runs on `ubuntu-latest`, which has Docker preinstalled, so Testcontainers starts PostgreSQL on the runner directly. The .NET jobs install the SDK through `actions/setup-dotnet` and restore NuGet packages from a cache keyed on the csproj hashes.
- `build` runs `dotnet build Backend/AuctionServer.slnx`; `unit-tests`, `integration-tests`, `smoke-tests` and `image` depend on it through `needs`.
- `unit-tests` runs `AuctionServer.Modules.Auctions.Tests` with `--filter "FullyQualifiedName!~IntegrationTests"`, and `integration-tests` runs the Auctions integration tests followed by the whole Wallets, Identity, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles and Shared.Infrastructure test projects and the Api test project with `--filter "FullyQualifiedName!~AuctionServer.Api.Tests.IntegrationTests.Smoke"`. `smoke-tests` runs the other half of the Api project with `--filter "FullyQualifiedName~AuctionServer.Api.Tests.IntegrationTests.Smoke"`, so the smoke suite shows as its own check. The filter names the namespace because `ObservabilityHostSmokeTests` also has `Smoke` in its name and belongs to the general run.
- `gateway-config` runs `nginx -t` on both gateway variants from `Infrastructure/gateway/`, the dev and the edge overlay, in the nginx image read out of `Frontend/Dockerfile`, the same one the shipped gateway runs, and `compose-config` generates the secret files and validates the root `compose.yaml`, alone, with `compose.production.yaml` and with `compose.perf.yaml`, through `docker compose config -q`; both run independently of `build`. A second workflow, [`.github/workflows/perf.yml`](../../.github/workflows/perf.yml), measures two api images with k6 on demand and is described in [performance.md](performance.md#method).
- `compose-keycloak` generates the secret files, starts Keycloak from `compose.yaml`, recreates it to prove a second start on the existing database and reads the realm with `kcadm.sh`. Then it starts Redis and the gateway with the api and runs the other scripts of [`Infrastructure/keycloak/checks/`](../../Infrastructure/keycloak/checks), one per step. A user created with `kcadm.sh` gets a token through the gateway and `/api/push` answers 401 without it and 200 with it. A player registered through the gateway gets a Keycloak token and still logs in at `POST /api/users/login`. After a logout the refresh token is refused. With the client `game-login` deleted by `kcadm.sh` a login answers 503, and it works again once the client is recreated. A provisioned bot whose Keycloak account is deleted gets it back from a second provisioning call. A player whose Keycloak account is deleted gets it back from the startup import after an api restart. A fleet of three bots starts, and one of them logs in through the gateway and reads its inventory. It runs independently of `build`.
- `frontend` runs `npm ci`, `npx ng build` and `npx ng test --watch=false` in `Frontend/` on Node 26, and `bots` runs `pip install -e ".[dev]"`, `ruff check`, `ruff format --check` and `pytest -q` in `Bots/` on Python 3.14; neither needs `build`.
- `image` is a three-leg matrix building [`Backend/Dockerfile`](../../Backend/Dockerfile), [`Frontend/Dockerfile`](../../Frontend/Dockerfile) and [`Bots/Dockerfile`](../../Bots/Dockerfile) with buildx on the `gha` layer cache (one cache scope per image) and, only on a push to `main`, pushes `ghcr.io/zambrzyckii/auction`, `ghcr.io/zambrzyckii/auction-gateway` and `ghcr.io/zambrzyckii/auction-bots`, each tagged `latest`, with the commit sha and with `tree-<hash>`, the git id of its build context. A leg that finds its `tree-<hash>` image published tags it with the new sha instead of rebuilding. The bots run by that content tag in production, so a deployment without bot changes keeps their container. A pull request builds the images without pushing.
- `deploy` runs only on a push, in the `production` environment, one deployment at a time with a 15-minute limit. It needs `unit-tests`, `integration-tests`, `smoke-tests`, `gateway-config`, `compose-config`, `compose-keycloak`, `frontend`, `bots` and `image`, and sends `auctions <commit sha>` over SSH to the forced command of the production host, described in [deployment.md](deployment.md). After the deployment it calls `https://auction-game.com/health/ready` with `curl --fail` and up to 10 retries, and a failure marks the run red without rolling anything back.

## Design patterns in use

- **Modular monolith.** One deployable, nine modules with private tables and private `DbContext`s, a shared contracts project and a shared infrastructure project.
- **CQRS in Auctions, CQS elsewhere.** Auctions writes through EF Core and reads through Dapper over `ISqlConnectionFactory` ([`GetActiveAuctionsQueryHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetActiveAuctions/GetActiveAuctionsQueryHandler.cs)); Wallets, Inventory, Warehouses, Banking, Pawnshop and Casino read through EF Core with `AsNoTracking`.
- **Transactional outbox.** One `OutboxMessage` entity and one generic `OutboxProcessor<TContext>` in `Shared.Infrastructure`, mapped onto a table and run as an instance per publishing module; the event row commits with the state change.
- **Inbox (idempotent consumer).** `ProcessedMessages` tables in Wallets, Auctions, Inventory, Warehouses, Banking, Pawnshop, Casino and Profiles, checked before the change and inserted with it.
- **Saga by choreography.** Auction creation, auction settlement, the warehouse stock quote, the warehouse entry lock, the warehouse settlement, the loan grant, the loan collection, the pawnshop payment, the pawnshop spawn quote and the casino chip purchase are chains of events across modules with no orchestrator; each hop is a local transaction.
- **Optimistic concurrency.** `Version` is a Guid concurrency token on `Auction`, `Wallet`, `Item`, `WarehouseWar`, `Loan`, `Shop`, `StockItem`, `ChipAccount`, `ChipPurchase` and `BlackjackHand`, regenerated inside every mutating method; conflicts surface as 409 or as a retried background cycle.
- **Global error contract.** Domain exceptions derive from `AppException(message, statusCode)` and are mapped by one `IExceptionHandler`.
- **Validation pipeline.** FluentValidation validators next to their commands, executed by a MediatR behavior.
- **Filtered unique indexes.** One open auction per item (`"Status" IN (0, 1)`), one item per auction lock (`LockedForAuctionId`, nulls distinct), one open loan per player (`UserId` filtered on `"Status" IN (0, 1, 2, 3)`), one live pawnshop per player (`UserId` filtered on `"Status" IN (0, 1)`), one casino chip purchase in flight and one active blackjack hand per player (both `UserId` filtered on `"Status" = 0`); Wallets also declares a unique index on `UserId` filtered on `"IsSuspendedWallet" = false`, which adds no constraint because `UserId` is already the primary key.
- **Surrogate key plus public id.** `AuctionId`/`PublicAuctionId`, `Id`/`PublicUserId`, `Id`/`PublicItemId`; only the Guids leave the module.
- **Composition by extension methods.** `Add<Module>Module` and `Map<Module>Endpoints` are the only entry points the host knows.
- **Polling background services.** The host always runs fourteen pollers. `OutboxProcessor<TContext>` (eight instances) and the single `DeliveryProcessor` wait for a wakeup signal with a 3 s fallback poll, `AuctionCloser` is a `BackgroundService` with a fixed 3 s delay between cycles, `WarehouseKeeper` runs on a 1 s delay because the raise windows are measured in seconds, and `BankKeeper`, `PawnshopKeeper` and `CasinoKeeper` run on a 5 s delay against minute-scale loan terms, spawn intervals and timeouts. Three more services are not pollers. `RabbitDeliveryConsumer` exists only with the Rabbit transport and reads the delivery queue as messages arrive, `TestAccountSeeder` exists only when the `TestAccount` section is enabled and seeds the account once per start, and `UserImporter` exists only when `Oidc:Enabled` and `Oidc:ImportUsersOnStartup` are both true and imports the accounts into Keycloak once per start.

## Known limitations

1. The Auctions outbox table is named `OutboxMessages` without a module prefix; the other seven outbox tables are prefixed. The name is explicit, because [`OutboxMessageConfiguration`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Configurations/OutboxMessageConfiguration.cs) passes `"OutboxMessages"` to `OutboxMessageModel.Configure`, which calls `ToTable`.
2. Event handlers are tested by direct invocation; the only automated tests that cross a module boundary are the two saga tests on `SagaStage` from `AuctionServer.TestSupport` (`AuctionServer.Api.Tests`, `IntegrationTests/Sagas/`), added 2026-11-01. The three `WebApplicationFactory` fixtures ([`CustomAPI`](../../Backend/tests/AuctionServer.Modules.Wallets.Tests/IntegrationTests/CustomAPI.cs) in Wallets, `CustomApi` in Identity, `ProfilesCustomApi` in Profiles) migrate only their own module's context, so the other `OutboxProcessor`s, `AuctionCloser` and the four keepers log an error during those tests.
3. `Role.Admin` is defined in [`Role.cs`](../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/Role.cs) but never assigned or checked.
4. Configuration comes from user secrets, `__` environment variables or, in the Compose stack, OpenBao added as the last configuration source (the dead `Backend/.env` pair was deleted in phase six, see [ADR-014](adr/014-openbao-secrets.md)).
5. Auctions migrations live in two folders ([`Migrations/`](../../Backend/src/AuctionServer.Modules.Auctions/Migrations) with the initial migration and the snapshot, [`Infrastructure/Migrations/`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Migrations) with the later ones), so `dotnet ef migrations add` must pass `--output-dir Infrastructure/Migrations`.
6. `AuctionActivatedEvent` is produced and registered but has no handler. The market exchange and the push channel (ADR-016) forward it, which is not a delivery, so this stays true for the delivery pipeline.
7. `Bots:ApiKey` is not validated at startup, and a missing key makes `POST /api/users/bots` answer 401. A host with `Oidc` off starts as well. It accepts no bearer token and answers 503 to login and refresh, so a host run from source without Keycloak cannot sign anyone in ([backend/README.md](backend/README.md#running)).
8. The `unit-tests` CI job covers only the offline tests of `Auctions.Tests`; the offline tests of the other ten projects run only inside `integration-tests`, which needs Docker.
9. The warehouse-war economy has a faucet next to its sink: the winner's final price vanishes, but the minted items can be sold to the shop at `OfficialPrice`, so when typical final prices stay below typical manifest values the wars create money. The deceptive estimates and the tier configuration are the tuning levers; watch it now that the market bots take part in wars.
10. The pawnshop is a faucet that crafting amplifies. An item withdrawn within the window keeps its full price, and `Item.Craft` turns three items of one rarity into one item of the next rarity with a fresh price roll, so each step multiplies value by about 3.3. The owner accepted this on 2026-10-15, and the same faucet already exists for items won in warehouse wars. The numbers are in [backend/pawnshop.md](backend/pawnshop.md#decisions).
11. Resolved pawnshop stock is never deleted. A Pawn Clerk adds about 2 880 rows a day to `PawnshopStockItems`, `GET /api/pawnshop` caps the resolved history at 20 and no retention sweep exists.
12. Outbox throughput caps the number of pawnshop bots, the in-game purchases and not the market bot fleet. Each `OutboxProcessor` claims at most 20 rows per pass but starts the next pass at once after a full batch, so the cap is one sequential processor's publish speed, not measured yet. Under the former fixed 3 s poll it was 20 rows per poll, which about 100 Pawn Clerks at about 240 Pawnshop outbox rows an hour each saturated.
13. Casino variance creates money without a cap. On average both games are sinks (roulette returns exactly 36/37, the measured blackjack edge is about 1.1 % of the stake), but a straight bet returns 36 times the stake, nothing caps a chip balance and the per-user `hot-writes` bucket is the only brake on the game endpoints. The owner accepted this on 2026-10-17; the numbers are in [backend/casino.md](backend/casino.md#games-and-the-house-edge).
14. A script spinning roulette nonstop (the market bots do not play the casino) can win the `Version` race against the casino's purchase-completion handler on all five delivery attempts, dead-lettering the purchase with the wallet debited and no chips credited; reviving the dead row repairs it, because a late completion is tolerated. Casino game history (spins, bets, hands) is also kept forever, like pawnshop stock.
15. The table `IdentityRefreshTokens` is still in the schema although nothing reads or writes it since 2026-12-25, and `Users.PasswordHash` is kept only for the account import and the bot restore ([ADR-020](adr/020-keycloak-issues-session-tokens.md)). A later change drops both together with the import.
16. One sequential `DeliveryProcessor` (20 rows per pass, the next pass at once after a full batch) carries every saga hop, so it is the ceiling of the market bot fleet as much as of any traffic growth: the fleet paces its bids, listings and shop sales to 0.5 per second through its saga bucket and halves that rate when the bid saga's median latency exceeds 12 s, so that players' sagas keep their place in the same queue ([bots/director.md](bots/director.md#the-three-control-laws)).
17. The api does not wait for Keycloak. While it cannot fetch the realm keys, a Keycloak token answers 401 like an invalid one ([`AuthenticationExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs)). The bot fleet logs in there, and registration and bot provisioning answer 503 while Keycloak does not answer ([ADR-019](adr/019-identity-writes-accounts-to-keycloak.md)). Since 2026-12-25 login, refresh and logout answer 503 in that case too ([ADR-020](adr/020-keycloak-issues-session-tokens.md)). A failed compensating delete leaves a Keycloak account without a user, and nothing reports such accounts.

## Related documents

- [README.md](README.md) - documentation index and reading order.
- [backend/README.md](backend/README.md) - projects, running, configuration, request pipeline, error contract, tests.
- [backend/messaging.md](backend/messaging.md) - outbox, inbox, delivery, retry policy, event catalog.
- [backend/auctions.md](backend/auctions.md), [backend/wallets.md](backend/wallets.md), [backend/inventory.md](backend/inventory.md), [backend/identity.md](backend/identity.md), [backend/warehouses.md](backend/warehouses.md), [backend/banking.md](backend/banking.md), [backend/pawnshop.md](backend/pawnshop.md), [backend/casino.md](backend/casino.md), [backend/profiles.md](backend/profiles.md) - module chapters.
- [frontend/README.md](frontend/README.md) - the Angular client, its views, session and push client.
- [bots/README.md](bots/README.md) - the market bot fleet.
- [infrastructure.md](infrastructure.md) - Compose services, gateway, connection pooling, broker, secrets, backups and the OIDC provider.
- [deployment.md](deployment.md) - the CD pipeline and the production override.
- [operations.md](operations.md) - backups, restores and reviving dead outbox rows.
- [performance.md](performance.md) - k6 scenarios and the measured baseline.
- [VISION.md](VISION.md) - target system and planned work.
- [adr/](adr) - architecture decision records.
