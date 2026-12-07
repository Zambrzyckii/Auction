# Operacje

> Wersja polska. Angielski odpowiednik 1:1: [../en/operations.md](../en/operations.md)

Praktyczne procedury uruchamiania stacku compose. Pliki sekretów, cykl życia dev-vaulta bez reseedera, ćwiczenie unseal, backupy bazy i ćwiczenie odtwarzania zostały przećwiczone na żywym stacku 2026-11-04. Przywracanie martwych wierszy outboxa przyszło z hardeningiem z 2026-11-07, flota botów 2026-11-19, a reseeder vaulta i kopie poza hostem 2026-12-04, więc przebieg z 2026-11-04 ich nie obejmował.

## Pliki sekretów

`Infrastructure/secrets/gen-secrets.sh` tworzy wszystko, czego stack potrzebuje. Uruchom go raz przed pierwszym `docker compose up`. Siedem losowych wartości trafia do plików `*.secret`, obok nich leżą trzy placeholdery wartości Backblaze, które host produkcyjny nadpisuje, a dwa pliki pochodne są przebudowywane przy każdym uruchomieniu, userlista PgBouncera i konfiguracja domyślnych poświadczeń RabbitMQ. Istniejące pliki `.secret` nigdy nie są nadpisywane, więc ponowne uruchomienie jest bezpieczne.

Git ignoruje cały katalog poza generatorem i szablonami `*.example`.

Stack konsumuje te pliki na trzy sposoby.

- Sekrety plikowe compose montowane pod `/run/secrets`. PostgreSQL i Redis czytają stamtąd swoje hasła, a wszystkie trzy kontenery vaulta czytają deweloperski root token.
- Zwykłe montowania read-only dla dwóch plików pochodnych. PgBouncer dostaje `pgbouncer-userlist.txt` jako swój `auth_file`, RabbitMQ dostaje `rabbitmq-defaults.conf` jako wpis `conf.d` (obraz twardo odrzuca zmienną `RABBITMQ_DEFAULT_PASS_FILE`, więc plik konfiguracyjny to wspierana droga).
- `vault-init` czyta te same pliki i seeduje sekrety aplikacji do OpenBao pod `secret/auction/api`.

Aby zrotować hasło infrastruktury, zmień jego plik `.secret`, uruchom ponownie `gen-secrets.sh` dla odświeżenia plików pochodnych, odtwórz dotkniętą usługę i zrestartuj api (trzyma w pamięci wartości odczytane z vaulta). Wyjątkiem jest PostgreSQL, jego katalog danych pamięta hasło z pierwszej inicjalizacji, więc zmiana wymaga `docker volume rm proj_pgdata` (dane dev przepadają) albo ręcznego `ALTER ROLE`.

## Cykl życia deweloperskiego vaulta

Usługa `vault` uruchamia OpenBao w trybie dev, w pamięci, od razu odpieczętowany, root token pochodzi z `vault-root-token.secret`. Każdy restart czyści go do zera.

`vault-init` seeduje go przy każdym `docker compose up -d`, a serwis `vault-reseeder` wykonuje ten sam skrypt w pętli i w ciągu 15 sekund seeduje ponownie, gdy vault wróci pusty, na przykład po restarcie hosta. Skrypt włącza AppRole i silnik KV v2, zapisuje politykę `auction-api` (odczyt wyłącznie `secret/data/auction/api`), tworzy AppRole, wkłada pięć sekretów aplikacji i zostawia świeże pliki `role-id` oraz `secret-id` w wolumenie `vaultcreds`.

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

## Backupy bazy danych

Serwis `pgbackup` (`prodrigestivill/postgres-backup-local:16-alpine`) uruchamia `pg_dump` prosto na PostgreSQL, z pominięciem PgBouncera, bo pooling transakcyjny psuje pojedynczą długą sesję, której potrzebuje zrzut. Harmonogram to `@daily` (północ), a każdy przebieg rotuje trzy koszyki w wolumenie `pgbackups`. `daily/` trzyma 7 kopii, `weekly/` 4, a `monthly/` 6, każdy koszyk czyszczony niezależnie, przy czym najnowszy zrzut jest zawsze podlinkowany jako `last/auctionserver-latest.sql.gz`.

