# Aukcje: lista, szczegóły, formularz wystawienia i moje aukcje

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/auctions.md](../../en/frontend/auctions.md)

Widoki aukcji to część klienta, z której gracze korzystają najczęściej. Pokazują otwarte loty, przyjmują oferty, wystawiają przedmiot na sprzedaż i śledzą własne aukcje gracza. Ten rozdział opisuje cztery strony, szybką ofertę na liście, potwierdzenie oferty na stronie szczegółów, formularz wystawienia z szybkim wystawieniem oraz plik reguł, który wszystkie dzielą. Endpointy, które wołają, opisuje [backend/auctions.md](../backend/auctions.md), a polling i push za nimi [data-flow.md](data-flow.md).

## Przegląd

Strony leżą w [`features/auctions/`](../../../Frontend/src/app/features/auctions). Każda renderuje `HallNav`, czyli linki Lots, My auctions i List an item, z [`pixel/auctions/`](../../../Frontend/src/app/pixel/auctions) i przekazuje dane ramkom pixel, zgodnie z konwencją z [README.md](README.md).

| Trasa | Komponent | Woła |
|---|---|---|
| `auctions` | `AuctionList` | `GET /api/auctions?limit=50`, `POST /api/auctions/{id}/bid` |
| `auctions/:id` | `AuctionDetail` | `GET /api/auctions/{id}`, `GET /api/auctions/{id}/bids`, `POST /api/auctions/{id}/bid` |
| `auctions/new` | `CreateAuction` | `GET /api/inventory`, `POST /api/auctions` |
| `auctions/mine` | `MyAuctions` | `GET /api/auctions/mine` |

Lista i szczegóły są publiczne, pozostałe dwie strony stoją za guardem, patrz [navigation.md](navigation.md). [`auction-rules.ts`](../../../Frontend/src/app/features/auctions/auction-rules.ts) zawiera czyste funkcje wszystkich czterech stron, czyli prechecki, matematykę szybkiej oferty, presety szybkiego wystawienia i grupowanie, więc komponenty tylko podłączają je do sygnałów.

## Lista aukcji

[`AuctionList`](../../../Frontend/src/app/features/auctions/auction-list.ts) odpytuje `GET /api/auctions?limit=50` co 10 sekund (`POLL_MS`). Host odpowiada wyłącznie aukcjami `Active`. Każdy wynik przechodzi przez `onPoll` w `tap`, który robi trzy rzeczy po kolei. Prosi `ProfileDirectory` o nazwy liderów innych niż gracz (`leaderIds`), porównuje wiersze z poprzednim pollem, żeby znaleźć loty, w których gracz został właśnie przebity (`outbidBetween`), i rozstrzyga oczekujące szybkie oferty (`settleFastBid`).

Wiersz pokazuje przedmiot, rzadkość, cenę z `PriceBump`, lidera, odliczanie oraz przycisk szybkiej oferty obok linku View. `leaderOf` wypisuje `No bids yet`, `You` albo nazwę użytkownika z cache.

### Szybka oferta

Przycisk `FastBid` z warstwy pixel każe graczowi przytrzymać go. Wciśnięcie wskaźnikiem albo klawiszem Space lub Enter musi trwać `HOLD_MS`, czyli 450 ms, w [`fast-bid.ts`](../../../Frontend/src/app/pixel/auctions/fast-bid.ts). Wcześniejsze puszczenie pokazuje `Keep holding to bid.` przez 1,8 sekundy. Przycisk pozostaje zablokowany, dopóki `fastBidBlock` zwraca powód (brak logowania, gracz jest sprzedawcą, gracz już prowadzi) albo dopóki oferta w tym wierszu oczekuje.

