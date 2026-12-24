# Przepływ danych: dostęp do API, polling i strumień push

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/data-flow.md](../../en/frontend/data-flow.md)

Każdy widok czyta API przez polling, a tam, gdzie host oferuje nudge, odświeża ten polling wcześniej, gdy nadejdzie wiadomość Server-Sent Events. Ten rozdział opisuje, jak komponenty wołają API, jak błędy stają się komunikatami, jak chroniony jest przycisk akcji, poller i jego rytm w każdym widoku, cache nazw profili oraz klienta push, który zasila wcześniejsze odświeżenia. Polling pozostaje źródłem prawdy, strumień push tylko mówi pollerowi, żeby ruszył teraz ([ADR-016](../adr/016-server-sent-events-push.md)).

## Przegląd

Nie ma warstwy serwisów. Komponenty feature wstrzykują `HttpClient` i wołają względne adresy `/api/...`, które dev proxy albo gateway przekazuje do hosta. Wspólne helpery leżą w [`core/`](../../../Frontend/src/app/core).

| Element | Plik | Rola |
|---|---|---|
| typy DTO | [`api/models.ts`](../../../Frontend/src/app/core/api/models.ts) | kształty odpowiedzi i żądań każdego endpointu, który woła klient |
| `toApiError` | [`api/api-error.ts`](../../../Frontend/src/app/core/api/api-error.ts) | zamienia każdą porażkę w `{ status, message, retryAfterSeconds }` |
| `actionState` | [`actions/action-state.ts`](../../../Frontend/src/app/core/actions/action-state.ts) | jedno żądanie zapisu naraz, z komunikatem przy porażce |
| `startPolling` | [`polling/poll.ts`](../../../Frontend/src/app/core/polling/poll.ts) | poller z backoffem |
| `ProfileDirectory` | [`profiles/profile-directory.ts`](../../../Frontend/src/app/core/profiles/profile-directory.ts) | cache id użytkownika na nazwę z grupowaniem zapytań |
| `PushClient`, `refreshOn` | [`push/`](../../../Frontend/src/app/core/push) | strumień SSE i klej do pollerów |
| `clock` | [`time/clock.ts`](../../../Frontend/src/app/core/time/clock.ts) | sygnał bieżącego czasu, domyślnie tyka co sekundę |

Nagłówek autoryzacji dodaje interceptor opisany w [session.md](session.md), więc żaden z tych helperów nie dotyka tokenów.

## Błędy

Host odpowiada na każdą porażkę treścią `{ "error": "..." }` ([backend/README.md](../backend/README.md)). `toApiError` czyta to pole, gdy jest niepustym stringiem, a w przeciwnym razie sięga po stały tekst dla danego statusu. Parsuje też liczbowy nagłówek `Retry-After` do `retryAfterSeconds`.

| Status | Tekst zapasowy |
|---|---|
| 0 (brak odpowiedzi albo błąd, który nie jest `HttpErrorResponse`) | `Can't connect to the server` |
| 400 | `Invalid request` |
| 401 | `Token expired, relogin please` |
| 403 | `Access denied` |
| 404 | `Doesn't exist` |
| 429 | `Too many requests` |
| 502 i 503 | `Server is down` |
| cokolwiek innego | `Something went wrong` |

## Akcje

`actionState()` zwraca `pending`, zapisywalny `notice` oraz `run(request, onSuccess, onError)`. Wywołanie `run`, gdy `pending` jest prawdziwe, nic nie robi, więc podwójne kliknięcie nie wyśle dwóch żądań. Porażka wkłada `toApiError(err).message` do `notice`, a widok go pokazuje. Features wołają `actionState()` w 20 miejscach. Prechecki, które powstrzymują przycisk przed wysłaniem żądania, które serwer by odrzucił, leżą w pliku `*-rules.ts` każdego feature i odzwierciedlają kolejność guardów serwera.

## Polling

