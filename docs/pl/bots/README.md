# Przegląd floty botów

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/README.md](../../en/bots/README.md)

Flota botów to program w Pythonie w [`Bots/`](../../../Bots), który daje każdemu graczowi kontrahenta na rynku. To jeden proces asyncio, który przy domyślnej konfiguracji loguje 100 kont botów, nasłuchuje zdarzeń rynkowych na RabbitMQ i działa przez gateway nginx dokładnie tak jak gracz. Boty są skryptowane, nie steruje nimi model językowy, i nie są botami lombardu, czyli wierszami sterowanymi przez `PawnshopKeeper` wewnątrz backendu ([pawnshop.md](../backend/pawnshop.md)). Ta strona wylicza mapę pakietu, cykl życia procesu, linię podsumowania, którą loguje, niezmienniki, testy i znane luki oraz indeksuje rozdziały tego folderu. Uzasadnienie projektu jest w [ADR-018](../adr/018-scripted-market-bots.md), a komendy dla deweloperów w [`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md).

## Mapa pakietu

Pakiet [`auction_bots`](../../../Bots/src/auction_bots) ma jeden folder na każde zagadnienie, a każdy rozdział tego folderu podąża za jednym lub dwoma z nich.

| Obszar | Pliki | Rozdział |
|---|---|---|
| punkt wejścia i okablowanie | [`app.py`](../../../Bots/src/auction_bots/app.py), [`__main__.py`](../../../Bots/src/auction_bots/__main__.py) | ta strona |
| konfiguracja, logowanie, sekrety | [`config.py`](../../../Bots/src/auction_bots/config.py), [`logging.py`](../../../Bots/src/auction_bots/logging.py), [`secrets.py`](../../../Bots/src/auction_bots/secrets.py) | [operations.md](operations.md) |
| dostęp HTTP | [`api/client.py`](../../../Bots/src/auction_bots/api/client.py), [`api/budget.py`](../../../Bots/src/auction_bots/api/budget.py), [`api/models.py`](../../../Bots/src/auction_bots/api/models.py) | [accounts-and-gateway.md](accounts-and-gateway.md) |
| konta | [`fleet/identity.py`](../../../Bots/src/auction_bots/fleet/identity.py), [`fleet/registry.py`](../../../Bots/src/auction_bots/fleet/registry.py) | [accounts-and-gateway.md](accounts-and-gateway.md) |
| feed rynkowy | [`feed/consumer.py`](../../../Bots/src/auction_bots/feed/consumer.py), [`feed/events.py`](../../../Bots/src/auction_bots/feed/events.py), [`feed/dedupe.py`](../../../Bots/src/auction_bots/feed/dedupe.py) | [market-feed.md](market-feed.md) |
| widok rynku | [`market/state.py`](../../../Bots/src/auction_bots/market/state.py), [`market/ledger.py`](../../../Bots/src/auction_bots/market/ledger.py) | [market-feed.md](market-feed.md) |
| persony i agenci | [`fleet/persona.py`](../../../Bots/src/auction_bots/fleet/persona.py), [`fleet/archetypes.py`](../../../Bots/src/auction_bots/fleet/archetypes.py), [`fleet/agent.py`](../../../Bots/src/auction_bots/fleet/agent.py) | [trading.md](trading.md) |
| polityki aukcyjne | [`fleet/policies/bidding.py`](../../../Bots/src/auction_bots/fleet/policies/bidding.py), [`valuation.py`](../../../Bots/src/auction_bots/fleet/policies/valuation.py), [`listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py), [`stock.py`](../../../Bots/src/auction_bots/fleet/policies/stock.py) | [trading.md](trading.md) |
| wojny magazynowe | [`warehouses/watcher.py`](../../../Bots/src/auction_bots/warehouses/watcher.py), [`fleet/policies/warehouse.py`](../../../Bots/src/auction_bots/fleet/policies/warehouse.py) | [warehouse-wars.md](warehouse-wars.md) |
| sterowanie | [`director/controller.py`](../../../Bots/src/auction_bots/director/controller.py), [`director/knobs.py`](../../../Bots/src/auction_bots/director/knobs.py) | [director.md](director.md) |
| poza pakietem | [`bots.toml`](../../../Bots/bots.toml), [`Dockerfile`](../../../Bots/Dockerfile), [`pyproject.toml`](../../../Bots/pyproject.toml), [`scripts/live_probe.py`](../../../Bots/scripts/live_probe.py), [`scripts/keycloak_token_check.py`](../../../Bots/scripts/keycloak_token_check.py), [`tests/`](../../../Bots/tests) | [operations.md](operations.md) |

## Jak działa flota

