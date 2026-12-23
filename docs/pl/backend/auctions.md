# Moduł Auctions

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/auctions.md](../../en/backend/auctions.md)

`AuctionServer.Modules.Auctions` odpowiada za aukcje i oferty. Tworzy aukcję jako `Pending`, prosi Inventory o blokadę przedmiotu, trzyma każdą ofertę jako oczekującą, dopóki Wallets nie potwierdzi środków, wydłuża czas końca oknem anty-snajperskim, zamyka wygasłe aukcje z serwisu tła i ogłasza wynik do Wallets i Inventory. Zapisy idą przez EF Core, odczyty przez Dapper, a moduł wystawia sześć endpointów pod `/api/auctions`.

## Przegląd

| Obszar | Pliki |
|---|---|
| Endpointy | [`Presentation/AuctionEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Presentation/AuctionEndpoints.cs), rekordy żądań `CreateAuctionRequest`, `PlaceBidRequest` |
| Komendy | `Application/Commands/CreateAuction/` i `Application/Commands/PlaceBid/` (komenda, handler, walidator w każdym) |
| Zapytania | `Application/Queries/GetActiveAuctions/`, `GetAuctionById/`, `GetAuctionBids/` i `GetMyAuctions/` (zapytanie, handler Dappera, DTO w każdym); trzy anonimowe zapytania implementują `ICachedQuery`, lista własna nie |
| Cache odczytów | `Application/Caching/` (`IAuctionReadCache`, `ICachedQuery`, `CachingBehavior`), `Infrastructure/Caching/` (`HybridAuctionReadCache`, `PassThroughAuctionReadCache`, `AuctionCacheMetrics`) |
| Handlery zdarzeń | `Application/Handlers/ItemLockedEventHandler.cs`, `ItemLockRejectedEventHandler.cs`, `FundsLockedEventHandler.cs` i `FundsLockRejectedEventHandler.cs` |
| Domena | [`Domain/Entities/Auction.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Domain/Entities/Auction.cs), `Domain/Enums/AuctionStatus.cs`, [`Domain/Exceptions/AuctionExceptions.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Domain/Exceptions/AuctionExceptions.cs) |
| Infrastruktura | `Persistence/` (`AuctionDbContext`, `AuctionRepository`, `SqlConnectionFactory`), `Configurations/` (mapowania encji, ofert, outboxa i inboxa, to ostatnie w `ProcessedMessageConfiguration`), `Background/` (`AuctionCloser`), `Infrastructure/Migrations/` plus `Migrations/` na górze modułu |

[`AuctionModuleExtensions.AddAuctionModule`](../../../Backend/src/AuctionServer.Modules.Auctions/AuctionModuleExtensions.cs) rejestruje `AuctionDbContext` z Npgsql, `ISqlConnectionFactory` jako singleton, `IAuctionRepository` jako scoped, dwa hosted services `OutboxProcessor<AuctionDbContext>` (przez `AddOutboxProcessor`) i `AuctionCloser`, otwarty generyk `CachingBehavior` oraz szew cache odczytów: `HybridAuctionReadCache` z jego metrykami, gdy host włącza cache, w przeciwnym razie `PassThroughAuctionReadCache`; `MapAuctionEndpoints` mapuje grupę tras.

## Uruchomienie

```bash
# z Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Auctions --startup-project src/AuctionServer.Api --context AuctionDbContext --output-dir Infrastructure/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Auctions --startup-project src/AuctionServer.Api --context AuctionDbContext
dotnet test tests/AuctionServer.Modules.Auctions.Tests                                                    # offline + integracyjne (Docker)
dotnet test tests/AuctionServer.Modules.Auctions.Tests --filter "FullyQualifiedName!~IntegrationTests"   # tylko offline, jak w jobie CI unit-tests
```

Migracje są rozdzielone między dwa foldery. [`Migrations/`](../../../Backend/src/AuctionServer.Modules.Auctions/Migrations) zawiera `20260707073128_InitialAuctions` i snapshot modelu `AppDbContextModelSnapshot.cs`, a [`Infrastructure/Migrations/`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Migrations) czternaście późniejszych, `Sync_Auctions_Fix`, `Align_Auctions_With_Configuration`, `Add_EndsOn_And_ItemId_Index`, `Add_Auction_Version`, `Add_Outbox_DeadLetter_And_Backoff`, `Add_Auction_Status_And_Item_Snapshot`, `Add_Auctions_Inbox`, `Add_Auction_CreatedOn`, `Add_Auction_Pending_Bid`, `Add_Auctions_Bids`, `Add_Auction_Pending_Bid_Request`, `Add_Outbox_Lease`, `Add_Auction_Seller_Index` i `Tune_Outbox_Autovacuum`. Dwie z nich zawierają surowy SQL. `Add_Auction_Status_And_Item_Snapshot` jest edytowana ręcznie, żeby uzupełnić `Status` ze starej flagi `IsClosed`, a `Tune_Outbox_Autovacuum` ustawia parametry autovacuum tabeli `OutboxMessages` (zob. [messaging.md](messaging.md)). Nowe migracje trzeba tworzyć z `--output-dir Infrastructure/Migrations`, żeby trafiły obok pozostałych.

## Konfiguracja

Moduł dostaje z `AddAuctionModule` connection string, TTL cache odczytów i przełącznik cache; wszystko inne, co kształtuje jego zachowanie, to stałe w kodzie:

| Reguła | Wartość | Gdzie |
|---|---|---|
| okno anty-snajperskie | 30 s (`AntiSnipingWindow`) | `Auction.RequestBid` |
| interwał i partia closera | co 3 s, do 20 aukcji | `AuctionCloser` |
| timeout oferty oczekującej | 1 min (`PendingBidTimeout`) | `AuctionCloser` |
| timeout aktywacji aukcji | 10 min (`PendingActivationTimeout`) | `AuctionCloser` |
| wybudzenie, zapasowe odpytanie i partia outboxa | po commicie, inaczej co 3 s, do 20 wierszy | `OutboxProcessor` |
| `EndsOn` akceptowane przez walidator | co najmniej teraz + 1 minuta (`Auction.MinimumDuration`) i wcześniej niż teraz + 30 dni | `CreateAuctionCommandValidator` |
| `EndsOn` akceptowane przez encję | co najmniej teraz + 1 minuta (`Auction.MinimumDuration`) | `Auction.Create` |
| `StartingPrice` i `Amount` oferty | większe od zera | walidatory i `Auction` |
| `limit` w `GET /api/auctions` | od 1 do 100 | `AuctionEndpoints` |
| wiersze `GET /api/auctions/mine` | najwyżej 50 (`MaxRows`) | `GetMyAuctionsQueryHandler` |
| TTL cache odczytów (`ListTtl`, `DetailTtl`, `BidsTtl`) | domyślnie po 2 s, walidowane 1 do 60 s przy starcie | `Auctions:ReadCache` bindowane w hoście, `ValidateReadCacheOptions` |
| cache wyłączony, samo L1 albo L1 plus Redis L2 | domyślnie wyłączony. Compose ustawia tylko `Cache__Enabled`, a connection string Redisa (host, port i hasło) pochodzi z seeda OpenBao `Infrastructure/vault/vault-init.sh` | sekcja `Cache` hosta (`CacheOptions.Load`), przekazywana do `AddAuctionModule` |

## Model danych

Diagram pokazuje cztery statusy aukcji i metody, które między nimi przechodzą.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-auctions-01-auction-status-lifecycle.dark.svg">
  <img alt="Diagram: cykl życia statusu aukcji" src="../../diagrams/backend-auctions-01-auction-status-lifecycle.svg">
</picture>

`Activate`, `Cancel` i `CloseAuction` najpierw wołają `EnsureStatus`, tak samo `ConfirmPendingBid`, więc nieoczekiwany status rzuca `InvalidAuctionStateTransitionException` (409), zamiast po cichu nadpisać dane. Ścieżka oferty nigdy nie zmienia statusu i ma trzy kroki. `RequestBid` działa na `POST /bid`, zapisuje oczekującego licytującego, kwotę i id prośby oraz wydłuża `EndsOn` o 30 s, gdy wypada w oknie anty-snajperskim. `ConfirmPendingBid` działa na `FundsLockedEvent`, przenosi ofertę oczekującą do `CurrentWinningUserId` i `CurrentPrice` i rzuca `NoPendingBidException` (409), gdy nic nie czeka. `RejectPendingBid` działa na `FundsLockRejectedEvent` albo w closerze po minucie i nie sprawdza statusu, tylko to, czy oferta czeka. `RequestBid` ma własne strażniki. Aukcja `Pending` rzuca `AuctionNotActiveException`, każdy inny status niż `Active` albo `EndsOn` w przeszłości rzuca `AuctionClosedException`, a potem idą sprawdzenia ceny, sprzedawcy, lidera i oferty oczekującej. Closer anuluje też aukcję, która zostaje `Pending` przez 10 minut. Wartości enuma są przechowywane jako liczby całkowite i są częścią filtrowanego indeksu unikalnego `"Status" IN (0, 1)` (`Pending` i `Active`), więc przenumerowanie `AuctionStatus` zmieniłoby, które aukcje liczą się jako otwarte.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `AuctionId` | `integer` | klucz główny, kolumna identity, nigdy nie opuszcza modułu |
| `PublicAuctionId` | `uuid` | unikalny; generowany przez `Guid.NewGuid()` w encji; id używane w trasach i zdarzeniach |
| `SellerUserId` | `uuid` | `PublicUserId` z Identity wzięty z tokenu, indeksowany (`IX_Auctions_SellerUserId`) pod listę własną |
| `ItemId` | `uuid` | `PublicItemId` z Inventory; unikalny dopóki `Status IN (0, 1)` |
| `CurrentWinningUserId` | `uuid`, nullowalna | null do pierwszej oferty |
| `CurrentPrice` | `numeric(18,2)` | zaczyna jako `StartingPrice`, potem najwyższa oferta |
| `Status` | `integer` | `Pending = 0`, `Active = 1`, `Closed = 2`, `Cancelled = 3` |
| `ItemName`, `ItemRarity`, `ItemOfficialPrice` | `text`, `text`, `numeric(18,2)`, wszystkie nullowalne | snapshot przedmiotu kopiowany przez `Activate` z `ItemLockedEvent` |
| `CancellationReason` | `text`, nullowalna | `Reason` z `ItemLockRejectedEvent` albo `Activation timed out`, gdy aukcję anuluje closer |
| `EndsOn` | `timestamptz` | wydłużane o 30 s przez późne oferty |
| `CreatedOn` | `timestamptz` | ustawiane przy utworzeniu, a `AuctionCloser` anuluje aukcje, które zostają `Pending` dłużej niż 10 minut |
| `PendingBidderId`, `PendingBidAmount`, `PendingBidRequestId`, `PendingBidRequestedOn` | `uuid`, `numeric`, `uuid`, `timestamptz`, wszystkie nullable | oferta w locie sagi rezerwacji środków z id prośby (`EventId` zdarzenia `FundsLockRequestedEvent`) i znacznikiem czasu, czyszczona przy potwierdzeniu, odrzuceniu lub timeoutcie closera. `PendingBidAmount` nie ma precyzji, w przeciwieństwie do `CurrentPrice` |
| `Version` | `uuid` | token współbieżności, generowany na nowo przez każdą metodę mutującą |

Moduł posiada też `AuctionsBids` — append-only historię ofert (`Id`, `PublicAuctionId` z indeksem, `BidderUserId`, `Amount`, `PlacedOn`); wiersz dopisuje `FundsLockedEventHandler` w tej samej `SaveChangesAsync` co `ConfirmPendingBid`, więc zapisywane są tylko potwierdzone oferty — oraz `OutboxMessages` (jego outbox, jedyna tabela bez prefiksu modułu) i `AuctionsProcessedMessages` (jego inbox); dwie ostatnie są opisane w [messaging.md](messaging.md).

## API

| Metoda i trasa | Auth | Żądanie | Odpowiedź | Handler |
|---|---|---|---|---|
| `GET /api/auctions?limit=N` | anonimowy | parametr zapytania `limit`, wymagany, od 1 do 100 | 200 z listą `ActiveAuctionQueryDto`, tylko aukcje `Active`, uporządkowane po `EndsOn` | `GetActiveAuctionsQueryHandler` |
| `GET /api/auctions/mine` | JWT | — | 200 z listą `MyAuctionQueryDto`, aukcje wołającego w każdym statusie, najnowsze po `CreatedOn` najpierw, najwyżej 50 wierszy | `GetMyAuctionsQueryHandler` |
| `GET /api/auctions/{id}` | anonimowy | — | 200 z `AuctionByIdQueryDto` dla dowolnego statusu, 404 gdy nieznana | `GetAuctionByIdQueryHandler` |
| `GET /api/auctions/{id}/bids` | anonimowy | — | 200 z listą `AuctionBidQueryDto` (`bidderUserId`, `amount`, `placedOn`), tylko potwierdzone oferty, najnowsze najpierw; 404 gdy aukcja nieznana | `GetAuctionBidsQueryHandler` |
| `POST /api/auctions` | JWT | `{ itemId, startingPrice, endsOn }` (`EndsOn` to `DateTimeOffset`) | 201 `{ publicAuctionId }` z `Location: /api/auctions/{id}` | `CreateAuctionCommandHandler` |
| `POST /api/auctions/{id}/bid` | JWT | `{ amount }` | 200 z pustym ciałem | `PlaceBidCommandHandler` |

Oba anonimowe DTO niosą te same dziesięć pól, `PublicAuctionId`, `SellerUserId`, `CurrentWinningUserId`, `Status`, `CurrentPrice`, `EndsOn`, `ItemName`, `ItemRarity`, `ItemOfficialPrice` i `CancellationReason`, jako dwa osobne rekordy, a `MyAuctionQueryDto` dodaje `CreatedOn` jako jedenaste pole; `Status` jest zwracany po nazwie, bo enumy są serializowane jako stringi, a każda nazwa pola jest w JSON-ie w camelCase (`publicAuctionId`, `currentPrice`). Sprzedawca i licytujący nigdy nie są brani z ciała, tylko z claimu `NameIdentifier`.

| Wyjątek | Status | Komunikat |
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
| `AuctionAlreadyExistException` | 409 | `Auction already exist` (naruszenie unikalności przy wstawianiu, w praktyce indeks jednej otwartej aukcji na przedmiot) |
| `InvalidAuctionStateTransitionException` | 409 | `Cannot {action} an auction in status {status}` |

## Ścieżka odczytu

Odczyty omijają EF Core. [`SqlConnectionFactory`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Persistence/SqlConnectionFactory.cs) tworzy `NpgsqlConnection` z connection stringa modułu, a handlery zapytań wykonują surowy SQL Dapperem: [`GetActiveAuctionsQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetActiveAuctions/GetActiveAuctionsQueryHandler.cs) wybiera dziesięć kolumn DTO `FROM "Auctions" WHERE "Status" = @Active ORDER BY "EndsOn" LIMIT @Limit`, [`GetAuctionByIdQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetAuctionById/GetAuctionByIdQueryHandler.cs) wybiera te same kolumny `WHERE "PublicAuctionId" = @PublicAuctionId` przez `QuerySingleOrDefaultAsync`, rzucając `AuctionNotFoundException` przy null, a [`GetMyAuctionsQueryHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Queries/GetMyAuctions/GetMyAuctionsQueryHandler.cs) wybiera dziesięć kolumn plus `"CreatedOn"` `WHERE "SellerUserId" = @SellerUserId ORDER BY "CreatedOn" DESC LIMIT @MaxRows` ze stałą 50. Identyfikatory są w cudzysłowach, bo EF Core utworzył je w PascalCase; Dapper wiąże kolumny z konstruktorem DTO pozycja po pozycji, sprawdzając, czy nazwa i-tej kolumny zgadza się z i-tym parametrem, więc lista SELECT musi trzymać kolejność parametrów rekordu, a całkowitoliczbowy `Status` staje się enumem `AuctionStatus`.

