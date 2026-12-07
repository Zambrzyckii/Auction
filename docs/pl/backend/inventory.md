# Moduł Inventory

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/inventory.md](../../en/backend/inventory.md)

`AuctionServer.Modules.Inventory` odpowiada za przedmioty zbierane przez graczy: tworzy przedmioty z ceną zależną od rzadkości, craftuje trzy przedmioty jednego poziomu w jeden kolejnego, sprzedaje przedmioty do oficjalnego sklepu, przyznaje każdemu nowemu graczowi konfigurowalny pakiet startowy oraz blokuje, odblokowuje i przenosi przedmioty na rzecz sagi aukcyjnej. Wystawia cztery endpointy pod `/api/inventory`, wszystkie wymagające JWT.

## Przegląd

| Obszar | Pliki |
|---|---|
| Endpointy | [`Presentation/InventoryEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Inventory/Presentation/InventoryEndpoints.cs), rekordy żądań `CraftItemRequest`, `GrantItemRequest` |
| Komendy | `Application/Command/CraftItem/`, `Application/Command/GrantItem/`, `Application/Command/SellItemToShop/` (komenda, handler, walidator w każdym) |
| Zapytania | `Application/Queries/GetUserItemsQuery/` (zapytanie, handler, `UserItemsDto`) |
| Handlery zdarzeń | `Application/Handlers/ItemLockRequestedEventHandler.cs`, `AuctionFinishedEventHandler.cs`, `AuctionCancelledEventHandler.cs`, `AuctionSettledEventHandler.cs`, `UserRegisteredEventHandler.cs`, `WarehouseStockRequestedEventHandler.cs`, `WarehouseSettledEventHandler.cs`, `PawnshopStockRequestedEventHandler.cs`, `PawnshopItemWithdrawnEventHandler.cs` |
| Domena | [`Domain/Entities/Item.cs`](../../../Backend/src/AuctionServer.Modules.Inventory/Domain/Entities/Item.cs), `Domain/Enums/ItemRarity.cs`, `Domain/Enums/ItemStatus.cs`, [`Domain/Exceptions/InventoryException.cs`](../../../Backend/src/AuctionServer.Modules.Inventory/Domain/Exceptions/InventoryException.cs) |
| Infrastruktura | `Persistence/` (`InventoryDbContext`, `ItemRepository`, `Migrations/`), `Configuration/` (mapowania przedmiotu, outboxa i inboxa, to ostatnie w `ProcessedMessageConfiguration`) |

[`InventoryModuleExtension.AddInventoryModule`](../../../Backend/src/AuctionServer.Modules.Inventory/InventoryModuleExtension.cs) rejestruje `InventoryDbContext` z Npgsql, `IItemRepository` jako scoped, współdzielony hosted service `OutboxProcessor<InventoryDbContext>` (przez `AddOutboxProcessor`) i singleton `InventoryOptions` z przedmiotami startowymi przekazanymi z `Program.cs` (wpis z pustą nazwą jest odrzucany na starcie); `MapInventoryEndpoints` mapuje grupę z `RequireAuthorization()` na samej grupie.

## Uruchomienie

```bash
# z Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Inventory --startup-project src/AuctionServer.Api --context InventoryDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Inventory --startup-project src/AuctionServer.Api --context InventoryDbContext
dotnet test tests/AuctionServer.Modules.Inventory.Tests
```

Migracje leżą w [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Inventory/Infrastructure/Persistence/Migrations): `20260826153902_Initial_Inventory`, `20260829121224_Add_Item_LockedForAuctionId`, `20260829174118_Add_Inventory_Inbox`, `20261101143637_Add_Outbox_Lease` i `20261205123024_Tune_Outbox_Autovacuum`, która surowym SQL-em ustawia parametry autovacuum tabeli `InventoryOutboxMessages` (zob. [messaging.md](messaging.md)).

## Konfiguracja

Moduł ma jeden klucz konfiguracji: `Inventory:StarterItems`, listę wpisów `{ Name, Rarity }` przyznawanych każdemu nowemu graczowi przy rejestracji (domyślnie w `appsettings.json` trzy przedmioty `Common`; pusta lista wyłącza pakiet). Pozostałe reguły to stałe w [`Item.cs`](../../../Backend/src/AuctionServer.Modules.Inventory/Domain/Entities/Item.cs). `OfficialPrice` jest losowana raz przy tworzeniu przez `Random.Shared.Next` (górna granica wyłączona): `Item.Create` losuje ją i deleguje do `Item.CreateWithPrice`, fabryki przyjmującej jawną cenę (używanej przez mint magazynowy i mint lombardu), która odrzuca cenę niedodatnią przez `InvalidItemPriceException`. Crafting potrzebuje dokładnie `CraftIngredientsCount = 3` składników, a wycraftowany przedmiot nazywa się `Crafted {rarity} Item`.

| Rzadkość | Wartość | Losowana cena oficjalna |
|---|---|---|
| `Common` | 0 | od 10 do 99 |
| `Rare` | 1 | od 100 do 999 |
| `Epic` | 2 | od 1 000 do 9 999 |
| `Legendary` | 3 | od 10 000 do 99 999 |

## Model danych

Diagram pokazuje cztery statusy przedmiotu, sposoby tworzenia przedmiotu i metody, które przenoszą go między statusami.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-inventory-01-item-status-lifecycle.dark.svg">
  <img alt="Diagram: cykl życia statusu przedmiotu" src="../../diagrams/backend-inventory-01-item-status-lifecycle.svg">
</picture>

`LockForAuction`, `SellToOfficialShop` i prywatne `Consume` najpierw wołają `EnsureAvailable` i w przeciwnym razie rzucają `ItemNotAvailableException` (400, z bieżącym statusem w komunikacie). `UnlockItem` i `TransferTo` wymagają `LockedForAuction` i rzucają `ItemNotLockedException`. `UnlockItem` działa na `AuctionFinishedEvent` bez zwycięzcy i na `AuctionCancelledEvent`, a `TransferTo` na `AuctionSettledEvent`. Każda metoda mutująca generuje `Version` na nowo. `SoldToShop` i `Consumed` są końcowe, a `GetUserItemsReadOnlyAsync` odfiltrowuje oba z `GET /api/inventory`.

Przedmiot rodzi się jako `Available` na pięć sposobów. `Item.Create` losuje cenę dla paczki startowej na `UserRegisteredEvent`, dla `GrantItem` (`POST /api/inventory/items`, polityka `Bot`) i wewnątrz `Item.Craft` dla wycraftowanego przedmiotu. `Item.CreateWithPrice` przyjmuje cenę wycenioną wcześniej dla przedmiotów wygranego magazynu (`WarehouseSettledEvent`) i dla wycofanego przedmiotu z lombardu (`PawnshopItemWithdrawnEvent`).

| Kolumna | Typ | Uwagi |
|---|---|---|
| `Id` | `integer` | klucz główny, kolumna identity |
| `PublicItemId` | `uuid` | unikalny; generowany przez `Guid.NewGuid()` w encji; id używane w trasach i zdarzeniach |
| `OwnerUserId` | `uuid` | `PublicUserId` z Identity; zmieniany tylko przez `TransferTo` |
| `Name` | `text` | dowolny tekst z `GrantItemRequest` albo wygenerowana nazwa craftu |
| `Rarity` | `integer` | `ItemRarity`, zobacz tabelę wyżej |
| `Status` | `integer` | `Available = 0`, `LockedForAuction = 1`, `SoldToShop = 2`, `Consumed = 3` |
| `OfficialPrice` | `numeric(18,2)` | losowana przy tworzeniu; wypłacana przez sklep i kopiowana na aukcję |
| `LockedForAuctionId` | `uuid`, nullowalna, unikalna | `PublicAuctionId` trzymające blokadę; nulle nie kolidują, więc tylko jeden przedmiot na aukcję |
| `Version` | `uuid` | token współbieżności |

Moduł posiada też `InventoryOutboxMessages` i `InventoryProcessedMessages`, opisane w [messaging.md](messaging.md). W [`ItemRepository`](../../../Backend/src/AuctionServer.Modules.Inventory/Infrastructure/Persistence/ItemRepository.cs) `GetUserItemAsync` i `GetItemLockedForAuctionAsync` rzucają `UserOrItemDoesntExistException` (404), gdy nic nie pasuje, `GetUserSelectedItemsAsync` rzuca to samo, gdy znaleziono mniej przedmiotów niż id, `AddItemAsync` mapuje naruszenie unikalności na `ItemAlreadyExistInInventoryException` (409), a tylko-odkładające `AddItems` dodaje wymintowane przedmioty do kontekstu, żeby wspólna operacja "zastosuj raz" zapisała je razem z wierszem inboxa; `AddItemsAsync` i `SaveAsync` istnieją w interfejsie, ale nie mają wywołań.

## API

| Metoda i trasa | Auth | Żądanie | Odpowiedź | Handler |
|---|---|---|---|---|
| `GET /api/inventory` | JWT | — | 200 z listą `UserItemsDto` (w JSON-ie `publicItemId`, `name`, `rarity`, `status`, `officialPrice`), bez przedmiotów `SoldToShop` i `Consumed` | `GetUserItemsQueryHandler` |
| `POST /api/inventory/craft` | JWT | `{ ingredientsIds: [trzy id] }` | 201 `{ publicItemId }` z `Location: /api/inventory/{id}` | `CraftItemCommandHandler` |
| `POST /api/inventory/{id}/sell` | JWT | — | 200 z pustym ciałem | `SellItemToShopCommandHandler` |
| `POST /api/inventory/items` | JWT z polityką `Bot` | `{ name, rarity }` | 201 `{ publicItemId }` z `Location: /api/inventory/{id}` | `GrantItemCommandHandler` |

Walidacja działa przed handlerami: `CraftItemCommandValidator` wymaga dokładnie trzech różnych, niepustych id (`Crafting requires exactly 3 ingredients`, `Ingredients must be distinct`), `GrantItemCommandValidator` wymaga `Name` o długości najwyżej 100 znaków i `Rarity` z zakresu enuma, a `SellItemToShopCommandValidator` wymaga niepustych id. Crafting ładuje trzy przedmioty przez `GetUserSelectedItemsAsync`, pozwala `Item.Craft` sprawdzić właściciela, rzadkość i zakaz `Legendary`, zużywa składniki i zapisuje je razem z nowym przedmiotem w jednym `SaveChangesAsync` (`AddItemAsync` z `CancellationToken.None`). Sprzedaż woła `SellToOfficialShop` i zapisuje wiersz outboxa `ItemSoldToShopEvent` na `OfficialPrice`, którą Wallets dopisuje właścicielowi.

| Wyjątek | Status | Komunikat |
|---|---|---|
| `ItemNotAvailableException` | 400 | `Item is not available, current status: {status}` |
| `ItemNotLockedException` | 400 | `This item is not locked` |
| `InvalidItemPriceException` | 400 | `Item price must be greater than zero` |
| `NotEnoughIngredientsToCraftException` | 400 | `Crafting requires exactly 3 ingredients` |
| `IngredientsOwnerMismatchException` | 400 | `All ingredients must belong to the same owner` |
| `IngredientsRarityMismatchException` | 400 | `All ingredients must share the same rarity` |
| `CannotCraftFromLegendaryException` | 400 | `Legendary items cannot be used as crafting ingredients` |
| `UserOrItemDoesntExistException` | 404 | `User or item with provided id doesn't exist` |
| `ItemAlreadyExistInInventoryException` | 409 | `You already own provided item` |

## Zdarzenia

| Kierunek | Zdarzenie | Gdzie |
|---|---|---|
| konsumowane | `ItemLockRequestedEvent` | `ItemLockRequestedEventHandler`: `GetUserItemAsync` plus `LockForAuction`, odpowiada `ItemLockedEvent` albo, przy `UserOrItemDoesntExistException` / `ItemNotAvailableException`, `ItemLockRejectedEvent` z komunikatem jako `Reason` |
| konsumowane | `AuctionFinishedEvent` | `AuctionFinishedEventHandler`: tylko gdy `WinnerUserId` jest null, `GetItemLockedForAuctionAsync` plus `UnlockItem`. Przy zwycięzcy handler wraca przed inboxem, bo przedmiot przechodzi na `AuctionSettledEvent` |
| konsumowane | `AuctionCancelledEvent` | `AuctionCancelledEventHandler`: `FindItemLockedForAuctionAsync` plus `UnlockItem`; brak blokady jest poprawnym wynikiem |
| konsumowane | `AuctionSettledEvent` | `AuctionSettledEventHandler`: `GetItemLockedForAuctionAsync` plus `TransferTo(WinnerUserId)` |
| konsumowane | `UserRegisteredEvent` | `UserRegisteredEventHandler`: jedno `Item.Create` na wpis `Inventory:StarterItems`, zapis atomowy z wierszem inboxa |
| konsumowane | `WarehouseStockRequestedEvent` | `WarehouseStockRequestedEventHandler`: wycenia jedno przejściowe `Item.Create` na żądaną rzadkość (nic nie jest zapisywane; wywołanie tylko pożycza ukryty roll cen) i odpowiada `WarehouseStockedEvent` z wycenionym manifestem, który `WarehouseSettledEventHandler` mintuje później zwycięzcy dokładnie po tych cenach przez `Item.CreateWithPrice` |
| konsumowane | `WarehouseSettledEvent` | `WarehouseSettledEventHandler`: jedno `Item.CreateWithPrice` na wpis manifestu dla zwycięzcy, w cenach wylosowanych przy wycenie, odłożone przez `AddItems` w transakcji "zastosuj raz" |
| konsumowane | `PawnshopStockRequestedEvent` | `PawnshopStockRequestedEventHandler` używa tego samego triku wyceny co handler magazynowy. Losuje jedno przejściowe `Item.Create` na żądaną rzadkość o nazwie `Pawned {rarity} Good` (nic nie jest zapisywane) i odpowiada `PawnshopStockedEvent`, którego `RequestId` to `EventId` żądania, bo jeden lombard pyta wiele razy, a `PawnshopItemWithdrawnEventHandler` mintuje później wycofany przedmiot po wycenionej cenie przez `Item.CreateWithPrice` |
| konsumowane | `PawnshopItemWithdrawnEvent` | `PawnshopItemWithdrawnEventHandler` mintuje jeden przedmiot `Available` dla właściciela przez `Item.CreateWithPrice` w cenie z magazynu lombardu, odłożone przez `AddItems` w transakcji "zastosuj raz" |
| publikowane | `ItemLockedEvent`, `ItemLockRejectedEvent` | odpowiedzi zapisywane w tym samym `SaveChangesAsync` co blokada i wiersz inboxa |
| publikowane | `WarehouseStockedEvent` | odpowiedź wyceny, zapisywana w tym samym `SaveChangesAsync` co wiersz inboxa |
| publikowane | `PawnshopStockedEvent` | odpowiedź wyceny lombardu, zapisywana w tym samym `SaveChangesAsync` co wiersz inboxa |
| publikowane | `ItemSoldToShopEvent` | `SellItemToShopCommandHandler`, z jednym świeżym Guidem jako `Id` wiersza outboxa i `EventId` zdarzenia |

Każdy konsument używa tabeli inboxa `InventoryProcessedMessages`, poza gałęzią zwycięzcy w `AuctionFinishedEventHandler`, który wraca wcześniej. W konsumentach aukcyjnych nieznany przedmiot lub aukcja to 404, który propaguje do wiersza doręczenia adresata i jest ponawiany.

## Decyzje

- Cena oficjalna jest losowana z poziomu rzadkości przy tworzeniu, więc wypłata sklepu i snapshot aukcji to stałe właściwości przedmiotu, a nie wynik wyszukiwania.
- Crafting zużywa trzy przedmioty `Available` jednej rzadkości należące do wołającego i tworzy jeden przedmiot kolejnego poziomu; `Legendary` nie może być składnikiem, co ogranicza drabinkę.
- Przedmiot zmienia właściciela tylko w `TransferTo`, wyzwalanym przez `AuctionSettledEvent`, więc przedmiot przechodzi po tym, jak Wallets przesunie pieniądze.
- Blokada jest zapisana na przedmiocie (`LockedForAuctionId`, unikalna), co pozwala konsumentom znaleźć przedmiot dla aukcji bez żadnych danych Auctions i zapobiega zablokowaniu dwóch przedmiotów dla jednej aukcji.
- Pakiet startowy konsumuje `UserRegisteredEvent`, tak jak Wallets tworzy portfel; w odróżnieniu od portfela przedmioty nie mają naturalnego klucza unikalnego, więc idempotencję daje wiersz inboxa zapisany w tej samej transakcji co przedmioty.
- Lombard używa wzorca wyceny z magazynów z własnymi zdarzeniami. Inventory wycenia przejściowe przedmioty, których nigdy nie zapisuje, a wycofany przedmiot z lombardu jest mintowany w cenie wycenionej wcześniej, więc gracz dostaje dokładnie tyle, ile pokazał lombard.

## Powiązane dokumenty

- [README.md](README.md) - przegląd backendu, uruchomienie, konfiguracja, testy.
- [messaging.md](messaging.md) - outbox, inbox, polityka ponowień.
- [auctions.md](auctions.md) - druga strona sagi blokady przedmiotu.
- [wallets.md](wallets.md) - wypłata ze sklepu i rozliczenie.
- [pawnshop.md](pawnshop.md) - druga strona zdarzeń wyceny i wycofania z lombardu.
- [../ARCHITECTURE.md](../ARCHITECTURE.md) - przepływy aukcji od początku do końca.