Diagram pokazuje przepływ danych i sterowania między częściami procesu a hostem, z którym rozmawia.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-01-fleet-loop.dark.svg">
  <img alt="Diagram pętli floty botów" src="../../diagrams/bots-01-fleet-loop.svg">
</picture>

1. API publikuje cztery publiczne zdarzenia aukcyjne ze swojego outboxa na exchange `auctionserver.market` z potwierdzeniami publishera, a `FeedConsumer` czyta je z własnej trwałej kolejki floty i odrzuca duplikaty po `MessageId`.
2. Zdarzenia zmieniają `MarketState`, który trzyma jeden widok na aukcję. Co 60 sekund proces woła też `GET /api/auctions` i scala odpowiedź ze stanem, co jest przerywaną krawędzią wracającą z API.
3. Każda zmiana trafia do agentów, więc każdy `BotAgent` może na nią zareagować po opóźnieniu swojej persony. Gdy aukcja się kończy, stan zapisuje też wynik w `OutcomeLedger`, ale tylko wtedy, gdy dokładnie jedna strona była człowiekiem.
4. `Director` czyta ludzkie wyniki z ledgera, liczbę żywych aukcji ze stanu i opóźnienia sag od agentów, a co minutę publikuje nowe gałki dla agentów i dla `WarehouseWatcher`. Ustawia też tempo kubełka sag.
5. Agent bierze token z kubełka sag przed ofertą, wystawieniem albo sprzedażą do sklepu, bo każde z nich startuje sagę na hoście. Watcher podbija i dołącza bez tego kubełka i zapisuje wyniki `human_won_war` w ledgerze.
6. Każde żądanie agentów i watchera idzie przez jeden `GatewayClient`, którego kubełek tokenów trzyma się poniżej limitu gatewaya dla wywołań uwierzytelnionych, a stamtąd przez nginx do API. Logowania floty idą przez tego samego klienta i przez nginx trafiają do token endpointu Keycloaka.

## Start i zatrzymanie

[`app.main`](../../../Bots/src/auction_bots/app.py) ustala plik konfiguracji, czyta trzy pliki sekretów, konfiguruje logowanie z tymi trzema wartościami jako sekretami do zaczernienia i instaluje handlery, które przy SIGTERM i SIGINT ustawiają zdarzenie stopu. Potem uruchamia `run`, które robi po kolei to, co poniżej.

| Krok | Co się dzieje |
|---|---|
| obiekty | buduje `FleetRegistry`, `OutcomeLedger` (pojemność `max(window * 2, 100)`, czyli 100 przy domyślnym oknie 50), `MarketState`, `RecentIds`, `TokenEndpoint`, `GatewayClient` i `FeedConsumer` |
| strażnik | startuje `watch_for_stall`, który sprawdza co 30 sekund i kończy proces kodem 1, gdy przez `stall_timeout_s` (600 sekund) nie przyszła żadna odpowiedź |
| konta | dla każdego indeksu od 0 do `fleet.size - 1` losuje personę z `random.Random(seed + index)`, wyprowadza tożsamość i woła `provision_or_login` przez `provision_with_patience`, które czeka, gdy gateway jest niedostępny, nieudany bot jest pomijany i odnotowany w rejestrze |
| straż | gdy żaden bot nie zdołał się zalogować, loguje błąd i czeka bezczynnie na zdarzenie stopu albo strażnika |
| pierwsza resynchronizacja | jedno `GET /api/auctions`, porażka jest tylko logowana, a ledger zaczyna zapisywać przez `enable_outcomes()` dopiero po tym wywołaniu |
| sterowanie | tworzy kubełek sag, `Director` i `AuctionGate` |
| agenci | jeden `BotAgent` na sesję w kolejności indeksów, każdy z własnym `random.Random` z ziarnem złożonym z `seed` i indeksu |
| watcher | jeden `WarehouseWatcher`, którego koordynatorem jest sesja o najniższym indeksie |
| zadania | startuje konsumenta, dyrektora, watchera, pętlę podsumowania i pętlę resynchronizacji, a potem jedno zadanie na agenta |

Pierwszy tick agenta czeka `startup_ramp_s * position / count` sekund, czyli domyślnie 600 sekund rozłożonych na całą flotę. Reakcje na rynek startują od razu, rozłożona jest tylko praca ticka (portfel, doładowanie i ponowne wystawianie). Po zdarzeniu stopu `run` daje zadaniom 5 sekund na zakończenie i anuluje resztę.

## Linia podsumowania floty

Co 60 sekund `summary_loop` loguje linię `fleet summary`, a dyrektor loguje własną linię `knobs` w tym samym tempie ([director.md](director.md)). Podsumowanie niesie te klucze.

