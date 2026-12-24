# Przegląd backendu

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/README.md](../../en/backend/README.md)

Backend to cały kod repozytorium. Rozwiązanie [`Backend/AuctionServer.slnx`](../../../Backend/AuctionServer.slnx) zawiera dwanaście projektów źródłowych w `src/` oraz jedenaście projektów testowych i jedną wspólną bibliotekę testową w `tests/`, wszystkie celujące w `net10.0`. Ta strona wymienia projekty i ich pakiety, układ folderów wewnątrz modułu, sposób uruchomienia i konfiguracji hosta, drogę żądania przez pipeline, kontrakt błędów i organizację testów. Każda komenda poniżej jest uruchamiana z `Backend/`.

## Projekty

| Projekt | Rola | Kluczowe pakiety | Referencje |
|---|---|---|---|
| [`AuctionServer.Api`](../../../Backend/src/AuctionServer.Api/AuctionServer.Api.csproj) | host (`Microsoft.NET.Sdk.Web`), id user-secrets `577a6cdc-f271-456d-bdda-b8da6c8d3aa5` | FluentValidation 12.1.1 z rozszerzeniami DI, MediatR 14.2.0, Microsoft.AspNetCore.Diagnostics 2.3.11, Microsoft.AspNetCore.Http 2.3.11, Microsoft.AspNetCore.OpenApi 10.0.13, Microsoft.Extensions.Caching.StackExchangeRedis 10.0.13, Microsoft.EntityFrameworkCore.Design 10.0.9, pięć pakietów OpenTelemetry w wersji 1.20.1 (eksporter OTLP, `Extensions.Hosting` oraz instrumentacja AspNetCore, Http i Runtime), RabbitMQ.Client 7.2.2 | dziewięć modułów |
| [`AuctionServer.Modules.Auctions`](../../../Backend/src/AuctionServer.Modules.Auctions/AuctionServer.Modules.Auctions.csproj) | aukcje i licytacja | Dapper 2.1.79, MediatR 14.2.0, Microsoft.AspNetCore.Http 2.3.11, Microsoft.EntityFrameworkCore 10.0.9, Microsoft.Extensions.Caching.Hybrid 10.11.0, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Identity`](../../../Backend/src/AuctionServer.Modules.Identity/AuctionServer.Modules.Identity.csproj) | konta, logowanie, JWT, provisioning botów | BCrypt.Net-Next 4.2.0, FluentValidation 12.1.1, Microsoft.AspNetCore.Authentication.JwtBearer 10.0.9, EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure` |
| [`AuctionServer.Modules.Inventory`](../../../Backend/src/AuctionServer.Modules.Inventory/AuctionServer.Modules.Inventory.csproj) | przedmioty, crafting, sklep, blokady | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Wallets`](../../../Backend/src/AuctionServer.Modules.Wallets/AuctionServer.Modules.Wallets.csproj) | wirtualne środki, z nieużywanym id user-secrets `3a6d8b79-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Warehouses`](../../../Backend/src/AuctionServer.Modules.Warehouses/AuctionServer.Modules.Warehouses.csproj) | wojny magazynowe: pula, lobby, szybka licytacja, ukryty manifest, z nieużywanym id user-secrets `8f20c3da-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Banking`](../../../Backend/src/AuctionServer.Modules.Banking/AuctionServer.Modules.Banking.csproj) | pożyczki bankowe: oferty bramkowane obrotem, pobranie w terminie zapadalności, ponowienia po terminie, z nieużywanym id user-secrets `b7414c96-…` | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Pawnshop`](../../../Backend/src/AuctionServer.Modules.Pawnshop/AuctionServer.Modules.Pawnshop.csproj) | lombard z lokalem, drabinką botów, towarem czasowym i automatyczną sprzedażą | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Casino`](../../../Backend/src/AuctionServer.Modules.Casino/AuctionServer.Modules.Casino.csproj) | kasyno: żetony, ruletka europejska, blackjack | EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, framework reference `Microsoft.AspNetCore.App` |
| [`AuctionServer.Modules.Profiles`](../../../Backend/src/AuctionServer.Modules.Profiles/AuctionServer.Modules.Profiles.csproj) | profile graczy: poziomy, awatary w SeaweedFS, konta społecznościowe, znajomi, zaproszenia magazynowe, przełącznik prywatności | AWSSDK.S3 4.0.104.6, EF Core 10.0.9, Npgsql 10.0.2, MediatR 14.2.0 | `Shared.Integration`, `Shared.Infrastructure`, referencja frameworka `Microsoft.AspNetCore.App` |
| [`AuctionServer.Shared.Integration`](../../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj) | kontrakty zdarzeń, `AppException`, szew publishera, `TransportUnavailableException`, behavior walidacji, metryki outboxa i doręczania | FluentValidation 12.1.1, MediatR 14.2.0 | brak |
| [`AuctionServer.Shared.Infrastructure`](../../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj) | współdzielona implementacja outboxa, inboxa i doręczania: encje `OutboxMessage`, `ProcessedMessage` i `DeliveryMessage`, generyczny `OutboxProcessor<TContext>`, `OutboxCourier` i `DeliveryCourier` (branie z dzierżawą i sprzątanie), sygnały wybudzenia z `OutboxWakeInterceptor`, rozszerzenie `InboxOperation.ApplyOnceAsync`, `DeliveryDispatcher` z `DeliveryDbContext` i jego migracjami oraz rejestracje `AddOutboxProcessor`/`AddDeliveryProcessor` | EF Core 10.0.9 z Relational, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2 | `Shared.Integration`, referencja frameworka `Microsoft.AspNetCore.App` |
| `AuctionServer.Modules.{Auctions,Banking,Casino,Identity,Inventory,Pawnshop,Profiles,Wallets,Warehouses}.Tests` | jeden projekt xUnit na moduł | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Testcontainers.PostgreSql 4.12.0, SSH.NET 2026.0.0 (bezpośrednie nadpisanie podatnej zależności przechodniej, GHSA-q939-rpr3-3284); Identity, Wallets i Profiles dodają Microsoft.AspNetCore.Mvc.Testing 10.0.9 | testowany moduł i `AuctionServer.TestSupport`; testy Identity, Wallets i Profiles referencują też `AuctionServer.Api` |
| `AuctionServer.Api.Tests` | testy hosta, offline w `Authentication/`, `Caching/`, `Errors/`, `Gateway/`, `Health/`, `Messaging/`, `Observability/`, `Push/`, `RateLimiting/`, `Secrets/`, `TestAccount/` i `UserImport/` (walidatory opcji, wybór schematu bearer po wystawcy tokenu, sampler sierocych spanów, dekoratory publishera, routing push, połączenia i endpoint SSE, klasyfikator i limiter rate limitingu, dostawca konfiguracji z vaulta, metryki outboxa, kontrakt błędów bindowania, endpointy zdrowia, kiedy rejestrowany jest importer użytkowników i co loguje, smoke hosta) oraz na Testcontainers w `IntegrationTests/` (gateway nginx przeciw traefik/whoami, PgBouncer, Redis, RabbitMQ, OpenBao, Keycloak ze swoim realmem za tym gatewayem i międzymodułowe testy sag na `SagaStage`) | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Microsoft.AspNetCore.Mvc.Testing 10.0.9, Microsoft.Extensions.Diagnostics.Testing 10.11.0, Testcontainers 4.12.0, Testcontainers.PostgreSql 4.12.0, Testcontainers.Redis 4.12.0 | `AuctionServer.Api`, `AuctionServer.TestSupport` |
| `AuctionServer.Shared.Infrastructure.Tests` | testy współdzielonego outboxa, inboxa i doręczania: encja offline, kurierzy, dyżurny, procesor doręczeń i operacja inboxa "zastosuj raz" na Testcontainers (równoczesne brania biorą rozłączne wiersze, wydzierżawiony wiersz nie jest brany ponownie, sprzątanie kasuje wyłącznie przetworzone wiersze po retencji, adresaci biegną w kolejności z mapy, upadający adresat nie zatrzymuje ani pozostałych, ani własnego martwego listu, przyjęcie jest idempotentne, inbox połyka przegrany wyścig duplikatów niezależnie od tego, który indeks padł pierwszy, a obce naruszenie unikalności propaguje) | xunit 2.9.3, xunit.runner.visualstudio 3.1.4, Microsoft.NET.Test.Sdk 17.14.1, coverlet.collector 6.0.4, Npgsql.EntityFrameworkCore.PostgreSQL 10.0.2, Testcontainers.PostgreSql 4.12.0, SSH.NET 2026.0.0 | `AuctionServer.Shared.Infrastructure`, `AuctionServer.TestSupport` |
| [`AuctionServer.TestSupport`](../../../Backend/tests/AuctionServer.TestSupport/AuctionServer.TestSupport.csproj) | wspólna biblioteka testowa: przypięta stała obrazu `postgres:16-alpine` (`TestDatabase`) i fixture całego hosta `SagaStage<TEntryPoint>` stojący za testami sag | Microsoft.AspNetCore.Mvc.Testing 10.0.9, Npgsql 10.0.2, SSH.NET 2026.0.0, Testcontainers.PostgreSql 4.12.0, xunit 2.9.3 | brak; referencuje ją wszystkie jedenaście projektów testowych |

Wersje pakietów nie są jednolite w całym stosie (EF Core 10.0.9, provider Npgsql 10.0.2, MediatR 14.2.0, FluentValidation 12.1.1, RabbitMQ.Client 7.2.2, OpenTelemetry 1.20.1, `Microsoft.AspNetCore.Http` 2.3.11), więc punktem odniesienia jest tabela. `BackgroundService` i abstrakcje hostingu pochodzą z framework reference `Microsoft.AspNetCore.App`, nie z paczki.

MediatR 14 jest pakietem komercyjnym. Host nie konfiguruje `LicenseKey`, więc przy starcie loguje ostrzeżenie o licencji, na które producent pozwala w developmencie i testach, a użycie produkcyjne wymaga klucza w ustawieniu `LicenseKey` albo w zmiennej środowiskowej `MEDIATR_LICENSE_KEY`. Ani MediatR, ani FluentValidation nie są skanowane automatycznie. [`ModulesExtensions.AddModules`](../../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs) wykonuje jedno wywołanie `AddValidatorsFromAssemblies` i jedno `AddMediatR` nad dziewięcioma assembly modułów, a to wywołanie `AddMediatR` dodaje wspólny `ValidationBehaviour<,>` raz. Nowy moduł potrzebuje swojego assembly na liście `ModuleAssemblies`.

## Układ folderów

```text
Backend/
├── AuctionServer.slnx                      rozwiązanie (format XML)
├── src/
│   ├── AuctionServer.Api/                  Program.cs, appsettings*.json, Infrastructure/{Authentication,Caching,Gateway,Health,Http,Messaging,Modules,Observability,Push,RateLimiting,Secrets,TestAccount,UserImport,GlobalExceptionHandler.cs}
│   ├── AuctionServer.Shared.Integration/   Events/, Exceptions/, Messaging/, Observability/, Validators/
│   ├── AuctionServer.Shared.Infrastructure/ Outbox/ (encja, model, procesor, kurier, rejestracja), Inbox/ (encja, model, operacja "zastosuj raz") i Delivery/ (encja, kontekst, migracje, dyżurny, kurier, procesor)
│   └── AuctionServer.Modules.<Name>/
│       ├── <Name>ModuleExtensions.cs       Add<Name>Module(): DbContext, repozytorium, serwisy tła
│       ├── Presentation/                   <Name>Endpoints.cs (grupa minimal API) i rekordy Request/
│       ├── Application/                    Commands/ lub Command/, Queries/, Handlers/ (handlery zdarzeń), Interfaces/
│       ├── Domain/                         Entities/, Enums/, Exceptions/
│       └── Infrastructure/                 Persistence/ (DbContext, repozytorium, migracje), Configurations/ lub Configuration/
│                                           (mapowania encji, także tabel outboxa i inboxa) oraz, w pięciu modułach
│                                           z keeperami, Background/ (AuctionCloser, keepery)
└── tests/
    ├── AuctionServer.Api.Tests/            Authentication/, Caching/, Errors/, Gateway/, Health/, Messaging/, Observability/, Push/, RateLimiting/, Secrets/, TestAccount/, UserImport/ (offline) i IntegrationTests/ (Testcontainers)
    ├── AuctionServer.Modules.<Name>.Tests/ Application/, Domain/, Infrastructure/ (offline) i IntegrationTests/ (Testcontainers)
    ├── AuctionServer.Shared.Infrastructure.Tests/ Outbox/ (encja, offline) i IntegrationTests/ (kurierzy, dyżurny, procesor doręczeń i inbox "zastosuj raz" na Testcontainers)
    └── AuctionServer.TestSupport/          TestDatabase (przypięty obraz) i SagaStage (fixture sag na całym hoście)
