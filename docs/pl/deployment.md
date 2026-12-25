# Wdrożenie

> Wersja polska. Angielski odpowiednik 1:1: [../en/deployment.md](../en/deployment.md)

Każdy push do `main`, który przejdzie CI, trafia na host produkcyjny bez ręcznego kroku. CI buduje na commit trzy obrazy, api, gateway z bundlem Angulara i flotę botów rynkowych, host pobiera dokładnie te obrazy i uruchamia stos z nakładką produkcyjną, która trzyma każdy publikowany port na interfejsie loopback. Wejściem z internetu jest współdzielona krawędź hosta, Caddy spoza tego repozytorium, który terminuje TLS dla domeny gry i przekazuje ruch do gatewaya na `127.0.0.1:8080` ([Przygotowanie hosta](#przygotowanie-hosta)).

## Status

Ciągłe wdrażanie działa od 2026-11-21. Host produkcyjny uruchamia stos jako projekt Compose `auctions` z wyłączonymi usługami telemetrii. Od 2026-12-04 stos jest wystawiony do internetu przez krawędziowego Caddy'ego hosta, który terminuje TLS i jest właścicielem certyfikatów. Od 2026-12-23 w stosie działa też Keycloak, którego token endpoint jest osiągalny pod `/auth/` domeny gry przez tę samą krawędź i ten sam gateway. Reszta `/auth/` odpowiada tam 404.

## Pipeline

Diagram pokazuje, jak push do `main` staje się działającym stosem produkcyjnym oraz jak docierają do niego gracze i backupy, a systemy spoza tego repozytorium (CI, GHCR, Caddy krawędzi i Backblaze B2) są narysowane w kolorze kamienia.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/deployment-01-production-path.dark.svg">
  <img alt="Diagram: ścieżka wdrożenia produkcyjnego" src="../diagrams/deployment-01-production-path.svg">
</picture>

CI wypycha trzy obrazy do GHCR (`auction`, `auction-gateway` i `auction-bots`) i wysyła sha commita przez SSH do wymuszonej komendy, czyli skryptu wdrożeniowego na hoście produkcyjnym, który pobiera api i gateway z tym sha, a boty według zawartości `Bots/`, i uruchamia stos. Gracze trafiają po HTTPS do Caddy krawędzi, który działa na hoście poza repozytorium, terminuje TLS i przekazuje ruch do gatewaya nginx na `127.0.0.1:8080`. W stosie gateway siedzi w sieci `edge`, api, boty i Keycloak w obu sieciach, a PostgreSQL za PgBouncerem, `pgbackup` i `restic` w sieci `data`. `pgbackup` robi codzienny zrzut bazy aplikacji i bazy `keycloak` prosto z postgresa, omijając PgBouncera, a `restic` kopiuje zrzuty i awatary do Backblaze B2 co 24 godziny. Usługi telemetrii, narysowane przerywaną linią, pozostają wyłączone, dopóki nie uruchomi ich profil `observability`. Keycloak łączy się z PostgreSQL bezpośrednio, bez PgBouncera. Jednorazowy `keycloak-db-init`, który tworzy bazę `keycloak`, nie jest narysowany. Numerowane kroki poniżej prowadzą jeden push przez CI i host.

1. Każdy job z [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) uruchamia się przy pushu do `main`.
2. `image` publikuje `ghcr.io/zambrzyckii/auction`, `ghcr.io/zambrzyckii/auction-gateway`, gateway nginx z bundlem Angulara zbudowanym z `Frontend/`, oraz `ghcr.io/zambrzyckii/auction-bots`, flotę botów rynkowych zbudowaną z `Bots/`, każdy z tagami `latest`, sha commita i `tree-<hash>`, gdzie hash to identyfikator kontekstu builda w gicie (`git rev-parse HEAD:Bots`). Job to trzynożny matrix. Noga, która znajdzie opublikowany obraz `tree-<hash>`, taguje go nowym sha zamiast budować.
3. `deploy` czeka na każdy job testowy i na `image`, a potem działa w środowisku GitHub `production`, które przyjmuje wdrożenia tylko z `main`. Naraz działa jedno wdrożenie (grupa concurrency `deploy-production`), a job poddaje się po 15 minutach.
4. Job ładuje klucz wdrożeniowy do `ssh-agent`, więc klucz nigdy nie trafia na dysk runnera, zapisuje klucze hosta z sekretu do `known_hosts` i wysyła `auctions <sha>` przez SSH.
5. Host przełącza się na commit, pobiera api i gateway z tym samym sha, a boty z tagiem `tree-<hash>` tego commita, i uruchamia stos. Jeśli cokolwiek zawiedzie, uruchamia ponownie poprzedni commit.
6. Job wywołuje `https://auction-game.com/health/ready` przez `curl --fail`, z maksymalnie 10 ponowieniami co 6 sekund. To sprawdza drogę z internetu przez DNS, TLS i krawędziowego Caddy'ego, której własne `up --wait` hosta nie widzi. Błąd oznacza run na czerwono, ale niczego nie cofa.

## Komenda wdrożenia

Klucz CI nie może otworzyć powłoki. Jego linia w `authorized_keys` na hoście to `command="/usr/local/bin/deploy",restrict`, więc wszystko, co wyśle klient, trafia do [`Infrastructure/deploy/deploy`](../../Infrastructure/deploy/deploy) w `SSH_ORIGINAL_COMMAND`, a `restrict` wyłącza terminale i każdy rodzaj przekierowań. Skrypt jest zainstalowany jako własność roota, więc użytkownik `deploy` może go uruchomić, ale nie może go zmienić.

Komenda ma postać `<app> <sha>`. Nazwa aplikacji może zawierać tylko małe litery, cyfry i myślniki i wymaga klonu w `/srv/<app>/repo`, a sha musi być pełnym 40-znakowym hashem commita. Wszystko inne jest odrzucane, zanim skrypt dotknie hosta, co wyklucza też ścieżki takie jak `../etc`.

| Krok | Co się dzieje |
|---|---|
| blokada | `flock` na `/srv/<app>/.lock`, więc dwa wdrożenia jednej aplikacji nigdy się nie nakładają |
| checkout | `git fetch --prune origin` i `git checkout --detach <sha>` w `/srv/<app>/repo` |
| start | `docker compose -p <app> -f compose.yaml -f compose.production.yaml` z `IMAGE_TAG=<sha>` i `BOTS_IMAGE_TAG=tree-<hash katalogu Bots/>`, najpierw `pull`, potem `up -d --wait --wait-timeout 300 --remove-orphans` |
| rollback | przy każdej awarii checkout poprzedniego commita i to samo `up` z jego sha i jego tagiem botów |

Oba pliki Compose pochodzą z katalogu głównego repozytorium albo z `deploy/`, gdy w katalogu głównym nie ma `compose.yaml`. Skrypt sprawdza to po każdym checkoucie, więc rollback używa układu commita, do którego wraca.

| Kod wyjścia | Znaczenie |
|---|---|
| 0 | wdrożone |
| 1 | wdrożenie się nie udało, a poprzedni commit uruchomiono ponownie |
| 2 | komenda została odrzucona |
| 3 | trwa inne wdrożenie tej samej aplikacji |

Gdy rollback też się nie uda, skrypt zatrzymuje się na tej komendzie i kończy z jej kodem, a log joba pokazuje, który to był krok.

## Nakładka produkcyjna

[`compose.production.yaml`](../../compose.production.yaml) dopasowuje [`compose.yaml`](../../compose.yaml) do hosta i jest walidowany w jobie `compose-config` z `IMAGE_TAG=ci`.

- `api` uruchamia obraz z GHCR z tagiem `IMAGE_TAG` zamiast budować `Backend/` i nie eksportuje telemetrii (`Observability__Enabled` ma wartość `false`).
- `api` oczekuje też publicznego wystawcy. `Oidc__Authority` ma wartość `https://auction-game.com/auth/realms/auctionserver`, a `Oidc__MetadataAddress` zachowuje adres wewnętrzny z `compose.yaml`.
- `api` dziedziczy `Oidc__AdminAddress`, `Oidc__TokenAddress`, `Oidc__RevocationAddress`, `Oidc__LoginClientId` i `Oidc__ImportUsersOnStartup` z `compose.yaml`. Import istniejących kont wykonał się 2026-12-24. Api nie czeka na Keycloaka, a nieudany import uruchamia się ponownie dopiero przy kolejnym starcie ([operations.md](operations.md#import-użytkowników-przy-starcie)).
- `keycloak` dostaje `KC_HOSTNAME` z adresem `https` domeny, więc każdy token niesie tego wystawcę. Od 2026-12-25 nakładka nie ustawia mu nic więcej, bo klient `game-spa` z jego dwoma originami zniknął z realmu.
- `gateway` analogicznie uruchamia swój obraz z GHCR z tagiem `IMAGE_TAG` zamiast budować `Frontend/`, więc host nie potrzebuje toolchaina Node.
- `postgres` nie publikuje portu, a `gateway` publikuje tylko `127.0.0.1:8080`, dla krawędziowego Caddy'ego. Docker zapisuje własne reguły zapory, więc port opublikowany na wszystkich interfejsach byłby publiczny nawet przy zamkniętej zaporze hosta.
- `gateway` podmienia też zamontowany plik serwera na [`server-edge.conf`](../../Infrastructure/gateway/server-edge.conf), który ufa nagłówkowi `X-Forwarded-For` od krawędzi (`real_ip`), więc limity nginx i access log kluczują po graczach, a nie po bramie mostka Dockera, przez którą przychodzi każde połączenie z hosta.
- `otel-collector`, `prometheus`, `tempo` i `grafana` przechodzą za profil `observability` i startują tylko z `--profile observability`.
- `pgbackup` sprawdza swoje zdrowie co 15 s zamiast co 5 minut z obrazu, więc `up --wait` nie utyka na pierwszej próbie.
- `restic` dochodzi jako usługa tylko produkcyjna: raz na starcie, a potem co 24 godziny kopiuje wolumeny `pgbackups` i `seaweeddata` do repozytorium restic poza hostem, na Backblaze B2, szyfrując po stronie klienta i trzymając 7 kopii dziennych, 4 tygodniowe i 6 miesięcznych ([operations.md](operations.md#kopie-poza-hostem)).
- `bots` opuszcza profil `bots` (`profiles: !reset []`) i działa ze swojego obrazu GHCR, więc produkcyjny rynek zawsze ma flotę. Jego tag to `BOTS_IMAGE_TAG`, który nie zmienia się, dopóki nie zmieni się coś w `Bots/`, więc inne wdrożenia zostawiają w spokoju kontener i jego 100 sesji. Bez tej zmiennej tag wraca do `IMAGE_TAG`. Rozmiar jest przybity do 100 w nakładce zamiast interpolacji `BOTS_FLEET_SIZE`, żeby zabłąkany `.env` na hoście nie mógł go zmienić. Od 2026-12-24 flota loguje się przez Keycloaka i montuje też `keycloak-bots-client.secret`, który host ma już dla Keycloaka. Nie sprawdzono, czy nierootowy użytkownik `bots` z obrazu może odczytać kopię na hoście.

## Sekrety

| Sekret | Cel |
|---|---|
| `DEPLOY_HOST` | adres hosta produkcyjnego |
| `DEPLOY_SSH_KEY` | prywatna połowa klucza wdrożeniowego, jedyna kopia |
| `DEPLOY_KNOWN_HOSTS` | klucze hosta produkcyjnego, więc job odrzuca każdą inną maszynę |

Te trzy sekrety są w środowisku GitHub `production`, a nie w repozytorium, więc job z innej gałęzi nigdy ich nie dostaje. Sekrety aplikacji nigdy nie opuszczają hosta. [`Infrastructure/secrets/gen-secrets.sh`](../../Infrastructure/secrets/gen-secrets.sh) generuje je tam jeden raz, a ponieważ pliki są w gitignore, checkout nigdy ich nie dotyka. Host pobiera obrazy z GHCR własnym tokenem tylko do odczytu. Commit, który dodaje plik sekretu, wymaga ponownego uruchomienia generatora na hoście, zanim zostanie wdrożony, bo skrypt wdrożenia nigdy go nie uruchamia. Generator zachowuje każdy istniejący plik. `restic-password.secret` z 2026-12-04, cztery pliki Keycloaka z 2026-12-23 i `keycloak-login-client.secret` z 2026-12-25 to trzy dotychczasowe przypadki.

## Przygotowanie hosta

1. Ubuntu z Docker Engine i wtyczką Compose, SSH tylko na klucz i zapora, która wpuszcza SSH, 80 i 443.
2. Użytkownik `deploy` bez sudo i z zablokowanym hasłem, w grupie `docker`, którego jedyny klucz ma wymuszoną komendę.
3. Skrypt zainstalowany jako własność roota przez `sudo install -m 0755 -o root -g root Infrastructure/deploy/deploy /usr/local/bin/deploy`.
4. `/srv/auctions` należący do `deploy`, repozytorium sklonowane do `/srv/auctions/repo` jako `deploy`, jednorazowe `gen-secrets.sh` i `docker login ghcr.io` z tokenem `read:packages`.
5. Rekord DNS A wskazujący domenę na host i blok site w krawędziowym Caddym hosta (`/srv/edge/Caddyfile`), który trzyma porty 80 i 443 dla każdej aplikacji na tym hoście:

   ```
   <domena> {
           reverse_proxy 127.0.0.1:8080
   }

   www.<domena> {
           redir https://<domena>{uri} permanent
   }
   ```

   Edycję wdraża `docker restart edge-caddy-1` (API administracyjne Caddy'ego jest wyłączone). Caddy sam wydaje i odnawia certyfikat Let's Encrypt, więc w tym repozytorium nie ma żadnego certyfikatu. Sama domena pojawia się w `compose.production.yaml` i w wywołaniu health w jobie `deploy`.
6. Prywatny bucket Backblaze B2 z kluczem aplikacji ograniczonym do niego, dla backupów poza hostem. Nadpisz trzy pliki zaślepki w `Infrastructure/secrets/` prawdziwymi wartościami: `restic-repository.secret` wartością `s3:https://<endpoint>/<bucket>`, `b2-key-id.secret` wartością keyID, a `b2-application-key.secret` wartością applicationKey. Kopię wygenerowanego `restic-password.secret` trzymaj poza hostem, bo bez niego backupów nie da się odczytać.
7. Środowisko `production` w repozytorium GitHub, ograniczone do `main`, z trzema sekretami.

## Znane ograniczenia

- Krawędziowy Caddy to współdzielona infrastruktura hosta spoza tego repozytorium, więc TLS gry, jej certyfikat i przekierowanie `www` konfiguruje się na hoście, nie tutaj. Odbudowany host wymaga ręcznego przywrócenia bloku w Caddyfile.
- Rollback uruchamia poprzedni commit z obrazami otagowanymi jego sha i zawartością jego `Bots/`, więc zakłada, że każdy wdrożony commit pochodzi z `main`, gdzie CI publikuje te obrazy.
- Skrypt wdrożenia na hoście to kopia zainstalowana ręcznie, więc zmiana [`Infrastructure/deploy/deploy`](../../Infrastructure/deploy/deploy) działa dopiero po powtórzeniu kroku 3 z [Przygotowania hosta](#przygotowanie-hosta).
- Członkostwo w grupie `docker` jest równoważne rootowi, więc granicą bezpieczeństwa klucza wdrożeniowego jest wymuszona komenda, a nie grupa.
- Api nie czeka na Keycloaka. Po wdrożeniu, które odtwarza oba kontenery, token dostaje 401, dopóki api nie może pobrać kluczy realmu ([infrastructure.md](infrastructure.md#dostawca-oidc)). Od 2026-12-25 każdy token pochodzi z Keycloaka. Rejestracja, provisioning bota, logowanie, odświeżanie i wylogowanie odpowiadają 503, dopóki Keycloak nie odpowiada api.
- Import realmu działa tylko przy pierwszym starcie, więc wdrożenie z 2026-12-25 wymagało przedtem dwóch ręcznych kroków na hoście, pliku sekretu `keycloak-login-client.secret` i klienta `game-login` w działającym realmie ([operations.md](operations.md#administracja-keycloakiem)). Oba zostały wykonane przed mergem. Bez pliku Compose nie może wystartować usług, które go montują, a bez klienta każde logowanie odpowiada 503. Sesje sprzed tego wdrożenia skończyły się wraz z nim, bo ich tokeny były podpisane usuniętym kluczem, więc każdy gracz loguje się jeszcze raz.

## Powiązane dokumenty

- [infrastructure.md](infrastructure.md) - usługi, które dopasowuje nakładka.
- [operations.md](operations.md) - pliki sekretów i cykl życia vaulta.
- [ARCHITECTURE.md](ARCHITECTURE.md#build-i-ci) - pipeline CI, który kończy się na `deploy`.
