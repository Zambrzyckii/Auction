# Inventory i wallet: pokój gracza

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/inventory-and-wallet.md](../../en/frontend/inventory-and-wallet.md)

Inventory i wallet to dwie strony budynku, który klient nazywa "Your room", patrz tabela pasków budynku w [navigation.md](navigation.md). Pierwsza wypisuje przedmioty gracza i pozwala je wytwarzać oraz sprzedawać, druga pokazuje trzy liczby z portfela gracza. Ten rozdział opisuje obie strony, warsztat animujący wytwarzanie, biurko portfela i drabinkę poziomów za taśmą biurka. Endpointy opisują [backend/inventory.md](../backend/inventory.md) i [backend/wallets.md](../backend/wallets.md).

## Przegląd

| Trasa | Komponent | Plik | Woła |
|---|---|---|---|
| `inventory` | `Inventory` | [`features/inventory/inventory.ts`](../../../Frontend/src/app/features/inventory/inventory.ts) | `GET /api/inventory`, `POST /api/inventory/craft`, `POST /api/inventory/{id}/sell` |
| `wallet` | `Wallet` | [`features/wallet/wallet.ts`](../../../Frontend/src/app/features/wallet/wallet.ts) | `GET /api/wallets/{userId}` |

Obie trasy stoją za guardem. Żadna nie ma pliku `*-rules.ts`, te nieliczne reguły, których potrzebują, leżą w komponencie albo w ramce pixel obok sceny, którą sterują.

## Inventory

`Inventory` odpytuje `GET /api/inventory` co 5 sekund (`POLL_MS`) i nie ma haka push, więc zmiana z innej strony pojawia się w ciągu jednego pollu. Host odfiltrowuje z tej listy sprzedane i zużyte przedmioty ([backend/inventory.md](../backend/inventory.md)), więc półka zawiera przedmioty `Available` i `LockedForAuction`. Strona trzyma sygnał `selection` z id zaznaczonymi przez gracza, a `selectedItems` wyszukuje je w ostatnim pollu, więc id, które zniknęło z listy, przestaje się liczyć.

### Wytwarzanie

`canCraft` to precheck dla `POST /api/inventory/craft` i przepuszcza przycisk tylko wtedy, gdy spełnione są trzy warunki.

| Warunek | Dlaczego |
|---|---|
| zaznaczone są dokładnie 3 przedmioty | host wymaga trzech składników |
| wszystkie trzy mają tę samą rzadkość | przedmiot powstaje z jednego poziomu w następny |
| wszystkie trzy są `Available` i żaden nie jest `Legendary` | host odrzuca zablokowane przedmioty i składniki Legendary |

`craft` wysyła id jako `ingredientsIds` przez własny `actionState`, `crafting`. Po sukcesie czyści zaznaczenie i ustawia komunikat `Crafted. The new item appears in the list shortly.` Żądanie odpowiada id nowego przedmiotu, ale strona go nie używa. Nowy przedmiot trafia na półkę przy następnym pollu.

### Sprzedaż

`sell` wysyła `POST /api/inventory/{id}/sell` przez drugi `actionState`, `sale`. Przycisk Sell to shop jest włączony tylko dla przedmiotu `Available`. Po sukcesie id znika z zaznaczenia, a komunikat mówi `Sold to the shop. The funds arrive in a few seconds.` Pieniądze księguje Wallets po zdarzeniu, patrz [backend/inventory.md](../backend/inventory.md), a strona portfela pokazuje je przy swoim następnym pollu.

### Półka i warsztat

Strona składa pięć elementów warstwy [`pixel/inventory/`](../../../Frontend/src/app/pixel/inventory) i sama zachowuje logikę żądań.

| Element | Rola |
|---|---|
| `Workshop` | scena stołu, przyjmuje `items`, `picked`, `pending` i `ready`, emituje `takeOff` z id przedmiotu i wyświetla przycisk Craft ze strony |
| `ShelfSort` | kontrolka sortowania z kluczami Rarity, Price, Name i Status, każdy z naturalnym kierunkiem |
| `SortItemsPipe` | sortuje półkę według klucza i kierunku, które wystawia `ShelfSort` |
| `BenchFitPipe` | gdy stół jest otwarty, mówi, dlaczego karta nie może wejść na taśmę, `On auction`, `Top rarity`, `Needs {rarity}` albo `Belt is full` |
| `DropOnce` | dyrektywa, która dodaje klasę `dropped` po zakończeniu animacji `x-drop` karty |