`startPolling(load, baseMs)` woła `load()` od razu, a potem ponownie po każdej odpowiedzi, więc wolne żądanie nigdy nie nakłada się na następne. Zwraca `Poller` z ostatnią wartością `value`, ostatnim błędem `error`, `refresh()` i `stop()`. `baseMs` to liczba albo funkcja ostatniej wartości, co pozwala widokowi odpytywać szybciej, gdy coś jest w toku. Timer zatrzymuje się, gdy komponent zostaje zniszczony.

Opóźnienie po porażce pochodzi z `nextDelay`.

| Ostatni wynik | Następne opóźnienie |
|---|---|
| sukces | `baseMs` |
| 429 z `Retry-After` | tyle sekund |
| status 0, 429 bez `Retry-After` albo 5xx | `baseMs` razy 2 do potęgi liczby kolejnych porażek, najwyżej 30 sekund |
| każdy inny błąd | `baseMs` |

Licznik porażek rośnie przed obliczeniem opóźnienia, więc już pierwsze nieudane wywołanie czeka dwukrotność bazy. Sukces go zeruje. `refresh()` anuluje oczekujący timer i trwające żądanie i tyka od razu, a `stop()` kończy poller na dobre.

Każdy widok wybiera własny rytm.

| Widok | Poll | Rytm |
|---|---|---|
| Szczegóły aukcji i jej oferty | `auction-detail.ts` | 2,5 s |
| Lista aukcji, moje aukcje | `auction-list.ts`, `my-auctions.ts` | 10 s |
| Ekwipunek, portfel | `inventory.ts`, `wallet.ts` | 5 s |
| Przelewy | `transfers.ts` | portfel 5 s, historia 10 s |
| Bank | `bank.ts` z `bank-rules.ts` | pożyczki 2 s, gdy któraś jest `PendingApproval` lub `CollectionPending`, w przeciwnym razie 5 s, portfel 5 s |
| Kasyno, ruletka, blackjack | `casino-rules.ts` | stan kasyna 2 s, gdy ostatni zakup żetonów jest `Pending`, w przeciwnym razie 5 s, portfel 5 s na stronie kasyna, historie gier 10 s |
| Lombard | `pawnshop.ts` z `pawnshop-rules.ts` | 2 s, gdy sklep jest `PendingPayment` albo czeka poziom bota, w przeciwnym razie 5 s, portfel 5 s |
| Szczegóły wojny magazynowej | `warehouse-detail.ts` z `warehouse-rules.ts` | 1 s, gdy wojna jest w stanie `Bidding`, w przeciwnym razie 2,5 s, portfel 5 s |
| Lista magazynów, zaproszenia, historia | `warehouse-list.ts`, `warehouse-history.ts` | lista 5 s, zaproszenia 10 s, historia 10 s |
| Własny profil | `own-profile.ts` | 5 s |
| Profil gracza | `player-profile.ts` | profil 10 s, własny profil oglądającego 5 s |
| HUD i pasek hubu | `hud-data.ts` | portfel i własny profil co 5 s |

HUD to jedyny wyjątek od `startPolling`. [`HudData`](../../../Frontend/src/app/features/hub/hud-data.ts) używa zwykłego `setInterval`, połyka błędy, nigdy się nie cofa i ignoruje `Retry-After`. Działa na każdej stronie zalogowanego gracza, bo `App` renderuje `HubStrip` bezwarunkowo, a `HubStrip` wstrzykuje `HudData`, nawet tam, gdzie sam pasek jest ukryty.

Na pollerze siedzą jeszcze trzy zachowania.

- **Stany końcowe zatrzymują pollery.** Szczegóły aukcji zatrzymują swoje pollery, gdy aukcja jest `Closed` lub `Cancelled`, a szczegóły magazynu zatrzymują oba swoje pollery, gdy wojna jest `Settled` lub `Cancelled`.
- **Ponowienia przy zakładaniu konta.** Portfel i profil nowego konta powstają asynchronicznie z `UserRegisteredEvent` z Identity, więc przez krótki czas pierwsze odczyty mogą odpowiadać 404. Strona portfela i strona własnego profilu ponawiają 404 co 1,5 sekundy przez pierwsze 30 sekund po otwarciu strony i dopiero potem pokazują błąd.
- **404 może być odpowiedzią.** Poll lombardu zamienia 404 na wartość `'none'`, czyli gracz nie ma jeszcze sklepu.

