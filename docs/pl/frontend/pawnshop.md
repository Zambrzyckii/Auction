# Lombard: lokal, urzędnicy i zapas

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/pawnshop.md](../../en/frontend/pawnshop.md)

Lombard to jedna strona, na której gracz kupuje lokal, zatrudnia bota urzędnika i obserwuje jego zapas, a scena canvas odgrywa to, o czym mówią polle. Urzędnicy to wiersze obsługiwane przez `PawnshopKeeper` hosta, a nie skryptowe boty rynkowe z [bots/README.md](../bots/README.md). Ten rozdział opisuje poll lombardu i znaczenie 404 na nim, trzy prechecki, sekcje bota i zapasu oraz scenę, która inscenizuje zmiany. Endpointy opisuje [backend/pawnshop.md](../backend/pawnshop.md).

## Przegląd

| Trasa | Komponent | Woła |
|---|---|---|
| `pawnshop` | `Pawnshop` | `GET /api/pawnshop`, `GET /api/pawnshop/offers`, `GET /api/wallets/{userId}`, `POST /api/pawnshop`, `POST /api/pawnshop/bot`, `POST /api/pawnshop/stock/{id}/withdraw` |

Strona i jej dwie sekcje leżą w [`features/pawnshop/`](../../../Frontend/src/app/features/pawnshop), a trasa stoi za guardem z tekstem paska `Pawnshop`, patrz [navigation.md](navigation.md). Prechecki i rytm pollingu są w [`pawnshop-rules.ts`](../../../Frontend/src/app/features/pawnshop/pawnshop-rules.ts). [`Pawnshop`](../../../Frontend/src/app/features/pawnshop/pawnshop.ts) jest właścicielem żądań i przekazuje dane w dół. [`BotSection`](../../../Frontend/src/app/features/pawnshop/bot-section.ts) i [`StockSection`](../../../Frontend/src/app/features/pawnshop/stock-section.ts) wysyłają własne akcje i emitują `changed`, które strona zamienia na odświeżenie pollera lombardu.

## Polling

Stronę zasilają trzy żądania.

| Żądanie | Rytm | Odświeżane wcześniej przez |
|---|---|---|
| `GET /api/pawnshop` | `pawnshopPollMs`, 2 sekundy, gdy status to `PendingPayment` albo zakup bota czeka, w przeciwnym razie 5 sekund | `PawnshopChanged` |
| `GET /api/wallets/{userId}` | 5 sekund (`WALLET_POLL_MS`) | `WalletChanged` |
| `GET /api/pawnshop/offers` | raz, bez pollingu | |

Szybszy rytm towarzyszy dwóm płatnościom rozliczanym sagą, więc strona łapie potwierdzenie w ciągu 2 sekund. Poller lombardu ma typ `PawnshopState`, czyli DTO albo napis `'none'`. 404 z endpointu lombardu zamienia się w `'none'`, zanim dotrze do pollera, więc oznacza, że gracz nie ma jeszcze lombardu, a nie błąd. Każdy inny błąd trafia do pollera jak zwykle. Poll portfela nie ponawia 404 w czasie zakładania portfela, inaczej niż strona portfela, patrz [inventory-and-wallet.md](inventory-and-wallet.md). Żądanie ofert zapisuje swój komunikat błędu w `offersError`, a szablon pokazuje go w miejscu tabeli poziomów.

## Kupno lokalu

`showsBuy` rysuje przycisk Buy premises dla `'none'` i dla lombardu `Rejected`, więc odrzucony zakup można ponowić. `buyProblem` zwraca `Loading…`, dopóki nie dotrą oferty i portfel, a potem uruchamia `premisesProblem`.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | `lifetimeTurnover` jest poniżej `premisesRequiredTurnover` | `Needs lifetime turnover X, you have Y` |
| 2 | `premisesPrice` jest powyżej `availableFunds` | `Not enough funds on account` |

Oba sprawdzenia odzwierciedlają hosta, a reguła obrotu jest wolniejsza, bo host odrzuca ją później przez sagę. `buyPremises` wysyła żądanie bez ciała i odświeża poller lombardu. Strona pokazuje wtedy `Payment pending…`, dopóki status to `PendingPayment`, a odrzucony lombard wypisuje swoje `rejectionReason`. Strona przekazuje też scenie `canBuy`, czyli `buyProblem() === null`.

## Sekcja bota

Lombard `Active` renderuje [`BotSection`](../../../Frontend/src/app/features/pawnshop/bot-section.ts). Pokazuje bieżącego bota z jego rzadkością, interwałem pojawiania się i stopą wypłaty, odliczanie do `nextSpawnOn` oparte na `timeLeft` i wspólnym `clock` oraz `Buying NAME…`, gdy ustawione jest `pendingBotTierName`. `rejectionReason` na aktywnym lombardzie to powód nieudanego zakupu bota i sekcja też go wypisuje.

Lista ulepszeń to `upgrades` computed strony, budowany przez `upgradeOptions`.