Od fazy czwartej trzy zapytania przechodzą przez cache z TTL, zanim ruszy Dapper. Każdy rekord zapytania implementuje [`ICachedQuery`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Caching/ICachedQuery.cs) ze swoim kluczem (`auctions:list:v1:{limit}`, `auctions:detail:v1:{id}`, `auctions:bids:v1:{id}`; `v1` podbijamy, gdy DTO zmienia kształt) i wyborem TTL, otwarty generyk [`CachingBehavior`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Caching/CachingBehavior.cs) przechwytuje je w pipeline MediatR za walidacją, a [`HybridAuctionReadCache`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Caching/HybridAuctionReadCache.cs) owija `HybridCache` (procesowe L1, Redis L2 gdy host je skonfiguruje, `Expiration == LocalCacheExpiration`, wbudowana ochrona przed stampede). Wrapper jest fail-open: awaria cache jest logowana, liczona na meterze `AuctionServer.Auctions.Cache` (`auctions.cache.hits`, `.misses`, `.errors`) i obsługiwana z bazy; wyjątek z factory propaguje bez cache'owania, więc 404 nigdy nie jest zapisywane; anulowane żądanie rzuca dalej bez dotykania bazy. Przy `Cache:Enabled=false` (domyślne poza Compose) szew rozwiązuje się do `PassThroughAuctionReadCache` i każdy odczyt idzie prosto do Dappera. Lista własna celowo zostaje poza cache, bo jej klucz musiałby nieść id wołającego, a lista per użytkownik pollowana co 10 s nic nie zyskuje na TTL 2 s, więc `GetMyAuctionsQuery` nie implementuje `ICachedQuery`, co przypina `CachedQueryTests`.