Strona nigdy nie mówi warsztatowi, czy wytworzenie się udało. `Workshop` wnioskuje to z dwóch wejść, które już ma. W `craftOutcome` z [`craft-watch.ts`](../../../Frontend/src/app/pixel/inventory/craft-watch.ts) opadnięcie `pending` z true na false przy teraz pustym zaznaczeniu oznacza sukces, a opadnięcie przy nadal wypełnionym zaznaczeniu oznacza porażkę. Działa to, bo `craft` czyści zaznaczenie tylko w callbacku sukcesu. Nazwa i rzadkość wytworzonego przedmiotu pokazane przez warsztat są wyprowadzane lokalnie przez `nextRarity`, a `landedId` znajduje prawdziwy nowy przedmiot na półce przez porównanie id sprzed i po. Warsztat ładuje scenę dynamicznym importem w [`workshop.ts`](../../../Frontend/src/app/pixel/inventory/workshop.ts). Gdy scena nie może ruszyć (`canRunScene`) albo jest poza ekranem, wynik odsłania się od razu bez animacji (`viaScene`).

## Wallet

`Wallet` odpytuje `GET /api/wallets/{userId}` co 5 sekund i odświeża się wcześniej na `WalletChanged`, patrz [data-flow.md](data-flow.md). Host odpowiada 404, dopóki portfel nie powstanie ze zdarzenia rejestracji, czyli przypadek provisioningu opisany tam. Tutaj loader owija żądanie w RxJS `retry` z funkcją `delay`. 404 czeka `PROVISIONING_RETRY_MS` i próbuje ponownie do `PROVISIONING_WINDOW_MS` po utworzeniu strony, a każdy inny błąd, albo 404 po tym oknie, trafia do pollera. Do pierwszej odpowiedzi strona mówi `Setting up your wallet…`.

Szablon zawiera `WalletDesk` i tabelę z `Available funds`, `Locked funds` i `Lifetime turnover`. Host biurka ma `aria-hidden`, tabela nie.

### Biurko portfela

[`WalletDesk`](../../../Frontend/src/app/pixel/wallet/wallet-desk.ts) rysuje portfel jako pięć warstw canvas, `room`, `tape`, `machine`, `box` i `cash`, przez wspólny `RoomHost`. Kod sceny ładuje się dynamicznym importem. Trzy z warstw śledzą po jednym polu.

| Warstwa | Pole | Widoczny efekt |
|---|---|---|
| `cash` | `availableFunds` | przełącza `data-m` przy zmianie wartości, ustawia atrybut hosta `data-cash="empty"` przy zerze |
| `box` | `lockedFunds` | przełącza `data-m` przy zmianie wartości, ustawia atrybut hosta `data-open`, gdy nic nie jest zablokowane |
| `tape` | `lifetimeTurnover` | przełącza `data-m` przy zmianie wartości, drukuje linie poziomu |

`changedLayers` porównuje każdy nowy portfel z poprzednim, a `nextFlip` przełącza `data-m` między `a` i `b`, tym samym wzorcem co wiersze listy aukcji w [auctions.md](auctions.md).

### Drabinka poziomów

Taśma drukuje poziom gracza na podstawie obrotu. Liczy go [`level-ladder.ts`](../../../Frontend/src/app/pixel/wallet/level-ladder.ts), a `tapeLines` w [`tape-lines.ts`](../../../Frontend/src/app/pixel/wallet/tape-lines.ts) zamienia go na linie, czyli obecny poziom i jego próg, następny poziom, obrót do zdobycia, nagrodę za następny poziom i pasek procentowy, albo `TOP LEVEL` na szczycie.

| Reguła | Wartość |
|---|---|
| obrót, od którego zaczyna się poziom n | 1000 razy n do kwadratu (`levelTurnover`) |
| nagroda za osiągnięcie poziomu n | 10 razy n do kwadratu (`levelReward`) |
| najwyższy poziom | 100 (`MAX_LEVEL`) |

To stałe z `PlayerLevels` opisanego w [backend/wallets.md](../backend/wallets.md), skopiowane do klienta. Klient nie ma na nie endpointu. Wzór progu istnieje dwa razy, w `level-ladder.ts` i w `playerXp` z `hub-rules.ts` dla paska postępu w hubie, a wzór nagrody też dwa razy, w `level-ladder.ts` i w `rewardBetween` z `meter-rules.ts` dla efektu awansu. `MAX_LEVEL` jest zadeklarowane zarówno w `level-ladder.ts`, jak i w `hub-rules.ts`. Zmiana drabinki na hoście wymaga ręcznej aktualizacji wszystkich tych miejsc.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - polling, ponowienia provisioningu i odświeżenie portfela z push.
- [navigation.md](navigation.md) - HUD w hubie, który czyta ten sam portfel.
- [auctions.md](auctions.md) - gdzie przedmioty Available są wystawiane na sprzedaż.
- [../backend/inventory.md](../backend/inventory.md) - reguły przedmiotów, wytwarzanie i sprzedaż.
- [../backend/wallets.md](../backend/wallets.md) - pola portfela, obrót i drabinka poziomów.