| Klucz | Znaczenie |
|---|---|
| `logged_in` | liczba sesji utworzonych na starcie, potem już nie maleje |
| `topups` | suma kwot, które boty dodały do portfeli, w walucie, a nie w wywołaniach |
| `paid_to_humans`, `received_from_humans` | sumy ceny końcowej po wynikach w ledgerze, `human_sold` liczy się jako zapłacone, a dwie pozostałe strony jako otrzymane |
| `active_listings` | liczba widoków w `MarketState`, co obejmuje aukcje graczy |
| `pending_listings` | wystawienia, które agenci utworzyli i które jeszcze nie zniknęły z ich własnej listy żywych |
| `bids_per_min` | oferty złożone od poprzedniego podsumowania |
| `rate_limited`, `conflicts` | liczniki odpowiedzi 429 i 409 z `GatewayClient`, skumulowane od startu |
| `saga_p50_s` | mediana ostatnich 20 opóźnień sag każdego agenta, zebrana razem |
| `knobs` | pięć wartości bieżących `Knobs` |

Obie sumy czytają `ledger.recent(500)`, ale ledger trzyma co najwyżej 100 wyników przy domyślnym oknie, więc obejmują ostatnie 100 wyników, a nie cały przebieg. Wynik `human_won_war` liczy się jako otrzymany, choć host spala płatność zwycięzcy.

## Niezmienniki

[`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md) podaje niezmienniki floty, a kod potwierdza każdy z nich.

- Funkcje polityk w [`fleet/policies/`](../../../Bots/src/auction_bots/fleet/policies) decydują wyłącznie ze swoich argumentów. Nie importują IO ani zegara, i to samo dotyczy `control_step` dyrektora.
- Każde żądanie HTTP idzie przez jeden `GatewayClient`, a jego 20 miejsc dla żądań w toku, kubełek i bramka logowania to jedyne bramki przed siecią. Kubełek sag to drugi `TokenBucket`, ale dotykają go tylko agenci i dyrektor.
- Konto jest człowiekiem, gdy jego id nie ma w rejestrze. [`FleetRegistry.is_human`](../../../Bots/src/auction_bots/fleet/registry.py) jest prawdziwe dla każdego id, które nie jest `None` i nie jest zarejestrowane, więc backend nie potrzebuje na to flagi.
- Sekrety nie trafiają do logów ani do `repr`. Filtr logowania zastępuje klucz API, hasło AMQP i sekret klienta Keycloaka, `TokenEndpoint` pomija ten sekret w swoim `repr`, a wyprowadzone hasła botów są trzymane z dala przez `repr=False` na polu i przez to, że nigdy się ich nie loguje.
- Flota niczego nie zmienia w `Backend/` ani `Frontend/`. Używa publicznego API, endpointów tylko dla botów, token endpointu Keycloaka i feedu rynkowego.

## Testy

Zestaw ma 174 testy, policzonych przez `pytest --collect-only -q`. Uruchamiaj z `Bots/` po utworzeniu środowiska wirtualnego opisanego w [`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md).

| Grupa | Testy | Co obejmuje |
|---|---|---|
| `tests/unit/` | 163 | polityki, dyrektora, stan i ledger, klienta i budżet, tożsamość, konsumenta, watchera i agenta, w 24 plikach |
| `tests/sim/` | 10 | symulator w czasie wirtualnym, 5 testów fałszywego rynku i 5 scenariuszy gwarancji |
| `tests/broker/` | 1 | konsument wobec prawdziwego kontenera RabbitMQ, oznaczony `broker` |

Symulator w [`tests/sim/`](../../../Bots/tests/sim) ma trzy części. `Scheduler` to wirtualny zegar UTC ze stertą callbacków i `sleep`, którego agenci używają zamiast prawdziwego, `FakeMarket` to host w pamięci z opóźnieniami sag, anty-snipingiem i stałymi wojen magazynowych, a `SimHuman` to skryptowane konto spoza rejestru. Pięć gwarancji w [`test_guarantees.py`](../../../Bots/tests/sim/test_guarantees.py) mówi, że kupujący człowiek nigdy nie płaci ponad `buy_cap`, że sprzedający człowiek dostaje co najmniej cenę oficjalną, że dyrektor zbiega w 20 krokach, że szczytowy ruch mieści się w limitach gatewaya i że flota nigdy nie licytuje własnych aukcji. Test zbieżności jest wyjątkiem, bo to zwykła pętla numeryczna nad `control_step` i nie używa symulatora.

Marker `broker` jest zadeklarowany w [`pyproject.toml`](../../../Bots/pyproject.toml), więc `pytest -m "not broker"` uruchamia wszystko, co nie potrzebuje Dockera. Job `bots` w CI uruchamia `ruff check`, `ruff format --check` i `pytest -q` na Pythonie 3.14 ([operations.md](operations.md)).

