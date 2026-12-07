# Kasyno: żetony, ruletka i blackjack

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/casino.md](../../en/frontend/casino.md)

Budynek kasyna ma stronę kasjera, na której pieniądze z portfela zamieniają się w żetony i z powrotem, oraz dwie strony gier. Host losuje każdy wynik, a klient tylko go prezentuje, patrz [backend/casino.md](../backend/casino.md). Ten rozdział opisuje zakup i wypłatę żetonów, kupon ruletki, rękę blackjacka z uzgadnianiem ze stanem serwera oraz mechanizm, który wstrzymuje wynik, dopóki scena go nie odegra.

## Przegląd

Strony leżą w [`features/casino/`](../../../Frontend/src/app/features/casino), a wszystkie trzy stoją za guardem z tekstem paska `Card room`, patrz [navigation.md](navigation.md).

| Trasa | Komponent | Woła |
|---|---|---|
| `casino` | `Casino` | `GET /api/casino`, `GET /api/wallets/{userId}`, `POST /api/casino/chips/purchases`, `POST /api/casino/chips/cashouts` |
| `casino/roulette` | `Roulette` | `GET /api/casino`, `GET /api/casino/roulette/spins`, `POST /api/casino/roulette/spins` |
| `casino/blackjack` | `Blackjack` | `GET /api/casino`, `GET /api/casino/blackjack/hands`, `POST /api/casino/blackjack/hands`, `POST /api/casino/blackjack/hands/{id}/actions` |

`GET /api/casino` to jedyny endpoint stanu. Niesie saldo żetonów, dwa liczniki całożyciowe, ostatni zakup żetonów, aktywną rękę blackjacka i limity obu stołów. Każda strona odpytuje go przez `casinoPollMs`, który przyspiesza, gdy ostatni zakup jest `Pending`, i odświeża go wcześniej na `CasinoChanged`, rytmy w [data-flow.md](data-flow.md). Reguły są podzielone według tematu na `casino-rules.ts`, `roulette-rules.ts` i `blackjack-rules.ts`.

## Żetony

[`Casino`](../../../Frontend/src/app/features/casino/casino.ts) odpytuje też portfel co 5 sekund z odświeżeniem na `WalletChanged`. Renderuje `CageScene`, saldo żetonów, sumy całożyciowe, dostępne środki i dwa formularze. `buyProblem` uruchamia `purchaseProblem`, gdy kasyno i portfel się załadują, a wcześniej zwraca `Loading…`.

| Formularz | Kolejność | Sprawdzenie | Komunikat |
|---|---|---|---|
| Buy | 1 | kwota nie jest większa od zera | `Amount must be above zero.` |
| Buy | 2 | kwota nie jest liczbą całkowitą | `Amount must be a whole number of chips` |
| Buy | 3 | ostatni zakup jest `Pending` | `Another chip purchase is already in progress` |
| Buy | 4 | kwota powyżej `availableFunds` | `Not enough funds on account` |
| Cash out | 1 | kwota nie jest większa od zera | `Amount must be above zero.` |
| Cash out | 2 | więcej niż 2 miejsca po przecinku | `Amount cannot have more than two decimal places` |
| Cash out | 3 | kwota powyżej salda żetonów `balance` | `Not enough chips on account` |

Oba formularze się różnią, bo różni się host. Zakup to całe żetony, a wypłata może mieć grosze. Zakup jest asynchroniczny, `POST /api/casino/chips/purchases` odpowiada od razu, a obciążenie portfela następuje przez sagę, więc `purchaseNotice` czyta status `latestPurchase` z pollu.

| Status | Komunikat |
|---|---|
| `Pending` | `Purchase of N chips is pending…` |
| `Completed` | `Bought N chips` |
| `Rejected` | `Purchase of N chips was rejected.` po czym powód |
| `Expired` | `Purchase of N chips expired, the chips still arrive if your wallet was charged` |

Wypłata przenosi żetony od razu, a uznanie portfela przychodzi później, więc strona ustawia `Funds reach your wallet in a few seconds` i odświeża poller kasyna. Oba udane żądania odświeżają poller kasyna, a szybszy rytm `casinoPollMs` śledzi oczekujący zakup bez przeładowania.

## Ruletka

[`Roulette`](../../../Frontend/src/app/features/casino/roulette.ts) odpytuje stan kasyna jak wyżej oraz historię spinów co 10 sekund, a historia nie ma haka push. Gracz buduje kupon w sygnale `bets` i wysyła go jednym żądaniem. Dwa prechecki pilnują kroków.

- **Dodanie zakładu.** `betProblem` sprawdza wybór względem typu zakładu, a stawkę względem limitów stołu. `Straight` wymaga liczby całkowitej od 0 do 36, `Dozen` i `Column` liczby całkowitej od 1 do 3, a `Red`, `Black`, `Odd`, `Even`, `Low` i `High` jej nie przyjmują. Stawka musi być liczbą całkowitą między `minBet` a `maxBet`. Pole wyboru pokazuje się tylko dla trzech typów z `SELECTION_TYPES`.
- **Spin.** `spinProblem` chce między 1 a `maxBetsPerSpin` zakładów i łącznej stawki, która nie przekracza salda żetonów.

`POST /api/casino/roulette/spins` jest synchroniczne. Jego odpowiedź zawiera kieszeń, kolor, wypłatę każdego zakładu i nowe saldo, a strona zapisuje ją jako `lastSpin`, co zasila `RouletteScene` i tabelę Last spin z wynikiem netto. Scena dostaje też zakłady na sukno, kieszenie z historii i saldo żetonów. Emituje `settled` ze spinem, gdy koło się zatrzyma.

## Blackjack

