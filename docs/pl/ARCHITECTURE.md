# AuctionServer — architektura

> Wersja polska. Angielski odpowiednik 1:1: [../en/ARCHITECTURE.md](../en/ARCHITECTURE.md)

AuctionServer to modular monolith w .NET 10 dla zgamifikowanego domu aukcyjnego. Dziewięć modułów (Identity, Wallets, Auctions, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles) działa w jednym procesie ASP.NET Core i dzieli jedną bazę PostgreSQL. Moduły rozmawiają ze sobą wyłącznie przez zdarzenia integracyjne, które transakcyjny outbox przekazuje do magazynu doręczeń prowadzonego osobno dla każdego adresata, a każdy adresat konsumuje je przez inbox. Wokół hosta stoją gateway nginx, który serwuje też klienta Angular, flota skryptowych botów rynkowych, RabbitMQ, PgBouncer, Redis, OpenBao i object storage SeaweedFS na awatary. Ta strona opisuje kontekst systemu, warstwy modułów, obsługę żądań, komunikację między modułami, osiem przepływów (trzy przepływy aukcji, potem przepływ wojny magazynowej, pożyczek bankowych, lombardu, kasyna i profili), model danych, pipeline CI, stosowane wzorce projektowe i znane ograniczenia. Szczegóły poszczególnych modułów są w [rozdziałach backendu](backend/README.md).

## Kontekst systemu

Diagram pokazuje cały system tak, jak widzą go gracz i boty rynkowe, z dziewięcioma modułami zwiniętymi w jedno pudełko hosta.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-01-system-context.dark.svg">
  <img alt="Diagram: kontekst systemu" src="../diagrams/architecture-01-system-context.svg">
</picture>

