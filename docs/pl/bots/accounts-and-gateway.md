# Konta i klient gatewaya

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/accounts-and-gateway.md](../../en/bots/accounts-and-gateway.md)

Każdy bot to zwykłe konto, które flota przy każdym starcie tworzy albo odnajduje, a każde jego wywołanie idzie przez jednego klienta HTTP, który wydaje dwa rodzaje budżetu. Ten rozdział opisuje, jak tożsamość wynika z klucza API, jak zachowują się provisioning i logowanie, rejestr odróżniający boty od ludzi, `GatewayClient` z ponowieniami i typowanymi błędami, dwa kubełki i bramkę logowania oraz to, jak strefy gatewaya mają się do nich. Stronę hosta w provisioningu opisuje [identity.md](../backend/identity.md).

## Przegląd

| Plik | Rola |
|---|---|
| [`fleet/identity.py`](../../../Bots/src/auction_bots/fleet/identity.py) | `fingerprint`, `derive_identity`, `BotIdentity`, `BotSession`, `provision_or_login` i `read_jwt_claims` |
| [`fleet/registry.py`](../../../Bots/src/auction_bots/fleet/registry.py) | `FleetRegistry`, zbiór id użytkowników floty |
| [`api/client.py`](../../../Bots/src/auction_bots/api/client.py) | `GatewayClient`, `TokenEndpoint`, protokół `MarketApi`, typowane błędy i `ClientStats` |
| [`api/budget.py`](../../../Bots/src/auction_bots/api/budget.py) | `TokenBucket` i `LoginGate` |
| [`api/models.py`](../../../Bots/src/auction_bots/api/models.py) | DTO, zamrożone modele pydantic z aliasami camelCase poza `TokenGrant` |

## Tożsamość

`fingerprint` to pierwsze sześć znaków hex z SHA-256 klucza API. `derive_identity` buduje wszystko o koncie z klucza, indeksu bota i wylosowanej persony, więc restart znajduje te same konta.

| Pole | Wartość |
|---|---|
| email | `bot-NNN-<fingerprint>@bots.auction.local` z indeksem dopełnionym do trzech cyfr |
| nazwa użytkownika | imię persony, trzycyfrowy indeks i pierwsze trzy znaki fingerprintu |
| imię, nazwisko | imię i nazwisko persony |
| hasło | pierwsze 20 znaków base64 URL-safe z HMAC-SHA256 po `bot-<index>-<fingerprint>` z kluczem API, a za nimi `Aa1!` |
| data urodzenia | `[persona].birthday` z konfiguracji, `1975-01-01` w `bots.toml` |

Pole hasła ma `repr=False`, więc `BotIdentity` wypisana w logu go nie pokazuje. Ponieważ klucz zasila email i hasło, zrotowany klucz tworzy nowy zbiór kont, a stare konta zostają w bazie z portfelami i przedmiotami, podczas gdy nic się na nie nie loguje.

## Provisioning i logowanie

`provision_or_login` zawsze woła najpierw `POST /api/users/bots` z kluczem w nagłówku `X-Api-Key`, a potem loguje. Logowanie to password grant na token endpoincie Keycloaka przez gateway. `GatewayClient.login` wysyła formularz z `grant_type=password`, `client_id`, `client_secret`, `username` (email bota) i `password` na `/auth/realms/auctionserver/protocol/openid-connect/token`. Ścieżka i id klienta `bots` pochodzą z `[oidc]` w `bots.toml`, a skąd pochodzi sekret, mówi [operations.md](operations.md). Klient rozstrzyga, co znaczy 409, po tekście komunikatu, a host sprawdza email przed nazwą użytkownika w [`RegisterBotCommandHandler`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/RegisterBot/RegisterBotCommandHandler.cs), dlatego restart, przy którym zajęte są oba, zawsze dostaje odpowiedź `EmailTaken`.

| Odpowiedź wywołania provisioningu | Wynik |
|---|---|
| 201 | konto jest nowe, bot się loguje |
| 409 z `email` w komunikacie (`EmailTaken`) | konto istnieje, bot się loguje |
| 409 z `username` w komunikacie (`UsernameTaken`) | `provision_or_login` zwraca `None`, a `run` pomija bota na czas życia procesu |
| `ApiUnavailable`, czyli 5xx albo brak odpowiedzi | `run` próbuje tego samego bota co 5 sekund, dopóki od startu nie minie `startup_patience_s`, potem pomija go jak w następnym wierszu |
| każdy inny `ApiError` | `run` loguje ostrzeżenie ze statusem i pomija bota |

