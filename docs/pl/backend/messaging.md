# Komunikaty: projekty współdzielone, outbox i inbox

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/messaging.md](../../en/backend/messaging.md)

`AuctionServer.Shared.Integration` trzyma kontrakty referencowane przez każdy moduł, a tabele outboxa i inboxa to jedyna droga, którą moduły wpływają na siebie nawzajem. Od 2026-11-01 implementacja outboxa żyje raz, w drugim projekcie współdzielonym `AuctionServer.Shared.Infrastructure`, referencowanym przez wszystkie dziewięć modułów (Profiles tylko dla inboxa), a ten sam projekt trzyma też potok doręczania, który niesie każde opublikowane zdarzenie do jego adresatów. Ten rozdział opisuje oba projekty współdzielone, wiersz outboxa i jego procesor, magazyn doręczeń i jego dyżurnego, politykę ponowień i martwych wiadomości, wzorzec inboxa po stronie konsumenta, szew publishera, który zastąpiłby broker wiadomości, oraz katalog trzydziestu ośmiu zdarzeń integracyjnych.

## Przegląd

[`AuctionServer.Shared.Integration`](../../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj) celuje w `net10.0`, zależy wyłącznie od `MediatR` i `FluentValidation` i zawiera pięć folderów:

| Folder | Zawartość |
|---|---|
| `Events/` | trzydzieści osiem typów `record` implementujących [`IIntegrationEvent`](../../../Backend/src/AuctionServer.Shared.Integration/Events/IIntegrationEvent.cs), który rozszerza `INotification` z MediatR o getter `Guid EventId`, plus rekordy ładunku `WarehouseStockItem` i `PawnshopStockItem`, pogrupowane tematycznie w `Auctions/`, `Banking/`, `Casino/`, `Funds/`, `Items/`, `Pawnshop/`, `Players/`, `Users/` i `Warehouses/`; każdy rekord zdarzenia zaczyna się od `Guid EventId` |
| `Exceptions/` | `AppException(message, statusCode)`, abstrakcyjna baza każdego wyjątku domenowego, oraz `RequestValidationException` (400) |
| `Messaging/` | `IIntegrationEventPublisher` (szew publishera), `IntegrationEventTypes` (rejestr nazwa→typ używany do deserializacji wierszy outboxa i doręczeń) oraz `TransportUnavailableException` (rzucany, gdy brokera nie da się osiągnąć) |
| `Observability/` | `OutboxMetrics` (miernik `AuctionServer.Outbox`: liczniki przetworzonych, nieudanych i martwych plus histogram opóźnienia publikacji, per nazwa modułu) oraz `DeliveryMetrics` (miernik `AuctionServer.Delivery`: te same liczniki i histogram opóźnienia, per nazwa adresata) |
| `Validators/` | `ValidationBehaviour<,>`, behavior pipeline'u MediatR uruchamiający walidatory FluentValidation przed handlerem |

Moduły zależą od tego projektu dla kontraktów zdarzeń i bazy wyjątków; host dodatkowo implementuje `IIntegrationEventPublisher` dwukrotnie, w [`InProcessEventPublisher`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InProcessEventPublisher.cs) i w [`RabbitEventPublisher`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs) (ADR-013), a wybrany transport owija dwoma dekoratorami: `InstrumentedEventPublisher` dla metryk i, najbardziej na zewnątrz, `PushEventPublisher` (`Infrastructure/Push/`, [ADR-016](../adr/016-server-sent-events-push.md)) dla nudge'y do przeglądarek.

[`AuctionServer.Shared.Infrastructure`](../../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj) to drugi projekt współdzielony. Zależy od EF Core z providerem Npgsql i od `Shared.Integration` i trzyma cztery foldery. `Signals/` zawiera `WakeSignal`, łączący wybudzenia sygnał, na który czekają oba procesory. `Outbox/` to strona producenta i zawiera encję `OutboxMessage` z fabryką `From(IIntegrationEvent)`, której producenci używają do budowania swoich wierszy, `OutboxMessageModel.Configure(builder, tableName)` dla mapowania per moduł, generyczny `OutboxProcessor<TContext>`, zapytania brania i sprzątania w `OutboxCourier`, `OutboxWakeSignal<TContext>` z ustawiającym go `OutboxWakeInterceptor` oraz rozszerzenie rejestracji `AddOutboxProcessor<TContext>(moduleName)`. `Inbox/` to strona konsumująca wewnątrz modułu i zawiera encję `ProcessedMessage`, `ProcessedMessageModel.Configure(builder, tableName)` dla mapowania per moduł i rozszerzenie `InboxOperation.ApplyOnceAsync` stojące za przekazaniami "zastosuj raz" w repozytoriach. `Delivery/` to potok doręczania hosta i zawiera encję `DeliveryMessage` z `DeliveryDbContext` i własnymi migracjami, szew `IIntegrationEventDispatcher` z implementacją `DeliveryDispatcher`, typy `DeliveryRecipient` i `DeliveryRecipientRegistry` stojące za jawną mapą adresatów hosta, zapytania `DeliveryCourier`, `DeliveryWakeSignal` oraz `DeliveryProcessor` rejestrowany przez `AddDeliveryProcessor()`. Wszystkie dziewięć modułów referencuje projekt jako współdzieloną implementację. Nie jest powierzchnią kontaktu, więc moduły nadal rozmawiają wyłącznie przez zdarzenia w `Shared.Integration`, a z `Delivery/` korzysta wyłącznie host.

