# Operacje

> Wersja polska. Angielski odpowiednik 1:1: [../en/operations.md](../en/operations.md)

Praktyczne procedury uruchamiania stacku compose. Pliki sekretów, cykl życia dev-vaulta bez reseedera, ćwiczenie unseal, backupy bazy i ćwiczenie odtwarzania zostały przećwiczone na żywym stacku 2026-11-04. Przywracanie martwych wierszy outboxa przyszło z hardeningiem z 2026-11-07, flota botów 2026-11-19, a reseeder vaulta i kopie poza hostem 2026-12-04, więc przebieg z 2026-11-04 ich nie obejmował. Procedury Keycloaka doszły 2026-12-23, a import użytkowników przy starcie 2026-12-24. CI przy każdym pushu wykonuje wywołanie `kcadm`, utworzenie użytkownika, drugi start na istniejącej bazie, ponowne utworzenie klienta `game-login` i import przy starcie. Ręcznie uruchomiono tylko te wywołania, które [Administracja Keycloakiem](#administracja-keycloakiem) opisuje dla hosta produkcyjnego pod datą 2026-12-25.

## Pliki sekretów

`Infrastructure/secrets/gen-secrets.sh` tworzy wszystko, czego stack potrzebuje. Uruchom go raz przed pierwszym `docker compose up`. Jedenaście losowych wartości trafia do plików `*.secret`, obok nich leżą trzy placeholdery wartości Backblaze, które host produkcyjny nadpisuje, a dwa pliki pochodne są przebudowywane przy każdym uruchomieniu, userlista PgBouncera i konfiguracja domyślnych poświadczeń RabbitMQ. Istniejące pliki `.secret` nigdy nie są nadpisywane, więc ponowne uruchomienie jest bezpieczne.

Git ignoruje cały katalog poza generatorem i szablonami `*.example`.

Stack konsumuje te pliki na trzy sposoby.

- Sekrety plikowe compose montowane pod `/run/secrets`. PostgreSQL i Redis czytają stamtąd swoje hasła, a wszystkie trzy kontenery vaulta czytają deweloperski root token. Keycloak czyta pięć, hasło swojej bazy, hasło administratora bootstrap i trzy sekrety klientów, a `keycloak-db-init` czyta hasło PostgreSQL i hasło bazy Keycloaka. Flota botów czyta trzy, klucz API botów, hasło RabbitMQ i sekret klienta `bots`.
- Zwykłe montowania read-only dla dwóch plików pochodnych. PgBouncer dostaje `pgbouncer-userlist.txt` jako swój `auth_file`, RabbitMQ dostaje `rabbitmq-defaults.conf` jako wpis `conf.d` (obraz twardo odrzuca zmienną `RABBITMQ_DEFAULT_PASS_FILE`, więc plik konfiguracyjny to wspierana droga).
- `vault-init` czyta te same pliki i seeduje sekrety aplikacji do OpenBao pod `secret/auction/api`.

Aby zrotować hasło infrastruktury, zmień jego plik `.secret`, uruchom ponownie `gen-secrets.sh` dla odświeżenia plików pochodnych, odtwórz dotkniętą usługę i zrestartuj api (trzyma w pamięci wartości odczytane z vaulta). Wyjątkiem jest PostgreSQL, jego katalog danych pamięta hasło z pierwszej inicjalizacji, więc zmiana wymaga `docker volume rm proj_pgdata` (dane dev przepadają) albo ręcznego `ALTER ROLE`.

Pięć plików Keycloaka zachowuje się inaczej, bo cztery z tych wartości Keycloak kopiuje przy pierwszym starcie do własnej bazy.

| Plik | Kiedy jest czytany | Jak go później zmienić |
|---|---|---|
| `keycloak-db-password.secret` | przy każdym starcie, `keycloak-db-init` ustawia z niego hasło roli | edytuj plik, potem `docker compose up -d --force-recreate keycloak-db-init keycloak` |
| `keycloak-admin-password.secret` | przez Keycloaka tylko przy pierwszym starcie na pustej bazie, gdy tworzy administratora bootstrap, oraz przez każde wywołanie `kcadm` | zmień hasło w Keycloaku, potem wpisz tę samą wartość do pliku |
| `keycloak-api-client.secret` | przez Keycloaka tylko w imporcie realmu przy pierwszym starcie oraz przez `vault-init` jako `Oidc:AdminClientSecret` | zmień sekret klienta w realmie przez `kcadm`, wpisz tę samą wartość do pliku, potem zaseeduj vault ponownie i zrestartuj api jak przy każdym sekrecie aplikacji |
| `keycloak-bots-client.secret` | przez Keycloaka tylko w imporcie realmu przy pierwszym starcie oraz przez flotę botów przy każdym starcie | zmień sekret klienta w realmie przez `kcadm`, wpisz tę samą wartość do pliku, potem `docker compose --profile bots up -d --force-recreate bots` |
| `keycloak-login-client.secret` | przez Keycloaka tylko w imporcie realmu przy pierwszym starcie oraz przez `vault-init` jako `Oidc:LoginClientSecret` | zmień sekret klienta w realmie przez `kcadm`, wpisz tę samą wartość do pliku, potem zaseeduj vault ponownie i zrestartuj api jak przy każdym sekrecie aplikacji |

Sama edycja pliku zostawia Keycloaka na starej wartości. Żadna z tych rotacji nie była jeszcze ćwiczona. Nie sprawdzono, czy nierootowy użytkownik `bots` z obrazu produkcyjnego może odczytać kopię `keycloak-bots-client.secret` na hoście produkcyjnym.

## Cykl życia deweloperskiego vaulta

Usługa `vault` uruchamia OpenBao w trybie dev, w pamięci, od razu odpieczętowany, root token pochodzi z `vault-root-token.secret`. Każdy restart czyści go do zera.

`vault-init` seeduje go przy każdym `docker compose up -d`, a serwis `vault-reseeder` wykonuje ten sam skrypt w pętli i w ciągu 15 sekund seeduje ponownie, gdy vault wróci pusty, na przykład po restarcie hosta. Skrypt włącza AppRole i silnik KV v2, zapisuje politykę `auction-api` (odczyt wyłącznie `secret/data/auction/api`), tworzy AppRole, wkłada sześć sekretów aplikacji i zostawia świeże pliki `role-id` oraz `secret-id` w wolumenie `vaultcreds`.

Api czyta vault raz przy starcie, więc po każdym seedowaniu vaulta zrestartuj api przez `docker compose restart api`. Gdy vaulta nie ma, api kończy się czytelnym `Vault at 'http://vault:8200' is unreachable or timed out`, a polityka restartów ponawia próby, aż vault wróci. Po restarcie vaulta reseeder uzupełnia go sam; działające api trzyma wartości odczytane na starcie, więc restartuj api tylko wtedy, gdy zmieniły się same wartości sekretów.

## Ćwiczenie unseal (tryb trwały)

`compose.vault-persistent.yaml` przełącza vault na magazyn raft (wolumen `vaultdata`) z ręcznym odpieczętowaniem, czyli zachowanie prawdziwych wdrożeń. Ćwiczenie, zweryfikowane od początku do końca:

1. `docker compose -f compose.yaml -f compose.vault-persistent.yaml up -d vault`
2. Tylko za pierwszym razem, zainicjalizuj i zachowaj wynik w bezpiecznym miejscu:
   `docker compose exec -e BAO_ADDR=http://127.0.0.1:8200 vault bao operator init -key-shares=1 -key-threshold=1`
3. Odpieczętuj:
   `docker compose exec -e BAO_ADDR=http://127.0.0.1:8200 vault bao operator unseal <klucz unseal>`
4. Przepisz wartość `Initial Root Token` do `Infrastructure/secrets/vault-root-token.secret`, aby `vault-init` mógł się zalogować.
5. `docker compose -f compose.yaml -f compose.vault-persistent.yaml up -d`, potem `docker compose restart api`.
6. Zrestartuj vault i uruchom `bao status`. `Initialized true` razem z `Sealed true` oznacza, że dane przetrwały, a pieczęć wróciła. Powtórz krok 3 i stack sam dochodzi do siebie.

Powrót do trybu dev to trzy kroki. Przegeneruj plik root tokena przez `rm Infrastructure/secrets/vault-root-token.secret && ./Infrastructure/secrets/gen-secrets.sh`, bo tryb dev odmawia root tokena w formacie tokenów serwisowych `s.` (złapane na żywo podczas ćwiczenia). Następnie `docker compose up -d --force-recreate vault vault-init` oraz `docker compose restart api`. Na końcu `docker volume rm proj_vaultdata` usuwa dane rafta.

## Administracja Keycloakiem

Gateway odpowiada 404 na konsolę administracyjną Keycloaka i na realm `master`, więc administracja idzie przez `kcadm.sh` wewnątrz kontenera. Administratorem jest konto bootstrap o nazwie z `KC_BOOTSTRAP_ADMIN_USERNAME` (`admin`), które Keycloak oznacza jako tymczasowe.

Każde wywołanie ma ten sam kształt, a zmienia się tylko część między `kcadm.sh` a `--no-config`.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh get realms/auctionserver --fields realm --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
```

- `KC_CLI_PASSWORD` przekazuje hasło do `kcadm` bez umieszczania go w linii poleceń.
- `--no-config` loguje na to jedno wywołanie i nie zapisuje pliku sesji.
- `--server` to własny adres Keycloaka wewnątrz kontenera, a `--realm master` to realm, do którego loguje się administrator. Realm, na którym wywołanie pracuje, siedzi w ścieżce, `realms/auctionserver`.

Na hoście produkcyjnym stack działa jako projekt Compose `auctions`, uruchomiony z nakładką produkcyjną i `IMAGE_TAG` ([deployment.md](deployment.md#komenda-wdrożenia)). Komendy na tej stronie są napisane dla stacku uruchomionego zwykłym `docker compose up -d`. Wywołanie `kcadm.sh` trafia do kontenera produkcyjnego bez nazwy projektu, nakładki i tagu przez `docker exec -i`, a kontener znajdują etykiety Compose.

```
docker ps -q --filter label=com.docker.compose.project=auctions --filter label=com.docker.compose.service=keycloak
```

W miejsce `docker compose exec -T keycloak` wstaw `docker exec -i <id kontenera>`, a resztę wywołania zostaw bez zmian.

Żeby utworzyć użytkownika, wyślij JSON na standardowe wejście przez `-f -`.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh create realms/auctionserver/users -f - --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"' <<EOF
{"username": "<e-mail>", "email": "<e-mail>", "enabled": true,
 "attributes": {"publicUserId": ["<GUID małymi literami>"]}, "groups": ["/Bot"],
 "credentials": [{"type": "password", "value": "<hasło>", "temporary": false}]}
EOF
```

Realm odrzuca użytkownika bez `publicUserId`. Grupa nadaje rolę, `/User`, `/Bot` albo `/Admin`. Od 2026-12-24 Identity samo zakłada konta w Keycloaku, a użytkownik utworzony ręcznie przez `kcadm` nadal istnieje tylko w Keycloaku. Api przyjmuje jego token, a żaden moduł nie zna tego `publicUserId`.

Keycloak importuje `Infrastructure/keycloak/realm.json` tylko wtedy, gdy realm nie istnieje. Późniejsza edycja pliku trafia do nowego, pustego stacku i nigdzie więcej. Na działającym realmie wprowadź tę samą zmianę przez `kcadm.sh update realms/auctionserver -s <klucz>=<wartość>` i utrzymuj plik w zgodzie z realmem.

Realm utworzony przed 2026-12-25 nie ma klienta `game-login`, a import go nie dodaje. Utwórz najpierw plik sekretu, a potem klienta, oba przed wdrożeniem, które ich potrzebuje. Wdrożenie nie uruchamia `gen-secrets.sh`, więc na hoście produkcyjnym plik powstaje ręcznie.

```
openssl rand -hex 16 > Infrastructure/secrets/keycloak-login-client.secret
```

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh create realms/auctionserver/clients -f - --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"' <<EOF
{"clientId": "game-login", "protocol": "openid-connect", "enabled": true, "publicClient": false,
 "secret": "$(cat Infrastructure/secrets/keycloak-login-client.secret)",
 "standardFlowEnabled": false, "implicitFlowEnabled": false, "directAccessGrantsEnabled": true,
 "serviceAccountsEnabled": false, "fullScopeAllowed": false, "defaultClientScopes": ["basic", "game-claims"]}
EOF
```

JSON powtarza klienta z `realm.json`, a shell czyta sekret z pliku, więc wartość nie pojawia się w żadnej linii poleceń. Ten sam realm nadal trzyma klienta `game-spa`, którego od 2026-12-25 nic nie używa. Wyszukaj jego id i usuń go.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh get realms/auctionserver/clients -q clientId=game-spa --fields id --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh delete realms/auctionserver/clients/<id> --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
```

CI przy każdym pushu usuwa `game-login` i tworzy go w ten sposób ponownie, w sprawdzeniu `login-client.sh`. Na hoście produkcyjnym plik sekretu i klient powstały 2026-12-25, przez `docker exec` opisany wyżej. Usunięcie `game-spa` nie było tam jeszcze uruchomione.

CI wykonuje wywołanie `get` i tworzenie użytkownika przy każdym pushu, w jobie `compose-keycloak`. Na hoście produkcyjnym, gdzie adres publiczny nie jest `localhost`, `kcadm.sh` zadziałał po raz pierwszy 2026-12-25, dla `get` i `create` klienta. Tworzenie użytkownika nie było tam uruchomione. Gdy hasło administratora przepadnie, `kc.sh bootstrap-admin user` tworzy nowego tymczasowego administratora, co również nie było ćwiczone.

## Import użytkowników przy starcie

Od 2026-12-24 api przenosi do Keycloaka każde konto Identity, którego tam jeszcze nie ma. Robi to raz przy każdym starcie, dopóki `Oidc__ImportUsersOnStartup` ma wartość `true`, a ustawia ją `compose.yaml`. Konta usunięte miękko są pomijane. Wynik jest w logu api.

```
docker compose logs api
```

Zakończony przebieg loguje `User import finished with ... imported, ... already present, ... conflicting and ... rejected`.

| Liczba | Znaczenie |
|---|---|
| imported | konta założone w Keycloaku przez ten przebieg |
| already present | konta, które Keycloak już ma pod tym samym `publicUserId` |
| conflicting | konta, których e-mail należy do innego konta w Keycloaku |
| rejected | konta, których hasha hasła nie da się odczytać albo które Keycloak odrzucił |

Gdy któraś z dwóch ostatnich jest większa od zera, linia ostrzeżenia wymienia wartości `PublicUserId`. Te dwie linie zaczynają się od `Users whose email belongs to another directory account` i `Users the directory rejected`. Odrzucony token serwisowy odrzuca każde konto, więc gdy odrzucone są wszystkie, porównaj `keycloak-api-client.secret` z realmem ([Pliki sekretów](#pliki-sekretów)).

Linia błędu `Importing users into the user directory failed` oznacza, że przebieg przerwał się przed końcem, najczęściej dlatego, że Keycloak nie odpowiedział, co potwierdza linia `Keycloak did not answer` obok. Api działa dalej i nie ponawia próby. Import uruchomi się ponownie przy kolejnym starcie, więc poczekaj, aż `docker compose ps keycloak` pokaże `healthy`, i wykonaj `docker compose restart api`. Api nie czeka na Keycloaka, więc start, który podnosi oba, może skończyć się tą linią.

CI odtwarza w ten sposób jedno usunięte konto w jobie `compose-keycloak`. Import uruchomił się na hoście produkcyjnym 2026-12-24.

## Backupy bazy danych

Serwis `pgbackup` (`prodrigestivill/postgres-backup-local:16-alpine`) uruchamia `pg_dump` prosto na PostgreSQL, z pominięciem PgBouncera, bo pooling transakcyjny psuje pojedynczą długą sesję, której potrzebuje zrzut. Harmonogram to `@daily` (północ), a każdy przebieg rotuje trzy koszyki w wolumenie `pgbackups`. `daily/` trzyma 7 kopii, `weekly/` 4, a `monthly/` 6, każdy koszyk czyszczony niezależnie, przy czym najnowszy zrzut jest zawsze podlinkowany jako `last/auctionserver-latest.sql.gz`. Baza `keycloak` jest zrzucana w tym samym przebiegu do tych samych koszyków, podlinkowana jako `last/keycloak-latest.sql.gz`. Ta nazwa wynika ze skryptu obrazu, a pierwszy taki zrzut nie był jeszcze oglądany.

Backup na żądanie, na przykład przed ryzykowną migracją:

```
docker compose exec pgbackup /backup.sh
```

## Kopie poza hostem

Nakładka produkcyjna uruchamia `restic` (`restic/restic:0.20.0`), który raz na starcie kontenera, a potem co 24 godziny kopiuje wolumeny `pgbackups` i `seaweeddata` do bucketu Backblaze B2, szyfrując po stronie klienta hasłem z `restic-password.secret` i przycinając do 7 kopii dziennych, 4 tygodniowych i 6 miesięcznych. Pliki sekretów celowo nie są backupowane: każdą wartość da się wygenerować od nowa. Od 2026-12-25 nie wylogowuje to już graczy, bo wśród plików nie ma klucza podpisującego. Wyjątkiem są wartości Keycloaka. Hasło administratora i trzy sekrety klientów żyją także w bazie Keycloaka, więc odtworzona baza obok świeżo wygenerowanych plików zostawia je w niezgodzie i każda z nich wymaga wtedy rotacji z sekcji [Pliki sekretów](#pliki-sekretów). Wolumen awatarów jest kopiowany, gdy SeaweedFS działa, co dla awatarów jest akceptowalne. Kopię `restic-password.secret` trzymaj poza hostem, bo bez niej repozytorium jest nieczytelne.

Usługa eksportuje poświadczenia S3 tylko we własnej powłoce, więc komenda ad hoc eksportuje je ponownie:

```
docker compose exec restic sh -c 'export AWS_ACCESS_KEY_ID=$(cat /run/secrets/b2_key_id) AWS_SECRET_ACCESS_KEY=$(cat /run/secrets/b2_application_key); restic snapshots'
```

Ten sam wrapper wokół `restic restore latest --target /tmp/restore` ściąga najnowszą kopię, a zrzut bazy w jej środku odtwarza się jak w ćwiczeniu poniżej.

## Ćwiczenie restore

Zweryfikowane od początku do końca 2026-11-04 (4 użytkowników i 40 tabel zgodnych między źródłem a odtworzoną kopią).

1. Utwórz bazę tymczasową:
   `docker compose exec postgres psql -U auction -d postgres -c 'CREATE DATABASE auctionserver_drill'`
2. Odtwórz do niej najnowszy zrzut:
   `docker compose exec pgbackup sh -c 'export PGPASSWORD=$(cat /run/secrets/postgres_password); zcat /backups/last/auctionserver-latest.sql.gz | psql -h postgres -U auction -d auctionserver_drill -q -v ON_ERROR_STOP=1'`
3. Porównaj kilka liczników ze źródłem, na przykład `SELECT count(*) FROM "Users"` i sumę z `information_schema.tables`.
4. Skasuj bazę tymczasową:
   `docker compose exec postgres psql -U auction -d postgres -c 'DROP DATABASE auctionserver_drill'`

Aby zamiast tego podmienić prawdziwą bazę, najpierw zatrzymaj api (`docker compose stop api`), skasuj i utwórz `auctionserver` tak samo, odtwórz do niej zrzut i wystartuj api ponownie. Zrzut zawiera czysty SQL, więc restore potrzebuje pustej bazy, nie bazy po migracjach.

Zrzut Keycloaka odtwarza się tak samo z `last/keycloak-latest.sql.gz`. Żeby podmienić prawdziwą bazę, zatrzymaj Keycloaka, usuń `keycloak` i utwórz ją ponownie z `OWNER keycloak`, odtwórz do niej zrzut i wystartuj Keycloaka. Ta ścieżka nie była ćwiczona.

## Ożywianie martwych wierszy outboxa

Awaria brokera nie parkuje już wierszy outboxa: procesory zwalniają lease'y i czekają (faza hardeningu, 2026-11-07, amendment w ADR-013). Wiersz nadal ląduje jako martwy list, gdy błąd dotyczy samej wiadomości, po pięciu próbach. Wtedy odpala się reguła Prometheusa `OutboxDeadMessages` (`OutboxPublishFailing` ostrzega wcześniej o utrzymujących się błędach); Alertmanagera nie ma, więc alerty sprawdzisz w Grafana Explore albo w API Prometheusa.

Aby po usunięciu przyczyny ożywić zaparkowane wiersze jednego modułu, zresetuj ich liczniki, tu dla Identity:

```sql
UPDATE "IdentityOutboxMessages"
SET "IsDead" = FALSE, "AttemptCount" = 1, "NextAttemptOn" = now()
WHERE "IsDead";
```

Osiem tabel outboxa to `OutboxMessages` (Auctions), `IdentityOutboxMessages`, `WalletsOutboxMessages`, `InventoryOutboxMessages`, `WarehousesOutboxMessages`, `BankingOutboxMessages`, `PawnshopOutboxMessages` i `CasinoOutboxMessages`. Martwy list po stronie doręczania żyje per odbiorca w `DeliveryMessages` i ożywia go ten sam UPDATE na tej tabeli. Kolumna `Errors` trzyma historię błędów, przeczytaj ją przed ożywieniem.

## Uruchamianie floty botów

Flota botów rynkowych to usługa Compose `bots` za profilem `bots`, więc zwykłe `docker compose up -d` nigdy jej nie startuje. Nakładka produkcyjna wyjmuje usługę z profilu i przybija flotę do 100, więc wdrożony stack zawsze ją uruchamia ([deployment.md](deployment.md#nakładka-produkcyjna)). `docker compose --profile bots up -d --build bots` buduje `Bots/Dockerfile` i startuje 100 botów, `BOTS_FLEET_SIZE=10 docker compose --profile bots up -d bots` startuje mniejszą flotę na laptop, `docker compose logs -f bots` pokazuje linie JSON z jednym `fleet summary` na minutę, a `docker compose --profile bots stop bots` ją zatrzymuje. Flota montuje ten sam `bots-api-key.secret`, który api czyta jako `Bots:ApiKey`, plik `rabbitmq-password.secret` oraz, od 2026-12-24, `keycloak-bots-client.secret`, którym loguje się w Keycloaku. `gen-secrets.sh` zostawia plik, który już istnieje, więc rotacja klucza oznacza najpierw usunięcie `bots-api-key.secret`, uruchomienie skryptu, a potem ponowne zasianie vaulta i restart api jak przy każdym sekrecie aplikacji ([Pliki sekretów](#pliki-sekretów)). Następny start floty provisionuje wtedy nową flotę kont, bo tożsamości zawierają fingerprint klucza, podczas gdy stare konta zostają w bazie z portfelami i przedmiotami. Nie uruchamiaj razem profili `bots` i `loadtest`: oba dzielą budżet gatewaya na adres, a progi k6 były mierzone bez floty. Sonda na żywo `Bots/scripts/live_probe.py` sprawdza działającą flotę od początku do końca, zobacz [bots/operations.md](bots/operations.md).

## Rozwiązywanie problemów

| Objaw | Znaczenie | Naprawa |
|---|---|---|
| api loguje `Vault at ... unreachable or timed out` | vault leży albo wciąż zapieczętowany | uruchom lub odpieczętuj vault, api ponawia samo |
| api loguje `denied reading ... policy does not cover it` | polityka i ścieżka się rozjechały | porównaj politykę w `vault-init.sh` z `Vault__SecretPath` |
| api loguje `has no secret at ...` | vault działa, ale nie zseedowany | reseeder uzupełni go w ciągu 15 s; jeśli wpis się powtarza, sprawdź `docker compose logs vault-reseeder` |
| `vault-init` kończy się kodem 2 i 403 na `sys/internal/ui/mounts` | brak silnika KV na świeżym trwałym vaulcie | obsłużone w skrypcie (`bao secrets enable`), uruchom ponownie |
| UI RabbitMQ odrzuca logowanie | hasło jest teraz generowane | użytkownik `auction`, hasło w `rabbitmq-password.secret` |
| api restartuje się w pętli z `Vault AppRole login failed with status 403` po restarcie hosta | deweloperski vault wrócił pusty, a api trzyma poświadczenia sprzed restartu | poczekaj: reseeder uzupełnia vault w ciągu 15 s i kolejny restart api się udaje; jeśli pętla trwa, sprawdź `docker compose logs vault-reseeder` |
| token Keycloaka dostaje 401 zaraz po restarcie | api nie mogło jeszcze pobrać kluczy realmu z Keycloaka | poczekaj, aż `docker compose ps keycloak` pokaże `healthy`, api pobierze klucze ponownie przy późniejszym żądaniu |
| `/auth/admin/` odpowiada 404 w przeglądarce | gateway nie wystawia konsoli administracyjnej | użyj `kcadm`, zob. [Administracja Keycloakiem](#administracja-keycloakiem) |
| `kcadm` odrzuca logowanie administratora | plik nie zawiera już hasła, które Keycloak zapisał przy pierwszym starcie | przywróć starą wartość w `keycloak-admin-password.secret` albo utwórz nowego administratora przez `kc.sh bootstrap-admin user` |
| rejestracja odpowiada 503 `Registration is temporarily unavailable` | Keycloak nie odpowiada api, więc nie da się założyć konta, a provisioning bota odpowiada tak samo | sprawdź `docker compose ps keycloak` i poszukaj `Keycloak did not answer` w `docker compose logs api`, potem wystartuj Keycloaka albo poczekaj, aż pokaże `healthy` |
| logowanie, odświeżanie albo wylogowanie odpowiada 503 `Login is temporarily unavailable` | api nie dostało od Keycloaka użytecznej odpowiedzi. Log api mówi `Keycloak did not answer`, gdy Keycloak jest nieosiągalny, a `Keycloak refused ... with status`, gdy odpowiedział błędem, na przykład dlatego, że brakuje klienta `game-login` albo `keycloak-login-client.secret` nie zgadza się z realmem | sprawdź `docker compose ps keycloak` i `docker compose logs api`, potem wystartuj Keycloaka, utwórz klienta ([Administracja Keycloakiem](#administracja-keycloakiem)) albo uzgodnij sekret ([Pliki sekretów](#pliki-sekretów)) |
| boty logują przy starcie `bot NNN provisioning failed` | pole `status` wskazuje przyczynę. 503 to wiersz powyżej, a flota najpierw loguje `bot NNN waits for the gateway` najdłużej przez 300 sekund. 0 znaczy, że bot nie dostał odpowiedzi w swoje 10 sekund, co powoduje też zawieszony Keycloak, 500 może oznaczać, że `keycloak-api-client.secret` nie zgadza się z realmem, a 4xx znaczy, że api albo Keycloak odrzuciły bota, więc porównaj `bots-api-key.secret` z tym, co api odczytało z vaulta, a `keycloak-bots-client.secret` z realmem | usuń przyczynę, przy niezgodności uzgodnij obie wartości ([Pliki sekretów](#pliki-sekretów)), potem `docker compose --profile bots up -d --force-recreate bots`, bo pominięty bot nie wraca przed restartem floty |
