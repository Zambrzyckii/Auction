# Backend overview

> English version. Polish 1:1 counterpart: [../../pl/backend/README.md](../../pl/backend/README.md)

The backend is the whole code base of the repository. The solution [`Backend/AuctionServer.slnx`](../../../Backend/AuctionServer.slnx) holds twelve source projects under `src/`, plus eleven test projects and one shared test library under `tests/`, all targeting `net10.0`. This page lists the projects and their packages, the folder layout inside a module, how to run and configure the host, how a request travels through the pipeline, the error contract and how the tests are organised. Every command below runs from `Backend/`.

## Projects

| Project | Role | Key packages | References |
|---|---|---|---|
| [`AuctionServer.Api`](../../../Backend/src/AuctionServer.Api/AuctionServer.Api.csproj) | host (`Microsoft.NET.Sdk.Web`), user-secrets id `577a6cdc-f271-456d-bdda-b8da6c8d3aa5` | FluentValidation 12.1.1 with DI extensions, MediatR 14.2.0, Microsoft.AspNetCore.Diagnostics 2.3.11, Microsoft.AspNetCore.Http 2.3.11, Microsoft.AspNetCore.OpenApi 10.0.13, Microsoft.Extensions.Caching.StackExchangeRedis 10.0.13, Microsoft.EntityFrameworkCore.Design 10.0.9, five OpenTelemetry packages at 1.20.1 (the OTLP exporter, `Extensions.Hosting` and the AspNetCore, Http and Runtime instrumentation), RabbitMQ.Client 7.2.2 | the nine modules |
| [`AuctionServer.Modules.Auctions`](../../../Backend/src/AuctionServer.Modules.Auctions/AuctionServer.Modules.Auctions.csproj) | auctions and bidding | Dapper 2.1.79, MediatR 14.2.0, Microsoft.AspNetCore.Http 2.3.11, Microsoft.EntityFrameworkCore 10.0.9, Microsoft.Extensions.Caching.Hybrid 10.11.0, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Identity`](../../../Backend/src/AuctionServer.Modules.Identity/AuctionServer.Modules.Identity.csproj) | accounts, login, JWT, bot provisioning | BCrypt.Net-Next 4.2.0, FluentValidation 12.1.1, Microsoft.AspNetCore.Authentication.JwtBearer 10.0.9, EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure` |
| [`AuctionServer.Modules.Inventory`](../../../Backend/src/AuctionServer.Modules.Inventory/AuctionServer.Modules.Inventory.csproj) | items, crafting, shop, locks | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Wallets`](../../../Backend/src/AuctionServer.Modules.Wallets/AuctionServer.Modules.Wallets.csproj) | virtual funds, with an unused user-secrets id `3a6d8b79-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Warehouses`](../../../Backend/src/AuctionServer.Modules.Warehouses/AuctionServer.Modules.Warehouses.csproj) | warehouse wars: pool, lobby, fast bidding, hidden manifest, with an unused user-secrets id `8f20c3da-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Banking`](../../../Backend/src/AuctionServer.Modules.Banking/AuctionServer.Modules.Banking.csproj) | bank loans: turnover-gated offers, maturity collection, overdue retries, with an unused user-secrets id `b7414c96-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Pawnshop`](../../../Backend/src/AuctionServer.Modules.Pawnshop/AuctionServer.Modules.Pawnshop.csproj) | pawnshop with premises, a bot ladder, timed stock and automatic sale | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Casino`](../../../Backend/src/AuctionServer.Modules.Casino/AuctionServer.Modules.Casino.csproj) | casino: chips, european roulette, blackjack | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Profiles`](../../../Backend/src/AuctionServer.Modules.Profiles/AuctionServer.Modules.Profiles.csproj) | player profiles: levels, avatars in SeaweedFS, social links, friends, warehouse invites, privacy toggle | AWSSDK.S3 4.0.104.6, EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Shared.Integration`](../../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj) | event contracts, `AppException`, publisher seam, `TransportUnavailableException`, validation behavior, outbox and delivery metrics | FluentValidation 12.1.1, MediatR 14.2.0 | none |
| [`AuctionServer.Shared.Infrastructure`](../../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj) | shared outbox, inbox and delivery implementation: the `OutboxMessage`, `ProcessedMessage` and `DeliveryMessage` entities, the generic `OutboxProcessor<TContext>`, `OutboxCourier` and `DeliveryCourier` (leased claims and cleanup), the wakeup signals with `OutboxWakeInterceptor`, the `InboxOperation.ApplyOnceAsync` extension, `DeliveryDispatcher` with `DeliveryDbContext` and its migrations, and the `AddOutboxProcessor`/`AddDeliveryProcessor` registrations | EF Core 10.0.9 with Relational, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2 | `Shared.Integration`, framework reference `Microsoft.AspNetCore.App` |
| `AuctionServer.Modules.{Auctions,Banking,Casino,Identity,Inventory,Pawnshop,Profiles,Wallets,Warehouses}.Tests` | one xUnit project per module | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Testcontainers.PostgreSql 4.12.0, SSH.NET 2026.0.0 (direct override of a vulnerable transitive dependency, GHSA-q939-rpr3-3284); Identity, Wallets and Profiles add Microsoft.AspNetCore.Mvc.Testing 10.0.9 | the module under test and `AuctionServer.TestSupport`; Identity, Wallets and Profiles tests also reference `AuctionServer.Api` |
| `AuctionServer.Api.Tests` | host tests, offline in `Authentication/`, `Caching/`, `Errors/`, `Gateway/`, `Health/`, `Messaging/`, `Observability/`, `Push/`, `RateLimiting/`, `Secrets/`, `TestAccount/` and `UserImport/` (the option validators, the choice of the bearer scheme by token issuer, the orphan-span sampler, the publisher decorators, the push routing, connections and SSE endpoint, the rate-limit classifier and limiter, the vault configuration provider, outbox metrics, the binding-failure contract, health endpoints, when the user importer is registered and what it logs, host smoke) and on Testcontainers under `IntegrationTests/` (the nginx gateway against traefik/whoami, PgBouncer, Redis, RabbitMQ, OpenBao, Keycloak with its realm behind that gateway, and the cross-module saga tests on `SagaStage`) | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Microsoft.AspNetCore.Mvc.Testing 10.0.9, Microsoft.Extensions.Diagnostics.Testing 10.11.0, Testcontainers 4.12.0, Testcontainers.PostgreSql 4.12.0, Testcontainers.Redis 4.12.0 | `AuctionServer.Api`, `AuctionServer.TestSupport` |
| `AuctionServer.Shared.Infrastructure.Tests` | shared outbox, inbox and delivery tests: the entity offline, the couriers, dispatcher, delivery processor and apply-once inbox operation on Testcontainers (concurrent claims take disjoint rows, a leased row is not re-claimed, cleanup deletes only processed rows past retention, recipients run in map order, one failing recipient stops neither the others nor its own dead letter, accept is idempotent, the inbox swallows a lost duplicate race whichever index fails first and propagates a foreign unique violation) | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2, Testcontainers.PostgreSql 4.12.0, SSH.NET 2026.0.0 | `AuctionServer.Shared.Infrastructure`, `AuctionServer.TestSupport` |
| [`AuctionServer.TestSupport`](../../../Backend/tests/AuctionServer.TestSupport/AuctionServer.TestSupport.csproj) | shared test library: the pinned `postgres:16-alpine` image constant (`TestDatabase`) and the `SagaStage<TEntryPoint>` whole-host fixture behind the saga tests | Microsoft.AspNetCore.Mvc.Testing 10.0.9, Npgsql 10.0.2, SSH.NET 2026.0.0, Testcontainers.PostgreSql 4.12.0, xunit 2.9.3 | none; all eleven test projects reference it |