## Znane luki

To fakty o obecnym kodzie, a nie plany.

- Gdy żaden bot nie może się zalogować, na przykład przez zły klucz API albo niedziałający Keycloak, `run` loguje błąd i czeka bezczynnie. Strażnik kończy proces po 10 minutach ciszy, a `restart: unless-stopped` startuje go znowu, więc flota powtarza logowania w pętli, aż przyczyna zniknie.
- Bot odświeża token dopiero po 401. `BotSession.relogin_at` jest liczone i nigdy nie czytane, a cała flota loguje się w ciągu kilku minut. Tokeny wygasają więc w tych samych kilku minutach około 24 godziny później, a ponowne logowania ustawiają się w kolejce za bramką logowania 1,2 sekundy, która obsługuje dwa wywołania na bota.
- Watcher nie ma ścieżki ponownego logowania. Błąd `ApiError` obsługuje jako linię logu i polega na ticku agenta, który podmienia współdzielony obiekt sesji zwracany przez `agent.session`. To, że watcher potem widzi nowy token, wynika z lektury kodu, a nie z obserwacji.
- Awaria gatewaya dłuższa niż 10 minut restartuje flotę, gdy gateway wciąż nie działa. Bot, któremu nie uda się logowanie, jest pomijany do następnego restartu, a flota traktuje wtedy jego stare aukcje jak ludzkie.
- `Persona.bot_war_cap` i `Persona.rarity_taste` są losowane i nigdy nie czytane, zużywają tylko losowania. Parametr `knobs` funkcji `value_of` jest nieużywany, a `leave_warehouse` jest zdefiniowane i nigdy nie wołane.
- Pieniądze botów są bite. Bot poniżej progu doładowania woła `POST /api/wallets/funds` tylko dla botów, więc flota handlująca sama ze sobą dodaje walutę i nic jej nie wycofuje. [performance.md](../performance.md) zmierzył 278 tysięcy dodanych w dziesięć minut przez licznik `topups`.
- Ledger i sumy w podsumowaniu są ograniczone pojemnością ledgera 100, a nie 500, o które prosi podsumowanie.

## Rozdziały

| Rozdział | Co wyjaśnia |
|---|---|
| [README.md](README.md) | ten przegląd, mapę pakietu, cykl życia, linię podsumowania, niezmienniki, testy i znane luki |
| [accounts-and-gateway.md](accounts-and-gateway.md) | wyprowadzone tożsamości, provisioning i logowanie, rejestr, `GatewayClient`, dwa kubełki i strefy gatewaya |
| [market-feed.md](market-feed.md) | kolejkę i konsumenta, cztery zdarzenia, deduplikację, `MarketState`, resynchronizację i `OutcomeLedger` |
| [trading.md](trading.md) | persony i archetypy, wycenę, reakcję i tick `BotAgent`, `decide_bid`, wystawianie i mintowanie |
| [warehouse-wars.md](warehouse-wars.md) | `WarehouseWatcher`, wykrywanie ludzi, dopełnianie lobby, podbijanie, odkodowaną wartość i wynik wojny |
| [director.md](director.md) | gałki i trzy prawa sterowania, pętlę sterowania i dwie różne mediany sag |
| [operations.md](operations.md) | konfigurację, logowanie, obraz, Compose, produkcję, CI i sondę na żywo |

## Decyzje

- Jeden skryptowany proces dla całej floty, jeden kubełek tokenów pod limitem gatewaya i jeden kubełek sag, zamiast jednego procesu na bota, zaakceptowane 2026-11-18, zobacz [ADR-018](../adr/018-scripted-market-bots.md).
- Boty to zwykłe konta z rolą `Bot`, więc każda akcja rynkowa przechodzi tę samą walidację i zdarzenia co akcja gracza, zobacz [identity.md](../backend/identity.md).
- Żądania mutujące nie są kolejkowane, ani dla botów, ani dla graczy, zobacz [ADR-008](../adr/008-synchronous-writes-outbox-boundary.md).

## Powiązane dokumenty

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - jak cały system się składa.
- [../backend/identity.md](../backend/identity.md) - provisioning botów, rola `Bot` i czasy życia tokenów.
- [../backend/warehouses.md](../backend/warehouses.md) - wojny, do których dołącza watcher.
- [../backend/messaging.md](../backend/messaging.md) - outbox i katalog zdarzeń za feedem.
- [../infrastructure.md](../infrastructure.md) - gateway i broker, od których zależy flota.
- [../../../Bots/CLAUDE.md](../../../Bots/CLAUDE.md) - komendy dla deweloperów i niezmienniki.