## Outbox

Diagram pokazuje jedno zdarzenie wędrujące z transakcji modułu produkującego przez outbox, szew publishera, boczne kanały push i rynkowy oraz magazyn doręczeń do transakcji modułu konsumującego.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-messaging-01-outbox-to-inbox.dark.svg">
  <img alt="Diagram: z outboxa do inboxa" src="../../diagrams/backend-messaging-01-outbox-to-inbox.svg">
</picture>

Wszystkie osiem modułów publikujących współdzieli jedną encję [`OutboxMessage`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Outbox/OutboxMessage.cs) i jeden generyczny [`OutboxProcessor<TContext>`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Outbox/OutboxProcessor.cs) z `Shared.Infrastructure`; każdy moduł mapuje encję na własną tabelę przez `OutboxMessageModel.Configure(builder, tableName)` w swojej `OutboxMessageConfiguration` i uruchamia własną instancję procesora. Tabele to `OutboxMessages` (Auctions), `WalletsOutboxMessages`, `InventoryOutboxMessages`, `IdentityOutboxMessages`, `WarehousesOutboxMessages`, `BankingOutboxMessages`, `PawnshopOutboxMessages` i `CasinoOutboxMessages`. Profiles niczego nie publikuje i nie uruchamia `OutboxProcessor`a; referencuje `Shared.Infrastructure` tylko dla inboxa (ADR-012), więc przyszły publikator w tym module zmapowałby jedynie własną tabelę outboxa i zarejestrował własną instancję.

| Kolumna | Typ | Znaczenie |
|---|---|---|
| `Id` | `uuid` | klucz główny, równy `EventId` zdarzenia |
| `Type` | `text` | goła nazwa klasy zdarzenia, klucz do `IntegrationEventTypes` |
| `Content` | `text` | zdarzenie zserializowane przez `System.Text.Json` |
| `CreatedOn` | `timestamptz` | ustawiane na `DateTime.UtcNow` przy tworzeniu wiersza; kolejność odpytywania |
| `ProcessedOn` | `timestamptz`, nullowalna | ustawiane przez `MarkAsProcessed` po udanej publikacji |
| `AttemptCount` | `integer` | startuje od 1; inkrementowane przez `FailedAttempt` |
| `Errors` | `text[]` | jeden komunikat wyjątku na nieudaną próbę, nigdy nie przycinane |
| `IsDead` | `boolean` | ustawiane przez `MarkMessageAsDead`; martwe wiersze są wyłączone z odpytywania |
| `NextAttemptOn` | `timestamptz`, nullowalna | najwcześniejszy czas kolejnej próby, liczony przez `FailedAttempt` |
| `LeasedUntil` | `timestamptz`, nullowalna | 30-sekundowa dzierżawa kuriera; wydzierżawiony wiersz jest pomijany przez każde inne branie aż do wygaśnięcia dzierżawy |

Każda tabela ma też częściowy indeks `IX_{table}_Pending` na `CreatedOn`, filtrowany warunkiem `"ProcessedOn" IS NULL AND NOT "IsDead"`, więc zapytanie brania skanuje tylko niedoręczone wiersze niezależnie od tego, jak duża zrobi się tabela.