Backup na żądanie, na przykład przed ryzykowną migracją:

```
docker compose exec pgbackup /backup.sh
```

## Kopie poza hostem

Nakładka produkcyjna uruchamia `restic` (`restic/restic:0.20.0`), który raz na starcie kontenera, a potem co 24 godziny kopiuje wolumeny `pgbackups` i `seaweeddata` do bucketu Backblaze B2, szyfrując po stronie klienta hasłem z `restic-password.secret` i przycinając do 7 kopii dziennych, 4 tygodniowych i 6 miesięcznych. Pliki sekretów celowo nie są backupowane: każdą wartość da się wygenerować od nowa, za cenę wylogowania graczy przez nowy klucz JWT. Wolumen awatarów jest kopiowany, gdy SeaweedFS działa, co dla awatarów jest akceptowalne. Kopię `restic-password.secret` trzymaj poza hostem, bo bez niej repozytorium jest nieczytelne.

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

Flota botów rynkowych to usługa Compose `bots` za profilem `bots`, więc zwykłe `docker compose up -d` nigdy jej nie startuje. Nakładka produkcyjna wyjmuje usługę z profilu i przybija flotę do 100, więc wdrożony stack zawsze ją uruchamia ([deployment.md](deployment.md#nakładka-produkcyjna)). `docker compose --profile bots up -d --build bots` buduje `Bots/Dockerfile` i startuje 100 botów, `BOTS_FLEET_SIZE=10 docker compose --profile bots up -d bots` startuje mniejszą flotę na laptop, `docker compose logs -f bots` pokazuje linie JSON z jednym `fleet summary` na minutę, a `docker compose --profile bots stop bots` ją zatrzymuje. Flota montuje ten sam `bots-api-key.secret`, który api czyta jako `Bots:ApiKey`, oraz `rabbitmq-password.secret`. Ponowne uruchomienie `gen-secrets.sh` rotuje klucz, a następny start provisionuje nową flotę kont, bo tożsamości zawierają fingerprint klucza, podczas gdy stare konta zostają w bazie z portfelami i przedmiotami. Nie uruchamiaj razem profili `bots` i `loadtest`: oba dzielą budżet gatewaya na adres, a progi k6 były mierzone bez floty. Sonda na żywo `Bots/scripts/live_probe.py` sprawdza działającą flotę od początku do końca, zobacz [bots/operations.md](bots/operations.md).

## Rozwiązywanie problemów

| Objaw | Znaczenie | Naprawa |
|---|---|---|
| api loguje `Vault at ... unreachable or timed out` | vault leży albo wciąż zapieczętowany | uruchom lub odpieczętuj vault, api ponawia samo |
| api loguje `denied reading ... policy does not cover it` | polityka i ścieżka się rozjechały | porównaj politykę w `vault-init.sh` z `Vault__SecretPath` |
| api loguje `has no secret at ...` | vault działa, ale nie zseedowany | reseeder uzupełni go w ciągu 15 s; jeśli wpis się powtarza, sprawdź `docker compose logs vault-reseeder` |
| `vault-init` kończy się kodem 2 i 403 na `sys/internal/ui/mounts` | brak silnika KV na świeżym trwałym vaulcie | obsłużone w skrypcie (`bao secrets enable`), uruchom ponownie |
| UI RabbitMQ odrzuca logowanie | hasło jest teraz generowane | użytkownik `auction`, hasło w `rabbitmq-password.secret` |
| api restartuje się w pętli z `Vault AppRole login failed with status 403` po restarcie hosta | deweloperski vault wrócił pusty, a api trzyma poświadczenia sprzed restartu | poczekaj: reseeder uzupełnia vault w ciągu 15 s i kolejny restart api się udaje; jeśli pętla trwa, sprawdź `docker compose logs vault-reseeder` |