Package versions are not uniform across the stack (EF Core 10.0.9, the Npgsql provider 10.0.2, MediatR 14.2.0, FluentValidation 12.1.1, RabbitMQ.Client 7.2.2, OpenTelemetry 1.20.1, `Microsoft.AspNetCore.Http` 2.3.11), so the table is the reference. `BackgroundService` and the hosting abstractions come from the `Microsoft.AspNetCore.App` framework reference, not from a package.

MediatR 14 is a commercial package. The host configures no `LicenseKey`, so it logs a license warning at startup, which the vendor allows for development and testing, and production use needs a key in the `LicenseKey` setting or the `MEDIATR_LICENSE_KEY` environment variable. Neither MediatR nor FluentValidation is scanned automatically. [`ModulesExtensions.AddModules`](../../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs) makes one `AddValidatorsFromAssemblies` call and one `AddMediatR` call over the nine module assemblies, and that `AddMediatR` call adds the shared `ValidationBehaviour<,>` once. A new module needs its assembly in the `ModuleAssemblies` list.

## Folder layout

```text
Backend/
├── AuctionServer.slnx                      solution (XML format)
├── src/
│   ├── AuctionServer.Api/                  Program.cs, appsettings*.json, Infrastructure/{Authentication,Caching,Gateway,Health,Http,Messaging,Modules,Observability,Push,RateLimiting,Secrets,TestAccount,UserImport,GlobalExceptionHandler.cs}
│   ├── AuctionServer.Shared.Integration/   Events/, Exceptions/, Messaging/, Observability/, Validators/
│   ├── AuctionServer.Shared.Infrastructure/ Outbox/ (entity, model, processor, courier, registration), Inbox/ (entity, model, apply-once operation) and Delivery/ (entity, context, migrations, dispatcher, courier, processor)
│   └── AuctionServer.Modules.<Name>/
│       ├── <Name>ModuleExtensions.cs       Add<Name>Module(): DbContext, repository, background services
│       ├── Presentation/                   <Name>Endpoints.cs (minimal API group) and Request/ records
│       ├── Application/                    Commands/ or Command/, Queries/, Handlers/ (event handlers), Interfaces/
│       ├── Domain/                         Entities/, Enums/, Exceptions/
│       └── Infrastructure/                 Persistence/ (DbContext, repository, migrations), Configurations/ or Configuration/
│                                           (entity mappings, including the outbox and inbox tables) and, in the five keeper
│                                           modules, Background/ (AuctionCloser, the keepers)
└── tests/
    ├── AuctionServer.Api.Tests/            Authentication/, Caching/, Errors/, Gateway/, Health/, Messaging/, Observability/, Push/, RateLimiting/, Secrets/, TestAccount/, UserImport/ (offline) and IntegrationTests/ (Testcontainers)
    ├── AuctionServer.Modules.<Name>.Tests/ Application/, Domain/, Infrastructure/ (offline) and IntegrationTests/ (Testcontainers)
    ├── AuctionServer.Shared.Infrastructure.Tests/ Outbox/ (entity, offline) and IntegrationTests/ (couriers, dispatcher, delivery processor and apply-once inbox on Testcontainers)
    └── AuctionServer.TestSupport/          TestDatabase (pinned image) and SagaStage (whole-host saga fixture)
```