Producent nigdy nie publikuje bezpośrednio. Dodaje wiersz do `DbContext`u modułu i zapisuje go razem ze zmianą encji (`CreateAuctionAsync`, `SaveChangesWithOutboxAsync`, `AddUserWithOutboxAsync` oraz warianty inbox-i-outbox wymienione niżej), więc albo oba commitują się razem, albo żaden. Producenci budują wiersz przez `OutboxMessage.From(theEvent)`, które kopiuje `EventId` do `Id`, nazwę typu runtime do `Type`, a zserializowane zdarzenie do `Content`. Jeden wiersz w `src` jest zbudowany ręcznie. `RequestUnlock` w [`FundsLockedEventHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockedEventHandler.cs) z Auctions sam ustawia te same trzy wartości dla `FundsUnlockRequestedEvent`, więc zapisany wiersz niczym nie różni się od zbudowanego przez `From`.

`OutboxProcessor<TContext>` to `BackgroundService` rejestrowany przez wywołanie `Add<Module>Module` każdego modułu publikującego poprzez `AddOutboxProcessor<TContext>(moduleName)` (wszystkie poza Profiles). Jego pętla uruchamia `RunPassAsync`, loguje `Outbox processing cycle failed` przy dowolnym wyjątku i potem czeka na `OutboxWakeSignal<TContext>` modułu najwyżej 3 s przed kolejnym przebiegiem, chyba że przebieg wziął pełną partię 20 wierszy, wtedy następny zaczyna się od razu. Sygnał ustawia `OutboxWakeInterceptor`, `SaveChangesInterceptor` dodawany przez `AddOutboxProcessor` do opcji `DbContext` modułu przez `ConfigureDbContext`, po zakończonym zapisie, który wstawił wiersze outboxa. Zapisy, które tylko modyfikują wiersze, zapisy nieudane i anulowane nie ustawiają niczego. Sygnał to kanał ograniczony do pojemności 1, więc wybudzenia przychodzące w trakcie przebiegu zlewają się w jedno i żadne nie ginie. Zapasowe 3 s pozostaje jedyną pewną drogą dla wierszy do ponowienia, bo żaden commit nie ogłasza, że backoff minął. Jeden przebieg otwiera scope DI, pobiera `DbContext` modułu i bierze do 20 wierszy przez `OutboxCourier.ClaimAsync`. Jeden `UPDATE` ustawia `LeasedUntil = now() + 30 s` na identyfikatorach wybranych podzapytaniem filtrowanym po `ProcessedOn` null, `IsDead` false, `NextAttemptOn` null lub w przeszłości i `LeasedUntil` null lub w przeszłości, uporządkowanym po `CreatedOn`, z `LIMIT 20 FOR UPDATE SKIP LOCKED`, i zwraca wzięte wiersze. Jedno polecenie to jedna niejawna transakcja, więc branie pozostaje bezpieczne za poolingiem transakcyjnym PgBouncera (ADR-007), `SKIP LOCKED` nie pozwala dwóm równoczesnym instancjom wziąć tych samych wierszy, a branie instancji, która padła, po prostu wygasa wraz z dzierżawą. Wzięte wiersze są obsługiwane po kolei. Każdy wiersz przechodzi przez `PublishAsync(Id, Type, Content)` na `IIntegrationEventPublisher` pobranym ze świeżego scope tworzonego dla tej jednej wiadomości. Potem wykonuje się `MarkAsProcessed()`, a przy wyjątku `FailedAttempt(e.Message)`, `MarkMessageAsDead()`, gdy `AttemptCount` przekroczy 5, oraz wpis w logu `Failed to process outbox message {MessageId}`. Od rozdzielenia doręczania (ADR-011) udana publikacja znaczy tylko tyle, że magazyn doręczeń przyjął wiadomość, więc handler konsumenta nie może już obciążyć wiersza producenta. Po tej stronie szwu zostają problemy serializacji i błędy bazy. Inaczej jest, gdy brokera nie da się osiągnąć. `RabbitEventPublisher` rzuca wtedy `TransportUnavailableException`, a procesor zwalnia dzierżawy tego wiersza i wierszy za nim, zapisuje i kończy przebieg, nie doliczając próby żadnemu z nich. Po takim przebiegu procesor ignoruje wybudzenia i czeka pełne 3 s, więc martwy broker jest ponawiany raz na odpytanie, a nie przy każdym commicie. `SaveChangesAsync` wykonuje się po każdej wiadomości, więc jeden zatruty wiersz nie blokuje wierszy za nim. Raz na godzinę przebieg zaczyna się też od `OutboxCourier.CleanupAsync`, które przed braniem kasuje wiersze przetworzone ponad 7 dni temu. Wiersze oczekujące i martwe nie są kasowane nigdy. Każda tabela outboxa przybija własne ustawienia autovacuum migracjami `Tune_Outbox_Autovacuum` (`autovacuum_vacuum_scale_factor = 0.0`, `autovacuum_vacuum_threshold = 1000`). Aktualizacja ustawiająca `ProcessedOn` nigdy nie jest HOT, bo ta kolumna siedzi w predykacie indeksu pending, więc każdy przetworzony wiersz zostawia martwy wpis na początku tego indeksu. Przy domyślnym progu 20 % żywych wierszy retencja czyniła vacuumy coraz rzadszymi i każde branie skanowało coraz dłuższy martwy prefiks (issue #17, pomiary w [performance.md](../performance.md)).

## Doręczanie

Doręczanie to konsumencka połowa podziału wprowadzonego 2026-11-01 (ADR-011). Mapa [`IntegrationEventRecipients`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs) w hoście wymienia dla każdego typu zdarzenia adresatów i ich kolejność. Rejestr jest ścisły, więc typ zdarzenia bez wpisu rzuca `NotSupportedException` zamiast po cichu nie docierać do nikogo. [`DeliveryDispatcher.AcceptAsync`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Delivery/DeliveryDispatcher.cs) odczytuje adresatów i zapisuje po jednym wierszu `DeliveryMessage` na adresata do współdzielonej tabeli `DeliveryMessages`. Dyżurny pomija każdego adresata, który ma już wiersz dla tego samego `MessageId`, a złożony klucz główny `(MessageId, Recipient)` to zabezpieczenie, więc powtórne przekazanie nie wstawia niczego, a zdarzenie bez adresatów (dziś tylko `AuctionActivatedEvent`) jest przyjmowane bez zapisu.

Wiersz odzwierciedla kolumny outboxa (`Type`, `Content`, `CreatedOn`, `ProcessedOn`, `AttemptCount`, `Errors`, `IsDead`, `NextAttemptOn`, `LeasedUntil`) plus `Recipient` i `Position`, indeks adresata w mapie, i ma częściowy indeks `IX_DeliveryMessages_Pending` na `(CreatedOn, Position)` z tym samym filtrem co indeks outboxa. [`DeliveryProcessor`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Delivery/DeliveryProcessor.cs) to jeden sekwencyjny `BackgroundService` w hoście: obudzony przez `DeliveryWakeSignal` albo po zapasowym odpytaniu co 3 s bierze do 20 wymagalnych wierszy przez `DeliveryCourier.ClaimAsync` (to samo polecenie z dzierżawą i `FOR UPDATE SKIP LOCKED` co branie outboxa, uporządkowane po `CreatedOn, Position`), deserializuje zdarzenie przez `IntegrationEventTypes` i woła handler tego jednego adresata, pobrany ze świeżego scope DI. `DeliveryDispatcher.AcceptAsync` ustawia sygnał po swoim `SaveChangesAsync` tylko wtedy, gdy zapisał co najmniej jeden nowy wiersz, a pełna partia od razu zaczyna następny przebieg, jak w outboxie. Sukces to `MarkAsProcessed`; wyjątek to `FailedAttempt` wyłącznie na wierszu tego adresata, z tą samą polityką backoffu i martwych wiadomości co w outboxie, więc upadek jednego adresata ani nie zatrzymuje pozostałych adresatów tej samej wiadomości, ani nie dotyka producenta. Procesor zapisuje `DeliveryMetrics` per adresat i raz na godzinę sprząta własną tabelę z retencją 7 dni. Tabela ma te same ustawienia autovacuum dzięki własnej migracji `Tune_Delivery_Autovacuum`. Zachowanie przybijają testy [`AuctionServer.Shared.Infrastructure.Tests`](../../../Backend/tests/AuctionServer.Shared.Infrastructure.Tests): kolejność z mapy, izolacja upadającego adresata, martwy list per adresat, idempotentne przyjęcie, wyłączność dzierżawy, sprzątanie i wybudzenia.

## Ponowienia i martwe wiadomości

Diagram pokazuje stany jednego wiersza outboxa; wiersz doręczenia przechodzi te same stany, z wywołaniem handlera adresata w miejscu przekazania.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-messaging-02-outbox-message-lifecycle.dark.svg">
  <img alt="Diagram: cykl życia wiadomości outboxa" src="../../diagrams/backend-messaging-02-outbox-message-lifecycle.svg">
</picture>

`FailedAttempt` najpierw inkrementuje `AttemptCount`, a potem ustawia `NextAttemptOn = now + 2^AttemptCount × 5 s`, więc opóźnienia rosną od 20 s; procesor oznacza wiersz jako martwy, gdy `AttemptCount` jest większe niż 5, co następuje przy piątej porażce. Polityka jest identyczna dla wiersza outboxa (nieudane przekazanie) i wiersza doręczenia (nieudany handler).

| Nieudana próba | `AttemptCount` po porażce | Czekanie przed kolejną próbą |
|---|---|---|
| 1. | 2 | 20 s |
| 2. | 3 | 40 s |
| 3. | 4 | 80 s |
| 4. | 5 | 160 s |
| 5. | 6 | brak, wiersz jest oznaczany jako martwy |

Martwy wiersz zachowuje pełną historię `Errors`, a nic w kodzie go nie odtwarza; ożywienie oznacza ręczne wyzerowanie `IsDead`. Osiem tabel outboxa i `DeliveryMessages` można przejrzeć zwykłym zapytaniem, na przykład:

```sql
SELECT "MessageId", "Recipient", "Type", "AttemptCount", "Errors" FROM "DeliveryMessages" WHERE "IsDead";
```

## Inbox

Moduł konsumujący trzyma tabelę `ProcessedMessages` z jedną znaczącą kolumną, `EventId` (klucz główny), plus `ProcessedOn`. Encja żyje raz w [`Shared.Infrastructure/Inbox/ProcessedMessage.cs`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Inbox/ProcessedMessage.cs); każdy moduł mapuje ją na własną tabelę przez `ProcessedMessageModel.Configure`, zachowując `AuctionsProcessedMessages`, `WalletsProcessedMessages`, `InventoryProcessedMessages`, `WarehousesProcessedMessages`, `BankingProcessedMessages`, `PawnshopProcessedMessages`, `CasinoProcessedMessages` i `ProfilesProcessedMessages`. Identity nie konsumuje zdarzeń i nie ma inboxa.

Handler nie odprawia już rytuału czytania dokładnie raz samodzielnie. Przekazuje id zdarzenia i delegat zmiany do `ApplyOnceAsync` swojego repozytorium, jednolinijkowego przekazania do wspólnego rozszerzenia [`InboxOperation`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Inbox/InboxOperation.cs) na `DbContext` modułu ([ADR-012](../adr/012-apply-once-inbox.md)). Operacja:

1. Kończy wcześnie, gdy `EventId` jest już zapisany; ten odczyt używa tokenu wołającego.
2. Uruchamia delegat, który ładuje agregaty, wykonuje zmiany domenowe i może zwrócić jeden `OutboxMessage` z odpowiedzią.
3. Dodaje wiersz `ProcessedMessage` plus opcjonalną odpowiedź i zapisuje wszystko jednym `SaveChangesAsync(CancellationToken.None)`, żeby anulowane żądanie nie przerwało zmiany pieniędzy lub stanu w połowie.
4. Gdy ten zapis upadnie, ponownie czyta inbox i połyka błąd tylko wtedy, gdy `EventId` okazuje się zapisany: wyścig wygrał równoległy duplikat, a przegrana transakcja wycofała się w całości, niezależnie od tego, który indeks unikalny krzyknął pierwszy. Każdy inny błąd bazy propaguje, a wiersz doręczenia ponawia.

| Handler | Moduł | Odpowiedź |
|---|---|---|
| `UserRegisteredEventHandler` | Wallets | brak; bez inboxa, duplikat rzuca `WalletAlreadyExistException`, który handler połyka |
| `BidPlacedEventHandler` | Wallets | brak |
| `FundsLockRequestedEventHandler` | Wallets | `FundsLockedEvent` albo `FundsLockRejectedEvent` |
| `FundsUnlockRequestedEventHandler` | Wallets | brak; brak blokady jest poprawnym wynikiem |
| `AuctionFinishedEventHandler` | Wallets | `AuctionSettledEvent`; wraca przed inboxem, gdy nie ma zwycięzcy |
| `ItemSoldToShopEventHandler` | Wallets | brak |
| `WarehouseEntryLockRequestedEventHandler` | Wallets | `WarehouseEntryLockedEvent` albo `WarehouseEntryLockRejectedEvent` |
| `WarehouseWonEventHandler` | Wallets | `WarehouseSettledEvent`, echo manifestu dla Inventory |
| `ItemLockedEventHandler` | Auctions | `AuctionActivatedEvent` |
| `ItemLockRejectedEventHandler` | Auctions | brak |
| `FundsLockedEventHandler` | Auctions | `BidPlacedEvent`, albo `FundsUnlockRequestedEvent`, gdy aukcja nie jest już `Active` lub `RequestId` odpowiedzi nie pasuje do oferty oczekującej |
| `FundsLockRejectedEventHandler` | Auctions | brak |
| `UserRegisteredEventHandler` | Inventory | brak; pakiet startowy |
| `ItemLockRequestedEventHandler` | Inventory | `ItemLockedEvent` albo `ItemLockRejectedEvent` |
| `AuctionFinishedEventHandler` | Inventory | brak; wraca przed inboxem, gdy jest zwycięzca, w przeciwnym razie odblokowuje przedmiot |
| `AuctionSettledEventHandler` | Inventory | brak |
| `AuctionCancelledEventHandler` | Inventory | brak; brak blokady jest poprawnym wynikiem |
| `WarehouseStockRequestedEventHandler` | Inventory | `WarehouseStockedEvent` |
| `WarehouseSettledEventHandler` | Inventory | brak; mintuje manifest |
| `WarehouseStockedEventHandler` | Warehouses | brak |
| `WarehouseEntryLockedEventHandler` | Warehouses | `FundsUnlockRequestedEvent` dla osieroconej blokady lub niezgodnego `RequestId` |
| `WarehouseEntryLockRejectedEventHandler` | Warehouses | brak; brak uczestnika lub niezgodny `RequestId` są poprawnym wynikiem |
| `LoanRequestedEventHandler` | Wallets | `LoanApprovedEvent` albo `LoanRejectedEvent` |
| `LoanRepaymentRequestedEventHandler` | Wallets | `LoanRepaymentCollectedEvent`, zawsze, nawet dla zerowego pobrania |
| `LoanApprovedEventHandler` | Banking | brak |
| `LoanRejectedEventHandler` | Banking | brak |
| `LoanRepaymentCollectedEventHandler` | Banking | brak |
| `PawnshopPaymentRequestedEventHandler` | Wallets | `PawnshopPaymentCompletedEvent` albo `PawnshopPaymentRejectedEvent` |
| `PawnshopPayoutEventHandler` | Wallets | brak |
| `PawnshopStockRequestedEventHandler` | Inventory | `PawnshopStockedEvent` |
| `PawnshopItemWithdrawnEventHandler` | Inventory | brak, mintuje wycofany przedmiot |
| `PawnshopPaymentCompletedEventHandler` | Pawnshop | brak |
| `PawnshopPaymentRejectedEventHandler` | Pawnshop | brak |
| `PawnshopStockedEventHandler` | Pawnshop | brak |
| `CasinoChipPurchaseRequestedEventHandler` | Wallets | `CasinoChipPurchaseCompletedEvent` albo `CasinoChipPurchaseRejectedEvent` |
| `CasinoCashOutEventHandler` | Wallets | brak |
| `CasinoChipPurchaseCompletedEventHandler` | Casino | brak |
| `CasinoChipPurchaseRejectedEventHandler` | Casino | brak; na zakupie `Expired` odrzucenie to cichy no-op |
| `UserRegisteredEventHandler` | Profiles | brak; profil ze snapshotem nazwy |
| `PlayerLevelledUpEventHandler` | Profiles | brak; nakłada absolutny poziom monotonicznie |

Przegrany wyścig duplikatów to jedyny błąd bazy, który operacja połyka. Handlery prośba-odpowiedź w Wallets nadal łapią w swoich delegatach reguły domenowe, za które odpowiadają, zamieniając je w odpowiedzi odmowne zamiast ponowień (`InsufficientFundsException` i `LockAlreadyExistsException` w blokadach środków i wpisowego), a `FundsUnlockRequestedEventHandler` połyka `LockNotFoundException`, bo brak blokady to poprawny wynik zwrotu. Cała reszta propaguje: brakujący agregat (`AuctionNotFoundException`, `UserWithThisIdDontHaveWallet`, `UserOrItemDoesntExistException`), nieodpowiadana reguła domenowa (`ItemNotLockedException`, `InvalidAuctionStateTransitionException`, `InvalidLoanStateTransitionException`, `InvalidShopStateTransitionException`, `InvalidPurchaseStateTransitionException`), `DbUpdateConcurrencyException` i każde naruszenie unikalności innego indeksu docierają do `DeliveryProcessor`a, gdzie liczą się jako nieudana próba wiersza doręczenia tego jednego adresata. Przed ADR-012 repozytorium traktowało każde naruszenie unikalności przy zapisie inboxa jak przeczytany duplikat, więc prawdziwy konflikt, na przykład druga aktywna blokada środków dla tej samej aukcji, mógł zostać połknięty z listem oznaczonym jako doręczony; teraz propaguje, wychodzi na jaw ścieżką domenową przy ponowieniu (druga blokada środków staje się odpowiedzią odmowną) albo trafia do martwych z zapisanym powodem, gdy konflikt trwa. Zamysł to widoczna porażka: wiadomość, której nie da się zastosować, kończy jako martwa z zapisanym powodem, zamiast zostać pominięta.

## Szew publishera

[`IIntegrationEventPublisher`](../../../Backend/src/AuctionServer.Shared.Integration/Messaging/IIntegrationEventPublisher.cs) ma jedną metodę, `PublishAsync(Guid messageId, string type, string content, CancellationToken token)`, i od rozdzielenia doręczania znaczy ona dokładnie "oddaj wiadomość do doręczenia". Host wybiera transport z sekcji `Messaging` z fail-fast (domyślne jest `InProcess`), a interfejs rozwiązuje do łańcucha dwóch dekoratorów budowanego raz przez prywatną metodę `Decorate`. Zewnętrzny `PushEventPublisher` (ADR-016) czeka na udane przekazanie wewnętrznego, deserializuje wiersz przez `IntegrationEventTypes` i wysyła nudge przez `PushRoutes` (18 z 38 typów zdarzeń ma trasę) do `PushConnections` zainteresowanych użytkowników, logując i połykając każdy błąd routingu, bo wiersz outboxa jest już w drodze. Wewnętrzny `InstrumentedEventPublisher` mierzy przekazanie na meterze `AuctionServer.Messaging` i deleguje do wybranej implementacji ([`MessagingExtensions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/MessagingExtensions.cs)). Transport in-process podaje wywołanie wprost do `IIntegrationEventDispatcher.AcceptAsync`. Transport Rabbit publikuje wiadomość jako trwałą na trwałym exchange'u `auctionserver.events` (metadane we właściwościach AMQP `MessageId` i `Type`, body równe surowemu JSON-owi zdarzenia) i wraca dopiero na confirm publishera od brokera, a usługa tła `RabbitDeliveryConsumer` konsumuje kolejkę z ręcznymi ackami i karmi ten sam `AcceptAsync`, więc oba transporty schodzą się przed doręczaniem. Cztery publiczne zdarzenia aukcyjne (`AuctionActivatedEvent`, `BidPlacedEvent`, `AuctionFinishedEvent` i `AuctionCancelledEvent`, czyli zbiór `MarketEvents` hosta) idą dodatkowo na exchange topic `auctionserver.market`, z nazwą typu zdarzenia jako kluczem routingu oraz tymi samymi właściwościami AMQP i body. Robi to tylko transport Rabbit, a ten exchange konsumują boty rynkowe ([bots/market-feed.md](../bots/market-feed.md)) (ADR-013). Deserializacja przez [`IntegrationEventTypes`](../../../Backend/src/AuctionServer.Shared.Integration/Messaging/IntegrationEventTypes.cs) i wywołania handlerów dzieją się później, w opisanym wyżej `DeliveryProcessor`. `Deserialize` rzuca `NotSupportedException` dla typu, którego nie ma w rejestrze, i `JsonException` dla pustego ładunku, a oba trafiają do `Errors` wiersza doręczenia. `IPublisher` MediatR nie stoi już na ścieżce publikacji. `INotificationHandler<T>` zostaje w modułach jako konwencja handlera, na którą wskazuje mapa adresatów.

