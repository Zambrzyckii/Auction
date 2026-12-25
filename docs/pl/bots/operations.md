# Operacje: konfiguracja, uruchamianie i weryfikacja

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/operations.md](../../en/bots/operations.md)

Ten rozdział jest dla osoby, która uruchamia flotę. Opisuje, jak ładowana jest konfiguracja i co steruje każda tabela `bots.toml`, sekrety i logowanie, obraz, usługę Compose z jej nakładką produkcyjną, job CI i sondę na żywo, która sprawdza działający stack. Zachowanie samej floty opisują pozostałe rozdziały tego folderu.

## Konfiguracja

[`Bots/bots.toml`](../../../Bots/bots.toml) to jedyny plik konfiguracji. [`config.py`](../../../Bots/src/auction_bots/config.py) deklaruje jeden zwykły pydantic `BaseModel` na tabelę, a `load_settings` czyta plik przez `tomllib`, stosuje nadpisania ze środowiska i waliduje wynik. Nie ma biblioteki ustawień ani prawie żadnych wartości domyślnych, więc brakujący klucz kończy walidację błędem przy starcie.

| Zmienna | Nadpisuje |
|---|---|
| `BOTS_FLEET_SIZE` | `[fleet] size` |
| `BOTS_SEED` | `[fleet] seed` |
| `BOTS_GATEWAY_URL` | `[gateway] url` |
| `BOTS_AMQP_HOST` | `[amqp] host` |
| `BOTS_API_KEY_FILE` | `[secrets] api_key_file` |
| `BOTS_AMQP_PASSWORD_FILE` | `[secrets] amqp_password_file` |
| `BOTS_OIDC_CLIENT_SECRET_FILE` | `[secrets] oidc_client_secret_file` |

`BOTS_CONFIG` nie jest jedną z nich. `app._config_path` czyta ją pierwszą i używa wskazanego pliku, a potem wraca do `./bots.toml` w katalogu roboczym i w końcu do pliku obok pakietu, `Bots/bots.toml`. Obraz kopiuje plik do `/app`, który jest katalogiem roboczym.

| Tabela | Klucze | Działanie |
|---|---|---|
| `[fleet]` | `size`, `seed`, `startup_ramp_s` | liczba botów, ziarno person i rozrzut pierwszych ticków |
| `[gateway]` | `url`, `stall_timeout_s`, `startup_patience_s` | bazowy URL gatewaya, cisza, po której proces się kończy, oraz czas, przez który start czeka na gateway odpowiadający 5xx albo wcale |
| `[budget]` | `rate_per_s`, `burst`, `login_interval_s`, `saga_rate_per_s`, `saga_rate_min_per_s`, `saga_burst` | kubełek żądań, bramka logowania i kubełek sag |
| `[amqp]` | `host`, `port`, `user`, `vhost`, `exchange`, `queue_prefix`, `message_ttl_ms`, `queue_expires_ms`, `prefetch` | połączenie z brokerem i kolejka floty |
| `[oidc]` | `token_path`, `client_id` | ścieżka token endpointu Keycloaka na gatewayu i klient, z którym flota się loguje |
| `[secrets]` | `api_key_file`, `amqp_password_file`, `oidc_client_secret_file` | trzy pliki sekretów |
| `[market]` | `resync_interval_s`, `prune_after_s` | okres resynchronizacji i horyzont czyszczenia |
| `[money]` | `topup_fraction`, `topup_interval_s` | kiedy bot doładowuje portfel i jak często |
| `[listing]` | `active_listings_min`, `active_listings_max`, `listing_rate_start`, `listing_rate_min`, `listing_rate_max` | pasmo żywych aukcji i zakres tempa wystawiania |
| `[warehouses]` | `list_poll_s`, `detail_poll_s`, `bot_war_target_min`, `bot_war_target_max` | dwa okresy pollingu i zakres celu wojny między botami |
| `[director]` | `interval_s`, `window`, `min_outcomes`, `target_margin`, `gain`, `dead_zone`, `generosity_start`, `saga_slow_p50_s`, `saga_fast_p50_s` | prawa sterowania |
| `[persona]` | zakresy cech i `birthday` | losowanie person |
| `[archetypes.*]` | `share`, zakresy mnożnika, bankrollu i kroku oraz opcjonalne `activity`, `single_bid`, `list_batch_min` i `list_batch_max` | jedna tabela na archetyp |

