# Magazyny: wojny, zaproszenia i plac wojny

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/warehouses.md](../../en/frontend/warehouses.md)

Wojna magazynów to lobby, które się zapełnia, krótka faza licytacji ze stałymi przyciskami podbicia i rozliczenie, które oddaje ukryte przedmioty ostatniemu liderowi. Klient ma na to trzy strony, listę z zaproszeniami, szczegóły, w których gracz dołącza i podbija, oraz historię gracza, a do tego jedną scenę canvas na stronie szczegółów. Ten rozdział opisuje strony, prechecki odzwierciedlające hosta, sposób, w jaki klient zauważa odrzuconą opłatę wejściową, i plac wojny. Endpointy opisuje [backend/warehouses.md](../backend/warehouses.md), a zaproszenia [backend/profiles.md](../backend/profiles.md).

## Przegląd

| Trasa | Komponent | Woła |
|---|---|---|
| `warehouses` | `WarehouseList` | `GET /api/warehouses?limit=20`, `GET /api/profiles/warehouse-invites`, `POST /api/profiles/warehouse-invites/{id}/decline` |
| `warehouses/mine` | `WarehouseHistory` | `GET /api/warehouses/mine` |
| `warehouses/:id` | `WarehouseDetail` | `GET /api/warehouses/{id}`, `GET /api/wallets/{userId}`, `GET /api/profiles/me`, `POST /api/warehouses/{id}/join`, `POST /api/warehouses/{id}/leave`, `POST /api/warehouses/{id}/bids`, `POST /api/profiles/warehouse-invites` |

Komponenty leżą w [`features/warehouses/`](../../../Frontend/src/app/features/warehouses), a prechecki w [`warehouse-rules.ts`](../../../Frontend/src/app/features/warehouses/warehouse-rules.ts). Wszystkie trzy trasy stoją za guardem z tekstem paska `Storage yard`, a `warehouses/mine` jest zadeklarowane przed `warehouses/:id`, patrz [navigation.md](navigation.md).

## Lista i zaproszenia

[`WarehouseList`](../../../Frontend/src/app/features/warehouses/warehouse-list.ts) odpytuje wojny co 5 sekund, a zaproszenia co 10 sekund. Wojny odświeżają się wcześniej na `WarehouseChanged`. Poller zaproszeń nie ma haka push, więc nowe zaproszenie pojawia się w ciągu jednego pollu. Tabela daje każdemu wierszowi poziom, status, wycenę, opłatę wejściową, bieżącą cenę, liczbę przedmiotów, graczy i komórkę czasu, która odlicza do startu licytacji dla wojny `Open` i do końca okna podbić dla `Bidding`. `UnitNumberPipe` z [`pixel/warehouse/`](../../../Frontend/src/app/pixel/warehouse) wyprowadza z id wojny trzycyfrowy numer boksu dla atrybutu `data-unit`, który [`_warehouses.scss`](../../../Frontend/src/app/pixel/skin/_warehouses.scss) drukuje jako `UNIT` i numer.

Poller zaproszeń zapisuje każdego zapraszającego w cache nazw profili przez `remember`, patrz [data-flow.md](data-flow.md). `activeInvites` ukrywa zaproszenia, których `expiresOn` minęło, porównując ze wspólnym `clock`, więc zaproszenie znika po wygaśnięciu bez czekania na kolejny poll. `decline` wysyła żądanie do endpointu odrzucenia i odświeża poller zaproszeń. Przyjęcie nie jest osobnym wywołaniem, link otwiera wojnę, a gracz dołącza zwykłym dołączeniem.

## Szczegóły

[`WarehouseDetail`](../../../Frontend/src/app/features/warehouses/warehouse-detail.ts) czyta id wojny z migawki trasy, patrz [navigation.md](navigation.md), i uruchamia dwa pollery oraz jedno pojedyncze żądanie.

| Źródło | Rytm | Odświeżane wcześniej przez |
|---|---|---|
| wojna | `warehousePollMs`, 1 sekunda, gdy status to `Bidding`, w przeciwnym razie 2,5 sekundy | `WarehouseChanged`, filtrowane przez `idMatches('warehouseId', id)` |
| portfel | 5 sekund | `WalletChanged` |
| `GET /api/profiles/me` | raz, dla znajomych, którzy wypełniają listę zaproszeń | |

Szybki rytm pasuje do okna podbić, które host domyślnie ustawia na 10 sekund, patrz tabela konfiguracji w [backend/warehouses.md](../backend/warehouses.md). Filtr po id chroni stronę przed push cudzej wojny, a portfel nie jest filtrowany. Efekt zatrzymuje oba pollery, gdy status to `Settled` albo `Cancelled`, bo potem nic się nie zmienia. Każda akcja kończy się `refreshBoth`, które odświeża wojnę i portfel.

### Dołączanie i wychodzenie

`joinProblem` zwraca `Loading…`, dopóki nie dotrą wojna i portfel, a potem uruchamia `joinBlockReason`.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | status nie jest `Open` | `Warehouse war is not open, current status: X` |
| 2 | odliczanie do licytacji już się skończyło | `Bidding countdown has already finished` |
| 3 | gracz już dołączył | `User already joined this warehouse war` |
| 4 | `players` osiągnęło `maxPlayers` | `Warehouse war lobby is full` |
| 5 | `availableFunds` jest poniżej `entryFee` | `Not enough funds on account` |

Przycisk Join jest rysowany tylko dla gracza, który jeszcze nie dołączył. `canLeave` pozwala na Leave uczestnikowi wojny `Open`, której odliczanie się nie skończyło. Strona pokazuje `Confirming your entry fee…`, gdy `participantState` to `PendingLock`, bo dołączony gracz zajmuje miejsce, zanim host potwierdzi opłatę. Z tego samego powodu licznik głów brzmi `players/maxPlayers including unconfirmed`.