Zastąpienie szyny in-process brokerem oznacza jedną nową implementację `IIntegrationEventPublisher`, która wysyła `Type` i `Content` do brokera, plus konsumenta po stronie hosta, który dla przychodzących wiadomości woła ten sam `AcceptAsync`; moduły, ich outboxy, potok doręczania i inboxy zostają bez zmian. Dodanie zdarzenia oznacza dodanie rekordu do właściwego folderu tematycznego w `Events/`, jednej linii do rejestru `IntegrationEventTypes` i jednego wpisu w mapie adresatów; producent buduje wiersz przez `OutboxMessage.From(toZdarzenie)`, które zapisuje gołą nazwę typu w `Type`, więc folder i przestrzeń nazw nigdy nie trafiają do bazy.

## Katalog zdarzeń

| Zdarzenie | Ładunek (poza `EventId`) | Producent | Konsumenci |
|---|---|---|---|
| `UserRegisteredEvent` | `PublicUserId`, `Email`, `Username?` (parametr z wartością domyślną, więc payloady sprzed pola deserializują się do null) | Identity `RegisterCommandHandler`, `RegisterBotCommandHandler` | Wallets, Inventory i Profiles `UserRegisteredEventHandler` |
| `ItemLockRequestedEvent` | `PublicAuctionId`, `PublicItemId`, `SellerUserId` | Auctions `CreateAuctionCommandHandler` | Inventory `ItemLockRequestedEventHandler` |
| `ItemLockedEvent` | `PublicAuctionId`, `PublicItemId`, `ItemName`, `ItemRarity`, `OfficialPrice` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockedEventHandler` |
| `ItemLockRejectedEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockRejectedEventHandler` |
| `AuctionActivatedEvent` | `PublicAuctionId`, `SellerUserId`, `PublicItemId`, `ItemName`, `ItemRarity`, `ItemOfficialPrice`, `CurrentPrice`, `EndsOn` | Auctions `ItemLockedEventHandler` | brak w mapie adresatów; nudge push (ADR-016) i exchange `auctionserver.market` dla botów rynkowych |
| `BidPlacedEvent` | `PublicAuctionId`, `NewWinningUserId`, `PreviousWinningUserId?`, `NewPrice`, `PreviousPrice?` | Auctions `FundsLockedEventHandler` (potwierdzenie oferty) | Wallets `BidPlacedEventHandler` |
| `AuctionFinishedEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId?`, `FinalPrice?` | Auctions `AuctionCloser` | `AuctionFinishedEventHandler` w Wallets i Inventory |
| `AuctionCancelledEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Auctions `AuctionCloser` | Inventory `AuctionCancelledEventHandler` |
| `AuctionSettledEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId`, `FinalPrice` | Wallets `AuctionFinishedEventHandler` | Inventory `AuctionSettledEventHandler` |
| `ItemSoldToShopEvent` | `PublicItemId`, `OwnerUserId`, `Price` | Inventory `SellItemToShopCommandHandler` | Wallets `ItemSoldToShopEventHandler` |
| `FundsLockRequestedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount` | Auctions `PlaceBidCommandHandler` | Wallets `FundsLockRequestedEventHandler` |
| `FundsLockedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockedEventHandler` |
| `FundsLockRejectedEvent` | `PublicAuctionId`, `BidderUserId`, `Reason`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockRejectedEventHandler` |
| `FundsUnlockRequestedEvent` | `PublicAuctionId`, `BidderUserId`; przy zwrotach magazynowych `PublicAuctionId` niesie id magazynu | Auctions `FundsLockedEventHandler` i `AuctionCloser` (dla przeterminowanej oczekującej oferty); Warehouses `LeaveWarehouseWarCommandHandler`, `WarehouseEntryLockedEventHandler` i `WarehouseKeeper` | Wallets `FundsUnlockRequestedEventHandler` |
| `WarehouseStockRequestedEvent` | `PublicWarehouseId`, `Rarities` | Warehouses `WarehouseKeeper` | Inventory `WarehouseStockRequestedEventHandler` |
| `WarehouseStockedEvent` | `PublicWarehouseId`, `Stock` (lista `WarehouseStockItem`) | Inventory `WarehouseStockRequestedEventHandler` | Warehouses `WarehouseStockedEventHandler` |
| `WarehouseEntryLockRequestedEvent` | `PublicWarehouseId`, `UserId`, `Amount` | Warehouses `JoinWarehouseWarCommandHandler` | Wallets `WarehouseEntryLockRequestedEventHandler` |
| `WarehouseEntryLockedEvent` | `PublicWarehouseId`, `UserId`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockedEventHandler` |
| `WarehouseEntryLockRejectedEvent` | `PublicWarehouseId`, `UserId`, `Reason`, `RequestId` (`EventId` prośby, z wartością domyślną) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockRejectedEventHandler` |
| `WarehouseWonEvent` | `PublicWarehouseId`, `WinnerUserId`, `FinalPrice`, `Stock` | Warehouses `WarehouseKeeper` | Wallets `WarehouseWonEventHandler` |
| `WarehouseSettledEvent` | `PublicWarehouseId`, `WinnerUserId`, `Stock` | Wallets `WarehouseWonEventHandler` | Inventory `WarehouseSettledEventHandler` |
| `LoanRequestedEvent` | `PublicLoanId`, `UserId`, `Principal`, `RequiredTurnover` | Banking `CreateLoanCommandHandler` | Wallets `LoanRequestedEventHandler` |
| `LoanApprovedEvent` | `PublicLoanId`, `UserId` | Wallets `LoanRequestedEventHandler` | Banking `LoanApprovedEventHandler` |
| `LoanRejectedEvent` | `PublicLoanId`, `UserId`, `Reason` | Wallets `LoanRequestedEventHandler` | Banking `LoanRejectedEventHandler` |
| `LoanRepaymentRequestedEvent` | `PublicLoanId`, `UserId`, `Amount` | Banking `BankKeeper`, `RepayLoanCommandHandler` | Wallets `LoanRepaymentRequestedEventHandler` |
| `LoanRepaymentCollectedEvent` | `PublicLoanId`, `UserId`, `AmountCollected` | Wallets `LoanRepaymentRequestedEventHandler` | Banking `LoanRepaymentCollectedEventHandler` |
| `PawnshopPaymentRequestedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Amount`, `RequiredTurnover` | Pawnshop `OpenPawnshopCommandHandler`, `BuyBotCommandHandler` | Wallets `PawnshopPaymentRequestedEventHandler` |
| `PawnshopPaymentCompletedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentCompletedEventHandler` |
| `PawnshopPaymentRejectedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Reason` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentRejectedEventHandler` |
| `PawnshopStockRequestedEvent` | `PublicPawnshopId`, `Rarities` | Pawnshop `PawnshopKeeper` | Inventory `PawnshopStockRequestedEventHandler` |
| `PawnshopStockedEvent` | `PublicPawnshopId`, `RequestId`, `Stock` (lista `PawnshopStockItem`) | Inventory `PawnshopStockRequestedEventHandler` | Pawnshop `PawnshopStockedEventHandler` |
| `PawnshopPayoutEvent` | `PublicPawnshopId`, `UserId`, `Amount` | Pawnshop `PawnshopKeeper` | Wallets `PawnshopPayoutEventHandler` |
| `PawnshopItemWithdrawnEvent` | `PublicPawnshopId`, `PublicStockItemId`, `UserId`, `Name`, `Rarity`, `Price` | Pawnshop `WithdrawStockItemCommandHandler` | Inventory `PawnshopItemWithdrawnEventHandler` |
| `CasinoChipPurchaseRequestedEvent` | `PublicPurchaseId`, `UserId`, `Amount` | Casino `PurchaseChipsCommandHandler` | Wallets `CasinoChipPurchaseRequestedEventHandler` |
| `CasinoChipPurchaseCompletedEvent` | `PublicPurchaseId`, `UserId` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseCompletedEventHandler` |
| `CasinoChipPurchaseRejectedEvent` | `PublicPurchaseId`, `UserId`, `Reason` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseRejectedEventHandler` |
| `CasinoCashOutEvent` | `UserId`, `Amount` | Casino `CashOutChipsCommandHandler` | Wallets `CasinoCashOutEventHandler` |
| `PlayerLevelledUpEvent` | `UserId`, `PreviousLevel`, `NewLevel`, `RewardAmount` | Wallets `WalletDbContext.SaveChangesAsync`, które drenuje oczekujące awanse portfela do wierszy outboxa przed zapisem bazowym | Profiles `PlayerLevelledUpEventHandler` |