```

Nazwy folderów nie są idealnie jednolite. Auctions i Identity używają `Application/Commands/`, Inventory, Wallets, Warehouses, Banking, Pawnshop, Casino i Profiles `Application/Command/`. Auctions używa `Infrastructure/Configurations/`, pozostałe `Infrastructure/Configuration/`. Migracje Auctions są rozdzielone między `Migrations/` (migracja początkowa i snapshot) i `Infrastructure/Migrations/`, podczas gdy pozostałe moduły trzymają je w `Infrastructure/Persistence/Migrations/`.

## Uruchomienie

Ścieżka na jedną komendę to plik Compose w korzeniu repozytorium, po jednorazowym `./Infrastructure/secrets/gen-secrets.sh`. Komenda `docker compose up -d` buduje obraz hosta ([`Backend/Dockerfile`](../../../Backend/Dockerfile)), stawia `postgres:16-alpine` (port hosta 5436) za PgBouncerem, Redisa, RabbitMQ, `chrislusf/seaweedfs:4.48` (magazyn awatarów, osiągalny tylko wewnątrz sieci Compose), OpenBao z seederem `vault-init`, Keycloaka z zadaniem `keycloak-db-init` oraz API, które czyta swoje sekrety z vaulta (ADR-014), za gatewayem nginx na `http://localhost:8080`, a host aplikuje migracje wszystkich dziesięciu kontekstów (dziewięciu modułów i współdzielonego magazynu doręczeń) przed obsługą ruchu, bo Compose ustawia `Database__MigrateOnStartup=true` (flaga domyślnie `false` w [`appsettings.json`](../../../Backend/src/AuctionServer.Api/appsettings.json)). Compose włącza też opcje, które domyślnie są wyłączone, czyli sekcje `Cache`, `Messaging` (transport Rabbit), `RateLimiting`, `Gateway`, `Observability`, `Vault` i `Oidc`.