Liczby wewnątrz polityk są stałymi w swoich modułach, a nie ustawieniami, na przykład 40-sekundowe okno końcowe, 8-sekundowa przerwa po ofercie, 70-sekundowy timeout otwartej oferty, ceny i czasy wystawień oraz reguły lobby. Zmiana jednej z nich to zmiana kodu i nowy obraz, podczas gdy gałki dyrektora ruszają się w czasie działania.

## Sekrety i logowanie

`read_secret` czyta plik jako UTF-8 i obcina końcowe znaki nowej linii. `main` czyta klucz API, hasło AMQP i sekret klienta Keycloaka z trzech plików i przekazuje wszystkie trzy do `configure_logging` na poziomie `INFO`, który jest ustalony w kodzie. Compose montuje `bots_api_key` z `Infrastructure/secrets/bots-api-key.secret`, który generuje `gen-secrets.sh`, a ten sam plik zasila API jako `Bots:ApiKey` przez [`vault-init.sh`](../../../Infrastructure/vault/vault-init.sh). Drugim sekretem jest `rabbitmq_password`. Trzecim jest `keycloak_bots_client`, który Compose montuje z `Infrastructure/secrets/keycloak-bots-client.secret`, też generowanego przez `gen-secrets.sh`. Ten sam plik daje Keycloakowi sekret klienta `bots`, gdy ten przy pierwszym starcie importuje realm. Keycloak bierze go więc raz, a flota czyta go przy każdym starcie.

Logi to linie JSON na standardowym wyjściu z kluczami `ts`, `level`, `logger` i `msg` oraz obiektem `extra`, gdy wywołanie przekazało dodatkowe pola. `RedactingFilter` zastępuje trzy wartości sekretów przez `***` w komunikacie, w wyrenderowanym tracebacku, który pojawia się jako `exc` wewnątrz `extra`, i w każdym tekstowym polu dodatkowym. Inne wartości dodatkowe nie są ruszane. Haseł i tokenów botów nie ma na liście filtra, są trzymane z dala od logów przez `repr=False` i przez to, że nigdy nie trafiają do wywołania logującego.

## Obraz

[`Bots/Dockerfile`](../../../Bots/Dockerfile) startuje z `python:3.14-slim`, instaluje pakiet przez `pip`, kopiuje `bots.toml` i działa jako użytkownik `bots` z uid 1001. Punktem wejścia jest `python -m auction_bots`. Zależności są przypięte w [`pyproject.toml`](../../../Bots/pyproject.toml) do `aio-pika`, `httpx` i `pydantic`, a backendem budowania jest `hatchling`. Plik deklaruje `requires-python >=3.13`, a ruff celuje w `py313`, co są dolnymi granicami, podczas gdy obraz i CI działają na Pythonie 3.14.

## Compose

Usługa `bots` w [`compose.yaml`](../../../compose.yaml) stoi za profilem `bots`, więc zwykłe `docker compose up` jej nie startuje. Buduje `./Bots` i restartuje się z `unless-stopped`. Ma 1 CPU i 256 MB, system plików tylko do odczytu z tmpfs na `/tmp` i siedzi w sieciach `edge` i `data`. Czeka na zdrowy `gateway`, zdrowy `rabbitmq` i zdrowy `keycloak`, a gateway z kolei czeka na zdrowe `api`. Środowisko ustawia URL gatewaya, host brokera, trzy ścieżki plików sekretów i `BOTS_FLEET_SIZE`, które domyślnie wynosi 100. Broker publikuje na hoście tylko swój port zarządzania, więc flota dociera do AMQP przez sieć `data`. Usługa montuje sekrety `bots_api_key`, `rabbitmq_password` i `keycloak_bots_client`.

```bash
docker compose --profile bots up -d --build bots
docker compose logs -f bots
BOTS_FLEET_SIZE=10 docker compose --profile bots up -d bots
docker compose --profile bots stop bots
```

Wszystkie komendy biegną z korzenia repozytorium po tym, jak `./Infrastructure/secrets/gen-secrets.sh` utworzy pliki sekretów. Start trwa około 4 minuty, aż `logged_in` dojdzie do 100, na świeżej bazie i przy restarcie tak samo. Każdy bot robi dwa wywołania przez bramkę logowania 1,2 sekundy, wywołanie provisioningu, które odpowiada 409 dla istniejącego konta, i logowanie, a 200 wywołań przez bramkę trwa 240 sekund. Praca ticków jest potem rozłożona na `startup_ramp_s`, 600 sekund. Rotacja klucza API tworzy przy następnym starcie nową flotę kont, zobacz [accounts-and-gateway.md](accounts-and-gateway.md).