Po każdym z dwóch pierwszych wierszy bot ma też konto w Keycloaku. Przy 201 host utworzył je, zanim zapisał użytkownika. Przy 409 dla emaila host najpierw tworzy brakujące konto w Keycloaku, gdy zapisany użytkownik ma rolę `Bot` i hasło się zgadza. Gdy host nie może się połączyć z Keycloakiem, provisioning odpowiada 503 i bot w ogóle nie dochodzi do żądania tokenu. API ma drugi sposób na utworzenie brakującego konta. Przy ustawionym `Oidc:ImportUsersOnStartup`, jak w `compose.yaml`, [`UserImporter`](../../../Backend/src/AuctionServer.Api/Infrastructure/UserImport/UserImporter.cs) raz przy starcie API importuje do Keycloaka każdego zapisanego użytkownika, który nie ma tam konta, także boty. Nie ponawia próby, więc gdy Keycloak w tym momencie nie odpowiada, import się przerywa, a bot dostaje konto ścieżką 409.

Tabela obejmuje tylko wywołanie provisioningu. Gdy przy starcie żądanie tokenu kończy się 5xx albo brakiem odpowiedzi, bot przechodzi to samo czekanie `startup_patience_s`, które powtarza oba wywołania. 429 klient ponawia do 3 razy. Każde inne 4xx, albo 429, które nie ustępuje, powoduje pominięcie bota.

Pominięty bot jest zaznaczany w rejestrze przez `skip`, więc `FleetRegistry.complete` nadal może stać się prawdziwe, a `run` loguje ostrzeżenie, gdy tak nie jest. Z odpowiedzi Keycloaka czytany jest tylko `access_token`, przez `TokenGrant`, a `login` zwraca go jako `LoginResponse`, w którym `refresh_token` zostaje `None`. Klient `bots` w [`realm.json`](../../../Infrastructure/keycloak/realm.json) ma `use.refresh.tokens` ustawione na `false`, a `access.token.lifespan` na 86400 sekund, więc token żyje 24 godziny. `read_jwt_claims` bierze id użytkownika z `nameid`, a wygaśnięcie z `exp`, bez sprawdzania podpisu, a wynikiem jest `BotSession`. Token Keycloaka niesie oba claimy, więc harmonogram ponownego logowania się nie zmienia.

`BotSession` niesie też `relogin_at`, moment 60 minut plus do 30 losowych minut przed wygaśnięciem. Nic tego nie czyta. Bot loguje się ponownie dopiero po 401, przez `_authorized` w [`agent.py`](../../../Bots/src/auction_bots/fleet/agent.py), które woła domknięcie `relogin` zbudowane w `app.py`. To domknięcie powtarza `provision_or_login`, zapisuje nową sesję we współdzielonej mapie `sessions` i rzuca `ApiUnavailable(503)`, gdy wynikiem jest `None`. Nieudane ponowne logowanie jest logowane jako nieudana reakcja, tick albo oferta. Stara sesja zostaje, więc następne 401 próbuje od nowa.

## Rejestr

`FleetRegistry` jest tworzony z oczekiwanym rozmiarem floty. `add` zapisuje id użytkownika i indeks, `skip` zapisuje tylko indeks, a `complete` jest prawdziwe, gdy skończonych indeksów jest tyle, ile oczekiwano. `is_human` zwraca prawdę dla id, które nie jest `None` i nie ma go w zbiorze, więc każde konto spoza floty liczy się jako człowiek, także konta pozostałe po wcześniejszym kluczu API. Rejestr jest jedynym źródłem tej decyzji, a `MarketState`, polityki i watcher dostają `is_human` jako funkcję.

## GatewayClient

`GatewayClient` implementuje protokół `MarketApi` i przepuszcza każde wywołanie przez `_send`. Klient ma timeout 10 sekund, a `ClientStats` liczy `requests`, `rate_limited`, `conflicts` i `unavailable` oraz pamięta czas ostatniej odpowiedzi. Konstruktor wymaga `TokenEndpoint`, zamrożonej dataclass ze ścieżką tokenu, id klienta i sekretem klienta, której `repr` pomija sekret. Każdy obrót pętli w `_send` wykonuje te kroki.

