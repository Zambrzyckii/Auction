# CLAUDE.md

Guidance for Claude Code in `Backend/`, the .NET 10 modular monolith. This file keeps the commands,
the traps that break silently and a map of the docs. The docs explain, this file points. When a docs
page and the code disagree, the code wins and the drift is worth reporting.

Neighbours: [`../Frontend/CLAUDE.md`](../Frontend/CLAUDE.md), [`../Bots/CLAUDE.md`](../Bots/CLAUDE.md),
[`../Infrastructure/`](../Infrastructure) described in [infrastructure.md](../docs/en/infrastructure.md).

## Commands

All commands run from `Backend/`. The solution is `AuctionServer.slnx` (.NET SDK 10.0.301, `dotnet-ef` 10.0.9).

```bash
dotnet build AuctionServer.slnx
dotnet run --project src/AuctionServer.Api        # http://localhost:5244 (https profile 7009)
dotnet test AuctionServer.slnx                    # starts Docker containers, see Tests
docker compose up -d                              # from the repo ROOT, after ./Infrastructure/secrets/gen-secrets.sh once
```

The Compose stack serves everything behind the nginx gateway on `http://localhost:8080` and migrates
all ten contexts at startup (`Database__MigrateOnStartup=true`). Full manual path, secrets and schema
commands: [backend/README.md#running](../docs/en/backend/README.md#running).

### Tests

```bash
dotnet test tests/AuctionServer.Modules.Auctions.Tests --filter "FullyQualifiedName!~IntegrationTests"   # offline only
dotnet test tests/AuctionServer.Modules.Auctions.Tests \
  --filter "FullyQualifiedName~AuctionTests.ApplyNewBid_WhenAmountIsHigher_ShouldUpdateCurrentPrice"
```

- Integration tests need a **running Docker daemon**. A bare `dotnet test` silently starts
  `postgres:16-alpine` (the `TestDatabase.Image` constant in `tests/AuctionServer.TestSupport`), and
  `Api.Tests` also starts nginx, PgBouncer, Redis, RabbitMQ, OpenBao and Keycloak.
- CI keeps one Docker-free job by running Auctions with the `!~IntegrationTests` filter above.
- Host tests that share `CustomApi` join the `HostIntegration` xUnit collection (Profiles has
  `ProfilesHostIntegration`). The factory sets process-wide environment variables, so **never attach
  it through `IClassFixture`**. A second parallel instance corrupts the first.
- Module factories migrate only their own context, so the other modules' background services log
  errors against missing tables. That noise is expected.
- Saga tests run on `SagaStage` in `TestSupport`, which never publishes anything itself.
- Test names follow `Method_WhenCondition_ShouldResult`.
- Details and the per-project counts: [backend/README.md#testing](../docs/en/backend/README.md#testing).

### EF Core migrations

Each module owns its `DbContext`, so `--project`, `--startup-project`, `--context` and `--output-dir`
are always required.

```bash
dotnet ef migrations list --project src/AuctionServer.Modules.Wallets \
  --startup-project src/AuctionServer.Api --context WalletDbContext --no-connect
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.<Module> \
  --startup-project src/AuctionServer.Api --context <Context> --output-dir <Folder>
```

| Module | Context | `--output-dir` |
|---|---|---|
| Auctions | `AuctionDbContext` | `Infrastructure/Migrations` |
| Identity, Wallets, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles | `IdentityDbContext`, `WalletDbContext`, `InventoryDbContext`, `WarehouseDbContext`, `BankingDbContext`, `PawnshopDbContext`, `CasinoDbContext`, `ProfilesDbContext` | `Infrastructure/Persistence/Migrations` |
| `Shared.Infrastructure` (delivery store) | `DeliveryDbContext` | `Delivery/Migrations` |

- **Auctions has two migration folders.** `Migrations/` holds the initial migration and the snapshot
  (legacy name `AppDbContextModelSnapshot.cs`). Every later migration lives in
  `Infrastructure/Migrations/`. Without `--output-dir` a new migration lands in the old folder.
- `Add_Auction_Status_And_Item_Snapshot` is hand-edited. It adds `Status`, backfills it from `IsClosed`
  with raw SQL and only then drops the column. Keep that order if you ever regenerate it.
- All contexts share **one physical database** and one `__EFMigrationsHistory` table. Isolation is
  discipline, not a schema boundary. Table names must be globally unique and carry the module prefix.
- Per-module migration lists: the "Running" section of each module chapter under
  [docs/en/backend/](../docs/en/backend/README.md#chapters).

### Configuration

`appsettings.json` has no secrets. Locally they come from user secrets, in containers from `__`
environment variables, and in Compose from OpenBao, added as the last source so it wins (ADR-014).

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<npgsql-connection-string>" --project src/AuctionServer.Api
dotnet user-secrets set "Jwt:Key" "<random-string-min-32-chars>" --project src/AuctionServer.Api
dotnet user-secrets set "Bots:ApiKey" "<random-string>" --project src/AuctionServer.Api
```

- A missing connection string fails fast at startup. So does a missing `Wallets:StartingFunds` and a
  missing `Warehouses`, `Banking`, `Pawnshop`, `Casino` or `Profiles` section.
- **A missing `Jwt:Key` does not fail at startup.** The app starts and every request answers 500.
- A missing `Bots:ApiKey` also starts fine, and `POST /api/users/bots` answers 401.
- Optional sections (`Gateway`, `Cache`, `RateLimiting`, `Observability`, `Vault`, `Oidc`,
  `TestAccount`) are off when absent and fail fast on bad values once enabled. `Messaging` defaults
  to the in-process transport.
- Every key with its default and failure mode: [backend/README.md#configuration](../docs/en/backend/README.md#configuration).
  Secret rotation runbook: [operations.md](../docs/en/operations.md).

## Rules that break silently

Module boundaries are in the root [`../CLAUDE.md`](../CLAUDE.md). These rules come on top, and the
compiler catches none of them.

- **New module.** Add its assembly to `ModuleAssemblies` in
  `src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs`. Assembly scanning is not
  automatic. The same class also lists the module's options and `Add*Module` call in `AddModules`,
  its `DbContext` in `MigrateDatabasesAsync` and its endpoints in `MapModuleEndpoints`.
- **New integration event.** Register it in `IntegrationEventTypes` and in the host's
  `IntegrationEventRecipients` map, or it dead-letters with `NotSupportedException`. If a browser
  should hear about it, add a row to `PushRoutes.Build()` too. Build outbox rows only through
  `OutboxMessage.From(IIntegrationEvent)`.
- **Consumers** go through the repository's `ApplyOnceAsync` (the shared inbox operation). They
  never catch illegal state transitions, so the delivery retries and dead-letters visibly.
- **Enum integers behind filtered unique indexes are never renumbered** (`AuctionStatus`,
  `FundsLockStatus`, `LoanStatus`, `ShopStatus`, `ChipPurchaseStatus`, `BlackjackHandStatus`, and the
  Profiles enums stored as integers). The index filters and one data migration use the raw numbers.
- **Aggregates** regenerate their `Guid Version` concurrency token in every mutating method.
  Invariants live in the entity, never in the handler.
- **Financial saves** pass `CancellationToken.None`. Reads pass the request token.
- **Raw SQL** in the Auctions read path keeps every identifier double-quoted, and the SELECT list
  follows the DTO record's parameter order, because Dapper binds by position.
- **Errors** are nested `AppException` types with a status code, mapped by `GlobalExceptionHandler`.
  Endpoints hold no try/catch and only build and send a MediatR message.
- **Validators** sit next to their command and use lambda overloads for time-dependent rules
  (`GreaterThan(_ => DateTimeOffset.UtcNow)`), because a captured constant freezes.
- Policy names are plain strings repeated across projects. Keep `"Bot"` and `"BotProvisioning"`.
- `Domain` and `Application` stay free of ASP.NET Core types.

The full list with reasons: [CONVENTIONS.md](../docs/en/CONVENTIONS.md#3-code-conventions).

## Documentation map

- [docs/en/README.md](../docs/en/README.md), the index and reading order
  - [ARCHITECTURE.md](../docs/en/ARCHITECTURE.md), how the system is built, the sagas, data model and known limitations
  - [VISION.md](../docs/en/VISION.md), target architecture and roadmap
  - [STATE.md](../docs/en/STATE.md), what exists today
  - [CONVENTIONS.md](../docs/en/CONVENTIONS.md), code, docs, testing and git rules
  - [DECISIONS.md](../docs/en/DECISIONS.md), the decision log, and [adr/](../docs/en/adr) with the ADRs
  - [CHANGELOG.md](../docs/en/CHANGELOG.md), how the project got here
  - [operations.md](../docs/en/operations.md), [performance.md](../docs/en/performance.md), [deployment.md](../docs/en/deployment.md), [infrastructure.md](../docs/en/infrastructure.md)
  - [backend/README.md](../docs/en/backend/README.md), projects, layout, running, configuration, pipeline, errors, testing
    - [messaging.md](../docs/en/backend/messaging.md), outbox, delivery, inbox, retries, event catalog
    - [auctions.md](../docs/en/backend/auctions.md), auction lifecycle, Dapper read path, read cache
    - [wallets.md](../docs/en/backend/wallets.md), funds locks, transfers, turnover, player levels
    - [identity.md](../docs/en/backend/identity.md), JWT, refresh token rotation, bots, roles
    - [inventory.md](../docs/en/backend/inventory.md), items, locks, quoting for warehouses and the pawnshop
    - [warehouses.md](../docs/en/backend/warehouses.md), [banking.md](../docs/en/backend/banking.md), [pawnshop.md](../docs/en/backend/pawnshop.md), [casino.md](../docs/en/backend/casino.md), [profiles.md](../docs/en/backend/profiles.md)

Every page has a Polish 1:1 counterpart under `docs/pl/`. A behaviour change updates the module
chapter in both languages ([CONVENTIONS.md](../docs/en/CONVENTIONS.md#6-definition-of-done)).

## Aspirational vs. implemented

All nine modules, the outbox processors, the delivery processor and the background keepers are live.
What exists is in [STATE.md](../docs/en/STATE.md), what is missing in
[ARCHITECTURE.md#known-limitations](../docs/en/ARCHITECTURE.md#known-limitations) and what is planned in
[VISION.md](../docs/en/VISION.md). Check the code before building on a roadmap claim.

- Auctions created before the item-lock saga (any `ItemId`, no locked item) dead-letter in Inventory
  with a 404 when they close. Clean the dev database rather than special-casing them.
- `AuctionActivatedEvent` has no module recipient. It reaches only the push routes and the market exchange.
- MediatR 14 runs without a `LicenseKey` and logs a license warning at startup. Production use needs a key.