The folder names are not perfectly uniform. Auctions and Identity use `Application/Commands/`, Inventory, Wallets, Warehouses, Banking, Pawnshop, Casino and Profiles use `Application/Command/`. Auctions uses `Infrastructure/Configurations/`, the others `Infrastructure/Configuration/`. The Auctions migrations are split between `Migrations/` (initial migration and snapshot) and `Infrastructure/Migrations/`, while the other modules keep them under `Infrastructure/Persistence/Migrations/`.

## Running

The one-command path is the Compose file in the repository root, after a one-time `./Infrastructure/secrets/gen-secrets.sh`. The command `docker compose up -d` builds the host image ([`Backend/Dockerfile`](../../../Backend/Dockerfile)), starts `postgres:16-alpine` (host port 5436) behind PgBouncer, Redis, RabbitMQ, `chrislusf/seaweedfs:4.48` (the avatar storage, reachable only inside the Compose network), OpenBao with its `vault-init` seeder, Keycloak with its `keycloak-db-init` job, and the API, which reads its secrets from the vault (ADR-014), behind the nginx gateway on `http://localhost:8080`, and the host applies the migrations of all ten contexts (the nine modules and the shared delivery store) before serving traffic because Compose sets `Database__MigrateOnStartup=true` (the flag defaults to `false` in [`appsettings.json`](../../../Backend/src/AuctionServer.Api/appsettings.json)). Compose also switches on the options that default to off, namely the `Cache`, `Messaging` (Rabbit transport), `RateLimiting`, `Gateway`, `Observability`, `Vault` and `Oidc` sections.

The manual path below runs the host from source. It needs a reachable PostgreSQL, three secrets and the schema of all ten contexts. Avatar endpoints additionally need a reachable SeaweedFS and answer 503 without one, while everything else runs fine. The `dotnet ef` tool is required for the migration step, and the last command matters because without the `DeliveryMessages` table the dispatcher cannot store any delivery, so the hand-off of every event that has a recipient fails.