| Warunek | Dlaczego |
|---|---|
| lombard jest `Active` i nie ma oczekującego bota | naraz może trwać jeden zakup bota |
| rzadkość poziomu jest ściśle wyższa niż obecnego bota | drabinka to `Common`, `Rare`, `Epic`, `Legendary`, a lombard bez bota zaczyna poniżej `Common`, więc kwalifikuje się każdy poziom |
| cena poziomu nie przekracza `availableFunds` | oferowane są tylko poziomy, na które gracza stać |

`buyBot` wysyła `{ tierName }` bez własnego prechecku, bo lista jest już przefiltrowana, a przycisk jest wyłączony tylko na czas żądania. Backend opisuje wymieniany bot jako zlew w [backend/pawnshop.md](../backend/pawnshop.md).

## Sekcja zapasu

[`StockSection`](../../../Frontend/src/app/features/pawnshop/stock-section.ts) rysuje tabelę zapasu z `ItemTile` w każdym wierszu, kafelek opisuje [inventory-and-wallet.md](inventory-and-wallet.md). Kolumna Payout to `stockPayout`, cena razy `payoutRate` przedmiotu zaokrąglona do dwóch miejsc, co odzwierciedla zaokrąglenie własnej wypłaty hosta. Kolumna Sells odlicza do `sellAfter` dla przedmiotów `InStock` i pokazuje `resolvedOn` dla pozostałych.

`withdrawBlockReason` pilnuje przycisku Withdraw w dwóch krokach.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | status nie jest `InStock` | `Stock item is no longer in stock` |
| 2 | `now` jest w granicach `WITHDRAW_MARGIN_MS`, 2 sekund, od `sellAfter` albo później | `The withdrawal window for this stock item has closed` |

Margines zamyka przycisk tuż przed automatyczną sprzedażą. To, że chroni żądanie przed wyścigiem z keeperem, jest założeniem, kod definiuje tylko stałą. Udana wypłata ustawia komunikat `The item reaches your inventory in a few seconds`, bo host tworzy przedmiot przez sagę, i odświeża poller lombardu.

## Scena

[`PawnshopScene`](../../../Frontend/src/app/pixel/pawnshop/pawnshop-scene.ts) przyjmuje poll lombardu, oferty, listę ulepszeń i `canBuy`. Ładuje arkusz `pawnshop-skin` i swój pokój canvas na żądanie przez `RoomHost`, tak jak scena banku, patrz [canvas-scenes.md](canvas-scenes.md) i [design-system.md](design-system.md). Scena nie liczy żadnej reguły lombardu. Dostaje odpowiedzi i je rysuje.

`PawnshopStage` pamięta poprzedni poll, a `shopSteps` w [`pawnshop-watch.ts`](../../../Frontend/src/app/pixel/pawnshop/pawnshop-watch.ts) zamienia różnicę na kroki.

| Krok | Znaczenie |
|---|---|
| `snap` | pokój ustawia lombard bez opowieści, dla pierwszego pollu i zwykłych zmian |
| `paying`, `opened`, `rejected` | zakup lokalu i jego wynik |
| `hiring`, `workerHired`, `workerRejected` | zakup bota, jego przybycie albo odmowa |
| `itemDelivered`, `itemWithdrawn`, `itemSold` | zapas, który się pojawił, zniknął przez wypłatę albo został sprzedany z wypłatą |

Pierwszy poll staje się tylko migawką, więc ponowne otwarcie strony niczego nie odtwarza. Rodzaje z `STAGED_KINDS` (`opened`, `rejected`, `workerHired` i `workerRejected`) to te, dla których etap wstrzymuje stronę. Gdy któryś gra, ustawiona jest klasa hosta `staging`, a [`_pawnshop.scss`](../../../Frontend/src/app/pixel/skin/_pawnshop.scss) ukrywa linie aktywnego i odrzuconego lombardu, problem lokalu, przycisk Buy premises, sekcję bota i sekcję zapasu przez `visibility: hidden`, tylko gdy gracz nie ma preferencji ograniczonego ruchu. Każde `onReveal` z pokoju zdejmuje jeden wpis z kolejki, a wstrzymanie kończy się, gdy nie zostaje żaden wpis wystawiany. Ukryte canvas albo zgłoszenie `onIdle` przez pokój kończy je od razu, ograniczony ruch nigdy go nie zaczyna, a watchdog `STAGE_WATCHDOG_MS`, 14 sekund, zwalnia je w pozostałych przypadkach. W odróżnieniu od wstrzymania wyniku w [casino.md](casino.md), które trzyma pokazywane wartości w samej stronie, to ukrywa tekst w skinie.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - pollery, `PawnshopChanged` i `actionState` używane tutaj.
- [canvas-scenes.md](canvas-scenes.md) - łańcuch rozruchu i `RoomHost` za sceną.
- [../backend/pawnshop.md](../backend/pawnshop.md) - endpointy, drabinka botów i keeper.