Ręczna ścieżka poniżej uruchamia hosta ze źródeł. Potrzebuje osiągalnego PostgreSQL, trzech sekretów i schematu wszystkich dziesięciu kontekstów. Endpointy awatarów potrzebują dodatkowo osiągalnego SeaweedFS i bez niego odpowiadają 503, podczas gdy cała reszta działa normalnie. Do kroku z migracjami wymagane jest narzędzie `dotnet ef`, a ostatnia komenda ma znaczenie, bo bez tabeli `DeliveryMessages` dyżurny nie może zapisać żadnego doręczenia, więc przekazanie każdego zdarzenia, które ma adresata, zawodzi.

```bash
# 1. PostgreSQL (zadziała dowolna instancja; ta nasłuchuje na 6767)
docker run -d --name auction_db -p 6767:5432 -e POSTGRES_USER=<user> -e POSTGRES_PASSWORD=<pass> -e POSTGRES_DB=AuctionDb postgres:16-alpine

# 2. Sekrety, zapisane w magazynie user-secrets projektu hosta
cd Backend
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=6767;Database=AuctionDb;Username=<user>;Password=<pass>" --project src/AuctionServer.Api
dotnet user-secrets set "Jwt:Key" "<losowy ciąg, co najmniej 32 znaki>" --project src/AuctionServer.Api
dotnet user-secrets set "Bots:ApiKey" "<losowy ciąg>" --project src/AuctionServer.Api

# 3. Schemat, jedna komenda na kontekst (dziewięć modułów i magazyn doręczeń)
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

# 4. Uruchomienie (http://localhost:5244, profil "http" w launchSettings.json)
dotnet run --project src/AuctionServer.Api

# 5. Testy (każdy projekt modułowy stawia PostgreSQL przez Testcontainers, więc Docker musi działać)
dotnet test AuctionServer.slnx
```