Plik Compose ma też profil `loadtest` dla scenariuszy k6. Scenariusze celują bezpośrednio w `http://api:8080` i omijają gateway, więc nie dotykają budżetu floty na gatewayu, ale działająca flota nadal dokłada swoje obciążenie do tego samego API. Tylko `gateway-limits.js` idzie przez gateway ([performance.md](../performance.md)).

## Flota potrzebuje Keycloaka

Boty logują się w Keycloaku, więc musi on działać, gdy flota startuje. Usługa `bots` czeka na zdrowy `keycloak`, więc `docker compose --profile bots up -d bots` uruchamia też jego. Docker nie stosuje tej kolejności, gdy restartuje kontenery po restarcie hosta, więc flota czeka także sama.

Gdy API przy starcie nie może się połączyć z Keycloakiem, provisioning odpowiada 503. Gdy Keycloak się zawiesi, 10-sekundowy timeout bota może zadziałać pierwszy, a log pokazuje wtedy `gateway unreachable` i status 0. Klient ponawia go po 1, 2 i 4 sekundach. `run` loguje wtedy `bot NNN waits for the gateway`, czeka 5 sekund i próbuje tego samego bota ponownie, dopóki od startu nie minie `startup_patience_s` (300 sekund). Limit obejmuje cały start, a nie każdego bota z osobna. Po nim `run` loguje `bot NNN provisioning failed` ze statusem w `extra` i pomija bota do restartu floty. Gdy pominięty zostanie każdy bot, `run` loguje `no bot could log in, idling until stop`, a strażnik po 10 minutach ciszy kończy proces, więc ten startuje od nowa. Gdy pominięta została tylko część botów, na przykład dlatego, że Keycloak wstał po tym limicie, flota działa bez nich aż do `docker compose --profile bots restart bots`. Ponowne logowanie po 401 robi te same dwa wywołania, więc też się nie udaje, dopóki Keycloak nie działa.

Plik sekretu klienta, który nie zgadza się z realmem, daje ten sam objaw. Provisioning przechodzi, Keycloak odrzuca żądanie tokenu, a każdy bot loguje `bot NNN provisioning failed` ze statusem, którym odpowiedział Keycloak, bez ponowienia. Może się to zdarzyć, gdy `keycloak-bots-client.secret` zostanie wygenerowany od nowa, a realm już istnieje, bo Keycloak bierze tę wartość tylko przy imporcie realmu.

Żaden z tych przypadków nie był sprawdzony na działającym stacku. Żaden test nie zatrzymuje tam Keycloaka, odpowiedź 503 jest testowana tylko w adapterze i handlerach Identity, a czekanie przy starcie jest testowane na atrapie rynku.

## Produkcja

[`compose.production.yaml`](../../../compose.production.yaml) nadpisuje usługę. Usuwa build i używa obrazu `ghcr.io/zambrzyckii/auction-bots` z tagiem `BOTS_IMAGE_TAG`, a gdy jest pusty, z `IMAGE_TAG`, resetuje profile do pustej listy, więc flota startuje bez żadnego profilu, i przypina `BOTS_FLEET_SIZE` do 100. Sekretów usługi nie rusza, więc flota produkcyjna też montuje `keycloak_bots_client`. Nie sprawdzono jeszcze, czy użytkownik `bots` w obrazie produkcyjnym może odczytać produkcyjną kopię `keycloak-bots-client.secret`. Komenda wdrożenia w [`Infrastructure/deploy/deploy`](../../../Infrastructure/deploy/deploy) pobiera obrazy i uruchamia `up -d --wait` z limitem 300 sekund, a gdy to się nie uda, wraca do poprzedniego commita. `BOTS_IMAGE_TAG` nazywa zawartość `Bots/`, więc wdrożenie, które nie dotyka floty, zostawia jej kontener w spokoju. Drogę od commita do hosta opisuje [deployment.md](../deployment.md).

## CI

Job `bots` w [`ci.yml`](../../../.github/workflows/ci.yml) działa w katalogu `Bots` na Pythonie 3.14. Instaluje pakiet przez `pip install -e ".[dev]"`, a potem uruchamia `ruff check .`, `ruff format --check .` i `pytest -q`, co obejmuje test brokera. Job `image` ma gałąź macierzy, która buduje `Bots` jako `ghcr.io/zambrzyckii/auction-bots` i wypycha go przy pushu, a job `deploy` potrzebuje zarówno joba `bots`, jak i joba `image`, a także opisanego niżej joba `compose-keycloak`.

