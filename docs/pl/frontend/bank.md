# Bank: pożyczki i przelewy

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/bank.md](../../en/frontend/bank.md)

Budynek banku ma dwie strony, okienko pożyczek i przelewy między graczami, a obie hostują tę samą scenę. Ten rozdział opisuje oferty i cykl życia pożyczki po stronie klienta, formularz przelewu z wyborem odbiorcy oraz wspólny `BankScene`. Endpointy pożyczek opisuje [backend/banking.md](../backend/banking.md), a endpointy przelewów [backend/wallets.md](../backend/wallets.md).

## Przegląd

| Trasa | Komponent | Woła |
|---|---|---|
| `bank` | `Bank` | `GET /api/bank/offers`, `GET /api/bank/loans`, `POST /api/bank/loans`, `POST /api/bank/loans/{id}/repayments`, `GET /api/wallets/{userId}` |
| `transfers` | `Transfers` | `GET /api/wallets/{userId}`, `GET /api/wallets/{userId}/transfers`, `POST /api/wallets/transfers`, `GET /api/profiles/me` |

Komponenty leżą w [`features/bank/`](../../../Frontend/src/app/features/bank) i [`features/transfers/`](../../../Frontend/src/app/features/transfers), każdy z plikiem `*-rules.ts` na prechecki. Obie trasy stoją za guardem i dzielą tekst paska `Checks cashed`, patrz [navigation.md](navigation.md).

## Pożyczki

[`Bank`](../../../Frontend/src/app/features/bank/bank.ts) wykonuje trzy żądania. Oferty ładują się raz i nie są odpytywane, bo host czyta je z konfiguracji. Pożyczki są odpytywane w rytmie `loansPollMs` z [`bank-rules.ts`](../../../Frontend/src/app/features/bank/bank-rules.ts), a portfel w rytmie `WALLET_POLL_MS`, oba odświeżane wcześniej przez `LoanChanged` i `WalletChanged`, z wartościami w [data-flow.md](data-flow.md). Poll portfela zasila prechecki i w odróżnieniu od strony portfela nie ponawia 404, gdy portfel jest dopiero tworzony, patrz [inventory-and-wallet.md](inventory-and-wallet.md).

### Wnioskowanie o pożyczkę

`offerProblem` daje każdemu wierszowi oferty jego powód albo `null`, a przycisk Request jest wyłączony, dopóki nie jest `null`. Zwraca `Loading…`, dopóki nie dotrą zarówno portfel, jak i pożyczki, a potem uruchamia `offerBlockReason` w dwóch krokach.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | pożyczka jest już otwarta, czyli `PendingApproval`, `Active`, `CollectionPending` albo `Overdue` (`OPEN_LOAN_STATUSES`) | `User already has an open loan` |
| 2 | `lifetimeTurnover` jest poniżej `requiredTurnover` oferty | `Needs lifetime turnover X, you have Y` |

Oba sprawdzenia odzwierciedlają reguły hosta. Druga otwarta pożyczka kończy się 409 przez unikalny indeks. Reguła obrotu jest asynchroniczna, `POST /api/bank/loans` odpowiada od razu, a oferta ze zbyt małym obrotem zostaje odrzucona później przez sagę. Precheck oszczędza graczowi tę rundę. `requestLoan` wysyła `{ offerName }` i po sukcesie odświeża poller pożyczek. Gdy pożyczka jest `PendingApproval`, strona pokazuje `Loan requested, waiting for approval…`, a odrzucona pożyczka wypisuje swoje `rejectionReason` pod wierszem.

### Spłata

Przycisk Repay jest rysowany dla pożyczek `Active`, `Overdue` i `CollectionPending` (`showsRepay`), ale działa tylko dla pierwszych dwóch, a `repay` ignoruje każdy inny status. `repayHint` pokazuje skutek na podstawie portfela, bo host pobiera najwyżej dostępne środki, a reszta pozostaje do spłaty.

| Dostępne środki wobec zadłużenia | Podpowiedź |
|---|---|
| zero | `Nothing to collect now, your available funds are 0` |
| mniej niż zadłużenie | `This collects N now, the rest stays outstanding` |
| wystarczająco | `This collects N now and repays the loan` |

`repay` wysyła puste ciało żądania do `POST /api/bank/loans/{publicLoanId}/repayments`, na co host odpowiada 202, i odświeża poller. Pobranie jest asynchroniczne, więc pożyczka tkwi w `CollectionPending`, dopóki saga się nie skończy, a strona w tym czasie pokazuje `Collection requested…`. Kolumna Due odlicza przez `timeLeft` dla pożyczki `Active`, napędzana przez `clock()`, a w innych przypadkach wypisuje datę przeterminowania lub spłaty. Pożyczka `Overdue` ma stały tekst `The bank retries collection every 2 minutes`, który zgadza się z domyślną wartością `Banking:CollectionRetryInterval` na hoście i zestarzeje się, gdy to ustawienie się zmieni.

## Przelewy

[`Transfers`](../../../Frontend/src/app/features/transfers/transfers.ts) odpytuje portfel co 5 sekund z odświeżeniem na `WalletChanged`, a historię co 10 sekund bez haka push. Po każdym pollu historii prosi `ProfileDirectory` o nazwę drugiej strony każdego wiersza, patrz [data-flow.md](data-flow.md). Tabela historii mówi `Sent to`, gdy `senderUserId` to gracz, a w przeciwnym razie `Received from`.