Poza endpointami biznesowymi host serwuje `/health/live` (bez checków), `/health/ready` i `/health` (oba wykonują check bazy `SELECT 1`), dokument OpenAPI pod `/openapi/v1.json`, który gateway otwiera tylko dla sieci prywatnych, oraz strumień push Server-Sent Events pod `GET /api/push` (wymaga JWT, najpierw `event: connected`, `ping` po 15 s ciszy, nudge według [ADR-016](../adr/016-server-sent-events-push.md)). Pierwsze użyteczne wywołanie to `POST /api/users/register`, a potem `POST /api/users/login`, żeby dostać token. [`AuctionServer.Api.http`](../../../Backend/src/AuctionServer.Api/AuctionServer.Api.http) wciąż zawiera szablonowe żądanie do `/weatherforecast/`, które nie istnieje.

## Konfiguracja

Ustawienia są czytane przez `IConfiguration`, więc każdy klucz może pochodzić z `appsettings.json`, user secrets albo zmiennej środowiskowej z separatorem `__` (`ConnectionStrings__DefaultConnection`, `Jwt__Key`, `Bots__ApiKey`), i tak dostarczają je testy integracyjne oraz dostarczałby kontener. `Cors:AllowedOrigins` (tablica, domyślnie `http://localhost:4200`) zasila politykę CORS, a `Database:MigrateOnStartup` (domyślnie `false`) aplikuje migracje wszystkich dziesięciu kontekstów, zanim host zacznie obsługiwać ruch.