```bash
# 1. PostgreSQL (any instance works; this one listens on 6767)
docker run -d --name auction_db -p 6767:5432 -e POSTGRES_USER=<user> -e POSTGRES_PASSWORD=<pass> -e POSTGRES_DB=AuctionDb postgres:16-alpine

# 2. Secrets, stored in the user-secrets store of the host project
cd Backend
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=6767;Database=AuctionDb;Username=<user>;Password=<pass>" --project src/AuctionServer.Api
dotnet user-secrets set "Jwt:Key" "<random string, at least 32 characters>" --project src/AuctionServer.Api
dotnet user-secrets set "Bots:ApiKey" "<random string>" --project src/AuctionServer.Api

# 3. Schema, one command per context (nine modules and the delivery store)
dotnet ef database update --project src/AuctionServer.Modules.Identity --startup-project src/AuctionServer.Api --context IdentityDbContext
dotnet ef database update --project src/AuctionServer.Modules.Wallets --startup-project src/AuctionServer.Api --context WalletDbContext
dotnet ef database update --project src/AuctionServer.Modules.Auctions --startup-project src/AuctionServer.Api --context AuctionDbContext
dotnet ef database update --project src/AuctionServer.Modules.Inventory --startup-project src/AuctionServer.Api --context InventoryDbContext
dotnet ef database update --project src/AuctionServer.Modules.Warehouses --startup-project src/AuctionServer.Api --context WarehouseDbContext
dotnet ef database update --project src/AuctionServer.Modules.Banking --startup-project src/AuctionServer.Api --context BankingDbContext
dotnet ef database update --project src/AuctionServer.Modules.Pawnshop --startup-project src/AuctionServer.Api --context PawnshopDbContext
dotnet ef database update --project src/AuctionServer.Modules.Casino --startup-project src/AuctionServer.Api --context CasinoDbContext
dotnet ef database update --project src/AuctionServer.Modules.Profiles --startup-project src/AuctionServer.Api --context ProfilesDbContext
dotnet ef database update --project src/AuctionServer.Shared.Infrastructure --startup-project src/AuctionServer.Api --context DeliveryDbContext

# 4. Run (http://localhost:5244, profile "http" in launchSettings.json)
dotnet run --project src/AuctionServer.Api

# 5. Tests (every module project starts PostgreSQL through Testcontainers, so Docker must be running)
dotnet test AuctionServer.slnx
```

Besides the business endpoints the host serves `/health/live` (no checks), `/health/ready` and `/health` (both run the `SELECT 1` database check), the OpenAPI document at `/openapi/v1.json`, which the gateway opens to private networks only, and the Server-Sent Events push stream at `GET /api/push` (JWT required, `event: connected` first, `ping` after 15 s of silence, nudges per [ADR-016](../adr/016-server-sent-events-push.md)). The first useful call is `POST /api/users/register`, followed by `POST /api/users/login` to obtain a token. [`AuctionServer.Api.http`](../../../Backend/src/AuctionServer.Api/AuctionServer.Api.http) still contains the project-template request to `/weatherforecast/`, which does not exist.

## Configuration

Settings are read through `IConfiguration`, so every key can come from `appsettings.json`, user secrets or an environment variable with `__` as the separator (`ConnectionStrings__DefaultConnection`, `Jwt__Key`, `Bots__ApiKey`), which is how the integration tests and a container would supply them. `Cors:AllowedOrigins` (an array, default `http://localhost:4200`) feeds the CORS policy and `Database:MigrateOnStartup` (default `false`) applies the migrations of all ten contexts before the host serves traffic.