1. Przeglądarka gracza rozmawia z gatewayem nginx, przez HTTP na porcie 8080 w stacku deweloperskim i przez HTTPS w produkcji, gdzie brzegowy Caddy hosta (poza tym repozytorium) kończy TLS i przekazuje ruch do gatewaya na `127.0.0.1:8080`. Obraz gatewaya powstaje z [`Frontend/Dockerfile`](../../Frontend/Dockerfile), więc ten sam nginx serwuje bundle Angulara i proxuje `/api` z limitami per adres ([infrastructure.md](infrastructure.md#gateway)).
2. Gateway przekazuje `/api/` do [`AuctionServer.Api`](../../Backend/src/AuctionServer.Api/Program.cs), jednego procesu ASP.NET Core, który hostuje dziewięć modułów razem z procesorami outboxa, procesorem doręczeń i kanałem push. Bez Compose nasłuchuje na `http://localhost:5244` ([`launchSettings.json`](../../Backend/src/AuctionServer.Api/Properties/launchSettings.json)).
3. Kropkowana krawędź z powrotem do przeglądarki to strumień Server-Sent Events `GET /api/push`, który gateway proxuje bez buforowania i który każe klientowi pobrać dane ponownie ([ADR-016](adr/016-server-sent-events-push.md)).
4. Flota botów rynkowych to osobny proces w Pythonie. Zakłada konta z nagłówkiem `X-Api-Key`, potem woła gateway z JWT jak każdy gracz i słucha feedu rynkowego na RabbitMQ ([bots/README.md](bots/README.md)).
5. RabbitMQ niesie zdarzenia w obu kierunkach. Host publikuje wiersze outboxa z potwierdzeniami wydawcy do exchange `auctionserver.events`, kolejka `auctionserver.deliveries` zwraca je do `RabbitDeliveryConsumer`, a exchange tematyczny `auctionserver.market` podaje botom cztery publiczne zdarzenia aukcji ([ADR-013](adr/013-rabbitmq-transport.md)).
6. W Compose wszystkie dziesięć `DbContext`ów sięga do PostgreSQL przez PgBouncer w trybie transaction pooling, razem z migracjami przy starcie, a razem trzymają 40 tabel ([Model danych](#model-danych)).
7. Redis jest warstwą L2 cache odczytów Auctions i działa fail-open, SeaweedFS przechowuje awatary za szwem `IAvatarStorage` przez S3, a OpenBao wydaje hostowi sześć sekretów przy starcie przez AppRole ([ADR-009](adr/009-hybrid-read-cache-in-auctions.md), [ADR-014](adr/014-openbao-secrets.md)).
8. Krawędź telemetrii (OTLP do kolektora OpenTelemetry, Prometheus, Tempo i Grafana) istnieje tylko w stacku deweloperskim. Produkcja ustawia `Observability__Enabled` na `false` ([`compose.production.yaml`](../../compose.production.yaml)), a cztery serwisy telemetrii startują tylko pod profilem `observability`.

Pięć elementów stacku pominięto na obrazku dla czytelności. Keycloak odpowiada pod ścieżką `/auth/` gatewaya i nie jest narysowany, bo żaden klient jeszcze się przez niego nie loguje ([infrastructure.md](infrastructure.md#dostawca-oidc)). `pgbackup` zrzuca PostgreSQL prosto z bazy, z pominięciem PgBouncera, `restic` kopiuje zrzuty i wolumen awatarów do Backblaze B2 tylko w produkcji, generator obciążenia k6 (profil `loadtest`) woła api bezpośrednio, a nie przez gateway, zaś CI/CD z hostem produkcyjnym opisują [Build i CI](#build-i-ci) oraz [deployment.md](deployment.md). W stacku deweloperskim gateway jest jedynym publikowanym wejściem do aplikacji, ale publikowane są też PostgreSQL (port 5436), Grafana i panel zarządzania RabbitMQ (oba na interfejsie loopback), a produkcja zdejmuje port PostgreSQL, publikuje gateway na `127.0.0.1:8080` i nadal publikuje panel zarządzania RabbitMQ na `127.0.0.1:15672`, a przy włączonym profilu `observability` także Grafanę na `127.0.0.1:3000`.

Żeby przeczytać resztę po kolei, przejdź do [Moduły i warstwy](#moduły-i-warstwy), które otwiera pudełko hosta, potem do [backend/messaging.md](backend/messaging.md) o tym, jak moduły rozmawiają, do ośmiu przepływów opisujących pojedyncze funkcje i do [Modelu danych](#model-danych). Operatorzy czytają dalej [Build i CI](#build-i-ci) oraz [deployment.md](deployment.md), a flota botów ma własny folder, [bots/README.md](bots/README.md). To, co wciąż jest tylko celem, czyli deployment na Kubernetes i dostawca OIDC, opisuje [VISION.md](VISION.md).

| Komponent | Działa w | Rozmawia z | Opisany w |
|---|---|---|---|
| Przeglądarka gracza (klient Angular) | przeglądarka, bundle serwuje gateway | gateway przez HTTP lub HTTPS, strumień push z api | [frontend/README.md](frontend/README.md) |
| Gateway nginx | usługa Compose `gateway`, budowana z `Frontend/Dockerfile` | api i Keycloak, a w produkcji przed nim stoi brzegowy Caddy | [infrastructure.md](infrastructure.md#gateway) |
| Host `AuctionServer.Api` z dziewięcioma modułami | usługa Compose `api`, budowana z `Backend/` | PgBouncer, RabbitMQ, Redis, SeaweedFS, OpenBao, Keycloak po klucze podpisu, a w stacku deweloperskim kolektor telemetrii | [backend/README.md](backend/README.md) |
| Boty rynkowe (Python) | usługa Compose `bots`, za profilem `bots` w dev i zawsze włączona w produkcji | gateway, exchange rynkowy RabbitMQ | [bots/README.md](bots/README.md) |
| PgBouncer | usługa Compose `pgbouncer` | PostgreSQL | [infrastructure.md](infrastructure.md#pooling-połączeń) |
| PostgreSQL, jedna baza, 40 tabel | usługa Compose `postgres` | brak, tylko odpowiada | [Model danych](#model-danych) |
| Redis (cache odczytów L2) | usługa Compose `redis` | brak, woła go api | [ADR-009](adr/009-hybrid-read-cache-in-auctions.md) |
| Object storage SeaweedFS na awatary | usługa Compose `seaweedfs`, bez publikowanych portów | brak, woła go api | [backend/profiles.md](backend/profiles.md) |
| RabbitMQ | usługa Compose `rabbitmq` | api i boty jako klienci | [backend/messaging.md](backend/messaging.md), [ADR-013](adr/013-rabbitmq-transport.md) |
| OpenBao z `vault-init` i `vault-reseeder` | usługi Compose `vault`, `vault-init` i `vault-reseeder` | api czyta swoje sekrety przy starcie | [ADR-014](adr/014-openbao-secrets.md) |
| Keycloak z `keycloak-db-init` | usługi Compose `keycloak` i `keycloak-db-init` | PostgreSQL bezpośrednio, bez PgBouncera | [infrastructure.md](infrastructure.md#dostawca-oidc) |
| Telemetria (kolektor OTel, Prometheus, Tempo, Grafana) | usługi Compose, włączone w stacku deweloperskim i wyłączone w produkcji | api wysyła OTLP do kolektora | [ADR-005](adr/005-observability-and-k6.md) |
| `pgbackup` i `restic` | usługi Compose, `restic` tylko z nakładką produkcyjną | PostgreSQL, wolumen awatarów, Backblaze B2 | [operations.md](operations.md#backupy-bazy-danych) |
| Generator obciążenia k6 | usługa Compose `k6`, za profilem `loadtest` | api bezpośrednio | [performance.md](performance.md) |
| GitHub Actions CI i CD | GitHub | GHCR, host produkcyjny przez SSH | [Build i CI](#build-i-ci), [deployment.md](deployment.md) |
| Host produkcyjny z brzegowym Caddy | serwer poza tym repozytorium | pobiera obrazy z GHCR, przekazuje ruch do gatewaya | [deployment.md](deployment.md) |

## Moduły i warstwy

Diagram pokazuje referencje między projektami: host referencuje dziewięć modułów, każdy moduł referencuje zarówno `AuctionServer.Shared.Integration`, jak i `AuctionServer.Shared.Infrastructure`, a żaden moduł nie referencuje innego modułu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-02-module-layering.dark.svg">
  <img alt="Diagram: moduły i warstwy" src="../diagrams/architecture-02-module-layering.svg">
</picture>

Każdy moduł to jeden `.csproj` podzielony na `Presentation/` (endpointy minimal API i rekordy żądań), `Application/` (komendy, zapytania i walidatory MediatR, handlery zdarzeń, interfejsy repozytoriów), `Domain/` (encje, enumy, wyjątki) oraz `Infrastructure/` (DbContext, repozytoria, konfiguracje EF, outbox, inbox, serwisy tła, migracje). Pliki projektów modułów deklarują `ProjectReference` do [`AuctionServer.Shared.Integration`](../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj), które zawiera trzydzieści osiem rekordów zdarzeń, `AppException`, `IIntegrationEventPublisher`, `IntegrationEventTypes` i `ValidationBehaviour`, a wszystkie dziewięć drugą, do [`AuctionServer.Shared.Infrastructure`](../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj), współdzielonej implementacji outboxa, inboxa "zastosuj raz" i doręczania opisanej w [backend/messaging.md](backend/messaging.md). Profiles nie ma outboxa i referencuje ją tylko dla inboxa. Host podpina moduł jedną metodą rozszerzającą na moduł (`AddAuctionModule`, `AddWalletsModule`, `AddIdentityModule`, `AddInventoryModule`, `AddWarehousesModule`, `AddBankingModule`, `AddPawnshopModule`, `AddCasinoModule`, `AddProfilesModule`) i mapuje jego endpointy przez `Map*Endpoints`. Oba wywołania są w [`ModulesExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs), a `Program.cs` sięga do nich przez `AddModules` i `MapModuleEndpoints`.

| Moduł | Prefiks tras | DbContext | Tabele | Serwisy tła | Testy |
|---|---|---|---|---|---|
| [Identity](backend/identity.md) | `/api/users` | `IdentityDbContext` | `Users`, `IdentityRefreshTokens`, `IdentityOutboxMessages` | `OutboxProcessor` | `AuctionServer.Modules.Identity.Tests` |
| [Wallets](backend/wallets.md) | `/api/wallets` | `WalletDbContext` | `Wallets`, `WalletsFundsLocks`, `WalletsTransfers`, `WalletsOutboxMessages`, `WalletsProcessedMessages` | `OutboxProcessor` | `AuctionServer.Modules.Wallets.Tests` |
| [Auctions](backend/auctions.md) | `/api/auctions` | `AuctionDbContext` | `Auctions`, `AuctionsBids`, `OutboxMessages`, `AuctionsProcessedMessages` | `OutboxProcessor`, `AuctionCloser` | `AuctionServer.Modules.Auctions.Tests` |
| [Inventory](backend/inventory.md) | `/api/inventory` | `InventoryDbContext` | `InventoryItems`, `InventoryOutboxMessages`, `InventoryProcessedMessages` | `OutboxProcessor` | `AuctionServer.Modules.Inventory.Tests` |
| [Warehouses](backend/warehouses.md) | `/api/warehouses` | `WarehouseDbContext` | `WarehousesWars`, `WarehousesParticipants`, `WarehousesStockItems`, `WarehousesOutboxMessages`, `WarehousesProcessedMessages` | `OutboxProcessor`, `WarehouseKeeper` | `AuctionServer.Modules.Warehouses.Tests` |
| [Banking](backend/banking.md) | `/api/bank` | `BankingDbContext` | `BankingLoans`, `BankingOutboxMessages`, `BankingProcessedMessages` | `OutboxProcessor`, `BankKeeper` | `AuctionServer.Modules.Banking.Tests` |
| [Pawnshop](backend/pawnshop.md) | `/api/pawnshop` | `PawnshopDbContext` | `PawnshopShops`, `PawnshopStockItems`, `PawnshopOutboxMessages`, `PawnshopProcessedMessages` | `OutboxProcessor`, `PawnshopKeeper` | `AuctionServer.Modules.Pawnshop.Tests` |
| [Casino](backend/casino.md) | `/api/casino` | `CasinoDbContext` | `CasinoAccounts`, `CasinoChipPurchases`, `CasinoRouletteSpins`, `CasinoRouletteBets`, `CasinoBlackjackHands`, `CasinoOutboxMessages`, `CasinoProcessedMessages` | `OutboxProcessor`, `CasinoKeeper` | `AuctionServer.Modules.Casino.Tests` |
| [Profiles](backend/profiles.md) | `/api/profiles` | `ProfilesDbContext` | `ProfilesUserProfiles`, `ProfilesSocialLinks`, `ProfilesFriendships`, `ProfilesWarehouseInvites`, `ProfilesProcessedMessages` | brak; pierwszy moduł wyłącznie konsumujący | `AuctionServer.Modules.Profiles.Tests` |

Jeden kontekst nie należy do żadnego modułu. `DeliveryDbContext` leży w `Shared.Infrastructure` i jest właścicielem tabeli `DeliveryMessages`, a host rejestruje go obok dziewięciu kontekstów modułów i migruje wszystkie dziesięć przy starcie, gdy `Database:MigrateOnStartup` ma wartość true, jak ustawia to Compose ([`ModulesExtensions.MigrateDatabasesAsync`](../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs)).

Reguły modułów są egzekwowane konwencją, nie narzędziami: brak referencji projektowych między modułami, brak zapytań do bazy innego modułu oraz `Domain/` i `Application/` wolne od typów ASP.NET Core. Ostatnia reguła jest spełniona dla samego ASP.NET Core, ale handlery w `Application/` referencują wspólne typy `Shared.Infrastructure`, żeby budować wiersze outboxa z odpowiedziami i wołać operację inboxa "zastosuj raz" przez swoje repozytorium, a `JwtTokenFactory` w Identity czyta `IConfiguration` bezpośrednio.

## Obsługa żądań

Każde żądanie przechodzi przez pięć middleware'ów zarejestrowanych w [`Program.cs`](../../Backend/src/AuctionServer.Api/Program.cs), a mianowicie `UseForwardedHeaders` (nic nie robi, dopóki sekcja `Gateway` nie jest włączona, a wtedy ufa `X-Forwarded-For` i `X-Forwarded-Proto` tylko z wymienionych sieci), `UseExceptionHandler` (oparty na [`GlobalExceptionHandler`](../../Backend/src/AuctionServer.Api/Infrastructure/GlobalExceptionHandler.cs)), `UseCors` (originy z `Cors:AllowedOrigins`, domyślnie `http://localhost:4200`), `UseAuthentication` i `UseAuthorization`. Szósty, `UseRateLimiter`, następuje po nich tylko wtedy, gdy `RateLimiting:Enabled` ma wartość true, co ustawiają Compose i stack produkcyjny, a domyślny `appsettings.json` nie. Dziewięć modułów mapuje 58 endpointów, a poza nimi host serwuje dokument OpenAPI pod `/openapi/v1.json`, trzy ścieżki zdrowia (`/health/live` bez checków, `/health/ready` z checkami z tagiem `ready` i `/health` ze wszystkimi) oraz strumień Server-Sent Events `GET /api/push`, który wymaga JWT. Jedyny check wykonuje dziś `SELECT 1` na bazie przez [`DatabaseHealthCheck`](../../Backend/src/AuctionServer.Api/Infrastructure/Health/DatabaseHealthCheck.cs). Endpointy odczytują id wołającego z claimu `ClaimTypes.NameIdentifier`, budują komendę lub zapytanie MediatR i wołają `ISender.Send`, a nie zawierają logiki biznesowej ani try/catch. Diagram pipeline'u żądania i szczegóły uwierzytelniania są w [backend/README.md](backend/README.md).

- **Walidacja.** [`ValidationBehaviour<,>`](../../Backend/src/AuctionServer.Shared.Integration/Validators/ValidationBehaviour.cs) jest zarejestrowany jako otwarty behavior MediatR dla każdego assembly modułu; uruchamia wszystkie walidatory FluentValidation danego żądania i rzuca `RequestValidationException` (400) z komunikatami połączonymi przez `; `.
- **Błędy.** `AppException` niesie własny status HTTP, więc handler zwraca ten status z `{ "error": "<komunikat>" }`. `ThrowOnBadRequest` jest włączone w każdym środowisku, więc błąd bindowania rzuca `BadHttpRequestException` i dostaje własny status oraz komunikat wyjątku w tym samym kształcie. `DbUpdateConcurrencyException` staje się 409 `Data corrupted, try again`, a wszystko inne jest logowane i zwracane jako 500 `Unhandled error occurred`.
- **Uwierzytelnianie.** JWT bearer jest schematem domyślnym; drugi schemat o nazwie `ApiKey` czyta nagłówek `X-Api-Key`. Istnieją dwie polityki: `Bot` (`RequireRole("Bot")`) i `BotProvisioning` (schemat `ApiKey` plus uwierzytelniony użytkownik).
- **Rate limiting.** Po włączeniu jeden globalny limiter daje każdemu zalogowanemu użytkownikowi token bucket na klasę żądań. Klasyfikowane są tylko POST, PUT i DELETE. `hot-writes` obejmuje POST-y kasyna, przelewy portfela, oferty w aukcjach oraz dołączanie, opuszczanie i podbijanie w magazynach, `uploads` obejmuje `PUT` awatara, a każdy inny zapis to `writes`. GET-y i wywołania anonimowe nigdy nie są limitowane. Odrzucenie to 429 z `Retry-After` i `{ "error": "Too many requests." }`. Compose ustawia dla `writes` 40 tokenów uzupełnianych po 20 na sekundę, dla `hot-writes` 10 po 5 na sekundę, a dla `uploads` 3 po 1 na 10 sekund. Gateway limituje dodatkowo per adres ([infrastructure.md](infrastructure.md#gateway)).
- **JSON.** Host zostaje przy domyślnych ustawieniach webowych ASP.NET Core, więc nazwy właściwości w odpowiedziach są w camelCase (`publicAuctionId`, `error`), a ciała żądań są dopasowywane bez względu na wielkość liter; enumy są serializowane jako stringi (`JsonStringEnumConverter`), więc wartości `Status` i `Rarity` pojawiają się po nazwie.

## Komunikacja między modułami

Moduły nigdy nie wołają się nawzajem. Moduł, który potrzebuje reakcji innego modułu, zapisuje zdarzenie integracyjne do własnej tabeli outboxa w tym samym `SaveChangesAsync` co zmianę stanu. Ten commit budzi procesor outboxa modułu, który publikuje zdarzenie, host zapisuje po jednym wierszu doręczenia na adresata i budzi procesor doręczeń, który woła każdego adresata, a moduł konsumujący zapisuje id zdarzenia w swojej tabeli inboxa, dzięki czemu ponowne dostarczenie niczego nie zmienia. Oba procesory odpytują też swoje tabele co 3 s, co jest zapasem i drogą ponowień. Mechanika, kolumny outboxa i polityka ponowień są opisane w [backend/messaging.md](backend/messaging.md), a droga jednego zdarzenia wygląda tak:

1. Producent dodaje wiersz `OutboxMessage` (`Id` równe `EventId` zdarzenia, `Type` równe nazwie klasy zdarzenia, `Content` z ładunkiem JSON) do tej samej transakcji co zmiana encji.
2. Instancja współdzielonego `OutboxProcessor<TContext>` modułu (`BackgroundService` z `Shared.Infrastructure`, jedna instancja na moduł) bierze maksymalnie 20 wierszy nieprzetworzonych, niemartwych i wymagalnych, gdy tylko obudzi ją commit, który dodał wiersze outboxa, albo po zapasowym odpytaniu co 3 s, uporządkowanych po `CreatedOn`, dzierżawiąc je na 30 s przez `FOR UPDATE SKIP LOCKED`.
3. Woła [`IIntegrationEventPublisher.PublishAsync`](../../Backend/src/AuctionServer.Shared.Integration/Messaging/IIntegrationEventPublisher.cs); host rozwiązuje go do łańcucha dwóch dekoratorów: [`PushEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Push/PushEventPublisher.cs) ([ADR-016](adr/016-server-sent-events-push.md)), który po udanym przekazaniu wysyła nudge do otwartych strumieni `GET /api/push` (18 typów zdarzeń jest trasowanych w [`PushRoutes`](../../Backend/src/AuctionServer.Api/Infrastructure/Push/PushRoutes.cs)), wokół dekoratora [`InstrumentedEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InstrumentedEventPublisher.cs), który mierzy przekazanie i deleguje do skonfigurowanego transportu. Domyślny [`InProcessEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InProcessEventPublisher.cs) woła `DeliveryDispatcher.AcceptAsync` bezpośrednio. [`RabbitEventPublisher`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs), który uruchamia Compose ([ADR-013](adr/013-rabbitmq-transport.md)), publikuje z potwierdzeniami do exchange `auctionserver.events`, a cztery publiczne zdarzenia aukcji (`AuctionActivatedEvent`, `BidPlacedEvent`, `AuctionFinishedEvent` i `AuctionCancelledEvent`) także do exchange tematycznego `auctionserver.market`, który zasila boty. Kolejka `auctionserver.deliveries` zwraca wiadomość do hosta, a [`RabbitDeliveryConsumer`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitDeliveryConsumer.cs) (prefetch 20) woła `AcceptAsync`. `AcceptAsync` odczytuje adresatów i ich kolejność z jawnej mapy [`IntegrationEventRecipients`](../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs) w hoście i zapisuje po jednym wierszu `DeliveryMessages` na adresata. Wiersz outboxa jest oznaczany jako doręczony, gdy wywołanie transportu wróci, co przy RabbitMQ oznacza potwierdzenie brokera.
4. Pojedynczy `DeliveryProcessor` hosta bierze wymagalne wiersze doręczeń, gdy tylko dispatcher zapisze nowe, albo po zapasowym odpytaniu co 3 s (z dzierżawą, uporządkowane po `CreatedOn, Position`), deserializuje ładunek przez [`IntegrationEventTypes`](../../Backend/src/AuctionServer.Shared.Integration/Messaging/IntegrationEventTypes.cs) i woła `INotificationHandler` tego jednego adresata.
5. Konsument przekazuje id zdarzenia i delegat zmiany do `ApplyOnceAsync` swojego repozytorium (wspólna `InboxOperation`, ADR-012): operacja kończy wcześnie przy zapisanym `EventId`, uruchamia zmianę i zapisuje ją razem z wierszem `ProcessedMessage` (i wierszem outboxa z odpowiedzią, gdy odpowiada) w jednym `SaveChangesAsync`, połykając upadły zapis tylko wtedy, gdy ponowny odczyt pokazuje już zapisany `EventId`; każdy inny błąd bazy ponawia na wierszu doręczenia.
6. Każdy inny wyjątek zostaje na wierszu doręczenia tego adresata: `DeliveryProcessor` zapisuje go i planuje ponowienie, a po piątej porażce wiersz jest oznaczany jako martwy, bez dotykania outboxa producenta ani pozostałych adresatów.

| Zdarzenie | Ładunek (poza `EventId`) | Producent | Konsumenci | Inbox |
|---|---|---|---|---|
| `UserRegisteredEvent` | `PublicUserId`, `Email`, `Username` (z wartością domyślną) | Identity `RegisterCommandHandler`, `RegisterBotCommandHandler` | `UserRegisteredEventHandler`y w Wallets, Inventory i Profiles | Inventory i Profiles tak; Wallets nie, duplikat trafia w klucz główny portfela, a `WalletAlreadyExistException` jest połykany |
| `PlayerLevelledUpEvent` | `UserId`, `PreviousLevel`, `NewLevel`, `RewardAmount` | Wallets `WalletDbContext.SaveChangesAsync` (scalony zrzut awansów) | Profiles `PlayerLevelledUpEventHandler` | tak |
| `ItemLockRequestedEvent` | `PublicAuctionId`, `PublicItemId`, `SellerUserId` | Auctions `CreateAuctionCommandHandler` | Inventory `ItemLockRequestedEventHandler` | tak |
| `ItemLockedEvent` | `PublicAuctionId`, `PublicItemId`, `ItemName`, `ItemRarity`, `OfficialPrice` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockedEventHandler` | tak |
| `ItemLockRejectedEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockRejectedEventHandler` | tak |
| `AuctionCancelledEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Auctions `AuctionCloser` | Inventory `AuctionCancelledEventHandler` | tak |
| `FundsLockRequestedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount` | Auctions `PlaceBidCommandHandler` | Wallets `FundsLockRequestedEventHandler` | tak |
| `FundsLockedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockedEventHandler` | tak |
| `FundsLockRejectedEvent` | `PublicAuctionId`, `BidderUserId`, `Reason`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockRejectedEventHandler` | tak |
| `FundsUnlockRequestedEvent` | `PublicAuctionId`, `BidderUserId`; zwroty magazynowe wkładają id magazynu w `PublicAuctionId` | Auctions `FundsLockedEventHandler`, `AuctionCloser`; Warehouses `LeaveWarehouseWarCommandHandler`, `WarehouseEntryLockedEventHandler`, `WarehouseKeeper` | Wallets `FundsUnlockRequestedEventHandler` | tak |
| `AuctionActivatedEvent` | id aukcji i sprzedawcy, snapshot przedmiotu, `CurrentPrice`, `EndsOn` | Auctions `ItemLockedEventHandler` | brak handlera w module, niosą je exchange rynkowy i kanał push | — |
| `BidPlacedEvent` | `PublicAuctionId`, `NewWinningUserId`, `PreviousWinningUserId?`, `NewPrice`, `PreviousPrice?` | Auctions `FundsLockedEventHandler` | Wallets `BidPlacedEventHandler` | tak |
| `AuctionFinishedEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId?`, `FinalPrice?` | Auctions `AuctionCloser` | Wallets `AuctionFinishedEventHandler`, Inventory `AuctionFinishedEventHandler` | tak, ale każdy handler zapisuje je tylko w swojej gałęzi, Wallets przy zwycięzcy, a Inventory bez zwycięzcy |
| `AuctionSettledEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId`, `FinalPrice` | Wallets `AuctionFinishedEventHandler` | Inventory `AuctionSettledEventHandler` | tak |
| `ItemSoldToShopEvent` | `PublicItemId`, `OwnerUserId`, `Price` | Inventory `SellItemToShopCommandHandler` | Wallets `ItemSoldToShopEventHandler` | tak |
| `WarehouseStockRequestedEvent` | `PublicWarehouseId`, `Rarities` | Warehouses `WarehouseKeeper` | Inventory `WarehouseStockRequestedEventHandler` | tak |
| `WarehouseStockedEvent` | `PublicWarehouseId`, `Stock` | Inventory `WarehouseStockRequestedEventHandler` | Warehouses `WarehouseStockedEventHandler` | tak |
| `WarehouseEntryLockRequestedEvent` | `PublicWarehouseId`, `UserId`, `Amount` | Warehouses `JoinWarehouseWarCommandHandler` | Wallets `WarehouseEntryLockRequestedEventHandler` | tak |
| `WarehouseEntryLockedEvent` | `PublicWarehouseId`, `UserId`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockedEventHandler` | tak |
| `WarehouseEntryLockRejectedEvent` | `PublicWarehouseId`, `UserId`, `Reason`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockRejectedEventHandler` | tak |
| `WarehouseWonEvent` | `PublicWarehouseId`, `WinnerUserId`, `FinalPrice`, `Stock` | Warehouses `WarehouseKeeper` | Wallets `WarehouseWonEventHandler` | tak |
| `WarehouseSettledEvent` | `PublicWarehouseId`, `WinnerUserId`, `Stock` | Wallets `WarehouseWonEventHandler` | Inventory `WarehouseSettledEventHandler` | tak |
| `LoanRequestedEvent` | `PublicLoanId`, `UserId`, `Principal`, `RequiredTurnover` | Banking `CreateLoanCommandHandler` | Wallets `LoanRequestedEventHandler` | tak |
| `LoanApprovedEvent` | `PublicLoanId`, `UserId` | Wallets `LoanRequestedEventHandler` | Banking `LoanApprovedEventHandler` | tak |
| `LoanRejectedEvent` | `PublicLoanId`, `UserId`, `Reason` | Wallets `LoanRequestedEventHandler` | Banking `LoanRejectedEventHandler` | tak |
| `LoanRepaymentRequestedEvent` | `PublicLoanId`, `UserId`, `Amount` | Banking `BankKeeper`, `RepayLoanCommandHandler` | Wallets `LoanRepaymentRequestedEventHandler` | tak |
| `LoanRepaymentCollectedEvent` | `PublicLoanId`, `UserId`, `AmountCollected` | Wallets `LoanRepaymentRequestedEventHandler` | Banking `LoanRepaymentCollectedEventHandler` | tak |
| `PawnshopPaymentRequestedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Amount`, `RequiredTurnover` | Pawnshop `OpenPawnshopCommandHandler`, `BuyBotCommandHandler` | Wallets `PawnshopPaymentRequestedEventHandler` | tak |
| `PawnshopPaymentCompletedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentCompletedEventHandler` | tak |
| `PawnshopPaymentRejectedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Reason` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentRejectedEventHandler` | tak |
| `PawnshopStockRequestedEvent` | `PublicPawnshopId`, `Rarities` | Pawnshop `PawnshopKeeper` | Inventory `PawnshopStockRequestedEventHandler` | tak |
| `PawnshopStockedEvent` | `PublicPawnshopId`, `RequestId`, `Stock` | Inventory `PawnshopStockRequestedEventHandler` | Pawnshop `PawnshopStockedEventHandler` | tak |
| `PawnshopPayoutEvent` | `PublicPawnshopId`, `UserId`, `Amount` | Pawnshop `PawnshopKeeper` | Wallets `PawnshopPayoutEventHandler` | tak |
| `PawnshopItemWithdrawnEvent` | `PublicPawnshopId`, `PublicStockItemId`, `UserId`, `Name`, `Rarity`, `Price` | Pawnshop `WithdrawStockItemCommandHandler` | Inventory `PawnshopItemWithdrawnEventHandler` | tak |
| `CasinoChipPurchaseRequestedEvent` | `PublicPurchaseId`, `UserId`, `Amount` | Casino `PurchaseChipsCommandHandler` | Wallets `CasinoChipPurchaseRequestedEventHandler` | tak |
| `CasinoChipPurchaseCompletedEvent` | `PublicPurchaseId`, `UserId` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseCompletedEventHandler` | tak |
| `CasinoChipPurchaseRejectedEvent` | `PublicPurchaseId`, `UserId`, `Reason` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseRejectedEventHandler` | tak |
| `CasinoCashOutEvent` | `UserId`, `Amount` | Casino `CashOutChipsCommandHandler` | Wallets `CasinoCashOutEventHandler` | tak |

Rekordy leżą w [`Shared.Integration/Events/`](../../Backend/src/AuctionServer.Shared.Integration/Events), pogrupowane tematycznie w `Auctions/`, `Banking/`, `Casino/`, `Funds/`, `Items/`, `Pawnshop/`, `Players/`, `Users/` i `Warehouses/`, a handlery w folderze `Application/Handlers/` każdego modułu. Dodanie zdarzenia oznacza dodanie rekordu, zarejestrowanie go w `IntegrationEventTypes` i wpisanie adresatów do mapy `IntegrationEventRecipients` w hoście. Typ, którego brakuje w którymkolwiek z nich, rzuca `NotSupportedException`, więc wiersz zawodzi i w końcu trafia do martwych.

## Przepływy aukcji

### Tworzenie aukcji (saga blokady przedmiotu)

Sekwencja poniżej pokazuje, jak nowa aukcja jest zapisywana jako `Pending`, jak Inventory blokuje przedmiot i jak Auctions aktywuje albo anuluje aukcję po nadejściu odpowiedzi.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-03-auction-creation-saga.dark.svg">
  <img alt="Diagram: tworzenie aukcji" src="../diagrams/architecture-03-auction-creation-saga.svg">
</picture>

1. Klient woła `POST /api/auctions` z `{ itemId, startingPrice, endsOn }` i JWT; [`AuctionEndpoints`](../../Backend/src/AuctionServer.Modules.Auctions/Presentation/AuctionEndpoints.cs) bierze id sprzedawcy z tokenu i wysyła `CreateAuctionCommand`.
2. `CreateAuctionCommandValidator` wymaga dodatniego `StartingPrice` i `EndsOn` od minuty do 30 dni naprzód, czyli to samo minimum, które sprawdza `Auction.Create` (`Auction.MinimumDuration`); `Auction.Create` tworzy aukcję ze `Status = Pending` i `CurrentPrice = StartingPrice` ([`Auction.cs`](../../Backend/src/AuctionServer.Modules.Auctions/Domain/Entities/Auction.cs)).
3. [`AuctionRepository.CreateAuctionAsync`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Persistence/AuctionRepository.cs) wstawia wiersz `Auctions` i wiersz `OutboxMessages` niosący `ItemLockRequestedEvent` w jednym `SaveChangesAsync`; naruszenie unikalności na filtrowanym indeksie `ItemId` (jedna otwarta aukcja na przedmiot) staje się `AuctionAlreadyExistException` (409).
4. Endpoint zwraca `201 Created` z `{ publicAuctionId }`, zanim Inventory zobaczy żądanie.
5. `OutboxProcessor` Auctions publikuje zdarzenie, dispatcher zapisuje wiersz `DeliveryMessages` dla Inventory, który budzi `DeliveryProcessor`, a ten bierze go i przekazuje do Inventory, gdzie [`ItemLockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/ItemLockRequestedEventHandler.cs) sprawdza inbox, ładuje przedmiot przez `GetUserItemAsync(SellerUserId, PublicItemId)` i woła `Item.LockForAuction(PublicAuctionId)`. Odpowiada `ItemLockedEvent` (nazwa, rzadkość, cena oficjalna) albo, gdy przedmiot nie należy do sprzedawcy (`UserOrItemDoesntExistException`) lub nie jest `Available` (`ItemNotAvailableException`), `ItemLockRejectedEvent` z komunikatem wyjątku jako `Reason`; aktualizacja przedmiotu, wiersz inboxa i odpowiedź to jeden `SaveChangesAsync`.
6. `OutboxProcessor` Inventory publikuje odpowiedź, ten sam przeskok przez doręczenia następuje z Auctions jako adresatem, a [`ItemLockedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/ItemLockedEventHandler.cs) woła `Auction.Activate(itemName, itemRarity, officialPrice)`, które kopiuje snapshot przedmiotu na aukcję i przełącza ją w `Active`, oraz zapisuje `AuctionActivatedEvent` do outboxa; [`ItemLockRejectedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/ItemLockRejectedEventHandler.cs) woła `Auction.Cancel(reason)`.
7. Dopóki aukcja jest `Pending`, oferta kończy się 400 `Auction is not active, current status: Pending`; `GET /api/auctions` listuje tylko aukcje `Active`, `GET /api/auctions/{id}` zwraca dowolny status razem z `CancellationReason`, a `GET /api/auctions/mine` listuje własne aukcje wołającego w każdym statusie. Aukcja tkwiąca w `Pending` ponad 10 minut (`CreatedOn` plus `PendingActivationTimeout`) jest anulowana przez `AuctionCloser` z powodem `Activation timed out`, a `AuctionCancelledEvent` pozwala Inventory odblokować już zablokowany przedmiot. Gdy nic nie jest zablokowane dla aukcji, handler zapisuje tylko wiersz inboxa.
8. `AuctionActivatedEvent` jest zarejestrowane i publikowane, ale żaden moduł go nie obsługuje, więc nie tworzy wiersza doręczenia. Exchange rynkowy niesie je do botów, a od 2026-11-15 kanał push hosta przekazuje je połączonym przeglądarkom jako nudge `AuctionChanged` plus `AuctionListChanged` ([ADR-016](adr/016-server-sent-events-push.md)).
9. Od utworzenia do aktywacji mijają więc dwa przeskoki outboxa i dwa przeskoki doręczeń. Każdy budzi commit, który go zasila, a najgorszy przypadek to nadal cztery zapasowe odpytania co 3 s.

### Licytacja i blokada środków

Sekwencja poniżej pokazuje sagę rezerwacji środków: oferta staje się ofertą oczekującą, Wallets blokuje pieniądze, a dopiero potwierdzenie awansuje lidera.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-04-bid-and-funds-lock.dark.svg">
  <img alt="Diagram: licytacja i blokada środków" src="../diagrams/architecture-04-bid-and-funds-lock.svg">
</picture>

1. Klient woła `POST /api/auctions/{id}/bid` z `{ amount }`; `PlaceBidCommandValidator` wymaga tylko niepustych id i dodatniej kwoty.
2. [`PlaceBidCommandHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Commands/PlaceBid/PlaceBidCommandHandler.cs) ładuje śledzoną aukcję (404 `AuctionNotFoundException`, gdy jej nie ma) i woła `Auction.RequestBid`, które sprawdza w tej kolejności: nie `Pending` (400 `AuctionNotActiveException`), `Active` i przed `EndsOn` (400 `AuctionClosedException`), kwota wyższa niż `CurrentPrice` (400 `InvalidBidException`), licytujący nie jest sprzedawcą (400 `CannotBidOwnItemException`), licytujący nie jest już zwycięzcą (400 `AlreadyHighestBidderException`), brak innej oferty w locie (409 `BidInProgressException`). Oferta jest zapisywana jako `PendingBidderId`/`PendingBidAmount` razem z `PendingBidRequestId`/`PendingBidRequestedOn` (`EventId` prośby i znacznik czasu), `EndsOn` jest wydłużane o `AntiSnipingWindow` (30 s), gdy zostało mniej niż okno, a `SaveChangesWithOutboxAsync` zapisuje aukcję i wiersz `FundsLockRequestedEvent` w jednej transakcji; endpoint zwraca 200 z pustym ciałem, a lider pozostaje niezmieniony.
3. Gdy przeskok outboxa Auctions i przeskok doręczeń przeniosą `FundsLockRequestedEvent`, [`FundsLockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/FundsLockRequestedEventHandler.cs) w Wallets sprawdza inbox, ładuje portfel licytującego (brak portfela trafia do martwych) i woła `Wallet.LockFunds(PublicAuctionId, Amount)`, które dodaje wiersz `Active` do księgi blokad `FundsLock` per oferta i przenosi kwotę z dostępnych do zablokowanych; odpowiada `FundsLockedEvent` albo `FundsLockRejectedEvent`, gdy środków brakuje lub aktywna blokada dla tej aukcji już istnieje. Obie odpowiedzi odbijają `EventId` prośby jako `RequestId`. Odpowiedź i wiersz inboxa są zapisywane razem.
4. Outbox Wallets i magazyn doręczeń odnoszą odpowiedź z powrotem, a [`FundsLockedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockedEventHandler.cs) w Auctions potwierdza ofertę na aukcji `Active`, gdy `RequestId` odpowiedzi pasuje do `PendingBidRequestId`: `ConfirmPendingBid` awansuje ofertę oczekującą na `CurrentWinningUserId`/`CurrentPrice`, a handler dopisuje wiersz do historii `AuctionsBids` i emituje `BidPlacedEvent` z poprzednim liderem i ceną, wszystko w jednej `SaveChangesAsync`. Gdy id pasuje, ale aukcja nie jest już `Active`, woła `RejectPendingBid` i emituje zamiast tego `FundsUnlockRequestedEvent`; odpowiedź, która nie pasuje do zapisanego id prośby, emituje sam zwrot i zostawia ofertę oczekującą nietkniętą. [`FundsLockRejectedEventHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockRejectedEventHandler.cs) czyści ofertę oczekującą tylko przy pasującym `RequestId`; odrzucony licytujący nie widzi zmiany stanu. Ofertę oczekującą starszą niż `PendingBidTimeout` (1 minuta) odrzuca `AuctionCloser`, emitując ten sam zwrot.
5. `BidPlacedEvent` i `FundsUnlockRequestedEvent` przechodzą te same przeskoki outboxa i doręczeń do Wallets, gdzie [`BidPlacedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/BidPlacedEventHandler.cs) w Wallets zwalnia blokadę poprzedniego lidera dla tej aukcji (`ReleaseLock`; kwota pochodzi z księgi, nie ze zdarzenia); [`FundsUnlockRequestedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/FundsUnlockRequestedEventHandler.cs) zwalnia blokadę potwierdzoną za późno i traktuje brak blokady jako poprawny wynik. Wszystkie zapisy pieniędzy używają `CancellationToken.None`.
6. Oferta przechodzi więc dwa przeskoki outboxa i dwa przeskoki doręczeń, każdy budzony przez commit, który go zasila, a najgorszy przypadek to cztery zapasowe odpytania co 3 s. Budzenie skróciło medianę `visibility_lag` w teście obciążeniowym z około 6,5 s do 1,5 s ([performance.md](performance.md)). Do rozstrzygnięcia sagi kolejny licytujący dostaje 409 `BidInProgressException`, a równoległe zapisy na jednej aukcji szereguje token współbieżności `Version` (409).

### Zamknięcie i rozliczenie

Sekwencja poniżej pokazuje closer w tle kończący aukcję oraz łańcuch rozliczenia, który płaci sprzedawcy i przenosi przedmiot.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-05-close-and-settlement.dark.svg">
  <img alt="Diagram: zamknięcie i rozliczenie" src="../diagrams/architecture-05-close-and-settlement.svg">
</picture>

1. [`AuctionCloser`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Background/AuctionCloser.cs) działa co 3 s, ładuje do 20 aukcji ze `Status = Active` i `EndsOn` w przeszłości, woła `CloseAuction()` na każdej i dodaje wiersz `AuctionFinishedEvent` (`WinnerUserId` z `CurrentWinningUserId`, `FinalPrice` z `CurrentPrice`, oba null bez oferty); partia jest zapisywana w jednym `SaveChangesAsync`, a porażka (na przykład konflikt `Version` z ofertą) wywraca cały cykl, jest logowana jako `Auction closing cycle failed` i ponawiana w następnym takcie.
2. `OutboxProcessor` Auctions oddaje zdarzenie do magazynu doręczeń; mapa adresatów wymienia Wallets przed Inventory, więc procesor doręczeń odwiedza je w tej kolejności.
3. [`AuctionFinishedEventHandler`](../../Backend/src/AuctionServer.Modules.Wallets/Application/Handlers/AuctionFinishedEventHandler.cs) w Wallets kończy od razu bez zwycięzcy; w przeciwnym razie sprawdza inbox, konsumuje blokadę środków zwycięzcy dla tej aukcji (`winner.ConsumeLock(PublicAuctionId)`, 404 `LockNotFoundException`, gdy nie ma aktywnej blokady) i uznaje sprzedawcę skonsumowaną kwotą (`seller.AddFunds`) oraz zapisuje oba portfele, wiersz inboxa i wiersz outboxa `AuctionSettledEvent` w jednym `SaveChangesAsync`.
4. [`AuctionFinishedEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/AuctionFinishedEventHandler.cs) w Inventory działa tylko bez zwycięzcy: znajduje przedmiot po `LockedForAuctionId` i woła `Item.UnlockItem()`, które przywraca przedmiotowi `Available`.
5. `OutboxProcessor` Wallets publikuje `AuctionSettledEvent`, wiersz doręczenia dla Inventory następuje po nim, a [`AuctionSettledEventHandler`](../../Backend/src/AuctionServer.Modules.Inventory/Application/Handlers/AuctionSettledEventHandler.cs) w Inventory znajduje zablokowany przedmiot i woła `Item.TransferTo(WinnerUserId)`, które zmienia właściciela, czyści blokadę i ustawia `Available`.
6. Wyjątki 404 i 409 wewnątrz tych handlerów celowo nie są łapane: wiadomość jest ponawiana, a po pięciu porażkach odkładana jako martwa z historią błędów, zamiast być po cichu pomijana.

### Wojna magazynowa (zaopatrzenie, blokada wpisowego, szybka licytacja, rozliczenie)

Sekwencja poniżej pokazuje życie jednej wojny magazynowej: keeper zaopatruje ją przez wycenę w Inventory, gracze stawiają wpisowe przez Wallets, okna podbić działają lokalnie, a rozliczenie płaci, zwraca i mintuje.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-08-warehouse-war.dark.svg">
  <img alt="Diagram wojny magazynowej" src="../diagrams/architecture-08-warehouse-war.svg">
</picture>

1. [`WarehouseKeeper`](../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) (pętla 1 s) utrzymuje `Warehouses:PoolSize` wojen przy życiu: tworzy wojnę `Stocking` z losowego tieru i prosi Inventory o wycenę zdarzeniem `WarehouseStockRequestedEvent` z wylosowanymi rzadkościami. Inventory wycenia je na przejściowych wynikach `Item.Create` (nic nie jest zapisywane) i odpowiada manifestem; `WarehouseStockedEventHandler` zapisuje go w `WarehousesStockItems`, losuje celowo zwodnicze publiczne widełki przez [`EstimateGenerator`](../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs) i otwiera lobby.
2. `POST /api/warehouses/{id}/join` dodaje uczestnika `PendingLock` ostemplowanego `EventId` prośby (`EntryRequestId`) i emituje `WarehouseEntryLockRequestedEvent`; Wallets blokuje wpisowe tieru generyczną księgą `FundsLock` i odpowiada, odbijając to id jako `RequestId`. Zgodne potwierdzenie aktywuje uczestnika: przy `MinPlayers` aktywnych startuje odliczanie, przy `MaxPlayers` licytacja rusza natychmiast. Zgodna odmowa zwalnia miejsce; blokada, która dotrze po tym, jak wojna poszła dalej, albo nie pasuje już do id prośby uczestnika, jest zwracana (`FundsUnlockRequestedEvent`), więc żadne wpisowe nie może utknąć, a przeterminowana odpowiedź nie dotknie ponownie dołączonego uczestnika.
3. Gdy odliczanie minie, keeper woła `StartBidding`; podbicia (`POST /bids`) to lokalne wywołania agregatu strzeżone statusem, oknem, stanem uczestnika, przywództwem, zbiorem podbić tieru i budżetem `EntryFee`, ścigające się na tokenie `Version`. Każde podbicie resetuje `RaiseWindow`.
4. Gdy okno wygaśnie, keeper rozlicza: z liderem emituje `WarehouseWonEvent` (zwycięzca, cena końcowa, manifest) plus zwroty dla przegranych; bez lidera anuluje i zwraca wszystkim. Wallets konsumuje blokadę zwycięzcy przez `Wallet.SpendLock` (cena opuszcza obieg, reszta wraca) i w tej samej transakcji emituje `WarehouseSettledEvent`; Inventory mintuje manifest z tego zdarzenia przez `Item.CreateWithPrice`, więc pieniądze zawsze ruszają się przed przedmiotami; po `Settled` GET szczegółów odsłania manifest. Pełny opis w [backend/warehouses.md](backend/warehouses.md).
5. Każde zdarzenie z kroków 1, 2 i 4 przechodzi przeskoki outboxa i doręczeń, więc każde żądanie i każda odpowiedź czeka na dwa wybudzenia, w najgorszym razie na dwa zapasowe odpytania co 3 s (odpytanie outboxa i odpytanie doręczeń), a podbicie jest zapisem lokalnym i omija oba.

### Pożyczki bankowe (bramka obrotu, pobranie w terminie zapadalności, ponowienia po terminie)

Diagram stanów pokazuje życie jednej pożyczki, a dwie sagi za nim (udzielenie i pobranie) to pary żądanie/odpowiedź z Wallets.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-09-loan-lifecycle.dark.svg">
  <img alt="Diagram cyklu życia pożyczki" src="../diagrams/architecture-09-loan-lifecycle.svg">
</picture>

1. `POST /api/bank/loans` zapisuje snapshot skonfigurowanej oferty jako pożyczkę `PendingApproval` (filtrowany unikalny indeks dopuszcza jedną otwartą pożyczkę na gracza) i emituje `LoanRequestedEvent`. Wallets sprawdza bramkę skumulowanego obrotu i księguje kapitał w jednym wywołaniu encji (`Wallet.DisburseLoan`; sama wypłata wlicza się do obrotu), odpowiadając `LoanApprovedEvent` albo `LoanRejectedEvent`; zatwierdzenie ustawia `DueOn = now + Term`, odrzucenie natychmiast zwalnia miejsce. Klient od razu dostaje 201, a wynik widzi w `GET /api/bank/loans`, gdy saga się rozstrzygnie, w najgorszym razie po czterech zapasowych odpytaniach co 3 s.
2. [`BankKeeper`](../../Backend/src/AuctionServer.Modules.Banking/Infrastructure/Background/BankKeeper.cs) (pętla 5 s) zleca pobranie dla pożyczek `Active` po `DueOn` (a `POST /api/bank/loans/{id}/repayments` pozwala graczowi zrobić to wcześniej); `Loan.RequestCollection` przenosi pożyczkę do `CollectionPending` i emituje `LoanRepaymentRequestedEvent` z `Amount = Outstanding`. Wallets odpowiada tym, co `Wallet.CollectUpTo` zdołał pobrać z `AvailableFunds` (zablokowane środki są nietykalne, zero jest dozwolonym wynikiem).
3. `Loan.ApplyCollection` rozlicza odpowiedź: pełne pokrycie niszczy pieniądze i kończy w `Repaid`; częściowe pobranie zlecone przed `DueOn` wraca do `Active` bez kary; częściowe pobranie w `DueOn` lub później przenosi do `Overdue` i nalicza jednorazową karę od reszty. Keeper ponawia pożyczki `Overdue` co `CollectionRetryInterval`, odrzuca nieaktualne zatwierdzenia i przerywa utknięte pobrania po ich timeoutach (oba walidowane na poziomie co najmniej 10-minutowego horyzontu dead letter). Pełny opis w [backend/banking.md](backend/banking.md).

### Lombard (lokal, bot, spawn, wycofanie albo automatyczna sprzedaż)

Diagram stanów pokazuje dwie maszyny stanów modułu, lombard i przedmiot w magazynie, a bot lombardu to zakup w grze, który spawnuje towar, a nie jeden z botów rynkowych. Płatności za lokal i bota to pary żądanie/odpowiedź z Wallets, a każdy spawn to para żądanie/odpowiedź z Inventory.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-10-pawnshop-lifecycle.dark.svg">
  <img alt="Diagram cyklu życia lombardu" src="../diagrams/architecture-10-pawnshop-lifecycle.svg">
</picture>

1. `POST /api/pawnshop` zapisuje lombard `PendingPayment` (filtrowany unikalny indeks dopuszcza jeden żywy lombard na gracza) i emituje `PawnshopPaymentRequestedEvent` z ceną lokalu i progiem obrotu. Wallets sprawdza bramkę i obciąża w jednym wywołaniu encji (`Wallet.PayForPawnshop`, które nigdy nie rusza obrotu), odpowiadając `PawnshopPaymentCompletedEvent` albo `PawnshopPaymentRejectedEvent`. Zakończenie płatności przenosi lombard do `Active`, odrzucenie natychmiast zwalnia miejsce. `POST /api/pawnshop/bot` przyjmuje tylko tier ściśle wyższy od zainstalowanego bota (w przeciwnym razie 409) i uruchamia tę samą płatność z progiem 0 dla snapshotu tego tieru, a jej zakończenie instaluje bota.
2. [`PawnshopKeeper`](../../Backend/src/AuctionServer.Modules.Pawnshop/Infrastructure/Background/PawnshopKeeper.cs) (pętla 5 s) zleca spawn, gdy minie `NextSpawnOn`, zdarzeniem `PawnshopStockRequestedEvent` niosącym rzadkość bota. Inventory wycenia towar na przejściowym wyniku `Item.Create` i niczego nie zapisuje. Odpowiada `PawnshopStockedEvent`, które odbija id żądania, a lombard zapisuje towar jako przedmioty `InStock` z `SellAfter = now + StockSellDelay` i stawką wypłaty zamrożoną per przedmiot.
3. W oknie `POST /api/pawnshop/stock/{id}/withdraw` oznacza przedmiot jako `Withdrawn` i emituje `PawnshopItemWithdrawnEvent`, a Inventory mintuje przedmiot `Available` w pełnej cenie z magazynu. W `SellAfter` keeper sprzedaje wymagalne przedmioty i emituje jedno `PawnshopPayoutEvent` na lombard, a Wallets uznaje sumę przez `AddFunds`, więc wypłaty wliczają się do obrotu.
4. Ten sam keeper wygasza płatności i bez odpowiedzi żądania spawnu po `PaymentTimeout` i `StockRequestTimeout` (oba walidowane na poziomie co najmniej 10-minutowego horyzontu dead letter). Odpowiedź, która nie pasuje już do oczekującego id, rzuca wyjątek i trafia do martwych, zamiast być pominięta. Pełny opis w [backend/pawnshop.md](backend/pawnshop.md).

### Kasyno (żetony, ruletka, blackjack, zamiatanie porzuconych rozdań)

Diagram pokazuje sagę żetonów wokół synchronicznych gier: pieniądze wchodzą do kasyna i z niego wychodzą przez zdarzenia z Wallets, a każdy spin i każda akcja blackjacka to lokalny zapis na koncie żetonów.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-11-casino.dark.svg">
  <img alt="Diagram kasyna" src="../diagrams/architecture-11-casino.svg">
</picture>

1. `POST /api/casino/chips/purchases` zapisuje `ChipPurchase` w stanie `Pending` (filtrowany unikalny indeks dopuszcza jeden zakup w locie na gracza; konto żetonów powstaje przy pierwszym zakupie) i emituje `CasinoChipPurchaseRequestedEvent`. Wallets obciąża przez `Wallet.Withdraw` (bez bramki obrotu) i odpowiada `CasinoChipPurchaseCompletedEvent` albo `CasinoChipPurchaseRejectedEvent`; zakończenie uznaje żetony 1:1. Zakup bez odpowiedzi przez `PurchaseTimeout` wygasza [`CasinoKeeper`](../../Backend/src/AuctionServer.Modules.Casino/Infrastructure/Background/CasinoKeeper.cs) (pętla 5 s), a zakończenie przychodzące po wygaśnięciu nadal uznaje żetony, co jest świadomym odejściem od lombardowej reguły spóźnionych odpowiedzi, bo portfel został już obciążony.
2. Rozgrywka jest synchroniczna i niczego nie publikuje. Spin ruletki waliduje zakłady, losuje kieszeń przez `ICasinoRandom.Next(37)` i rozlicza każdy zakład po `stawka * 36 / pokryte kieszenie` (zero przegrywa wszystkie zakłady zewnętrzne, więc przewaga to dokładnie 1/37); rozdanie blackjacka rozdaje ze świeżego buta sześciu talii (`ShoeCardSource` losuje jednostajnie z buta minus rozdane karty, więc kolejność kart nie jest przechowywana), płaci 3:2 za naturala i staje na soft 17. Obie gry obciążają i uznają `ChipAccount.Balance` pod tokenem `Version` w jednym zapisie z wierszem gry.
3. Drugie zamiatanie keepera automatycznie pasuje rozdania porzucone na `HandTimeout`: krupier gra, rozdanie rozlicza się z flagą `AutoStood`, a ewentualna wypłata jest uznawana w tym samym cyklu.
4. `POST /api/casino/chips/cashouts` zdejmuje żetony i pisze `CasinoCashOutEvent` w jednym zapisie; Wallets uznaje przez `Wallet.ReceiveCasinoCashOut`, które nigdy nie buduje `LifetimeTurnover`, więc hedgowana gra w kasynie nie może farmić bramek banku ani lombardu. Pełny opis w [backend/casino.md](backend/casino.md).

### Profiles (snapshot rejestracji, lustro poziomów, awatary w SeaweedFS)

Profiles nie ma sagi i niczego nie publikuje, więc to pierwszy moduł wyłącznie konsumujący. Diagram pokazuje dwa przychodzące przepływy zdarzeń i szew storage.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-12-profiles.dark.svg">
  <img alt="Diagram Profiles" src="../diagrams/architecture-12-profiles.svg">
</picture>

1. `UserRegisteredEvent` tworzy profil ze snapshotem nazwy (stare payloady bez pola dostają fallback `Player`), przez inbox jak każdy konsument.
2. Każdy liczący wpływ w Wallets może przyznać poziomy: `AwardLevelRewards` płaci `10 * n^2` za poziom wprost do salda, a nadpisane `WalletDbContext.SaveChangesAsync` emituje jedno scalone `PlayerLevelledUpEvent` z absolutnymi poziomami, które Profiles nakłada monotonicznie, więc retry w złej kolejności nie cofną lustra.
3. Awatary, konta społecznościowe, znajomi i zaproszenia magazynowe to synchroniczne zapisy wewnątrz modułu. Bajty awatara idą do SeaweedFS przez szew `IAvatarStorage` pod stabilnym kluczem `avatars/{userId}`; przeszukiwalne fakty (sniffowany typ, hash SHA-256, data) zostają kolumnami profilu, a proxy pobrania streamuje obiekt z powrotem z `nosniff` i ETagiem. Pełny opis w [backend/profiles.md](backend/profiles.md).

## Model danych

Diagram pokazuje czterdzieści tabel pogrupowanych według właściciela. Prefiks w nazwie każdej encji to moduł, `DELIVERY` oznacza magazyn doręczeń hosta, a każda relacja między właścicielami jest kropkowana, bo żaden klucz obcy nie przekracza granicy.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-06-data-model.dark.svg">
  <img alt="Diagram: model danych" src="../diagrams/architecture-06-data-model.svg">
</picture>

Wszystkie dziesięć `DbContext`ów (dziewięć kontekstów modułów i `DeliveryDbContext`) wskazuje tę samą bazę i dzielą domyślną tabelę `__EFMigrationsHistory` (żaden kontekst nie nadpisuje tabeli historii), więc izolacja opiera się na dyscyplinie i na różnych nazwach tabel. Identyfikatory przekraczają granice modułów jako kopiowane Guidy: `Wallets.UserId` i `Auctions.SellerUserId` trzymają `Users.PublicUserId`, `Auctions.ItemId` trzyma `InventoryItems.PublicItemId`, a `InventoryItems.LockedForAuctionId` trzyma `Auctions.PublicAuctionId`. Typy kolumn pochodzą ze snapshotów modelu EF w folderze migracji każdego modułu.

| Tabela | Moduł | Przeznaczenie |
|---|---|---|
| `Users` | Identity | konta; unikalny `Email`, miękkie usuwanie przez globalny filtr zapytań na `IsDeleted`, `UserRoles` przechowywane jako liczba całkowita |
| `IdentityOutboxMessages` | Identity | outbox dla `UserRegisteredEvent` |
| `IdentityRefreshTokens` | Identity | jeden wiersz na wydany refresh token, tylko hash SHA-256, `FamilyId` wspólne dla logowania i jego rotacji, `RevokedOn` i token współbieżności `Version` |
| `Wallets` | Wallets | jeden wiersz na użytkownika z kluczem `PublicUserId`; `AvailableFunds`, `LockedFunds`, `LifetimeTurnover` (tylko wpływy z gospodarki, bramka ofert banku i lokalu lombardu), `Version` |
| `WalletsFundsLocks` | Wallets | księga blokad środków per oferta, własność agregatu `Wallet`; unikalne (`WalletUserId`, `PublicAuctionId`) dopóki `Status = 0` |
| `WalletsTransfers` | Wallets | append-only historia przelewów między graczami, jeden wiersz na przelew, zapisywany razem z dwiema zmianami sald |
| `WalletsOutboxMessages`, `WalletsProcessedMessages` | Wallets | outbox dla odpowiedzi sagi i `AuctionSettledEvent`, inbox |
| `Auctions` | Auctions | aukcje ze snapshotem przedmiotu; unikalny `PublicAuctionId`, unikalny `ItemId` dopóki `Status IN (0, 1)`, `Version` |
| `AuctionsBids` | Auctions | append-only historia ofert, jeden wiersz na potwierdzoną ofertę, zapisywany razem z potwierdzeniem |
| `OutboxMessages` | Auctions | outbox; jedyna tabela bez prefiksu modułu |
| `AuctionsProcessedMessages` | Auctions | inbox |
| `InventoryItems` | Inventory | przedmioty; unikalny `PublicItemId`, unikalny nullowalny `LockedForAuctionId`, `Version` |
| `InventoryOutboxMessages`, `InventoryProcessedMessages` | Inventory | outbox, inbox |
| `WarehousesWars` | Warehouses | wojny magazynowe; unikalne `PublicWarehouseId`, ukryte `TotalValue`, publiczne widełki, `EntryFee`, `CurrentPrice`, timery, `Version` |
| `WarehousesParticipants` | Warehouses | skład lobby posiadany przez agregat `WarehouseWar`; unikalne (`WarehouseWarId`, `UserId`), `State` (`PendingLock`/`Active`) |
| `WarehousesStockItems` | Warehouses | ukryty manifest, jeden wiersz na przedmiot wyceniony przez Inventory, odsłaniany dopiero po rozliczeniu |
| `WarehousesOutboxMessages`, `WarehousesProcessedMessages` | Warehouses | outbox, inbox |
| `BankingLoans` | Banking | pożyczki ze snapshotem oferty i zamrożonym `TotalDue`; unikalny `PublicLoanId`, unikalny `UserId` dopóki `Status IN (0, 1, 2, 3)`, `Version` |
| `BankingOutboxMessages`, `BankingProcessedMessages` | Banking | outbox, inbox |
| `PawnshopShops` | Pawnshop | lombardy ze snapshotami zainstalowanego i oczekującego bota oraz harmonogramem spawnów, z unikalnym `PublicPawnshopId`, unikalnym `UserId` dopóki `Status IN (0, 1)` i tokenem `Version` |
| `PawnshopStockItems` | Pawnshop | towar tworzony przez boty z zamrożoną ceną i stawką wypłaty, z unikalnym `PublicStockItemId`, `Status` (`InStock`/`Withdrawn`/`Sold`), `SellAfter` i tokenem `Version` |
| `PawnshopOutboxMessages`, `PawnshopProcessedMessages` | Pawnshop | outbox, inbox |
| `CasinoAccounts` | Casino | jedno konto żetonów na gracza z `Balance`, oboma licznikami lifetime i tokenem `Version`; powstaje przy pierwszym zakupie |
| `CasinoChipPurchases` | Casino | zakupy żetonów z unikalnym `PublicPurchaseId`, unikalnym `UserId` dopóki `Status = 0` i tokenem `Version` |
| `CasinoRouletteSpins`, `CasinoRouletteBets` | Casino | niezmienna historia spinów z posiadaną kolekcją zakładów, indeksowana (`UserId`, `PlacedOn`) |
| `CasinoBlackjackHands` | Casino | rozdania blackjacka z kartami jako `integer[]`, unikalnym `UserId` dopóki `Status = 0` i tokenem `Version` |
| `CasinoOutboxMessages`, `CasinoProcessedMessages` | Casino | outbox, inbox |
| `ProfilesUserProfiles` | Profiles | jeden profil na gracza z kluczem `PublicUserId`: snapshot nazwy, lustrzany poziom, flaga `IsPrivate`, typ, hash i data awatara, token `Version` |
| `ProfilesSocialLinks` | Profiles | owned konta społecznościowe, klucz złożony (`ProfileUserId`, `Platform`), najwyżej sześć na profil |
| `ProfilesFriendships` | Profiles | jeden wiersz na parę z kanonicznym unikalnym indeksem (`UserLowId`, `UserHighId`), `Status` `Pending`/`Accepted` |
| `ProfilesWarehouseInvites` | Profiles | wskaźnikowe zaproszenia do wojen magazynowych, unikalna trójka (`InviterId`, `InviteeId`, `PublicWarehouseId`), wygasanie odczytowe |
| `ProfilesProcessedMessages` | Profiles | inbox; moduł nie ma outboxa |
| `DeliveryMessages` | Delivery, w `Shared.Infrastructure` | kolejka doręczeń per adresat; jeden wiersz na zdarzenie i adresata z kluczem złożonym (`MessageId`, `Recipient`), `Position` porządkuje adresatów jednego zdarzenia, a kolejność pobierania to (`CreatedOn`, `Position`) |

Każda tabela outboxa ma te same dziesięć kolumn (`Id`, `Type`, `Content`, `CreatedOn`, `ProcessedOn`, `AttemptCount`, `Errors`, `IsDead`, `NextAttemptOn`, `LeasedUntil`) plus częściowy indeks `IX_{table}_Pending`, a każda tabela inboxa ma `EventId` i `ProcessedOn`, zobacz [backend/messaging.md](backend/messaging.md). `DeliveryMessages` ma te same kolumny ponowień co wiersz outboxa i częściowy indeks `IX_DeliveryMessages_Pending`.

## Build i CI

Diagram pokazuje dziesięć jobów workflow GitHub Actions zdefiniowanego w [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/architecture-07-ci-pipeline.dark.svg">
  <img alt="Diagram: build i CI" src="../diagrams/architecture-07-ci-pipeline.svg">
</picture>

- Każdy job działa na `ubuntu-latest`, który ma preinstalowanego Dockera, więc Testcontainers uruchamia PostgreSQL bezpośrednio na runnerze. Joby .NET instalują SDK przez `actions/setup-dotnet` i odtwarzają paczki NuGet z cache kluczowanego hashami csproj.
- `build` uruchamia `dotnet build Backend/AuctionServer.slnx`; `unit-tests`, `integration-tests`, `smoke-tests` i `image` zależą od niego przez `needs`.
- `unit-tests` uruchamia `AuctionServer.Modules.Auctions.Tests` z `--filter "FullyQualifiedName!~IntegrationTests"`, a `integration-tests` uruchamia testy integracyjne Auctions, a potem całe projekty testowe Wallets, Identity, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles i Shared.Infrastructure oraz projekt testowy Api z `--filter "FullyQualifiedName!~AuctionServer.Api.Tests.IntegrationTests.Smoke"`. `smoke-tests` uruchamia drugą połowę projektu Api z `--filter "FullyQualifiedName~AuctionServer.Api.Tests.IntegrationTests.Smoke"`, więc suita smoke widnieje jako osobny check. Filtr podaje namespace, bo `ObservabilityHostSmokeTests` też ma `Smoke` w nazwie i należy do ogólnego przebiegu.
- `gateway-config` uruchamia `nginx -t` na obu wariantach gatewaya z `Infrastructure/gateway/`, nakładce dev i edge, w obrazie nginx odczytanym z `Frontend/Dockerfile`, tym samym, który działa w wydawanym gatewayu, a `compose-config` generuje pliki sekretów i waliduje `compose.yaml` z korzenia, samego, razem z `compose.production.yaml` i razem z `compose.perf.yaml`, przez `docker compose config -q`; oba działają niezależnie od `build`. Drugi workflow, [`.github/workflows/perf.yml`](../../.github/workflows/perf.yml), mierzy na żądanie dwa obrazy api w k6 i jest opisany w [performance.md](performance.md#metoda).
- `compose-keycloak` generuje pliki sekretów, stawia Keycloaka z `compose.yaml`, odtwarza go, żeby dowieść drugiego startu na istniejącej bazie, i czyta realm przez `kcadm.sh`. Potem stawia gateway z api, tworzy użytkownika, pobiera token przez gateway i oczekuje, że `/api/push` odpowie 401 bez tokenu i 200 z tokenem. Działa niezależnie od `build`.
- `frontend` uruchamia `npm ci`, `npx ng build` i `npx ng test --watch=false` w `Frontend/` na Node 26, a `bots` uruchamia `pip install -e ".[dev]"`, `ruff check`, `ruff format --check` i `pytest -q` w `Bots/` na Pythonie 3.14; żaden nie potrzebuje `build`.
- `image` to trzynożny matrix budujący [`Backend/Dockerfile`](../../Backend/Dockerfile), [`Frontend/Dockerfile`](../../Frontend/Dockerfile) i [`Bots/Dockerfile`](../../Bots/Dockerfile) przez buildx na cache warstw `gha` (osobny scope na obraz) i tylko przy pushu do `main` publikuje `ghcr.io/zambrzyckii/auction`, `ghcr.io/zambrzyckii/auction-gateway` i `ghcr.io/zambrzyckii/auction-bots`, każdy z tagami `latest`, sha commita i `tree-<hash>`, czyli identyfikatorem kontekstu builda w gicie. Noga, która znajdzie opublikowany obraz `tree-<hash>`, taguje go nowym sha zamiast budować. Boty działają na produkcji z tego tagu zawartości, więc wdrożenie bez zmian w botach zostawia ich kontener. Pull request buduje obrazy bez publikacji.
- `deploy` działa tylko przy pushu, w środowisku `production`, jedno wdrożenie naraz z limitem 15 minut. Wymaga `unit-tests`, `integration-tests`, `smoke-tests`, `gateway-config`, `compose-config`, `compose-keycloak`, `frontend`, `bots` i `image` i wysyła `auctions <sha commita>` przez SSH do wymuszonej komendy hosta produkcyjnego, opis w [deployment.md](deployment.md). Po wdrożeniu wywołuje `https://auction-game.com/health/ready` przez `curl --fail` z maksymalnie 10 ponowieniami, a błąd oznacza run na czerwono bez żadnego rollbacku.

## Stosowane wzorce projektowe

- **Modular monolith.** Jeden deployowalny artefakt, dziewięć modułów z prywatnymi tabelami i prywatnymi `DbContext`ami, współdzielony projekt kontraktów i współdzielony projekt infrastruktury.
- **CQRS w Auctions, CQS w pozostałych.** Auctions zapisuje przez EF Core i czyta Dapperem przez `ISqlConnectionFactory` ([`GetActiveAuctionsQueryHandler`](../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetActiveAuctions/GetActiveAuctionsQueryHandler.cs)); Wallets, Inventory, Warehouses, Banking, Pawnshop i Casino czytają przez EF Core z `AsNoTracking`.
- **Transakcyjny outbox.** Jedna encja `OutboxMessage` i jeden generyczny `OutboxProcessor<TContext>` w `Shared.Infrastructure`, mapowane na tabelę i uruchamiane jako instancja per moduł publikujący; wiersz zdarzenia commituje się razem ze zmianą stanu.
- **Inbox (idempotentny konsument).** Tabele `ProcessedMessages` w Wallets, Auctions, Inventory, Warehouses, Banking, Pawnshop, Casino i Profiles, sprawdzane przed zmianą i wstawiane razem z nią.
- **Saga przez choreografię.** Tworzenie aukcji, rozliczenie aukcji, wycena magazynu, blokada wpisowego, rozliczenie magazynu, udzielenie pożyczki, pobranie pożyczki, płatność lombardu, wycena spawnu lombardu i zakup żetonów kasyna to łańcuchy zdarzeń między modułami bez orkiestratora; każdy skok to lokalna transakcja.
- **Optymistyczna współbieżność.** `Version` to Guidowy token współbieżności na `Auction`, `Wallet`, `Item`, `WarehouseWar`, `Loan`, `Shop`, `StockItem`, `ChipAccount`, `ChipPurchase` i `BlackjackHand`, generowany na nowo w każdej metodzie mutującej; konflikty ujawniają się jako 409 albo jako ponowiony cykl w tle.
- **Globalny kontrakt błędów.** Wyjątki domenowe dziedziczą po `AppException(message, statusCode)` i są mapowane przez jeden `IExceptionHandler`.
- **Pipeline walidacji.** Walidatory FluentValidation obok swoich komend, wykonywane przez behavior MediatR.
- **Filtrowane indeksy unikalne.** Jedna otwarta aukcja na przedmiot (`"Status" IN (0, 1)`), jeden przedmiot na blokadę aukcji (`LockedForAuctionId`, nulle rozróżnialne), jedna otwarta pożyczka na gracza (`UserId` filtrowany po `"Status" IN (0, 1, 2, 3)`), jeden żywy lombard na gracza (`UserId` filtrowany po `"Status" IN (0, 1)`), jeden zakup żetonów w locie i jedno aktywne rozdanie blackjacka na gracza (oba `UserId` filtrowane po `"Status" = 0`); Wallets deklaruje też indeks unikalny na `UserId` filtrowany po `"IsSuspendedWallet" = false`, który nie dodaje żadnego ograniczenia, bo `UserId` jest już kluczem głównym.
- **Klucz zastępczy plus publiczny id.** `AuctionId`/`PublicAuctionId`, `Id`/`PublicUserId`, `Id`/`PublicItemId`; tylko Guidy opuszczają moduł.
- **Kompozycja przez metody rozszerzające.** `Add<Module>Module` i `Map<Module>Endpoints` to jedyne punkty wejścia, które zna host.
- **Odpytujące serwisy tła.** Host zawsze uruchamia czternaście pollerów. `OutboxProcessor<TContext>` (osiem instancji) i pojedynczy `DeliveryProcessor` czekają na sygnał wybudzenia z zapasowym odpytaniem co 3 s, `AuctionCloser` to `BackgroundService` ze stałym opóźnieniem 3 s między cyklami, `WarehouseKeeper` działa z opóźnieniem 1 s, bo okna podbić są liczone w sekundach, a `BankKeeper`, `PawnshopKeeper` i `CasinoKeeper` z opóźnieniem 5 s przy minutowych terminach pożyczek, interwałach spawnów i timeoutach. Dwa kolejne serwisy nie są pollerami. `RabbitDeliveryConsumer` istnieje tylko przy transporcie Rabbit i czyta kolejkę doręczeń w miarę nadchodzenia wiadomości, a `TestAccountSeeder` istnieje tylko przy włączonej sekcji `TestAccount` i zakłada konto raz na start.

## Znane ograniczenia

1. Tabela outboxa Auctions nazywa się `OutboxMessages` bez prefiksu modułu; pozostałe siedem tabel outboxa ma prefiks. Nazwa jest jawna, bo [`OutboxMessageConfiguration`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Configurations/OutboxMessageConfiguration.cs) przekazuje `"OutboxMessages"` do `OutboxMessageModel.Configure`, który woła `ToTable`.
2. Handlery zdarzeń są testowane przez bezpośrednie wywołanie; jedyne zautomatyzowane testy przekraczające granicę modułu to dwa testy sag na `SagaStage` z `AuctionServer.TestSupport` (`AuctionServer.Api.Tests`, `IntegrationTests/Sagas/`), dodane 2026-11-01. Trzy fixtury `WebApplicationFactory` ([`CustomAPI`](../../Backend/tests/AuctionServer.Modules.Wallets.Tests/IntegrationTests/CustomAPI.cs) w Wallets, `CustomApi` w Identity, `ProfilesCustomApi` w Profiles) migrują tylko kontekst własnego modułu, więc pozostałe `OutboxProcessor`y, `AuctionCloser` i cztery keepery logują błąd podczas tych testów.
3. `Role.Admin` jest zdefiniowane w [`Role.cs`](../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/Role.cs), ale nigdy nie jest przypisywane ani sprawdzane.
4. Konfiguracja pochodzi z user secrets, zmiennych środowiskowych z `__` albo, w stacku Compose, z OpenBao dodanego jako ostatnie źródło konfiguracji (martwa para `Backend/.env` została skasowana w fazie szóstej, zobacz [ADR-014](adr/014-openbao-secrets.md)).
5. Migracje Auctions leżą w dwóch folderach ([`Migrations/`](../../Backend/src/AuctionServer.Modules.Auctions/Migrations) z migracją początkową i snapshotem, [`Infrastructure/Migrations/`](../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Migrations) z późniejszymi), więc `dotnet ef migrations add` musi dostać `--output-dir Infrastructure/Migrations`.
6. `AuctionActivatedEvent` jest produkowane i zarejestrowane, ale nie ma handlera. Exchange rynkowy i kanał push (ADR-016) przekazują je dalej, co nie jest doręczeniem, więc dla potoku doręczania to pozostaje prawdą.
7. `Jwt:Key` i `Bots:ApiKey` nie są walidowane na starcie. Bez `Jwt:Key` nie da się zbudować opcji bearera ([`AuthenticationExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs)), więc każde żądanie, także anonimowe, dostaje 500 `Unhandled error occurred`; klucz krótszy niż 32 znaki psuje tylko logowanie, które przy poprawnych danych dostaje 500 `Server configuration error`; brakujący klucz API sprawia, że `POST /api/users/bots` odpowiada 401.
8. Job CI `unit-tests` obejmuje tylko testy offline `Auctions.Tests`; testy offline pozostałych dziesięciu projektów działają wyłącznie w `integration-tests`, który potrzebuje Dockera.
9. Ekonomia wojen magazynowych ma kran obok zlewu: cena końcowa zwycięzcy znika, ale zmintowane przedmioty można sprzedać do sklepu za `OfficialPrice`, więc gdy typowe ceny końcowe są niżej typowych wartości manifestów, wojny tworzą pieniądze. Zwodnicze widełki i konfiguracja tierów to dźwignie strojenia; obserwować teraz, gdy boty rynkowe biorą udział w wojnach.
10. Lombard to kran, który crafting wzmacnia. Przedmiot wycofany w oknie zachowuje pełną cenę, a `Item.Craft` zamienia trzy przedmioty jednej rzadkości w jeden przedmiot następnej rzadkości z nowym losowaniem ceny, więc każdy stopień mnoży wartość około 3.3 raza. Właściciel zaakceptował to 2026-10-15, a ten sam kran już istnieje dla przedmiotów wygranych w wojnach magazynowych. Liczby są w [backend/pawnshop.md](backend/pawnshop.md#decyzje).
11. Rozliczony towar lombardu nigdy nie jest usuwany. Bot `Pawn Clerk` dodaje około 2 880 wierszy na dobę do `PawnshopStockItems`, `GET /api/pawnshop` ogranicza rozliczoną historię do 20, a zamiatania retencji nie ma.
12. Przepustowość outboxa ogranicza liczbę botów lombardu, czyli zakupów w grze, a nie flotę botów rynkowych. Każdy `OutboxProcessor` bierze najwyżej 20 wierszy na przebieg, ale po pełnej partii od razu zaczyna następny, więc sufitem jest szybkość publikacji jednego sekwencyjnego procesora, jeszcze niezmierzona. Przy dawnym stałym odpytaniu co 3 s było to 20 wierszy na odpytanie, które nasycało około 100 botów `Pawn Clerk` po około 240 wierszy outboxa Pawnshop na godzinę każdy.
13. Wariancja kasyna tworzy pieniądze bez limitu. Średnio obie gry są zlewami (ruletka zwraca dokładnie 36/37, zmierzona przewaga blackjacka to około 1.1 % stawki), ale zakład prosty zwraca 36 razy stawkę, salda żetonów nic nie ogranicza, a jedynym hamulcem na endpointach gier jest bucket `hot-writes` per użytkownik. Właściciel zaakceptował to 2026-10-17; liczby są w [backend/casino.md](backend/casino.md#gry-i-przewaga-kasyna).
14. Skrypt kręcący ruletką bez przerwy (boty rynkowe nie grają w kasyno) może wygrać wyścig o `Version` z handlerem zakończenia zakupu przy wszystkich pięciu próbach dostarczenia, posyłając zakup do martwych z obciążonym portfelem i bez żetonów; naprawą jest wskrzeszenie martwego wiersza, bo spóźnione zakończenie jest tolerowane. Historia gier kasyna (spiny, zakłady, rozdania) też zostaje na zawsze, jak magazyn lombardu.
15. Wiersze refresh tokenów są czyszczone dopiero przy następnej rotacji ich właściciela ([ADR-017](adr/017-refresh-token-rotation.md)). Gracz online przez cały dzień dodaje około 100 wierszy dziennie do `IdentityRefreshTokens` i trzyma je do siedmiu dni, a konto, które loguje się bez odświeżania, jak gracze z seedów k6, trzyma jeden wiersz na logowanie, bo nie istnieje żadne sprzątanie retencyjne.
16. Jeden sekwencyjny `DeliveryProcessor` (20 wierszy na przebieg, następny od razu po pełnej partii) niesie każdy przeskok sag, więc jest sufitem floty botów rynkowych tak samo jak każdego wzrostu ruchu: flota ogranicza swoje oferty, wystawienia i sprzedaże do sklepu do 0,5 na sekundę przez kubełek sag i zmniejsza to tempo o połowę, gdy mediana opóźnienia sagi oferty przekroczy 12 s, żeby sagi graczy zachowały miejsce w tej samej kolejce ([bots/director.md](bots/director.md#trzy-prawa-sterowania)).
17. Api nie czeka na Keycloaka. Dopóki nie może pobrać kluczy realmu, token Keycloaka dostaje 401 tak jak nieprawidłowy ([`AuthenticationExtensions`](../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/AuthenticationExtensions.cs)). Żaden klient nie używa jeszcze tokenów Keycloaka, więc dziś nic od tego nie zależy.

## Powiązane dokumenty

- [README.md](README.md) - indeks dokumentacji i kolejność czytania.
- [backend/README.md](backend/README.md) - projekty, uruchomienie, konfiguracja, pipeline żądania, kontrakt błędów, testy.
- [backend/messaging.md](backend/messaging.md) - outbox, inbox, doręczanie, polityka ponowień, katalog zdarzeń.
- [backend/auctions.md](backend/auctions.md), [backend/wallets.md](backend/wallets.md), [backend/inventory.md](backend/inventory.md), [backend/identity.md](backend/identity.md), [backend/warehouses.md](backend/warehouses.md), [backend/banking.md](backend/banking.md), [backend/pawnshop.md](backend/pawnshop.md), [backend/casino.md](backend/casino.md), [backend/profiles.md](backend/profiles.md) - rozdziały modułów.
- [frontend/README.md](frontend/README.md) - klient Angular, jego widoki, sesja i klient push.
- [bots/README.md](bots/README.md) - flota botów rynkowych.
- [infrastructure.md](infrastructure.md) - usługi Compose, gateway, pooling połączeń, broker, sekrety i backupy.
- [deployment.md](deployment.md) - pipeline CD i nakładka produkcyjna.
- [operations.md](operations.md) - backupy, odtwarzanie i ożywianie martwych wierszy outboxa.
- [performance.md](performance.md) - scenariusze k6 i zmierzona linia bazowa.
- [VISION.md](VISION.md) - docelowy system i planowane prace.
- [adr/](adr) - rejestr decyzji architektonicznych.