| Klucz | Domyślnie | Wymagany | Gdy brak | Używany przez |
|---|---|---|---|---|
| `ConnectionStrings:DefaultConnection` | brak | tak | start rzuca `InvalidOperationException` (`Missing configuration value 'ConnectionStrings:DefaultConnection'`) w [`Program.cs`](../../../Backend/src/AuctionServer.Api/Program.cs) | dziesięć `DbContext`ów i `SqlConnectionFactory` |
| `Jwt:Key` | brak | tak, co najmniej 32 znaki | każde żądanie, także anonimowe, dostaje 500 `Unhandled error occurred`, bo opcje bearera są budowane przy każdym żądaniu i bez klucza nie da się ich zbudować; klucz krótszy niż 32 znaki pozwala hostowi działać, ale logowanie z poprawnymi danymi dostaje 500 `Server configuration error` | walidacja bearera w [`AuthenticationExtensions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs), wystawianie tokenu w `LoginCommandHandler` |
| `Jwt:Issuer` | `AuctionServer` | nie | — | walidacja bearera i wystawianie tokenu |
| `Jwt:Audience` | `AuctionServer.Client` | nie | — | walidacja bearera i wystawianie tokenu |
| `Bots:ApiKey` | brak | do provisioningu botów | `POST /api/users/bots` odpowiada 401 z pustym ciałem; powód z handlera, `API key authentication is not configured`, nie trafia do odpowiedzi | [`ApiKeyAuthenticationHandler`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/ApiKeyAuthenticationHandler.cs) |
| `Wallets:StartingFunds` | `300` | tak, większy od zera | start rzuca `InvalidOperationException`; wartość zero lub mniejsza rzuca `ArgumentOutOfRangeException` w `AddWalletsModule` | `WalletsOptions`, konsumowane przez `UserRegisteredEventHandler` z Wallets |
| `Inventory:StarterItems` | trzy przedmioty `Common` | nie | brak lub pusta lista wyłącza pakiet startowy; wpis z pustą nazwą rzuca `ArgumentException` w `AddInventoryModule` | `InventoryOptions`, konsumowane przez `UserRegisteredEventHandler` z Inventory |
| `Warehouses` (cała sekcja) | zobacz [warehouses.md](warehouses.md) | tak | start rzuca `Missing configuration section 'Warehouses'`; nieprawidłowe wartości zawodzą w `AddWarehousesModule` | `WarehousesOptions`, konsumowane przez keepera, handlery i zapytania |
| `Banking` (cała sekcja) | zobacz [banking.md](banking.md) | tak | start rzuca `Missing configuration section 'Banking'`; nieprawidłowe wartości zawodzą w `AddBankingModule` | `BankingOptions`, konsumowane przez keepera, handlery i zapytania |
| `Pawnshop` (cała sekcja) | zobacz [pawnshop.md](pawnshop.md) | tak | start rzuca `Missing configuration section 'Pawnshop'`, a nieprawidłowe wartości zawodzą w `AddPawnshopModule` | `PawnshopOptions`, konsumowane przez keepera, handlery i zapytania |
| `Casino` (cała sekcja) | zobacz [casino.md](casino.md) | tak | start rzuca `Missing configuration section 'Casino'`, a nieprawidłowe wartości zawodzą w `AddCasinoModule` | `CasinoOptions`, konsumowane przez keepera, handlery i zapytania |
| `Profiles` (cała sekcja) | zobacz [profiles.md](profiles.md#konfiguracja) | tak | start rzuca `Missing configuration section 'Profiles'`, a nieprawidłowe wartości zawodzą w `AddProfilesModule` | `ProfilesOptions`, konsumowane przez pipeline awatarów, handlery zaproszeń i `S3AvatarStorage` |
| `Messaging` | `Transport` to `InProcess` | nie | działa transport w procesie; przy `Transport` ustawionym na `Rabbit` podsekcja `Rabbit` musi istnieć z niepustym `HostName` i `Port` w zakresie 1 do 65535 (domyślnie 5672), inaczej start rzuca `InvalidOperationException` | [`MessagingOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/MessagingOptions.cs), które wybiera między `InProcessEventPublisher` a `RabbitEventPublisher` z `RabbitDeliveryConsumer` |
| `Cache` | `Enabled` to `false` | nie | ścieżka odczytu Auctions nie jest cache'owana; po włączeniu sekcja `Cache:Redis` z pustym `ConnectionString` rzuca `InvalidOperationException`, a bez tej sekcji nie jest rejestrowany żaden cache Redisa | `CacheOptions`, konsumowane przez `AddCaching` i przez `AddAuctionModule` (przekazywane z `AddModules`) |
| `Auctions:ReadCache` | `ListTtl`, `DetailTtl` i `BidsTtl` po 2 s | nie | obowiązują wartości domyślne; wartość poza 1 do 60 s sprawia, że `AddAuctionModule` rzuca `ArgumentException` | `AuctionReadCacheOptions`, używane przez `CachingBehavior` z Auctions |
| `RateLimiting` | `Enabled` to `false` | nie | żaden limiter nie działa; po włączeniu `Writes`, `HotWrites` i `Uploads` muszą istnieć, każde z `TokenLimit` i `TokensPerPeriod` co najmniej 1 oraz `PeriodSeconds` w zakresie 1 do 3600, inaczej start rzuca `InvalidOperationException` | [`RateLimitingOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/RateLimiting/RateLimitingOptions.cs), konsumowane przez `AddApiRateLimiting` i wywołanie `UseRateLimiter` |
| `Gateway` | `Enabled` to `false` | nie | nagłówki forwarded nie są konfigurowane; po włączeniu `TrustedNetworks` musi wymieniać poprawne sieci CIDR zapisane w postaci kanonicznej, inaczej start rzuca `InvalidOperationException` | `GatewayOptions`, konsumowane przez `AddGateway` na potrzeby `UseForwardedHeaders` |
| `Vault` | `Enabled` to `false`, `MountPath` to `secret`, `TimeoutSeconds` to 5 | nie | nie jest dodawane żadne źródło z vaulta; po włączeniu wymagane są bezwzględny `Address` http lub https, `RoleIdFile`, `SecretIdFile` i `SecretPath`, a `TimeoutSeconds` musi mieścić się w 1 do 300, inaczej start rzuca `InvalidOperationException` | `VaultOptions`, ładowane jako źródło konfiguracji przed odczytem jakiegokolwiek innego klucza ([ADR-014](../adr/014-openbao-secrets.md)) |
| `Oidc` | `Enabled` i `ImportUsersOnStartup` to `false` | nie | przyjmowane są tylko tokeny wydawane przez Identity i żadne konto nie trafia do Keycloaka. Po włączeniu `Authority`, `MetadataAddress`, `AdminAddress` i `TokenAddress` muszą być bezwzględnymi adresami http lub https, a `AdminClientId` i `AdminClientSecret` niepuste, inaczej start rzuca `InvalidOperationException` | [`OidcOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/OidcOptions.cs), konsumowane przez `AddApiAuthentication`, `AddModules` i `AddUserImport` |
| `Observability` | `Enabled` to `false`, `ServiceName` to `auction-server`, `TraceSampleRatio` to 1.0, `MetricExportIntervalSeconds` to 10 | nie | telemetria nie jest eksportowana; po włączeniu `OtlpEndpoint` musi być bezwzględnym adresem http lub https, współczynnik w zakresie 0 do 1, a interwał w zakresie 1 do 60, inaczej start rzuca `InvalidOperationException` | `ObservabilityOptions`, konsumowane przez `AddObservability` |
| `TestAccount` | `Enabled` to `false` | nie | żadne konto nie jest zakładane; po włączeniu `Email`, `Username` i `Password` muszą być niepuste, `Funds` większe od zera, a `Copies` w zakresie 1 do 5, inaczej start rzuca `InvalidOperationException` | `TestAccountOptions`, konsumowane przez jednorazowy `TestAccountSeeder` |
| `Logging:LogLevel` | `Information`, `Microsoft.AspNetCore` na `Warning` | nie | — | domyślni dostawcy logowania |