| Key | Default | Required | When missing | Used by |
|---|---|---|---|---|
| `ConnectionStrings:DefaultConnection` | none | yes | startup throws `InvalidOperationException` (`Missing configuration value 'ConnectionStrings:DefaultConnection'`) in [`Program.cs`](../../../Backend/src/AuctionServer.Api/Program.cs) | the ten `DbContext`s and `SqlConnectionFactory` |
| `Jwt:Key` | none | yes, at least 32 characters | every request, anonymous ones included, answers 500 `Unhandled error occurred`, because the bearer options are built per request and cannot be built without a key; a key shorter than 32 characters lets the host run, but a login with valid credentials answers 500 `Server configuration error` | bearer validation in [`AuthenticationExtensions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs), token issuing in `LoginCommandHandler` |
| `Jwt:Issuer` | `AuctionServer` | no | — | bearer validation and token issuing |
| `Jwt:Audience` | `AuctionServer.Client` | no | — | bearer validation and token issuing |
| `Bots:ApiKey` | none | for bot provisioning | `POST /api/users/bots` answers 401 with an empty body; the handler's reason, `API key authentication is not configured`, is not returned | [`ApiKeyAuthenticationHandler`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/ApiKeyAuthenticationHandler.cs) |
| `Wallets:StartingFunds` | `300` | yes, greater than zero | startup throws `InvalidOperationException`; a value of zero or less throws `ArgumentOutOfRangeException` in `AddWalletsModule` | `WalletsOptions`, consumed by the Wallets `UserRegisteredEventHandler` |
| `Inventory:StarterItems` | three `Common` items | no | an absent or empty list disables the starter pack; an entry with an empty name throws `ArgumentException` in `AddInventoryModule` | `InventoryOptions`, consumed by the Inventory `UserRegisteredEventHandler` |
| `Warehouses` (whole section) | see [warehouses.md](warehouses.md) | yes | startup throws `Missing configuration section 'Warehouses'`; invalid values fail in `AddWarehousesModule` | `WarehousesOptions`, consumed by the keeper, the handlers and the queries |
| `Banking` (whole section) | see [banking.md](banking.md) | yes | startup throws `Missing configuration section 'Banking'`; invalid values fail in `AddBankingModule` | `BankingOptions`, consumed by the keeper, the handlers and the queries |
| `Pawnshop` (whole section) | see [pawnshop.md](pawnshop.md) | yes | startup throws `Missing configuration section 'Pawnshop'` and invalid values fail in `AddPawnshopModule` | `PawnshopOptions`, consumed by the keeper, the handlers and the queries |
| `Casino` (whole section) | see [casino.md](casino.md) | yes | startup throws `Missing configuration section 'Casino'` and invalid values fail in `AddCasinoModule` | `CasinoOptions`, consumed by the keeper, the handlers and the queries |
| `Profiles` (whole section) | see [profiles.md](profiles.md#configuration) | yes | startup throws `Missing configuration section 'Profiles'` and invalid values fail in `AddProfilesModule` | `ProfilesOptions`, consumed by the avatar pipeline, the invite handlers and `S3AvatarStorage` |
| `Messaging` | `Transport` is `InProcess` | no | the in-process transport runs; with `Transport` set to `Rabbit` the `Rabbit` subsection must be present with a non-empty `HostName` and a `Port` within 1 to 65535 (default 5672), or startup throws `InvalidOperationException` | [`MessagingOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/MessagingOptions.cs), which decides between `InProcessEventPublisher` and `RabbitEventPublisher` with `RabbitDeliveryConsumer` |
| `Cache` | `Enabled` is `false` | no | the Auctions read path is not cached; when enabled, a `Cache:Redis` section with an empty `ConnectionString` throws `InvalidOperationException`, and without that section no Redis cache is registered | `CacheOptions`, consumed by `AddCaching` and by `AddAuctionModule` (passed from `AddModules`) |
| `Auctions:ReadCache` | `ListTtl`, `DetailTtl` and `BidsTtl` are 2 s each | no | the defaults apply; a value outside 1 to 60 s makes `AddAuctionModule` throw `ArgumentException` | `AuctionReadCacheOptions`, used by the Auctions `CachingBehavior` |
| `RateLimiting` | `Enabled` is `false` | no | no limiter runs; when enabled, `Writes`, `HotWrites` and `Uploads` must each be present with `TokenLimit` and `TokensPerPeriod` of at least 1 and `PeriodSeconds` within 1 to 3600, or startup throws `InvalidOperationException` | [`RateLimitingOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/RateLimiting/RateLimitingOptions.cs), consumed by `AddApiRateLimiting` and the `UseRateLimiter` call |
| `Gateway` | `Enabled` is `false` | no | forwarded headers are not configured; when enabled, `TrustedNetworks` must list valid CIDR networks written in their canonical form, or startup throws `InvalidOperationException` | `GatewayOptions`, consumed by `AddGateway` for `UseForwardedHeaders` |
| `Vault` | `Enabled` is `false`, `MountPath` is `secret`, `TimeoutSeconds` is 5 | no | no vault source is added; when enabled, an absolute http or https `Address`, `RoleIdFile`, `SecretIdFile` and `SecretPath` are required and `TimeoutSeconds` must be within 1 to 300, or startup throws `InvalidOperationException` | `VaultOptions`, loaded as a configuration source before any other key is read ([ADR-014](../adr/014-openbao-secrets.md)) |
| `Oidc` | `Enabled` and `ImportUsersOnStartup` are `false` | no | only the tokens Identity issues are accepted and no account is written to Keycloak. When enabled, `Authority`, `MetadataAddress`, `AdminAddress` and `TokenAddress` must be absolute http or https URLs and `AdminClientId` and `AdminClientSecret` non-empty, or startup throws `InvalidOperationException` | [`OidcOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/OidcOptions.cs), consumed by `AddApiAuthentication`, `AddModules` and `AddUserImport` |
| `Observability` | `Enabled` is `false`, `ServiceName` is `auction-server`, `TraceSampleRatio` is 1.0, `MetricExportIntervalSeconds` is 10 | no | no telemetry is exported; when enabled, `OtlpEndpoint` must be an absolute http or https URL, the ratio within 0 to 1 and the interval within 1 to 60, or startup throws `InvalidOperationException` | `ObservabilityOptions`, consumed by `AddObservability` |
| `TestAccount` | `Enabled` is `false` | no | no account is seeded; when enabled, `Email`, `Username` and `Password` must be non-empty, `Funds` greater than zero and `Copies` within 1 to 5, or startup throws `InvalidOperationException` | `TestAccountOptions`, consumed by the one-shot `TestAccountSeeder` |
| `Logging:LogLevel` | `Information`, `Microsoft.AspNetCore` at `Warning` | no | — | the default logging providers |