[`Blackjack`](../../../Frontend/src/app/features/casino/blackjack.ts) odpytuje stan kasyna jak wyżej oraz historię rąk co 10 sekund, i znów historia nie ma haka push. `dealProblem` wymaga całkowitej stawki między `minBet` a `maxBet`, którą saldo pokrywa. `act` wysyła `Hit`, `Stand` albo `Double` na id ręki w ścieżce żądania, a `canDouble` dopuszcza podwojenie tylko dla ręki `InProgress` z dwiema kartami, która nie jest jeszcze podwojona i której stawkę saldo pokrywa. `cardLabel` zamienia kod karty na tekst, z rangą z kodu modulo 13 i kolorem z kodu podzielonego przez 13 w kolejności trefl, karo, kier, pik. Ręka w toku pokazuje odliczanie `Auto-stand in`, liczone z `autoStandOn` przez `timeLeft`, bo keeper stawia porzuconą rękę za gracza.

Strona trzyma jeden `HandView` i wypełnia go z trzech źródeł.

| Źródło | Mapper | Kiedy |
|---|---|---|
| odpowiedź na rozdanie lub akcję | `fromHand` | własne żądanie gracza, karta zakryta krupiera pozostaje ukryta, gdy ręka jest `InProgress` |
| `activeBlackjackHand` z `GET /api/casino` | `fromActive` | strona otwiera się z już trwającą ręką albo rozdała ją inna zakładka |
| wiersz z `GET /api/casino/blackjack/hands` | `fromHistory` | ręka skończyła się bez żądania z tej strony |

Efekt uzgadnia lokalną rękę z każdym nowym pollem kasyna przez `reconcileHand`. Pomija migawkę, która była aktualna, gdy skończyła się ostatnia akcja (`staleCasino`), oraz każdy moment, gdy akcja oczekuje. Ręka serwera, której strona nie zna albo zna pod innym id, zostaje przyjęta. Gdy serwer nie ma aktywnej ręki, a lokalna ręka jest `InProgress`, ręka skończyła się gdzie indziej, na przykład przez auto-stand albo kliknięcie w innej zakładce. Strona wtedy zatrzymuje stare saldo, zapamiętuje id w `lostHandId` i odświeża historię. Drugi efekt czeka, aż to id pojawi się w historii, i zastępuje lokalną rękę przez `fromHistory`, więc gracz widzi końcowe karty i wynik zamiast pustego stołu.

## Wstrzymanie wyniku

Odpowiedź gry może wskazać zwycięzcę, zanim scena rozda karty albo zatrzyma koło. Wynik wstrzymują trzy mechanizmy.

1. **Wstrzymanie na stronie.** `spin` i `request` wołają `hold()` przed wysłaniem. Sygnał `held` zapisuje to, co było na ekranie, czyli saldo, historię gry z jej błędem oraz w ruletce ostatni spin, a w blackjacku rękę. Gdy jest ustawiony, `shownBalance`, `shownHistory` i `shownHistoryError` zwracają zapisane wartości, tak samo `shownLastSpin` w ruletce i `shownHand` w blackjacku, a `holding()` wyłącza Spin, Deal, Hit, Stand i Double. W blackjacku `shownHistory` odrzuca też wiersze trzymanej ręki i każdej ręki, która jeszcze trwa, więc odpytanie historii nie może ujawnić wyniku, którego stół jeszcze nie odegrał. Wstrzymanie kończy `release()`, które strona woła, gdy scena emituje `settled` dla spinu albo ręki, którą pokazuje, gdy żądanie się nie powiedzie albo gdy minie timer `RESULT_HOLD_MS`, 10 sekund. Timer startuje razem z wstrzymaniem i startuje od nowa, gdy nadejdzie odpowiedź. Dopóki żądanie jest w toku, timer uzbraja się ponownie zamiast zwalniać, najdłużej do `PENDING_HOLD_CAP_MS`, 60 sekund liczonych od początku wstrzymania ([`casino-rules.ts`](../../../Frontend/src/app/features/casino/casino-rules.ts)).
2. **Nieświeża migawka.** Po udanej akcji poller kasyna nadal trzyma wartość sprzed niej. Strona zapisuje ten obiekt jako `staleCasino`, a saldo z odpowiedzi jako `actionBalance`, i `balance` używa `actionBalance`, dopóki poll nie dostarczy innego obiektu. Scena dostaje to niewstrzymane `balance` jako `chips`.
3. **Klasy hosta.** `RouletteScene` ustawia klasę hosta `rolling`, a `BlackjackScene` klasę `dealing`, gdy trwa wystawiona animacja. Żadna reguła skina ich teraz nie używa, bo strona trzyma wynik przez wstrzymanie opisane wyżej, a lewa kolumna zostaje na ekranie przez całą rundę.

Etapy decydują, czy w ogóle animować. `SpinStage` i `DealStage` wystawiają wynik tylko wtedy, gdy scena jest na ekranie, a ruch dozwolony, a w przeciwnym razie zgłaszają go jako gotowy od razu, więc ukryta zakładka albo ustawienie ograniczonego ruchu kończy wstrzymanie bez czekania. Każdy etap ma też watchdog, `ROLL_WATCHDOG_MS` równy 8 sekund dla koła i `DEAL_WATCHDOG_MS` równy 6 sekund dla rozdania. `BlackjackScene` i `RouletteScene` działają na wspólnym `RoomHost` z leniwie ładowaną sceną, tym samym hoście, którego używają sceny banku i portfela, patrz [bank.md](bank.md).

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - pollery i odświeżenie `CasinoChanged`, z których korzystają te strony.
- [bank.md](bank.md) - pozostałe strony, które przekazują odpytane dane scenie `RoomHost`.
- [../backend/casino.md](../backend/casino.md) - endpointy, saga żetonów, gry i keeper.