Przy włączonej sekcji `TestAccount` `TestAccountSeeder` działa raz na start. Szuka e-maila przez `GetUserIdByEmailQuery` i rejestruje gracza przez `RegisterCommand`, gdy e-mail jest nieznany, czeka do dwóch minut na portfel, który tworzy `UserRegisteredEvent`, wysyła `AddFundsCommand` z `Funds`, gdy `AvailableFunds` jest poniżej `Funds`, i przyznaje przez `GrantItemCommand` każdy przedmiot z katalogu, którego gracz ma mniej niż `Copies` sztuk. [`TestAccountCatalog`](../../../Backend/src/AuctionServer.Api/Infrastructure/TestAccount/TestAccountCatalog.cs) ma 171 przedmiotów. Odwzorowuje 160 nazw przedmiotów botów z ich 20 blokadami rzadkości, rozkłada pozostałe 140 nazw równo na cztery rzadkości i dodaje jedenaście nazw z rodzin `Warehouse`, `Pawned` i `Crafted`. `AddFunds` liczy się do obrotu, więc 10 000 000 z `compose.tester.yaml` podnosi konto na poziom 100 przy pierwszym starcie. Nieudany seed jest logowany, nigdy nie zatrzymuje hosta i jest ponawiany dopiero przy następnym starcie, więc błędne dane logowania widać jako ten wpis w logu, a nie jako błąd startu. Sekcję włącza tylko `compose.tester.yaml`.

## Pipeline żądania

Diagram pokazuje drogę żądania przez sześć middleware'ów w kolejności z `Program.cs`, do endpointów zdrowia i push albo do handlera jednego z dziewięciu modułów i bazy danych.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-01-request-pipeline.dark.svg">
  <img alt="Diagram: pipeline żądania" src="../../diagrams/backend-01-request-pipeline.svg">
</picture>