1. `fastBid` liczy kwotę przez `fastBidAmount`. To cena plus 5 procent zaokrąglone w górę do pełnego dolara i nigdy mniej niż dolar powyżej ceny, więc 100 daje 105, 10 daje 11, a 1 daje 2. Te 5 procent to wybór klienta, host wymaga tylko wyższej ceny.
2. Wiersz staje się oczekujący z `{ amount, placedAt }` i startuje timer 20 sekund (`FAST_CONFIRM_MS`).
3. Strona wysyła `POST /api/auctions/{id}/bid` i ignoruje treść sukcesu. 200 oznacza tylko, że oferta została przyjęta do przetwarzania, a środki host potwierdza później przez sagę opisaną w [backend/auctions.md](../backend/auctions.md).
4. Nieudany POST czyści wpis oczekujący tylko wtedy, gdy jego `placedAt` nadal się zgadza, więc spóźniona odpowiedź nie wyczyści nowszej oferty w tym samym wierszu. Tekst błędu pokazuje się jako notatka przez 4 sekundy (`NOTE_MS`).
5. Wynik wynika z pollów. `settleFastBid` porównuje wiersz z oczekującą ofertą po każdym pollu.

| Wynik | Kiedy | Notatka w wierszu |
|---|---|---|
| `confirmed` | gracz prowadzi dokładnie przy oczekującej kwocie | `Bid placed. $N locked.` |
| `moved` | inny gracz prowadzi przy oczekującej kwocie lub wyższej | `Outbid before your bid landed. Fast bid is now $N.` |
| `timeout` | minęło 20 sekund bez żadnego z dwóch | `Bid not confirmed. It may have been rejected.` |
| `waiting` | żadne z powyższych | brak notatki, wiersz pozostaje oczekujący |

Potwierdzona oferta przełącza `data-won` w wierszu na 0,9 sekundy (`WON_MS`). Przebicie znalezione przez `outbidBetween` przełącza `data-hit` na 1,4 sekundy (`HIT_MS`) i ustawia `data-outbid` na 90 sekund (`OUTBID_MS`) albo do czasu, aż gracz znów prowadzi, co zmienia etykietę przycisku z `Hold to bid` na `Bid back`. Oba atrybuty przy każdym zdarzeniu przełączają się między `a` i `b`. [`_lots.scss`](../../../Frontend/src/app/pixel/skin/_lots.scss) ma osobną regułę dla każdej wartości, więc drugie trafienie w ten sam wiersz uruchamia animację od nowa.

## Szczegóły aukcji

[`AuctionDetail`](../../../Frontend/src/app/features/auctions/auction-detail.ts) czyta id z migawki trasy i uruchamia dwa pollery co 2,5 sekundy, aukcji i jej ofert. Poller ofert prosi `ProfileDirectory` o nazwy oferentów. Oba odświeżają się wcześniej na `AuctionChanged` dla id tej aukcji, patrz [data-flow.md](data-flow.md). Efekt zatrzymuje oba pollery, gdy status to `Closed` lub `Cancelled`.

Szablon pokazuje przedmiot z `EndStamp` (`SOLD`, `NO SALE` albo `WITHDRAWN` po zakończeniu aukcji, kropki, gdy jest `Pending`), status, bieżącą cenę, odliczanie z `ExtensionTag`, który wypisuje `+N s`, gdy czas końca rośnie, oraz tabelę ofert. Wiersz prowadzący to ten, w którym oferent jest obecnym zwycięzcą, a kwota równa się bieżącej cenie. Dla zalogowanego widza nazwa innego gracza linkuje do `/profiles/:id`. `AuctionBackdrop` nad tabelą to tablica na canvasie zasilana aukcją i ofertami. Ponieważ oba pollery nie chodzą równo, trzyma poprzednią parę do 3 sekund (`HOLD_MS` w [`backdrop.ts`](../../../Frontend/src/app/pixel/auctions/backdrop.ts)), gdy najnowsza oferta i cena aukcji się rozjeżdżają, a jej kod przychodzi przez dynamiczny import.

Formularz oferty pokazuje się tylko zalogowanemu graczowi na aukcji `Active`. `bidBlockReason` uruchamia te sprawdzenia po kolei, a pierwsze trafienie wyłącza przycisk.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | brak załadowanej aukcji albo brak sesji | `Log in to bid.` |
| 2 | kwota nie jest wyższa od bieżącej ceny | `Your bid must be higher than the current price.` |
| 3 | gracz jest sprzedawcą | `You cannot bid on your own auction.` |
| 4 | gracz jest obecnym zwycięzcą | `You are already the highest bidder.` |

