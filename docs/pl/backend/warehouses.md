# Moduł Warehouses

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/warehouses.md](../../en/backend/warehouses.md)

`AuctionServer.Modules.Warehouses` prowadzi wojny magazynowe: utrzymywaną przez serwer pulę magazynów z ukrytą zawartością, lobby o ograniczonym składzie (3-5 graczy), wpisowe będące zarazem budżetem podbić, szybkie okna podbić liczone w sekundach i odsłonięcie manifestu dopiero po rozliczeniu. Gracze nigdy nie widzą prawdziwej wartości, tylko celowo zwodnicze widełki. Zwycięzca płaci cenę końcową w nicość (zlew pieniędzy), przegrani odzyskują wpisowe, a przedmioty są mintowane w Inventory w cenach wylosowanych podczas wyceny. Sześć endpointów żyje pod `/api/warehouses`, wszystkie za JWT.

## Przegląd

| Obszar | Pliki |
|---|---|
| Endpointy | [`Presentation/WarehouseEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Presentation/WarehouseEndpoints.cs), rekord żądania `PlaceWarehouseBidRequest` |
| Komendy i zapytania | `Application/Command/JoinWarehouseWar/`, `Application/Command/LeaveWarehouseWar/` i `Application/Command/PlaceWarehouseBid/` (komenda, handler, walidator w każdym), `Application/Queries/GetWarehouses/` (zapytanie, handler, `WarehouseSummaryDto`), `Application/Queries/GetWarehouseById/` (zapytanie, handler, `WarehouseDetailsDto`, `ManifestItemDto`), `Application/Queries/GetMyWarehouses/` (zapytanie, handler, `MyWarehouseDto`) |
| Opcje i estymaty | `Application/Options/` (`WarehousesOptions`, `WarehouseTierDefinition`, `RarityWeight`, `EstimateVariant`), [`Application/Estimates/EstimateGenerator.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs) |
| Handlery zdarzeń | `Application/Handlers/WarehouseStockedEventHandler.cs`, `WarehouseEntryLockedEventHandler.cs`, `WarehouseEntryLockRejectedEventHandler.cs` |
| Domena | [`Domain/Entities/WarehouseWar.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs), `Domain/Entities/WarehouseParticipant.cs`, `Domain/Entities/StockItem.cs`, `Domain/Enums/` (`WarehouseWarStatus`, `ParticipantState`), [`Domain/Exceptions/WarehouseExceptions.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Exceptions/WarehouseExceptions.cs) |
| Infrastruktura | `Persistence/` (`WarehouseDbContext`, `WarehouseRepository`, `Migrations/`), `Configuration/` (mapowania wojny, przedmiotu zapasu, outboxa i inboxa, to ostatnie w `ProcessedMessageConfiguration`), [`Background/WarehouseKeeper.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) |

[`WarehouseModuleExtensions.AddWarehousesModule`](../../../Backend/src/AuctionServer.Modules.Warehouses/WarehouseModuleExtensions.cs) przyjmuje connection string i instancję `WarehousesOptions` i waliduje ją na starcie: `PoolSize > 0`, `MinPlayers >= 2`, `MaxPlayers >= MinPlayers`, co najmniej jeden tier i jeden wariant estymaty, dodatnie wpisowe, podbicia i wagi oraz wyłącznie znane rzadkości (`Common`, `Rare`, `Epic`, `Legendary`). Rejestruje `WarehouseDbContext`, hosted services `OutboxProcessor<WarehouseDbContext>` (przez `AddOutboxProcessor`) i `WarehouseKeeper`, singleton opcji oraz `IWarehouseRepository` jako scoped. Jak Wallets moduł czyta i pisze przez EF Core (bez Dappera): zapytania używają nieśledzących metod repozytorium, zapisy ładują śledzoną wojnę.

## Uruchomienie

```bash
# z Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Warehouses --startup-project src/AuctionServer.Api --context WarehouseDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Warehouses --startup-project src/AuctionServer.Api --context WarehouseDbContext
dotnet test tests/AuctionServer.Modules.Warehouses.Tests
```

Migracje żyją w [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Persistence/Migrations). Pliki to `20261014171153_Initial_Warehouses`, `20261014191955_Add_Warehouses_Lobby`, `20261101131313_Add_Warehouse_Participant_Request`, `20261101143643_Add_Outbox_Lease`, `20261114214818_Add_Warehouse_Participant_User_Index` i `20261205123035_Tune_Outbox_Autovacuum`, która surowym SQL-em ustawia parametry autovacuum tabeli `WarehousesOutboxMessages` (zob. [messaging.md](messaging.md)).

## Konfiguracja

Cała sekcja `Warehouses` z `appsettings.json` binduje się do `WarehousesOptions`; brak sekcji zatrzymuje hosta.

| Klucz | Domyślnie | Efekt |
|---|---|---|
| `Warehouses:PoolSize` | `3` | ile wojen w stanie `Stocking` lub `Open` keeper utrzymuje naraz |
| `Warehouses:MinPlayers` | `3` | liczba potwierdzonych graczy potrzebna do startu odliczania |
| `Warehouses:MaxPlayers` | `5` | pojemność lobby; komplet startuje licytację natychmiast |
| `Warehouses:JoinCountdown` | `00:00:30` | czas od osiągnięcia minimum do startu licytacji |
| `Warehouses:RaiseWindow` | `00:00:10` | czas otwarcia bieżącego podbicia; każde podbicie go resetuje |
| `Warehouses:LobbyTimeout` | `00:10:00` | po tym czasie lobby bez zaplanowanego odliczania (i wojna utknięta w `Stocking`) jest anulowane ze zwrotami |
| `Warehouses:Tiers` | `Small` (3-5 przedmiotów, wpisowe 500, podbicia 10/50/100), `Medium` (4-7, 2500, 50/100/250/500), `Large` (5-10, 15000, 100/250/500/1000) | publiczne parametry wojny: zakres liczby przedmiotów, wagi rzadkości, wpisowe i dozwolone podbicia |
| `Warehouses:EstimateVariants` | waga 30: 0.3-0.7x, waga 40: 0.8-1.2x, waga 30: 1.3-2.5x | tabela zwodzenia: na wojnę losowany jest jeden wariant, który skaluje prawdziwą wartość do publicznych widełek |

## Model danych

`WarehousesWars`:

| Kolumna | Typ | Uwagi |
|---|---|---|
| `Id` | `integer` | klucz główny, identity |
| `PublicWarehouseId` | `uuid` | unikalny identyfikator publiczny, używany w trasach i zdarzeniach |
| `Tier` | `varchar(32)` | nazwa tieru, z którego wylosowano wojnę |
| `Status` | `integer` | `Stocking = 0`, `Open = 1`, `Bidding = 2`, `Settled = 3`, `Cancelled = 4` |
| `TotalValue` | `numeric(18,2)` | prawdziwa wartość manifestu; nigdy nie opuszcza serwera, żadne DTO jej nie wystawia |
| `EstimateMin`, `EstimateMax` | `numeric(18,2)` | publiczne, celowo zwodnicze widełki |
| `EntryFee` | `numeric(18,2)` | kopiowane z tieru; zarazem budżet podbić gracza |
| `CurrentPrice` | `numeric(18,2)` | startuje z 0, rośnie o podbicia |
| `CurrentLeaderId` | `uuid?` | gracz, który podbił ostatni; po rozliczeniu zwycięzca |
| `BiddingStartsOn` | `timestamptz?` | ustawione = odliczanie zaplanowane; w przeszłości = skład zamrożony |
| `BiddingEndsOn` | `timestamptz?` | okno podbić; resetowane każdym podbiciem |
| `CancellationReason` | `text?` | ustawiane przez `Cancel`, np. `No bids placed`, `Lobby timed out` |
| `CreatedOn` | `timestamptz` | używane przez timeout lobby |
| `Version` | `uuid` | token współbieżności odnawiany każdą metodą mutującą; przegrany wyścig podbić kończy się 409 |

Moduł posiada też `WarehousesParticipants`, kolekcję owned agregatu `WarehouseWar` (`Id`, FK `WarehouseWarId` z kasowaniem kaskadowym, `UserId`, `EntryRequestId` z `EventId` prośby o blokadę wpisowego z dołączenia (`Guid.Empty` w wierszach sprzed migracji z 2026-11-01), `State` z `PendingLock = 0`, `Active = 1`; unikalny indeks na `WarehouseWarId, UserId`, zwykły indeks na `UserId` pod listę własną) - inaczej niż `AuctionsBids` uczestnicy biorą udział w niezmiennikach (pojemność, kto może podbijać), więc żyją wewnątrz agregatu i mutują wyłącznie jego metodami. `WarehousesStockItems` (`Id`, indeksowane `PublicWarehouseId`, `Name(100)`, `Rarity(16)`, `Price`) stoi poza agregatem jak `Bid`: nic się o nią nie waliduje, to ukryty manifest zapisywany raz po wycenie. `WarehousesOutboxMessages` i `WarehousesProcessedMessages` opisuje [messaging.md](messaging.md).

| Metoda | Reguła | Efekt |
|---|---|---|
| `Create(tier, entryFee)` | `entryFee > 0` | nowa wojna w `Stocking` |
| `OpenLobby(totalValue, min, max)` | status `Stocking`; `totalValue > 0`, `0 < min <= max` | zapisuje wartość i widełki, otwiera lobby |
| `Join(userId, maxPlayers, requestId)` | status `Open`, odliczanie nieskończone, nie jest jeszcze uczestnikiem, poniżej pojemności | dodaje uczestnika `PendingLock` ostemplowanego id prośby o blokadę wpisowego; miejsce jest zarezerwowane zanim wpisowe się potwierdzi |
| `Leave(userId)` | status `Open`, odliczanie nieskończone, jest uczestnikiem | usuwa uczestnika |
| `ConfirmParticipant(userId, min, max, countdown)` | status `Open`, jest uczestnikiem | aktywuje uczestnika; przy `minPlayers` aktywnych ustawia raz `BiddingStartsOn = now + countdown`, przy `maxPlayers` nadpisuje na `now` |
| `RemoveParticipant(userId)` | jest uczestnikiem | zwalnia miejsce po odrzuconej blokadzie wpisowego |
| `StartBidding(minPlayers, raiseWindow)` | status `Open`, odliczanie zaplanowane, dość aktywnych graczy | `Bidding` plus pierwsze okno podbić |
| `Raise(userId, increment, allowedIncrements, raiseWindow)` | status `Bidding`, okno otwarte, wołający aktywny, nie prowadzi, increment ze zbioru tieru, `CurrentPrice + increment <= EntryFee` | nowy lider, wyższa cena, świeże okno |
| `Settle()` | status `Bidding`, istnieje lider | `Settled` |
| `Cancel(reason)` | nie `Settled` ani `Cancelled` | `Cancelled` plus powód |

| Wyjątek | Status |
|---|---|
| `WarehouseNotFoundException` | 404 |
| `ParticipantNotFoundException` | 404 |
| `InvalidEntryFeeException`, `InvalidEstimateException`, `InvalidIncrementException`, `BudgetExceededException` | 400 |
| `WarNotStockingException`, `WarNotOpenException`, `WarNotBiddingException`, `JoinCountdownFinishedException`, `AlreadyParticipantException`, `WarehouseFullException`, `RaiseWindowClosedException`, `ParticipantNotActiveException`, `AlreadyLeadingException`, `CountdownNotStartedException`, `NotEnoughPlayersException`, `NoLeaderException`, `InvalidWarStateTransitionException` | 409 |

## API

Wszystkie sześć tras wymaga JWT. Gdy limiter jest włączony (Compose go włącza, domyślny `appsettings.json` nie), trzy trasy POST liczą się do bucketu `hot-writes` per użytkownik, a pusty bucket odpowiada 429, zob. [infrastructure.md](../infrastructure.md#limity-per-użytkownik).

| Metoda i trasa | Żądanie | Odpowiedź | Handler |
|---|---|---|---|
| `GET /api/warehouses?limit=` | `limit` 1-100, wymagany | 200 z listą `WarehouseSummaryDto`: wojny `Open` i `Bidding`, najstarsze pierwsze - tier, widełki, wpisowe, bieżąca cena, liczba przedmiotów, gracze/max, timery; nigdy `TotalValue` | `GetWarehousesQueryHandler` |
| `GET /api/warehouses/mine` | — | 200 z listą `MyWarehouseDto`: każda wojna, w której wołający brał udział, dowolny status, najnowsze pierwsze, najwyżej 50 wierszy - tier, status, wpisowe, bieżąca cena (po `Settled` cena zapłacona), liczba przedmiotów, gracze, `BiddingEndsOn`, `IsLeader` (po `Settled` wygrana), `ParticipantState`, `CancellationReason` | `GetMyWarehousesQueryHandler` |
| `GET /api/warehouses/{id}` | `id` to `PublicWarehouseId` | 200 z `WarehouseDetailsDto`: pola podsumowania plus stan wołającego (`IsParticipant`, `ParticipantState`, `IsLeader`), `CancellationReason`, inkrementy podbić taryfy `Increments` (puste, gdy taryfy nie ma już w konfiguracji), a po `Settled` pełny `Manifest` (nazwa, rzadkość, cena per przedmiot); 404 dla nieznanego id | `GetWarehouseByIdQueryHandler` |
| `POST /api/warehouses/{id}/join` | puste body; dołącza wołający | 200 natychmiast; blokada wpisowego jest asynchroniczna - klient odpytuje GET aż `ParticipantState` zmieni się na `Active` albo uczestnik zniknie; 409 przy komplecie, ponownym dołączeniu lub skończonym odliczaniu | `JoinWarehouseWarCommandHandler` |
| `POST /api/warehouses/{id}/leave` | puste body | 200; usuwa uczestnika i zleca zwrot wpisowego; 404 gdy nie jest uczestnikiem, 409 po odliczaniu | `LeaveWarehouseWarCommandHandler` |
| `POST /api/warehouses/{id}/bids` | `{ increment }` ze zbioru tieru | 200, podbicie działa synchronicznie bez sagi, bo budżetem jest już zablokowane wpisowe. Strażnicy domeny odpowiadają 400 lub 409 (wojna, której tieru nie ma już w konfiguracji, nie dopuszcza żadnego podbicia, więc każde podbicie dostaje 400 `InvalidIncrementException`), wołający, który nie dołączył do wojny, dostaje 404 (`ParticipantNotFoundException`), a przegrany wyścig zapisu 409 przez token `Version` | `PlaceWarehouseBidCommandHandler` |

## Zdarzenia

| Kierunek | Zdarzenie | Handler i efekt |
|---|---|---|
| publikowane | `WarehouseStockRequestedEvent` | pisane przez `WarehouseKeeper` przy uzupełnianiu puli: nowa wojna `Stocking` plus wylosowana lista rzadkości w jednym zapisie; konsumowane przez Inventory, które wycenia bez tworzenia przedmiotów |
| konsumowane | `WarehouseStockedEvent` | `WarehouseStockedEventHandler` sumuje wycenione ceny, losuje publiczne widełki przez `EstimateGenerator`, otwiera lobby i zapisuje wiersze manifestu plus wiersz inboxa w jednym zapisie |
| publikowane | `WarehouseEntryLockRequestedEvent` | pisane przez `JoinWarehouseWarCommandHandler` w tej samej transakcji co nowy uczestnik, którego `EntryRequestId` przechowuje `EventId` prośby; konsumowane przez Wallets, które blokuje wpisowe |
| konsumowane | `WarehouseEntryLockedEvent` | `WarehouseEntryLockedEventHandler` potwierdza uczestnika tylko wtedy, gdy `RequestId` odpowiedzi zgadza się z zapisanym `EntryRequestId` (i działa logika odliczania); gdy wojna nie jest już `Open`, gracz zdążył wyjść albo id się nie zgadza, emituje zamiast tego `FundsUnlockRequestedEvent`, więc osierocona lub przeterminowana blokada zawsze wraca |
| konsumowane | `WarehouseEntryLockRejectedEvent` | `WarehouseEntryLockRejectedEventHandler` zwalnia zarezerwowane miejsce tylko przy zgodnym `RequestId`; brak uczestnika lub przeterminowana odmowa są poprawnym wynikiem |
| publikowane | `FundsUnlockRequestedEvent` | ścieżka zwrotów, reużyta z sagi aukcji (jej konsument w Wallets toleruje brak blokady): przy wyjściu, przy osieroconych blokadach, dla każdego aktywnego uczestnika anulowanej wojny i dla przegranych rozliczonej |
| publikowane | `WarehouseWonEvent` | pisane przez keepera przy rozliczeniu wojny, niesie zwycięzcę, cenę końcową i pełny manifest; konsumowane przez Wallets (`SpendLock`: cena końcowa opuszcza obieg, reszta wpisowego wraca), które odpowiada `WarehouseSettledEvent` w transakcji obciążającej; Inventory mintuje manifest z tego zdarzenia przez `Item.CreateWithPrice` w wycenionych cenach, więc pieniądze zawsze ruszają się przed przedmiotami |

Trzy zdarzenia wokół wojny mają też trasę push w `PushRoutes` hosta, a każdy nudge wychodzi w chwili przekazania zdarzenia do doręczenia, zanim jakikolwiek konsument zadziała. `WarehouseWonEvent` (pisane przez keepera) rozsyła `WarehouseChanged` z `warehouseId` do wszystkich podłączonych graczy. `WarehouseEntryLockedEvent` i `WarehouseSettledEvent` (oba pisane przez Wallets) wysyłają `WalletChanged` do gracza, który zapłacił lub wygrał. Zdarzenia zapasu, odrzucenia i zwrotu nie mają trasy, więc zmiana w lobby, na przykład potwierdzone dołączenie, nadal dociera do klienta przez GET. Mechanizm push opisuje [messaging.md](messaging.md).

## Keeper

[`WarehouseKeeper`](../../../Backend/src/AuctionServer.Modules.Warehouses/Infrastructure/Background/WarehouseKeeper.cs) to `BackgroundService` z pętlą 1000 ms (okna podbić mają 10 s, więc kadencja 3 s znana z `AuctionClosera` byłaby za gruba). Każdy cykl wykonuje cztery zamiatania, każde zapisujące swoje zmiany i wiersze outboxa w jednym `SaveChangesAsync`: startuje licytacje, gdzie odliczanie minęło (albo anuluje lobby, które spadło poniżej minimum), rozlicza lub anuluje wojny z wygasłym oknem podbić, anuluje lobby i wojny `Stocking` starsze niż `LobbyTimeout` oraz uzupełnia pulę do `PoolSize` świeżo wylosowanymi tierami i rzadkościami.

## Decyzje

- Wpisowe jest budżetem podbić. Pełny obieg blokady środków przechodzi dwa przeskoki outboxa i dwa przeskoki doręczania. Budzą je commity, ale najgorszy przypadek to nadal cztery zapasowe odpytania co 3 s, czyli do 12 s (zob. [ARCHITECTURE.md](../ARCHITECTURE.md)), na co nie można liczyć w oknie podbić 10 s. Dlatego pieniądze blokują się raz, w spokojnej fazie lobby, a każde podbicie to czysto lokalna operacja agregatu ograniczona `EntryFee`. Wyścigi podbić rozstrzyga token `Version`, a przegrany dostaje 409 i ponawia.
- Dedykowane zdarzenia blokady wpisowego zamiast reużycia `FundsLockRequestedEvent`: odpowiedź `FundsLockedEvent` ma w procesie konsumenta w Auctions, który dla id magazynu rzuciłby `AuctionNotFoundException` i po pięciu próbach uśmiercił odpowiedź w dead letter. `FundsUnlockRequestedEvent` JEST reużyte do zwrotów, bo jego jedyny konsument toleruje brak blokady - co czyni też nadmiarowe zwroty bezpiecznymi, a moduł woli nadmiarowy zwrot niż uwięzione wpisowe.
- Reguła anty-przecieku: wszystko, co publiczne (wpisowe, podbicia, cena startowa 0), wynika wyłącznie z tieru; z prawdziwej wartości wynikają tylko widełki i przechodzą przez `EstimateGenerator`, który losuje ważony wariant zwodzenia, skaluje, zaokrągla do dziesiątek i przycina od dołu do 10.
- Bez pre-mintingu: Inventory nie umie trzymać przedmiotów "niczyich" (unikalny indeks na `LockedForAuctionId` dopuszcza jeden przedmiot na id aukcji, nie ma użytkownika-domu, `TransferTo` wymaga zablokowanego przedmiotu). Zamiast tego Inventory wycenia na przejściowych wynikach `Item.Create`, które nigdy nie są zapisywane, manifest żyje w `WarehousesStockItems`, a prawdziwe przedmioty mintują się dopiero przy rozliczeniu z manifestu niesionego zdarzeniem, idempotentnie przez inbox.
- Cena końcowa to zlew pieniędzy: nie istnieje sprzedawca, więc `Wallet.SpendLock` konsumuje blokadę zwycięzcy, oddaje resztę, a sama cena znika. Znane ograniczenie: zmintowane przedmioty można sprzedać do sklepu za `OfficialPrice` (kran pieniędzy), więc jeśli typowe ceny końcowe będą niżej typowych wartości manifestów, wojny drukują pieniądze; dźwigniami są warianty zwodzenia i strojenie tierów.
- Uczestnicy `PendingLock` rezerwują miejsce przed zapłatą, inaczej pięć równoczesnych dołączeń przeszłoby kontrolę pojemności. Odrzucona blokada zwalnia miejsce; blokada potwierdzona po tym, jak wojna poszła dalej, wraca gałęzią osieroconych blokad.
- Lista własna (`GET /api/warehouses/mine`) to same wiersze uczestników: nic nie jest usuwane po rozliczeniu, a wiersz znika tylko przy wyjściu albo odrzuconej blokadzie wpisowego, więc osobna tabela historii nie jest potrzebna. Jest ograniczona do 50 wierszy (`MaxRows` w handlerze) jak listy własne w Banking i Casino, a detal niesie inkrementy taryfy, więc klient nie lustrzy już tabeli taryf.
- Odpowiedzi Wallets są dopasowywane do uczestnika po `EntryRequestId` (`EventId` prośby, odbite jako domyślnie puste `RequestId`) od 2026-11-01, magazynowe lustro korelacji pending bida z aukcji. Wcześniej odpowiedź z poprzedniego dołączenia mogła potwierdzić ponownie dołączonego uczestnika, którego wpisowe nigdy się nie zablokowało, albo przeterminowana odmowa mogła usunąć uczestnika, którego nowa blokada się powiodła, więżąc wpisowe na zawsze. Niedopasowane potwierdzenie wraca zwrotem, niedopasowana odmowa zapisuje tylko wiersz inboxa, a stare payloady deserializują się do `Guid.Empty`, które zgadza się z uzupełnionym domyślnym, więc sagi w locie przetrwały wdrożenie.

Znajomych można zaprosić do wojny przez Profiles (`POST /api/profiles/warehouse-invites`): zaproszenie to rekord wskaźnikowy w tamtym module, nie rezerwuje miejsca, nigdy nie dotyka tego modułu, a zaproszony dołącza zwykłym `POST /api/warehouses/{id}/join`. Zobacz [profiles.md](profiles.md).

## Powiązane dokumenty

- [README.md](README.md) - przegląd backendu, uruchamianie, konfiguracja, testy.
- [messaging.md](messaging.md) - outbox, inbox, polityka ponowień.
- [wallets.md](wallets.md) - blokada wpisowego, `SpendLock` i zwroty.
- [inventory.md](inventory.md) - wycena i mint przy rozliczeniu.