1. `UseForwardedHeaders` czyta `X-Forwarded-For` i `X-Forwarded-Proto` z sieci wymienionych w `Gateway:TrustedNetworks`. Jest konfigurowany tylko wtedy, gdy `Gateway:Enabled` ma wartość true, co ustawia Compose.
2. `UseExceptionHandler` otacza wszystko, co następuje dalej. [`GlobalExceptionHandler`](../../../Backend/src/AuctionServer.Api/Infrastructure/GlobalExceptionHandler.cs) zamienia wyjątki na opisany niżej kontrakt błędów w JSON.
3. `UseCors` stosuje politykę domyślną, która dopuszcza źródła z `Cors:AllowedOrigins` z dowolnym nagłówkiem i metodą.
4. `UseAuthentication` uruchamia schemat domyślny, czyli schemat polityki, który dla każdego żądania wybiera właściwy schemat bearer. Przekazuje do `Legacy`, schematu JWT bearer dla tokenów Identity (klucz HS256 z `Jwt:Key`, `ValidIssuer` i `ValidAudience` z konfiguracji), chyba że `Oidc` jest włączone, a `iss` tokenu bearer równa się `Oidc:Authority`. Taki token trafia do schematu `Oidc`, który waliduje go kluczami podpisu Keycloaka z `Oidc:MetadataAddress`, oczekuje tego samego odbiorcy i odrzuca token bez claimu `nameid`. Gdy żądanie niesie `X-Api-Key`, działa też schemat `ApiKey`, który porównuje nagłówek z `Bots:ApiKey` w stałym czasie i daje principal o nazwie `bot-provisioner`.
5. `UseAuthorization` stosuje `RequireAuthorization()` (dowolny uwierzytelniony użytkownik), politykę `Bot` (`RequireRole("Bot")`) albo politykę `BotProvisioning` (schemat `ApiKey` plus uwierzytelniony użytkownik), zadeklarowane na każdym endpoincie. Endpointy anonimowe nie mają wymagań.
6. `UseRateLimiter` jest dodawany tylko wtedy, gdy `RateLimiting:Enabled` ma wartość true, co ustawia Compose, a domyślny `appsettings.json` nie. Jeden globalny limiter daje każdemu zalogowanemu użytkownikowi token bucket na klasę żądań, `writes`, `hot-writes` lub `uploads`, klasyfikowaną przez [`RateLimitingExtensions.Classify`](../../../Backend/src/AuctionServer.Api/Infrastructure/RateLimiting/RateLimitingExtensions.cs). Klasyfikowane są tylko POST, PUT i DELETE, więc odczyty i wywołania anonimowe zawsze przechodzą, a odrzucenie to 429 (zobacz kontrakt błędów). Trasy każdej klasy i wartości z Compose opisuje [infrastructure.md](../infrastructure.md#limity-per-użytkownik).
7. Dopasowany endpoint jest jednego z trzech rodzajów. Trasy zdrowia `/health`, `/health/live` i `/health/ready` są anonimowe i odpowiadają z health checków. `GET /api/push` to strumień Server-Sent Events i wymaga JWT. Każda inna trasa jest mapowana metodą `Map<Name>Endpoints` modułu pod jego prefiksem (`/api/users`, `/api/wallets`, `/api/auctions`, `/api/inventory`, `/api/warehouses`, `/api/bank`, `/api/pawnshop`, `/api/casino`, `/api/profiles`), odczytuje `PublicUserId` wołającego z `ClaimTypes.NameIdentifier`, buduje komendę lub zapytanie i woła `ISender.Send`.
8. [`ValidationBehaviour<,>`](../../../Backend/src/AuctionServer.Shared.Integration/Validators/ValidationBehaviour.cs) uruchamia każdy walidator FluentValidation zarejestrowany dla typu żądania (`AddValidatorsFromAssemblies` nad dziewięcioma assembly modułów, komunikaty wymuszone w kulturze `en`) i rzuca `RequestValidationException`, gdy jakakolwiek reguła zawiedzie.
9. Handler ładuje agregaty przez repozytorium modułu, wykonuje metody domenowe i zapisuje. Odpowiedzi zachowują domyślne ustawienia webowe ASP.NET Core, więc nazwy właściwości są w camelCase (`PublicAuctionId` przychodzi jako `publicAuctionId`), ciała żądań są bindowane bez względu na wielkość liter, a `JsonStringEnumConverter` zamienia wartości enumów na nazwy.

## Kontrakt błędów

Większość porażek to obiekt JSON `{ "error": "<komunikat>" }` ze statusem z tabeli. Błędy uwierzytelniania i autoryzacji pochodzą z frameworka i mają puste ciało. Błędy bindowania żądania zachowują się tak samo w każdym środowisku, bo `AddHttpApi` ustawia `ThrowOnBadRequest` bezwarunkowo. Minimal API rzuca wtedy `BadHttpRequestException`, a globalny handler odpowiada statusem i komunikatem samego wyjątku w tym samym kształcie JSON.

| Status | Źródło | Przykładowy komunikat |
|---|---|---|
| 400 | `RequestValidationException` (komunikaty walidatorów połączone przez `; `) i reguły domenowe, np. `InvalidBidException`, `InsufficientFundsException`, `ItemNotAvailableException`, `InvalidRefreshTokenException` | `Price must be higher than current price` |
| 400 | `GET /api/auctions` z `limit` poza zakresem 1–100, zwracane bezpośrednio przez endpoint | `Limit must be between 1 and 100` |
| 400 | bindowanie żądania w każdym środowisku (`BadHttpRequestException`): brakujący lub nienumeryczny `limit`, ciało, które nie jest poprawnym JSON-em | `Failed to bind parameter "int limit" from "abc".` |
| 401 / 403 | brakujący lub nieprawidłowy token albo klucz API; token `User` na endpoincie `Bot` | puste ciało |
| 404 | `AuctionNotFoundException`, `UserWithThisIdDontHaveWallet`, `UserOrItemDoesntExistException` | `Auction <id> not found` |
| 409 | `AuctionAlreadyExistException`, `InvalidAuctionStateTransitionException`, `ItemAlreadyExistInInventoryException`, `WalletAlreadyExistException` | `Auction already exist` |
| 409 | `DbUpdateConcurrencyException` z konfliktu tokenu `Version` | `Data corrupted, try again` |
| 429 | rate limiter, tylko gdy `RateLimiting:Enabled` ma wartość true; odpowiedź niesie nagłówek `Retry-After` i jest pisana przez sam limiter, nie przez globalny handler | `Too many requests.` |
| 500 | `MissingConfigurationException`: logowanie z poprawnymi danymi lub odświeżenie z poprawnym tokenem, gdy `Jwt:Key` jest krótszy niż 32 znaki | `Server configuration error` |
| 500 | każdy inny wyjątek, logowany z metodą i ścieżką; obejmuje to każde żądanie przy braku `Jwt:Key` | `Unhandled error occurred` |
| 503 | `UserDirectoryUnavailableException` z rejestracji lub provisioningu bota, gdy `Oidc` jest włączone, a Keycloak nie odpowiada | `Registration is temporarily unavailable` |

## Testy

Każdy modułowy projekt testowy ma część offline (`Application/`, `Domain/` i `Infrastructure/`, z walidatorami i encjami) oraz namespace `IntegrationTests/`, który uruchamia przypięty `postgres:16-alpine` (stała `TestDatabase.Image` z `AuctionServer.TestSupport`, ta sama wersja, na której jedzie stack Compose) przez Testcontainers w fixturze kolekcji o nazwie `<Module>PostgresFixture`, migruje własny kontekst modułu i uruchamia na nim handlery oraz repozytoria. Identity, Wallets i Profiles dodatkowo podnoszą cały host przez `WebApplicationFactory<Program>` ([`CustomApi`](../../../Backend/tests/AuctionServer.Modules.Identity.Tests/IntegrationTests/CustomApi.cs), [`CustomAPI`](../../../Backend/tests/AuctionServer.Modules.Wallets.Tests/IntegrationTests/CustomAPI.cs), [`ProfilesCustomApi`](../../../Backend/tests/AuctionServer.Modules.Profiles.Tests/IntegrationTests/ProfilesCustomApi.cs)). Te fabryki ustawiają `ConnectionStrings__DefaultConnection`, `Jwt__Key` oraz, w Identity, `Bots__ApiKey` jako zmienne środowiskowe procesu i migrują tylko własny kontekst, więc `OutboxProcessor`y pozostałych modułów, `AuctionCloser`, `WarehouseKeeper`, `BankKeeper`, `PawnshopKeeper` i `CasinoKeeper` logują w czasie tych testów błędy o brakujących tabelach. Fabryka Profiles podmienia też `IAvatarStorage` na fake w pamięci przez `ConfigureTestServices`, a `S3AvatarStorageTests` uruchamiają prawdziwy adapter na Testcontainerze `chrislusf/seaweedfs:4.48`, pierwszym nie-postgresowym kontenerze w zestawie. Metody testowe mają nazwy według `Method_WhenCondition_ShouldResult`, na przykład `RequestBid_WhenBidderIsSeller_ShouldThrowCannotBidOwnItemException`. Projekt hosta `AuctionServer.Api.Tests` podnosi host przez `WebApplicationFactory` z `UseSetting` zamiast zmiennych środowiskowych procesu. Jego testy gatewaya, PgBouncera, Redisa, RabbitMQ, OpenBao i sag uruchamiają prawdziwe kontenery, więc wymaga Dockera jak projekty modułowe. Testy sag w `IntegrationTests/Sagas/` biegną na [`SagaStage`](../../../Backend/tests/AuctionServer.TestSupport/SagaStage.cs), który zapewnia jeden kontener PostgreSQL, host migrujący przy starcie wszystkie dziesięć kontekstów oraz `WaitForOutboxQuietAsync`, które odpytuje osiem tabel outboxów i tabelę `DeliveryMessages`, aż każda wiadomość zostanie doręczona, i umie przewijać backoff ponowień, podczas gdy całe doręczanie robią prawdziwe `OutboxProcessor`y i `DeliveryProcessor`. Rejestracja jest sprawdzana od końca do końca przez Wallets, Inventory i Profiles, a zatruta wiadomość jest ponawiana pięć razy i odkładana jako martwa na wierszu doręczenia jej adresata.

Testy na poziomie hosta w Identity i Wallets (`WalletApiSmokeTests`, `HostSmokeTests`, `SessionApiTests` i `BotProvisioningApiTests`) dzielą jedną fabrykę przez kolekcję xUnit `HostIntegration`, a Profiles ma własną `ProfilesHostIntegration`. Fabryki ustawiają zmienne środowiskowe całego procesu, więc druga instancja uruchomiona równolegle nadpisałaby ustawienia pierwszej. Nowa klasa testów, która potrzebuje hosta, dołącza do kolekcji i nigdy nie podpina fabryki przez `IClassFixture`.

| Projekt | Metody testowe | Offline | Integracyjne |
|---|---|---|---|
| `AuctionServer.Modules.Auctions.Tests` | 142 | 102 | 40 |
| `AuctionServer.Modules.Banking.Tests` | 98 | 80 | 18 |
| `AuctionServer.Modules.Casino.Tests` | 237 | 204 | 33 |
| `AuctionServer.Modules.Identity.Tests` | 171 | 128 | 43 |
| `AuctionServer.Modules.Inventory.Tests` | 127 | 80 | 47 |
| `AuctionServer.Modules.Pawnshop.Tests` | 141 | 114 | 27 |
| `AuctionServer.Modules.Profiles.Tests` | 180 | 96 | 84 |
| `AuctionServer.Modules.Wallets.Tests` | 203 | 115 | 88 |
| `AuctionServer.Modules.Warehouses.Tests` | 126 | 96 | 30 |
| `AuctionServer.Shared.Infrastructure.Tests` | 39 | 10 | 29 |
| `AuctionServer.Api.Tests` | 227 | 140 | 87 |

```bash
dotnet test AuctionServer.slnx                                                                       # wszystko, wymaga Dockera
dotnet test tests/AuctionServer.Modules.Auctions.Tests --filter "FullyQualifiedName!~IntegrationTests"   # testy offline jednego modułu
dotnet test tests/AuctionServer.Modules.Wallets.Tests                                                    # jeden moduł, offline + integracyjne
```

Workflow CI ([`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml)) uruchamia pierwszy filtr dla Auctions w `unit-tests`, pełne projekty Wallets, Identity, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles i Shared.Infrastructure, projekt Api bez suity smoke i testy integracyjne Auctions w `integration-tests`, suitę smoke z Api w `smoke-tests`, a `nginx -t` na konfiguracji gatewaya w `gateway-config`; zobacz [Build i CI](../ARCHITECTURE.md#build-i-ci). Tylko testy sag w `Api.Tests` przekraczają granicę modułu; każdy inny test handlera zdarzeń woła handler bezpośrednio z ręcznie zbudowanymi zdarzeniami.

## Rozdziały

1. [Komunikaty](messaging.md) - projekty współdzielone, outbox, inbox, polityka ponowień, katalog zdarzeń.
2. [Auctions](auctions.md) - aukcje, licytacja, saga blokady przedmiotu, closer, ścieżka odczytu Dapperem.
3. [Inventory](inventory.md) - przedmioty, rzadkość, crafting, sklep, blokady i transfery.
4. [Wallets](wallets.md) - środki dostępne i zablokowane, rozliczenie.
5. [Identity](identity.md) - rejestracja, logowanie, JWT, provisioning botów.
6. [Warehouses](warehouses.md) - wojny magazynowe: pula, lobby, wpisowe, szybka licytacja, ukryty manifest.
7. [Banking](banking.md) - pożyczki bankowe: oferty bramkowane obrotem, pobranie w terminie zapadalności, kary i ponowienia.
8. [Pawnshop](pawnshop.md) - lokal, drabinka botów, towar czasowy, wycofanie albo automatyczna sprzedaż.
9. [Casino](casino.md) - żetony, ruletka europejska, blackjack, zmierzona przewaga kasyna.
10. [Profiles](profiles.md) - poziomy, awatary w SeaweedFS, konta społecznościowe, znajomi, zaproszenia magazynowe, prywatność.

## Powiązane dokumenty

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - kontekst systemu, warstwy modułów, przepływy aukcji, model danych, CI.
- [../README.md](../README.md) - indeks dokumentacji.
- [../CONVENTIONS.md](../CONVENTIONS.md) - konwencje kodu, testów i dokumentacji.