## Nazwy profili

Większość odpowiedzi niesie id użytkowników, nie nazwy. `ProfileDirectory` zamienia je na nazwy użytkowników. Widok woła `ensure(ids)` z id, które pokazuje, katalog zbiera nieznane w ciągu jednego ticka, a potem woła `GET /api/profiles` z id w paczkach po najwyżej 50 (`BATCH_SIZE`). Id, którego serwer nie zwrócił, nie jest ponownie pytane przez 30 sekund (`MISS_RETRY_MS`). `label(id)` zwraca nazwę użytkownika albo pierwsze 8 znaków id, dopóki nazwa jest nieznana, a `labelWithId` dopisuje krótkie id po nazwie. `remember(id, username)` pozwala odpowiedzi, która już niesie nazwę, wypełnić cache bez żądania. Cache jest czyszczony za każdym razem, gdy sesja się kończy.

## Strumień push

[`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) trzyma jedno połączenie SSE na użytkownika. Steruje nim tylko `App`, efekt woła `connect()`, gdy token istnieje, i `disconnect()`, gdy staje się `null`. Używa `fetch` z nagłówkiem bearer i `Accept: text/event-stream`, a nie `EventSource`, bo `EventSource` nie potrafi wysłać nagłówków. Czytnik podaje każdy fragment do `parseSseChunk` w [`sse.ts`](../../../Frontend/src/app/core/push/sse.ts), który dzieli po pustych liniach i zwraca `event`, `data` i `id` każdej wiadomości oraz niedokończoną resztę.

Diagram pokazuje stany klienta i to, co przenosi go między nimi.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-data-flow-01-push-client-lifecycle.dark.svg">
  <img alt="Diagram cyklu życia klienta push" src="../../diagrams/frontend-data-flow-01-push-client-lifecycle.svg">
</picture>

1. `connect()` otwiera strumień, gdy token jeszcze nie wygasł, i nic nie robi, gdy strumień dla tego samego użytkownika jest już aktywny, więc odświeżony token go nie restartuje. Ponowne połączenie czyta bieżący token w chwili otwarcia.
2. Strumień przechodzi w `Streaming`, gdy nadejdzie zdarzenie `connected`. Zdarzenie `ping` jest ignorowane, każde inne trafia do handlerów zarejestrowanych dla tej nazwy tematu.
3. Gdy strumień się kończy, niezależnie od tego, czy został odrzucony, padł czy się zamknął, `scheduleReconnect` wybiera następny krok na podstawie statusu i czasu, jaki strumień przeżył. Strumień 2xx, który przeżył 5 sekund lub dłużej, łączy się ponownie od razu i zeruje licznik porażek.
4. 429 z `Retry-After` czeka tyle sekund. Nieosiągalny host, 5xx, 429 bez nagłówka i strumień zakończony w mniej niż 5 sekund czekają 1 sekundę razy 2 do potęgi licznika porażek, najwyżej 30 sekund, tym samym `nextDelay`, którego używają pollery. Każde inne 4xx czeka 1 sekundę. Licznik zeruje się, gdy strumień przeżył 5 sekund lub dłużej, niezależnie od statusu.
5. 401 zatrzymuje klienta. Jeśli token nie wygasa w ciągu 5 minut (`PUSH_CLOCK_SKEW_MS`, okno, w którym API może jeszcze przyjąć token odrzucony przez endpoint push), woła `handleUnauthorized`, które nic nie robi na `/login`, a w pozostałych przypadkach czyści sesję. Wyczyszczony token zwykle sprawia, że `App` woła `disconnect()`, a klient ląduje w `Idle`. Token, który już wygasł, także zatrzymuje klienta, a nowy token zapisany przez `OidcSession` sprawia, że `App` woła `connect()` ponownie.
6. `disconnect()` przerywa żądanie i anuluje oczekujący timer z dowolnego stanu.

`PushClient.on(topic, handler)` rejestruje handler i zwraca funkcję, która go usuwa. Nazwy tematów to typ `PushTopic` w [`push-topics.ts`](../../../Frontend/src/app/core/push/push-topics.ts), czyli `AuctionChanged`, `AuctionListChanged`, `WalletChanged`, `WarehouseChanged`, `LoanChanged`, `CasinoChanged` i `PawnshopChanged`.

### Od nudge'a do odświeżenia

[`refreshOn(poller, topic, predicate?, settleMs?)`](../../../Frontend/src/app/core/push/refresh-on.ts) to klej. Subskrybuje w kontekście wstrzykiwania komponentu i wypisuje się, gdy komponent zostaje zniszczony. Gdy nadejdzie temat, a opcjonalny predykat zaakceptuje payload, woła `poller.refresh()`, z wyjątkiem sytuacji, gdy ten poller się cofa (jego ostatni błąd ma status 0, 429 lub 5xx), więc nudge nie może obejść backoffu. Z `settleMs` odświeża drugi raz po tym opóźnieniu. `idMatches(key, id)` i `idIn(key, ids)` budują predykaty, które czytają pole tekstowe z payloadu JSON.

Widok nigdy sam nie woła `connect()`. Subskrybuje jedną linią `refreshOn(poller, topic)` w konstruktorze i zachowuje swój poller jako zapas. Specy podmieniają `PushClient` na `pushStub()` z [`src/testing/push-stub.ts`](../../../Frontend/src/testing/push-stub.ts).

Widoki aukcji przekazują `AUCTION_SETTLE_MS`, 2000 ms. Równa się to domyślnemu 2-sekundowemu TTL cache odczytu modułu Auctions ([`AuctionReadCacheOptions.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Options/AuctionReadCacheOptions.cs), [ADR-009](../adr/009-hybrid-read-cache-in-auctions.md)), więc nudge może trafić w TTL i odczytać nieaktualną migawkę, a drugie odświeżenie to nadrabia. To prawdopodobny powód tej stałej, kod nie niesie komentarza.