With the `TestAccount` section enabled, `TestAccountSeeder` runs once per start. It looks the e-mail up with `GetUserIdByEmailQuery` and registers the player through `RegisterCommand` when it is unknown, waits up to two minutes for the wallet that `UserRegisteredEvent` creates, sends `AddFundsCommand` with `Funds` whenever `AvailableFunds` is below `Funds` and grants through `GrantItemCommand` every catalog item the player holds fewer than `Copies` times. [`TestAccountCatalog`](../../../Backend/src/AuctionServer.Api/Infrastructure/TestAccount/TestAccountCatalog.cs) holds 171 items. It mirrors the 160 bot item names with their 20 rarity locks, spreads the other 140 names evenly over the four rarities and adds the eleven `Warehouse`, `Pawned` and `Crafted` family names. `AddFunds` counts toward turnover, so the 10,000,000 in `compose.tester.yaml` lifts the account to level 100 on the first start. A failed seed is logged, never stops the host and is retried only on the next start, so invalid credentials show up as that log entry and not as a startup failure. Only `compose.tester.yaml` enables the section.

## Request pipeline

The diagram shows the path of a request through the six middlewares in `Program.cs` order, to the health and push endpoints or to the handler of one of the nine modules and the database.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-01-request-pipeline.dark.svg">
  <img alt="Request pipeline diagram" src="../../diagrams/backend-01-request-pipeline.svg">
</picture>