Obietnica spójności, którą to kupuje: trzy anonimowe odczyty mogą być do jednego TTL (2 s) za bazą, ponad dwa przeskoki outboxa i dwa przeskoki doręczania, które i tak opóźniają widoczność oferty (budzą je commity, w najgorszym razie cztery zapasowe odpytania co 3 s); zapisy nigdy nie czytają cache, odpowiedź `POST /bid` pozostaje autorytatywna, a padnięty Redis degraduje opóźnienie odczytów, nigdy poprawność. Żaden inny odczyt w systemie nie jest cache'owany (saldo i blokady Wallets, stan Casino, przedmioty Inventory, pożyczki, lombard, magazyny i profile pozostają bez cache z decyzji), a żadna ścieżka komend nie dotyka `IAuctionReadCache`.

## Serwisy tła

[`AuctionCloser`](../../../Backend/src/AuctionServer.Modules.Auctions/Infrastructure/Background/AuctionCloser.cs) to `BackgroundService`, który co 3 s wykonuje po kolei trzy obchody, każdy ładuje do 20 aukcji i zapisuje raz. Pierwszy zamyka aukcje ze `Status = Active` i `EndsOn` w przeszłości. Woła `CloseAuction()` na każdej i dodaje wiersz outboxa `AuctionFinishedEvent`, którego `WinnerUserId` i `FinalPrice` są null, gdy nikt nie licytował. Drugi anuluje aukcje, które zostały `Pending` dłużej niż `PendingActivationTimeout` (10 minut), bo Inventory nie odpowiedziało na prośbę o blokadę. Woła `Cancel` z powodem `Activation timed out` i dodaje wiersz `AuctionCancelledEvent`, dzięki któremu Inventory zwalnia przedmiot, który mimo wszystko mógł zostać zablokowany. Trzeci odrzuca oferty oczekujące starsze niż `PendingBidTimeout` (1 minuta). Czyści pola oferty przez `RejectPendingBid` i dodaje wiersz `FundsUnlockRequestedEvent`, który zwalnia środki, które mogły zostać zablokowane, a odpowiedź o środkach, która nadejdzie później, nie pasuje już do zapisanego `PendingBidRequestId`, więc dostaje kolejny zwrot zamiast zatwierdzić cudzą ofertę. Wyjątek w jednym obchodzie, na przykład `DbUpdateConcurrencyException` z oferty zapisanej między załadowaniem a zapisem, wywraca cykl. Jest logowany jako `Auction closing cycle failed`, pozostałe obchody tego cyklu są pomijane, a całość powtarza się 3 s później ze świeżym załadowaniem. `OutboxProcessor` modułu to wspólna implementacja opisana w [messaging.md](messaging.md).