1. Gdy wywołanie jest oznaczone `through_login_gate`, co dotyczy tylko `provision_bot` i `login`, czeka na `LoginGate`. Żądanie tokenu z `login` przechodzi więc przez bramkę.
2. Czeka na jedno z 20 miejsc dla żądań w toku, a potem pobiera jeden token z kubełka żądań.
3. Wysyła żądanie z tokenem bearer albo dodatkowymi nagłówkami. `login` wysyła formularz, a każde inne ciało to JSON. Każda odpowiedź, także 502, przesuwa `last_response_at`. Miejsce jest znów wolne, zanim zacznie się czekanie na ponowienie.
4. Błąd transportu albo status 500 i wyżej liczy się jako niedostępność i ponawia po 1, 2 i 4 sekundach, a czwarta porażka rzuca `ApiUnavailable`. Gdy czwartą porażką jest błąd transportu, klient loguje `gateway unreachable` z klasą błędu.
5. 429 liczy się jako ograniczenie tempa i ponawia do 3 razy po czasie z nagłówka `Retry-After`, albo po 1 sekundzie, gdy go brak lub nie jest liczbą, a potem rzuca `RateLimited`.
6. Każdy inny status 400 i wyżej rzuca typowany błąd, a 409 jest najpierw liczone w `conflicts`.

Ponowienie przechodzi przez bramkę i kubełek jeszcze raz, więc ponowienia wydają budżet jak każde inne wywołanie. Komunikat błędu to pole `error` z ciała JSON albo surowy tekst.

| Status | Błąd |
|---|---|
| 400 | `BadRequest` |
| 401 | `Unauthorized` |
| 403 | `Forbidden` |
| 404 | `NotFound` |
| 409 | `Conflict` albo jeden z `BidInProgress` (komunikat zawiera "bid is already being processed"), `EmailTaken` (zawiera "email") i `UsernameTaken` (zawiera "username") |
| 429 | `RateLimited` |
| 5xx, błąd transportu | `ApiUnavailable` |
| inne | `ApiError` |

Podtypy 409 zależą od angielskiego brzmienia komunikatów hosta, na przykład `BidInProgressException` w module Auctions i dwóch wyjątków tożsamości. Przeredagowany komunikat zamieniłby je w zwykły `Conflict`.

## Dwa kubełki i bramka logowania

[`TokenBucket`](../../../Bots/src/auction_bots/api/budget.py) trzyma do `burst` tokenów i uzupełnia je z tempem `rate` na sekundę. `acquire` bierze jeden token albo śpi tyle, ile jeden potrzebuje, w kawałkach najwyżej 5 sekund. `set_rate` najpierw uzupełnia tokeny po starym tempie, a potem je przełącza, i to jest dźwignia, za którą ciągnie dyrektor w kubełku sag. Przy tempie 0 `acquire` czeka w kawałkach po 5 sekund, aż tempo się zmieni. `LoginGate` pozwala na jedno przejście na `interval_s` i każdego innego wołającego usypia do następnego slotu.

| Bramka | Konfiguracja | Wartość | Kto przez nią przechodzi |
|---|---|---|---|
| kubełek żądań | `[budget] rate_per_s`, `burst` | 45 na sekundę, zapas 60 | każde żądanie `GatewayClient` |
| miejsca w toku | `max_in_flight` w `GatewayClient` | 20 | każde żądanie `GatewayClient` |
| bramka logowania | `[budget] login_interval_s` | 1,2 sekundy | `provision_bot` i `login` |
| kubełek sag | `[budget] saga_rate_per_s`, `saga_burst` | 0,5 na sekundę, zapas 5 | oferty, wystawienia i sprzedaże do sklepu agentów |

Kubełek żądań należy do klienta, a kubełek sag to osobny obiekt tworzony w `run`, który tylko agenci pobierają i tylko dyrektor steruje. Mintowanie przedmiotu oraz dołączenia i podbicia watchera nie przechodzą przez kubełek sag. Dołączenie startuje na hoście sagę blokady wpisowego ([`JoinWarehouseWarCommandHandler`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Command/JoinWarehouseWar/JoinWarehouseWarCommandHandler.cs)), więc kubełek sag nie jest całą granicą obciążenia, które trafia do potoku doręczania.