1. `UseForwardedHeaders` reads `X-Forwarded-For` and `X-Forwarded-Proto` from the networks listed in `Gateway:TrustedNetworks`. It is configured only when `Gateway:Enabled` is true, which Compose sets.
2. `UseExceptionHandler` wraps everything that follows. [`GlobalExceptionHandler`](../../../Backend/src/AuctionServer.Api/Infrastructure/GlobalExceptionHandler.cs) turns exceptions into the JSON error contract below.
3. `UseCors` applies the default policy, which allows the origins from `Cors:AllowedOrigins` with any header and method.
4. `UseAuthentication` runs the default scheme, a policy scheme that picks the real bearer scheme for each request. It forwards to `Legacy`, the JWT bearer scheme for Identity's tokens (HS256 key from `Jwt:Key`, `ValidIssuer` and `ValidAudience` from configuration), unless `Oidc` is enabled and the `iss` of the bearer token equals `Oidc:Authority`. Such a token goes to the `Oidc` scheme, which validates it against Keycloak's signing keys from `Oidc:MetadataAddress`, expects the same audience and rejects a token without the `nameid` claim. When a request carries `X-Api-Key`, the `ApiKey` scheme runs as well, which compares the header with `Bots:ApiKey` in constant time and yields a principal named `bot-provisioner`.
5. `UseAuthorization` applies `RequireAuthorization()` (any authenticated user), the `Bot` policy (`RequireRole("Bot")`) or the `BotProvisioning` policy (the `ApiKey` scheme plus an authenticated user) declared on each endpoint. Anonymous endpoints have no requirement.
6. `UseRateLimiter` is added only when `RateLimiting:Enabled` is true, which Compose sets and the default `appsettings.json` does not. One global limiter gives every signed-in user a token bucket per request class, `writes`, `hot-writes` or `uploads`, classified by [`RateLimitingExtensions.Classify`](../../../Backend/src/AuctionServer.Api/Infrastructure/RateLimiting/RateLimitingExtensions.cs). Only POST, PUT and DELETE are classified, so reads and anonymous calls always pass, and a rejection is 429 (see the error contract). The routes behind each class and the Compose values are described in [infrastructure.md](../infrastructure.md#per-user-rate-limits).
7. The matched endpoint is one of three kinds. The health routes `/health`, `/health/live` and `/health/ready` are anonymous and answer from the health checks. `GET /api/push` is the Server-Sent Events stream and requires a JWT. Every other route is mapped by a module's `Map<Name>Endpoints` method under its prefix (`/api/users`, `/api/wallets`, `/api/auctions`, `/api/inventory`, `/api/warehouses`, `/api/bank`, `/api/pawnshop`, `/api/casino`, `/api/profiles`), reads the caller's `PublicUserId` from `ClaimTypes.NameIdentifier`, builds a command or query and calls `ISender.Send`.
8. [`ValidationBehaviour<,>`](../../../Backend/src/AuctionServer.Shared.Integration/Validators/ValidationBehaviour.cs) runs every FluentValidation validator registered for the request type (`AddValidatorsFromAssemblies` over the nine module assemblies, messages forced to the `en` culture) and throws `RequestValidationException` when any rule fails.
9. The handler loads aggregates through the module repository, applies domain methods and saves. Responses keep the ASP.NET Core web defaults, so property names are camelCase (`PublicAuctionId` arrives as `publicAuctionId`), request bodies are bound without regard to case, and `JsonStringEnumConverter` turns enum values into names.

## Error contract

Most failures are a JSON object `{ "error": "<message>" }` with the status below. Authentication and authorization failures come from the framework with an empty body. Request-binding failures behave the same in every environment, because `AddHttpApi` sets `ThrowOnBadRequest` unconditionally. Minimal APIs then throw `BadHttpRequestException`, and the global handler answers with the exception's own status and message in the same JSON shape.

| Status | Source | Example message |
|---|---|---|
| 400 | `RequestValidationException` (validator messages joined by `; `) and domain rules such as `InvalidBidException`, `InsufficientFundsException`, `ItemNotAvailableException`, `InvalidRefreshTokenException` | `Price must be higher than current price` |
| 400 | `GET /api/auctions` with `limit` outside 1–100, returned directly by the endpoint | `Limit must be between 1 and 100` |
| 400 | request binding in every environment (`BadHttpRequestException`): missing or non-numeric `limit`, a body that is not valid JSON | `Failed to bind parameter "int limit" from "abc".` |
| 401 / 403 | missing or invalid token or API key; a `User` token on a `Bot` endpoint | empty body |
| 404 | `AuctionNotFoundException`, `UserWithThisIdDontHaveWallet`, `UserOrItemDoesntExistException` | `Auction <id> not found` |
| 409 | `AuctionAlreadyExistException`, `InvalidAuctionStateTransitionException`, `ItemAlreadyExistInInventoryException`, `WalletAlreadyExistException` | `Auction already exist` |
| 409 | `DbUpdateConcurrencyException` from a `Version` token conflict | `Data corrupted, try again` |
| 429 | the rate limiter, only when `RateLimiting:Enabled` is true; the response carries a `Retry-After` header and is written by the limiter itself, not by the global handler | `Too many requests.` |
| 500 | `MissingConfigurationException`: a login with valid credentials or a refresh with a valid token while `Jwt:Key` is shorter than 32 characters | `Server configuration error` |
| 500 | any other exception, logged with method and path; this covers every request when `Jwt:Key` is missing | `Unhandled error occurred` |
| 503 | `UserDirectoryUnavailableException` from registration or bot provisioning, when `Oidc` is enabled and Keycloak does not answer | `Registration is temporarily unavailable` |

## Testing

Each module test project has an offline part (`Application/`, `Domain/` and `Infrastructure/`, holding validators and entities) and an `IntegrationTests/` namespace that starts the pinned `postgres:16-alpine` (the `TestDatabase.Image` constant from `AuctionServer.TestSupport`, the version the Compose stack runs) through Testcontainers in a collection fixture named `<Module>PostgresFixture`, migrates the module's own context and runs handlers and repositories against it. Identity, Wallets and Profiles additionally boot the whole host through `WebApplicationFactory<Program>` ([`CustomApi`](../../../Backend/tests/AuctionServer.Modules.Identity.Tests/IntegrationTests/CustomApi.cs), [`CustomAPI`](../../../Backend/tests/AuctionServer.Modules.Wallets.Tests/IntegrationTests/CustomAPI.cs), [`ProfilesCustomApi`](../../../Backend/tests/AuctionServer.Modules.Profiles.Tests/IntegrationTests/ProfilesCustomApi.cs)). These factories set `ConnectionStrings__DefaultConnection`, `Jwt__Key` and, in Identity, `Bots__ApiKey` as process environment variables and migrate only their own context, so the other modules' `OutboxProcessor`s, `AuctionCloser`, `WarehouseKeeper`, `BankKeeper`, `PawnshopKeeper` and `CasinoKeeper` log errors against missing tables while those tests run. The Profiles factory also swaps `IAvatarStorage` for an in-memory fake with `ConfigureTestServices`, and `S3AvatarStorageTests` run the real adapter against a `chrislusf/seaweedfs:4.48` Testcontainer, the first non-PostgreSQL container in the suite. Test methods follow `Method_WhenCondition_ShouldResult`, for example `RequestBid_WhenBidderIsSeller_ShouldThrowCannotBidOwnItemException`. The host project `AuctionServer.Api.Tests` boots the host through `WebApplicationFactory` with `UseSetting` instead of process environment variables. Its gateway, PgBouncer, Redis, RabbitMQ, OpenBao and saga tests start real containers, so it needs Docker like the module projects. The saga tests under `IntegrationTests/Sagas/` run on [`SagaStage`](../../../Backend/tests/AuctionServer.TestSupport/SagaStage.cs), which provides one PostgreSQL container, the host migrating all ten contexts at startup, and `WaitForOutboxQuietAsync`, which polls the eight outbox tables and the `DeliveryMessages` table until every message is delivered and can fast-forward retry backoff, while the real `OutboxProcessor`s and the `DeliveryProcessor` do all the delivering. Registration is asserted end to end across Wallets, Inventory and Profiles, and a poisoned message is retried five times and parked dead on its recipient's delivery row.

The host-level tests of Identity and Wallets (`WalletApiSmokeTests`, `HostSmokeTests`, `SessionApiTests` and `BotProvisioningApiTests`) share one factory through the `HostIntegration` xUnit collection, and Profiles has its own `ProfilesHostIntegration`. The factories set process-wide environment variables, so a second instance running in parallel would overwrite the settings of the first. A new test class that needs the host joins the collection and never attaches the factory through `IClassFixture`.

| Project | Test methods | Offline | Integration |
|---|---|---|---|
| `AuctionServer.Modules.Auctions.Tests` | 142 | 102 | 40 |
| `AuctionServer.Modules.Banking.Tests` | 98 | 80 | 18 |
| `AuctionServer.Modules.Casino.Tests` | 237 | 204 | 33 |
| `AuctionServer.Modules.Identity.Tests` | 175 | 132 | 43 |
| `AuctionServer.Modules.Inventory.Tests` | 127 | 80 | 47 |
| `AuctionServer.Modules.Pawnshop.Tests` | 141 | 114 | 27 |
| `AuctionServer.Modules.Profiles.Tests` | 180 | 96 | 84 |
| `AuctionServer.Modules.Wallets.Tests` | 203 | 115 | 88 |
| `AuctionServer.Modules.Warehouses.Tests` | 126 | 96 | 30 |
| `AuctionServer.Shared.Infrastructure.Tests` | 39 | 10 | 29 |
| `AuctionServer.Api.Tests` | 227 | 140 | 87 |

```bash
dotnet test AuctionServer.slnx                                                                       # everything, needs Docker
dotnet test tests/AuctionServer.Modules.Auctions.Tests --filter "FullyQualifiedName!~IntegrationTests"   # offline tests of one module
dotnet test tests/AuctionServer.Modules.Wallets.Tests                                                    # one module, offline + integration
```

The CI workflow ([`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml)) runs the first filter for Auctions in `unit-tests` and the full Wallets, Identity, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles and Shared.Infrastructure projects, the Api project without its smoke suite and the Auctions integration tests in `integration-tests`, the Api smoke suite in `smoke-tests`, and `nginx -t` on the gateway configuration in `gateway-config`; see [Build and CI](../ARCHITECTURE.md#build-and-ci). Only the saga tests in `Api.Tests` cross a module boundary; every other event-handler test invokes the handler directly with hand-built events.

## Chapters

1. [Messaging](messaging.md) - the shared projects, outbox, inbox, retry policy, event catalog.
2. [Auctions](auctions.md) - auctions, bidding, item-lock saga, closer, Dapper read path.
3. [Inventory](inventory.md) - items, rarity, crafting, shop, locks and transfers.
4. [Wallets](wallets.md) - available and locked funds, settlement.
5. [Identity](identity.md) - registration, login, JWT, bot provisioning.
6. [Warehouses](warehouses.md) - warehouse wars: pool, lobby, entry stakes, fast bidding, hidden manifest.
7. [Banking](banking.md) - bank loans: turnover-gated offers, maturity collection, penalties and retries.
8. [Pawnshop](pawnshop.md) - premises, bot ladder, timed stock, withdrawal or automatic sale.
9. [Casino](casino.md) - chips, european roulette, blackjack, the measured house edge.
10. [Profiles](profiles.md) - levels, avatars in SeaweedFS, social links, friends, warehouse invites, privacy.

## Related documents

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - system context, module layering, auction flows, data model, CI.
- [../README.md](../README.md) - documentation index.
- [../CONVENTIONS.md](../CONVENTIONS.md) - code, testing and documentation conventions.