### Wysyłanie środków

Model formularza zawiera `recipientUserId` i `amount`. Odbiorca zaczyna jako parametr zapytania `to`, który ustawia link Send funds przy znajomym na własnym profilu ([`friends-section.html`](../../../Frontend/src/app/features/profiles/friends-section.html)). `sendProblem` uruchamia sprawdzenia w tej kolejności, a przycisk Send pozostaje wyłączony, dopóki któreś nie przejdzie.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | portfel się nie załadował | `Loading…` |
| 2 | odbiorca nie jest GUID-em (`GUID_RE`) | `Enter a recipient id (a GUID).` |
| 3 | kwota nie jest większa od zera | `Amount must be above zero.` |
| 4 | kwota ma więcej niż 2 miejsca po przecinku | `Use at most 2 decimal places.` |
| 5 | odbiorcą jest gracz | `Cannot transfer funds to yourself` |
| 6 | kwota przekracza `availableFunds` | `Not enough funds on account` |

Sprawdzenia od 3 do 6 to `transferProblem` w [`transfers-rules.ts`](../../../Frontend/src/app/features/transfers/transfers-rules.ts). Precheck nie może wiedzieć, czy odbiorca ma portfel, więc 404 z hosta dociera do gracza jako komunikat `actionState`. Poprawne id pokazuje `Recipient: name (short id)` z `labelWithId`, a id spoza listy znajomych dodaje ostrzeżenie `This player is not on your friends list, double-check the id`. Po sukcesie komunikat mówi `Sent.`, a oba pollery się odświeżają.

Strona ładuje też raz `GET /api/profiles/me`. Znajomi z odpowiedzi zasilają wybór odbiorcy i wypełniają cache nazw przez `remember`. Gdy to wywołanie się nie uda, lista znajomych staje się pusta, a komunikat trafia do `friendsError`, którego szablon nie wyświetla.

### Wybór odbiorcy

[`ProfilePicker`](../../../Frontend/src/app/features/profiles/profile-picker.ts) to `input` powiązany z `datalist`. Każda opcja ma id użytkownika jako wartość i nazwę użytkownika jako etykietę, więc wybranie jej wpisuje id do pola. Opcje to zestaw startowy (znajomi), a po nim wyniki wyszukiwania, z usuniętymi duplikatami po id. Pisanie uruchamia `searchQuery` z [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts), które nie zwraca nic dla tekstu krótszego niż 2 znaki po przycięciu ani dla tekstu, który już jest GUID-em. W przeciwnym razie po debounce 300 ms (`SEARCH_DEBOUNCE_MS`) idzie żądanie `GET /api/profiles/search?q=`, a kolejne naciśnięcie klawisza anuluje oczekujący timer i żądanie w locie. Wyniki trafiają do cache nazw przez `remember`, a nieudane wyszukiwanie czyści wyniki. Endpoint wyszukiwania opisuje [backend/profiles.md](../backend/profiles.md).

## Scena banku

[`BankScene`](../../../Frontend/src/app/pixel/bank/bank-scene.ts) to jeden komponent z wejściem `focus`, `loans` na stronie pożyczek i `wires` na stronie przelewów. Ładuje arkusz `bank-skin` i swój pokój canvas na żądanie przez `RoomHost`. Strony tylko przekazują dane, a scena zamienia polle w opowieść.

| Wejście | Przekazuje | Znaczenie |
|---|---|---|
| `loans`, `wallet`, `offers`, `format` | `Bank` | poll pożyczek, portfel, oferty i `timeLeft` do etykiety terminu |
| `asked` | `Bank`, jako `collection.pending()` | gracz właśnie nacisnął Repay |
| `wires`, `me` | `Transfers` | poll historii i id gracza |

`BankStage` porównuje każdy nowy poll z poprzednim. `loanSteps` w [`bank-watch.ts`](../../../Frontend/src/app/pixel/bank/bank-watch.ts) zamienia różnicę w kroki takie jak `requested`, `approved`, `rejected`, `collecting`, `partial`, `repaid` i `overdue`, a `wireSteps` robi to samo dla przelewów. Pierwszy poll jest tylko migawką, więc nic się nie odtwarza po otwarciu strony. Wystawiana na scenie jest tylko najnowsza pożyczka (`newestLoan`, pierwszy wiersz, który host zwraca od najnowszej), a paski przelewów (slips) pokazują pięć najnowszych przelewów (`SLIP_ROWS`). Żeby powiedzieć, kto pobrał, scena przypisuje pobranie graczowi, gdy `asked` ustawiono w ostatnich 10 sekundach (`ASK_WINDOW_MS`) albo gdy pożyczka `Active` nie jest jeszcze wymagalna, ponowieniu, gdy pożyczka była `Overdue`, a w pozostałych przypadkach keeperowi.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - pollery, `LoanChanged` i cache nazw profili używane tutaj.
- [inventory-and-wallet.md](inventory-and-wallet.md) - pola portfela, które czytają prechecki.
- [../backend/banking.md](../backend/banking.md) - oferty, stany pożyczki i keeper.
- [../backend/wallets.md](../backend/wallets.md) - endpointy przelewów i łączny obrót.