`placeBid` działa przez `actionState`. Po sukcesie zapisuje `{ amount, placedAt }` w `pendingBid`, a `bidConfirmation` zamienia to na tekst. Oferta liczy się jako potwierdzona, gdy lista ofert zawiera ofertę gracza z tą samą kwotą (`isBidConfirmed`). Do tego czasu tekst mówi `Bid accepted, waiting for confirmation…`, a po 20 sekundach (`CONFIRM_WAIT_MS`) ostrzega, że oferta mogła zostać odrzucona. `computed` czyta zegar przez `Date.now()`, więc ostrzeżenie pojawia się przy następnym wyniku pollu ofert, a nie dokładnie w tej sekundzie.

## Wystawianie przedmiotu

[`CreateAuction`](../../../Frontend/src/app/features/auctions/create-auction.ts) ładuje `GET /api/inventory` raz i zostawia tylko przedmioty ze statusem `Available`. Gdy żadnego nie zostanie, pokazuje podpowiedź, żeby coś wytworzyć, patrz [inventory-and-wallet.md](inventory-and-wallet.md), oraz pusty storeroom bez obsługi wyboru, więc z tego stanu nic nie da się wystawić.

Są dwa sposoby wystawienia i oba kończą się `POST /api/auctions` oraz nawigacją do `/auctions/{publicAuctionId}`. Dzielą jeden sygnał `pending`, więc w locie jest tylko jedno żądanie, a błędy zgłaszają przez osobne sygnały.

- **Formularz.** Signal Form z `itemId`, `startingPrice` (od 1) i `endsOn`. Walidatory wymagają przedmiotu, ceny powyżej zera i końca, który przyjmie `endsOnUtc`, czyli od 1 minuty (`MIN_LEAD_MS`) do 30 dni (`MAX_LEAD_MS`) od teraz. Te 30 dni odzwierciedla walidator hosta. POST wysyła czas końca jako ISO string w UTC. Wybór przedmiotu kopiuje jego `officialPrice` do ceny wywoławczej. Natywny `select` zostaje jako pole formularza, ale jest poza kolejnością tabulatora i ukryty przed technologiami asystującymi, gracz używa pixelowych `ItemPicker`, `PriceStepper` i `DatePicker`. Sygnał `now` odświeża się co 15 sekund dla wyboru daty.
- **Szybkie wystawienie.** Ramka `Storeroom` pokazuje półkę z jednym przyciskiem na preset i emituje przedmiot oraz preset. `quickListing` wylicza cenę i czas końca w chwili kliknięcia.

| Id presetu | Etykieta | Cena | Trwa |
|---|---|---|---|
| `shop-price` | Shop price · 1 h | 100 procent ceny oficjalnej | 60 minut |
| `quick-flip` | Quick flip · 15 min | 80 procent | 15 minut |
| `long-haul` | Long haul · 24 h | 120 procent | 1440 minut |

Cena to cena oficjalna razy współczynnik, zaokrąglona i co najmniej 1 (`quickPrice`). `QUICK_LIST` zasila też ceny wypisane na półce.

## Moje aukcje

[`MyAuctions`](../../../Frontend/src/app/features/auctions/my-auctions.ts) odpytuje `GET /api/auctions/mine` co 10 sekund i dzieli wiersze przez `auctionGroups` na Running (`Pending` i `Active`) oraz Finished (każdy inny status). Tabela zakończonych dodaje powód anulowania i `EndStamp`. Poller odświeża się na `AuctionChanged` tylko wtedy, gdy payload niesie `auctionId` z załadowanej listy (`idIn`), bez dodatkowego odświeżenia po czasie. Host zwraca najwyżej 50 wierszy, od najnowszego.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - polling, odświeżenie z push i cache nazw profili, z których korzystają te strony.
- [inventory-and-wallet.md](inventory-and-wallet.md) - skąd biorą się przedmioty do wystawienia.
- [../backend/auctions.md](../backend/auctions.md) - endpointy, saga ofert i tabela błędów.
- [../adr/009-hybrid-read-cache-in-auctions.md](../adr/009-hybrid-read-cache-in-auctions.md) - cache odczytu stojący za odświeżeniem po czasie.