### Odrzucona opłata wejściowa

Host usuwa uczestnika, którego blokada opłaty została odrzucona, a szczegóły nie mają pola, które by to mówiło. Klient wnioskuje to z własnej osi czasu. `join` zapisuje `Date.now()` w `joinedAt`, a poll wojny zapisuje czas każdego załadowania w `warLoadedAt`. `rejectedEntry` jest prawdą, gdy załadowanie nastąpiło po dołączeniu, wojna nadal jest `Open`, a gracz nie jest uczestnikiem, czyli reguła `entryRejected`. Strona wypisuje wtedy `Your entry was not confirmed, most likely not enough funds`. Tekst mówi most likely, bo klient nie widzi powodu. Porównanie czasu chroni przed wywołaniem komunikatu przez załadowanie, które skończyło się przed odpowiedzią na dołączenie. `leave` zeruje `joinedAt`.

### Podbijanie

Podczas `Bidding` strona rysuje jeden przycisk na każdy wpis `increments`, które wojna dostaje z poziomu. `raiseBlockReason` pilnuje każdego przycisku po kolei.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | status nie jest `Bidding` | `Warehouse war is not in bidding, current status: X` |
| 2 | `biddingEndsOn` minęło | `Raise window has already closed` |
| 3 | gracz nie jest uczestnikiem | `User is not a participant of this warehouse war` |
| 4 | `participantState` nie jest `Active` | `Entry fee is not confirmed yet` |
| 5 | gracz jest liderem | `Current leader cannot raise own bid` |
| 6 | podbicia nie ma w `increments` | `Increment is not allowed for this tier` |
| 7 | `currentPrice` plus podbicie przekracza `entryFee` | `Raise would exceed the entry fee budget` |

Każdy przycisk jest wyłączany według własnego wyniku, ale tekst powodu pod rzędem liczy się tylko dla pierwszego podbicia, więc może wyjaśniać wyłączony pierwszy przycisk i milczeć o późniejszym. Pasek budżetu pokazuje `currentPrice` względem `entryFee`, bo opłata wejściowa jest budżetem gracza na wojnę. Strona mówi też graczowi `You are leading` albo `Someone else leads`.

### Zapraszanie

Gdy lista znajomych nie jest pusta, otwarta wojna pokazuje select ze znajomymi i przycisk Invite, który wysyła `{ friendUserId, publicWarehouseId }` i ustawia komunikat `Invite sent`. Znajomi pochodzą z jednego wywołania `GET /api/profiles/me`, a porażka zostawia listę pustą. Select jest polem Signal Forms.

### Rozliczenie

Wojna `Settled` mówi liderowi `You won, the items reach your inventory in a few seconds`, a innemu uczestnikowi `Your entry fee is being refunded`, bo przedmioty i zwroty idą przez sagi. Szczegóły niosą wtedy `manifest`, a strona wypisuje go z `ItemTile` w każdym wierszu. Każda wojna z `cancellationReason` wypisuje go.

## Historia

[`WarehouseHistory`](../../../Frontend/src/app/features/warehouses/warehouse-history.ts) odpytuje `GET /api/warehouses/mine` co 10 sekund i odświeża się wcześniej na `WarehouseChanged`, którego `warehouseId` jest jedną z wypisanych wojen (`idIn`). `warOutcome` zamienia wiersz w jedno słowo.

| Status | Wynik |
|---|---|
| `Settled` i gracz jest liderem | `won` |
| `Settled` w pozostałych przypadkach | `lost` |
| `Cancelled` | `cancelled` |
| każdy inny | `running` |

Wiersz pokazuje też `cancellationReason`, a link Detail wraca do strony wojny.

## Plac wojny

[`WarScene`](../../../Frontend/src/app/pixel/warehouse/war-scene.ts) przyjmuje status, graczy, flagę lidera, cenę, zakres wyceny i manifest ze szczegółów. Jego `warMove` w [`war-watch.ts`](../../../Frontend/src/app/pixel/warehouse/war-watch.ts) porównuje każdą migawkę z poprzednią i nazywa dwa ruchy, `raise`, gdy status zostaje `Bidding`, a cena rośnie, oraz `settle`, gdy status staje się `Settled`. Plac odpowiada na podbicie okrzykiem dodanej kwoty, a na rozliczenie drzwiami, które się otwierają, a `warPhase` mapuje status i flagę lidera na `open`, `bidding`, `won` albo `lost`.

Scena startuje przez `bootStreet` bezpośrednio z własnymi obserwatorami, a nie przez `RoomHost`, patrz [canvas-scenes.md](canvas-scenes.md). Wiersze tabeli manifestu pozostają ukryte, dopóki scena nie ustawi klasy hosta `lit`, w [`_war.scss`](../../../Frontend/src/app/pixel/skin/_war.scss), więc gracz widzi przedmioty po otwarciu drzwi. Watchdog `LIT_WATCHDOG_MS`, 4 sekundy, ustawia ją, gdy drzwi nigdy nie zgłoszą otwarcia, a ukryte canvas, ograniczony ruch albo strona otwarta na już rozliczonej wojnie ustawiają ją od razu.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - pollery, filtrowane odświeżenie `WarehouseChanged` i cache nazw profili.
- [profiles.md](profiles.md) - znajomi, których wypisuje select zaproszeń.
- [canvas-scenes.md](canvas-scenes.md) - jak startuje plac wojny.
- [../backend/warehouses.md](../backend/warehouses.md) - cykl życia wojny, stany uczestnika i keeper.