## Zdarzenia

| Kierunek | Zdarzenie | Gdzie |
|---|---|---|
| publikowane | `ItemLockRequestedEvent` | `CreateAuctionCommandHandler`, w tym samym `SaveChangesAsync` co nowa aukcja |
| publikowane | `FundsLockRequestedEvent` | `PlaceBidCommandHandler`, w tym samym `SaveChangesAsync` co oferta oczekująca, z id prośby jako `EventId` |
| publikowane | `BidPlacedEvent` | `FundsLockedEventHandler`, po zablokowaniu środków, z poprzednim zwycięzcą i ceną do odblokowania |
| publikowane | `FundsUnlockRequestedEvent` | `FundsLockedEventHandler`, gdy odpowiedź nie pasuje do oferty oczekującej albo aukcja nie jest już `Active`, oraz `AuctionCloser` dla oferty oczekującej po timeoutcie |
| publikowane | `AuctionActivatedEvent` | `ItemLockedEventHandler`, bez adresata w mapie, tylko nudge push i exchange `auctionserver.market` |
| publikowane | `AuctionFinishedEvent` | `AuctionCloser` |
| publikowane | `AuctionCancelledEvent` | `AuctionCloser`, dla aukcji, która zbyt długo została `Pending` |
| konsumowane | `ItemLockedEvent` | `ItemLockedEventHandler`, inbox `AuctionsProcessedMessages`, woła `Activate` |
| konsumowane | `ItemLockRejectedEvent` | `ItemLockRejectedEventHandler`, inbox `AuctionsProcessedMessages`, woła `Cancel` |
| konsumowane | `FundsLockedEvent` | `FundsLockedEventHandler`, inbox `AuctionsProcessedMessages`, porównuje `RequestId` z `PendingBidRequestId`. Niezgodność tylko prosi o zwrot, aukcja `Active` potwierdza ofertę i dopisuje wiersz `AuctionsBids`, a każdy inny status odrzuca ofertę oczekującą i prosi o zwrot |
| konsumowane | `FundsLockRejectedEvent` | `FundsLockRejectedEventHandler`, inbox `AuctionsProcessedMessages`, woła `RejectPendingBid` tylko gdy `RequestId` się zgadza |