## Decyzje

- Encja outboxa i jej procesor żyją raz, w `AuctionServer.Shared.Infrastructure`, a każdy moduł publikujący mapuje własną tabelę i uruchamia własną instancję, a od 2026-11-01 żyją tam też encja inboxa i jej operacja "zastosuj raz", przy czym każdy moduł konsumujący zachowuje własną tabelę; `Shared.Integration` pozostaje assembly z samymi kontraktami, bez zależności od EF Core (zobacz [ADR-002](../adr/002-transactional-outbox-and-inbox.md), [ADR-010](../adr/010-shared-outbox-infrastructure.md) i [ADR-012](../adr/012-apply-once-inbox.md)). Profiles konsumuje bez publikowania i niesie wyłącznie tabelę inboxa.
- Publisher to szew z dwoma transportami; od 2026-11-01 transport i doręczanie to osobne role, adresaci i ich kolejność mieszkają w jawnej mapie hosta, a ponowienia z martwymi listami żyją per adresat w magazynie doręczeń, i właśnie dlatego transport RabbitMQ wylądował 2026-11-04 bez dotykania żadnego modułu (zobacz [ADR-003](../adr/003-in-process-event-bus-before-rabbitmq.md), [ADR-011](../adr/011-delivery-dispatcher.md) i [ADR-013](../adr/013-rabbitmq-transport.md)).
- Handlery celowo wypuszczają nieoczekiwane wyjątki, więc wiadomość, której nie da się zastosować, staje się martwym wierszem z historią błędów, a nie cichym pominięciem.

## Powiązane dokumenty

- [README.md](README.md) - przegląd backendu, uruchomienie, konfiguracja, testy.
- [../ARCHITECTURE.md](../ARCHITECTURE.md) - trzy przepływy aukcji jako diagramy sekwencji.
- [auctions.md](auctions.md), [wallets.md](wallets.md), [inventory.md](inventory.md), [identity.md](identity.md), [warehouses.md](warehouses.md), [banking.md](banking.md), [pawnshop.md](pawnshop.md), [casino.md](casino.md) - producenci i konsumenci per moduł.
- [../adr/002-transactional-outbox-and-inbox.md](../adr/002-transactional-outbox-and-inbox.md), [../adr/003-in-process-event-bus-before-rabbitmq.md](../adr/003-in-process-event-bus-before-rabbitmq.md), [../adr/011-delivery-dispatcher.md](../adr/011-delivery-dispatcher.md), [../adr/012-apply-once-inbox.md](../adr/012-apply-once-inbox.md) - ADR-y o komunikatach.