Kubełek żądań ogranicza, ile żądań startuje na sekundę, a miejsca w toku ograniczają, ile czeka na odpowiedź. Ta druga granica musi być niższa niż 100 połączeń puli httpx. httpcore 1.0.9 bezpowrotnie traci miejsce w puli, gdy żądaniu czekającemu na połączenie skończy się czas dokładnie w chwili, w której je dostaje, a pula bez miejsc odpowiada na każde wywołanie `PoolTimeout` aż do restartu procesu. Przy najwyżej 20 żądaniach w toku żadne nie czeka w kolejce puli. Pomagają też agenci, bo jeden bot ma jedno wspólne zapytanie o portfel. Po starcie żaden bot nie zna swojego portfela, a pierwsza resynchronizacja budzi wszystkie dla każdej żywej aukcji.

## Strefy gatewaya

[`nginx.conf`](../../../Infrastructure/gateway/nginx.conf) definiuje trzy strefy żądań, a [`server-common.conf`](../../../Infrastructure/gateway/server-common.conf) je stosuje.

| Strefa | Klucz | Tempo | Dotyczy |
|---|---|---|---|
| `authenticated` | adres, dla żądań z nagłówkiem `Authorization` | 60 na sekundę | każde wywołanie `/api/` z tokenem bearer, zapas 120 |
| `anonymous` | adres, dla żądań bez tego nagłówka | 20 na sekundę | każde wywołanie `/api/` bez niego, zapas 40 |
| `login` | adres | 1 na sekundę | tylko `/api/users/login`, `/api/users/register` i token endpoint Keycloaka, zapas 5 |

Kubełek 45 na sekundę jest poniżej 60 dla wywołań uwierzytelnionych, a tam trafia prawie cały ruch floty. Wywołania bez tokena bearer wpadają do strefy anonimowej, o czym kubełek nie wie. Resynchronizacja `GET /api/auctions` jest jednym takim wywołaniem, raz na minutę, a `POST /api/users/bots` niesie `X-Api-Key` i żadnego nagłówka `Authorization`, więc też jest anonimowe i nie leży w strefie logowania. Bramka 1,2 sekundy na provisioningu jest zatem własnym wyborem floty, a bramka trzyma provisioning i logowanie razem na nie więcej niż około 0,83 wywołania na sekundę, poniżej 1 na sekundę strefy logowania. Żądanie tokenu należy do tej strefy, bo jego location w `server-common.conf` stosuje strefę `login` i żadnej innej.

## Używane API

Protokół `MarketApi` ma 17 metod, a flota woła 15 z nich.

| Obszar | Wywołania |
|---|---|
| konta | `POST /api/users/bots`, `POST /auth/realms/auctionserver/protocol/openid-connect/token` (Keycloak) |
| portfel | `GET /api/wallets/{id}`, `POST /api/wallets/funds` (tylko rola bota) |
| inwentarz | `GET /api/inventory`, `POST /api/inventory/items` (tylko rola bota), `POST /api/inventory/{id}/sell` |
| aukcje | `GET /api/auctions?limit=`, `GET /api/auctions/mine`, `POST /api/auctions`, `POST /api/auctions/{id}/bid` |
| magazyny | `GET /api/warehouses?limit=`, `GET /api/warehouses/{id}`, `POST /api/warehouses/{id}/join`, `POST /api/warehouses/{id}/bids` |
| zdefiniowane, nieużywane przez flotę | `get_auction` (woła je tylko [`live_probe.py`](../../../Bots/scripts/live_probe.py)) i `leave_warehouse` |

DTO w `models.py` dziedziczą po `CamelModel`, który mapuje pola snake_case na aliasy camelCase, zamraża instancję i ignoruje nieznane pola, a `UtcDatetime` traktuje datę bez strefy jako UTC. `TokenGrant` jest wyjątkiem. To zwykły zamrożony model pydantic, który ignoruje nieznane pola, bo Keycloak nazywa pole `access_token`. Zdarzenia feedu używają innej klasy bazowej z aliasami PascalCase, zobacz [market-feed.md](market-feed.md).

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty i jej znane luki.
- [trading.md](trading.md) - agenci, którzy używają klienta i kubełka sag.
- [operations.md](operations.md) - trzy sekrety i nadpisania ze środowiska.
- [../backend/identity.md](../backend/identity.md) - polityka `BotProvisioning` i czasy życia tokenów.
- [../infrastructure.md](../infrastructure.md) - gateway i jego limity.