`AuctionActivatedEvent` ma pustą listę adresatów w `IntegrationEventRecipients`, więc żaden moduł go nie konsumuje, ale nie jest nieużywane. Trasy push hosta zamieniają `AuctionActivatedEvent`, `AuctionFinishedEvent`, `BidPlacedEvent` i `AuctionCancelledEvent` w nudge'e `AuctionChanged` dla każdej podłączonej przeglądarki, a dwa pierwsze wysyłają też `AuctionListChanged`. Przy transporcie Rabbit te same cztery zdarzenia trafiają dodatkowo na exchange tematyczny `auctionserver.market`, który czytają boty rynkowe ([messaging.md](messaging.md), [../bots/market-feed.md](../bots/market-feed.md)).

## Decyzje

- Aukcja powstaje jako `Pending` i staje się `Active` dopiero po potwierdzeniu blokady przez Inventory, więc ogłoszenie nigdy nie dotyczy przedmiotu, którego sprzedawca nie ma albo który już wystawił; filtrowany indeks unikalny na `ItemId` wspiera tę regułę na poziomie bazy.
- Nazwa, rzadkość i cena oficjalna przedmiotu są kopiowane na aukcję przy aktywacji, więc ścieżka odczytu nigdy nie potrzebuje danych Inventory, a ogłoszenie przetrwa późniejsze zmiany przedmiotu.
- Odczyty używają Dappera i surowego SQL, a zapisy zostają na EF Core; kompromis jest zapisany w [ADR-004](../adr/004-dapper-read-path-in-auctions.md).
- `Version` jest generowane na nowo przez każdą metodę mutującą, więc closer i spóźniony licytujący nie mogą wygrać oboje: jeden z nich dostaje `DbUpdateConcurrencyException`, widoczny jako 409 albo jako powtórzony cykl closera.
- Odpowiedź o środkach jest dopasowywana do oferty oczekującej po id prośby (`EventId` zdarzenia `FundsLockRequestedEvent`, odbijany jako `RequestId`), a closer odrzuca oferty oczekujące starsze niż minuta, więc martwa lub spóźniona prośba o blokadę nie może ani zamrozić aukcji do `EndsOn`, ani zatwierdzić innej oferty.
- Oferta jest trzymana jako oczekująca, dopóki Wallets nie potwierdzi środków, więc niepokryta oferta nigdy nie zostaje liderem, a na aukcji może być w locie tylko jedna oferta (`BidInProgressException`). Ceną jest to, że oferta staje się widoczna dopiero po całej sadze, opisanej krok po kroku w [../ARCHITECTURE.md](../ARCHITECTURE.md#licytacja-i-blokada-środków).
- Cache odczytów to cache-aside wyłącznie z TTL za szwem należącym do modułu. Nic nie unieważnia przy zapisie, świeżość ogranicza TTL 2 s, a próg k6 `visibility_lag` został podniesiony do 8 s, żeby wycenić TTL bidów, później do 9 s, a po wprowadzeniu budzenia outboxa obniżony do 3 s (`p(95)<3000` w `Infrastructure/k6/mixed.js`). Alternatywy i pomiar off kontra on są zapisane w [ADR-009](../adr/009-hybrid-read-cache-in-auctions.md) i [../performance.md](../performance.md).

## Powiązane dokumenty

- [README.md](README.md) - przegląd backendu, uruchomienie, konfiguracja, testy.
- [messaging.md](messaging.md) - outbox, inbox, polityka ponowień.
- [inventory.md](inventory.md) - druga strona sagi blokady przedmiotu.
- [wallets.md](wallets.md) - blokowanie środków i rozliczenie.
- [../performance.md](../performance.md) - cache zmierzony off kontra on.
- [../ARCHITECTURE.md](../ARCHITECTURE.md) - trzy przepływy aukcji jako diagramy sekwencji.