Job `compose-keycloak` też startuje flotę. Jego skrypt [`bot-fleet.sh`](../../../Infrastructure/keycloak/checks/bot-fleet.sh) uruchamia trzy boty, czeka na `fleet started` z 3 agentami, a potem uruchamia [`scripts/keycloak_token_check.py`](../../../Bots/scripts/keycloak_token_check.py) w kontenerze `bots`. Ten skrypt pobiera przez gateway token Keycloaka dla bota 000 i czyta nim inwentarz bota, co pokazuje, że API przyjmuje ten token.

Zanim wystartuje flotę, ten sam job uruchamia [`bot-provisioning.sh`](../../../Infrastructure/keycloak/checks/bot-provisioning.sh), który sprawdza stronę hosta w provisioningu. Skrypt provisionuje własne konto `ci-fleet-bot@bots.test` (201) i pobiera dla niego token z klientem `bots`. Potem usuwa konto w Keycloaku, widzi, że żądanie tokenu odpowiada 400, provisionuje ponownie (409) i znowu dostaje token, co pokazuje, że ścieżka 409 odtwarza konto.

## Sonda na żywo

[`Bots/scripts/live_probe.py`](../../../Bots/scripts/live_probe.py) sprawdza działający stack z zewnątrz. Uruchom ją z `Bots/` przy postawionym stacku i profilu.

```bash
.venv/bin/python scripts/live_probe.py --fleet-size 10 [--resilience]
```

Drukuje jedną linię `PASS` albo `FAIL` na sprawdzenie i końcową liczbę i kończy się kodem różnym od zera, gdy dowolne sprawdzenie zawiodło. Rejestruje własnego gracza, używa bota pomocniczego o indeksie 999, żeby dać mu pieniądze, i czyta log floty przez `docker compose logs`. Czyta też sekret klienta Keycloaka, z `Infrastructure/secrets/keycloak-bots-client.secret`, chyba że `BOTS_OIDC_CLIENT_SECRET_FILE` wskazuje inny plik. Każde jej logowanie, także logowanie jej własnego gracza, to żądanie tokenu do Keycloaka z klientem `bots`. Sondę dostosowano do tej zmiany i od tego czasu jej nie uruchomiono.

| Faza | Co sprawdza |
|---|---|
| P1 | `/health/ready` odpowiada 200, kontener działa, podsumowanie pokazuje `logged_in` równe rozmiarowi floty w ciągu 3 minut, a w logu nie ma 429 |
| P2 | gracz rejestruje się i loguje, dostaje portfel i trzy przedmioty startowe |
| P3 | gracz wystawia przedmiot, flota licytuje na poziomie ceny oficjalnej lub wyżej w ciągu 60 sekund, wygrywa bot, a sprzedający dostaje co najmniej cenę oficjalną |
| P4 | gracz kupuje tanie wystawienie floty poniżej pułapu, żadna oferta floty nie wypada w ostatnich 30 sekundach, a przedmiot dociera |
| P5 | gracz dołącza do wojny, lobby dochodzi do 3 graczy w ciągu 15 sekund, podbicia floty nad graczem zostają poniżej pułapu, a manifest, przedmioty i zwrot wpisowego docierają |
| P6 | brak 429, oferty na minutę powyżej zera, dyrektor steruje żywymi aukcjami ku pasmu dla rozmiaru floty, a kolejka floty ma dokładnie jednego konsumenta |
| P7 | tylko z `--resilience`, feed łączy się ponownie w ciągu 30 sekund od restartu brokera, flota dalej licytuje, a kontener przeżywa restart API |

Pasmo żywych aukcji zależy od rozmiaru floty, `ACTIVE_LISTINGS_RANGE` trzyma 5 do 30 dla floty 10 i 20 do 30 dla 100, a każdy inny rozmiar używa 5 do 30. Sonda zależy od czasu, na przykład polluje wojnę raz na sekundę i może przegapić dwa podbicia w tej samej sekundzie.

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty.
- [accounts-and-gateway.md](accounts-and-gateway.md) - trzy używane sekrety, bramka logowania i kubełki.
- [director.md](director.md) - ustawienia praw sterowania.
- [../operations.md](../operations.md) - runbook dla reszty stacku.
- [../deployment.md](../deployment.md) - pipeline i nakładka produkcyjna.
- [../infrastructure.md](../infrastructure.md) - gateway i broker.