| Subskrybent | Temat | Filtr |
|---|---|---|
| lista aukcji | `AuctionListChanged`, `AuctionChanged` | brak, z odświeżeniem settle |
| szczegóły aukcji i jej oferty | `AuctionChanged` | `auctionId` strony, z odświeżeniem settle |
| moje aukcje | `AuctionChanged` | dowolne `auctionId` z załadowanej listy |
| portfel, bank, kasyno, lombard, przelewy, szczegóły magazynu | `WalletChanged` | brak |
| bank | `LoanChanged` | brak |
| kasyno, ruletka, blackjack | `CasinoChanged` | brak |
| lombard | `PawnshopChanged` | brak |
| szczegóły magazynu | `WarehouseChanged` | `warehouseId` strony |
| lista magazynów | `WarehouseChanged` | brak |
| historia magazynów | `WarehouseChanged` | dowolne `warehouseId` z załadowanej listy |
| `HudData` | `WalletChanged` | brak, przeładowuje portfel bezpośrednio przez `push.on` |
| `Hub` | pięć tematów z `TOPIC_RULES` i `WalletChanged` | brak, zapisuje czas nadejścia dla efektów miernika bezpośrednio przez `push.on` |

Nie każdy poller ma hak push. Ekwipunek, profil własny i profil gracza, zaproszenia do magazynów, historia przelewów oraz historie ruletki i blackjacka tylko odpytują.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [session.md](session.md) - interceptor i odświeżanie, od których zależy strumień.
- [navigation.md](navigation.md) - strona hubu, która czyta tematy miernika.
- [../adr/016-server-sent-events-push.md](../adr/016-server-sent-events-push.md) - dlaczego strumień niesie nudge'e i nigdy dane.
- [../backend/messaging.md](../backend/messaging.md) - zdarzenia stojące za tematami.
