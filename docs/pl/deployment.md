# Wdrożenie

> Wersja polska. Angielski odpowiednik 1:1: [../en/deployment.md](../en/deployment.md)

Każdy push do `main`, który przejdzie CI, trafia na host produkcyjny bez ręcznego kroku. CI buduje na commit dwa obrazy, api i gateway z bundlem Angulara, host pobiera dokładnie te obrazy i uruchamia stos z nakładką produkcyjną, która terminuje TLS w gatewayu: port 80 odpowiada na challenge ACME i przekierowuje na HTTPS, a port 443 serwuje grę z certyfikatem Let's Encrypt, który sidecar certbota odnawia automatycznie.

## Status

Ciągłe wdrażanie działa od 2026-11-21. Host produkcyjny uruchamia stos jako projekt Compose `auctions` z wyłączonymi usługami telemetrii. Punkt wejścia TLS wszedł 2026-12-04, a jego pierwsze wdrożenie wymaga jednorazowego bootstrapu certyfikatu opisanego w [Przygotowaniu hosta](#przygotowanie-hosta).

## Pipeline

1. Każdy job z [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) uruchamia się przy pushu do `main`.
2. `image` publikuje `ghcr.io/zambrzyckii/auction` i `ghcr.io/zambrzyckii/auction-gateway`, gateway nginx z bundlem Angulara zbudowanym z `Frontend/`, każdy z tagami `latest` i sha commita.
3. `deploy` czeka na każdy job testowy i na `image`, a potem działa w środowisku GitHub `production`, które przyjmuje wdrożenia tylko z `main`. Naraz działa jedno wdrożenie (grupa concurrency `deploy-production`), a job poddaje się po 15 minutach.
4. Job ładuje klucz wdrożeniowy do `ssh-agent`, więc klucz nigdy nie trafia na dysk runnera, zapisuje klucze hosta z sekretu do `known_hosts` i wysyła `auctions <sha>` przez SSH.
5. Host przełącza się na commit, pobiera obrazy z tym samym sha i uruchamia stos. Jeśli cokolwiek zawiedzie, uruchamia ponownie poprzedni commit.

## Komenda wdrożenia

Klucz CI nie może otworzyć powłoki. Jego linia w `authorized_keys` na hoście to `command="/usr/local/bin/deploy",restrict`, więc wszystko, co wyśle klient, trafia do [`Infrastructure/deploy/deploy`](../../Infrastructure/deploy/deploy) w `SSH_ORIGINAL_COMMAND`, a `restrict` wyłącza terminale i każdy rodzaj przekierowań. Skrypt jest zainstalowany jako własność roota, więc użytkownik `deploy` może go uruchomić, ale nie może go zmienić.

Komenda ma postać `<app> <sha>`. Nazwa aplikacji może zawierać tylko małe litery, cyfry i myślniki i wymaga klonu w `/srv/<app>/repo`, a sha musi być pełnym 40-znakowym hashem commita. Wszystko inne jest odrzucane, zanim skrypt dotknie hosta, co wyklucza też ścieżki takie jak `../etc`.

| Krok | Co się dzieje |
|---|---|
| blokada | `flock` na `/srv/<app>/.lock`, więc dwa wdrożenia jednej aplikacji nigdy się nie nakładają |
| checkout | `git fetch --prune origin` i `git checkout --detach <sha>` w `/srv/<app>/repo` |
| start | `docker compose -p <app> -f compose.yaml -f compose.production.yaml` z `IMAGE_TAG=<sha>`, najpierw `pull`, potem `up -d --wait --wait-timeout 300 --remove-orphans` |
| rollback | przy każdej awarii checkout poprzedniego commita i to samo `up` z jego sha |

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
- `gateway` analogicznie uruchamia swój obraz z GHCR z tagiem `IMAGE_TAG` zamiast budować `Frontend/`, więc host nie potrzebuje toolchaina Node.
- `postgres` nie publikuje portu. Docker zapisuje własne reguły zapory, więc każdy opublikowany port musi być z założenia publiczny.
- `gateway` publikuje porty 80 i 443, podmienia zamontowany plik serwera na [`server-tls.conf`](../../Infrastructure/gateway/server-tls.conf) i montuje wolumeny `letsencrypt` oraz `certbot-www`. Jego komenda opakowuje nginx w pętlę, która przeładowuje go co 6 godzin, więc odnowiony certyfikat zostaje podjęty bez restartu.
- `certbot` dochodzi jako usługa tylko produkcyjna: co 12 godzin uruchamia `certbot renew` na webroocie ACME, który gateway serwuje na porcie 80, zapisując do współdzielonego wolumenu `letsencrypt`.
- `otel-collector`, `prometheus`, `tempo` i `grafana` przechodzą za profil `observability` i startują tylko z `--profile observability`.
- `pgbackup` sprawdza swoje zdrowie co 15 s zamiast co 5 minut z obrazu, więc `up --wait` nie utyka na pierwszej próbie.

## Sekrety

| Sekret | Cel |
|---|---|
| `DEPLOY_HOST` | adres hosta produkcyjnego |
| `DEPLOY_SSH_KEY` | prywatna połowa klucza wdrożeniowego, jedyna kopia |
| `DEPLOY_KNOWN_HOSTS` | klucze hosta produkcyjnego, więc job odrzuca każdą inną maszynę |

Te trzy sekrety są w środowisku GitHub `production`, a nie w repozytorium, więc job z innej gałęzi nigdy ich nie dostaje. Sekrety aplikacji nigdy nie opuszczają hosta. [`Infrastructure/secrets/gen-secrets.sh`](../../Infrastructure/secrets/gen-secrets.sh) generuje je tam jeden raz, a ponieważ pliki są w gitignore, checkout nigdy ich nie dotyka. Host pobiera obrazy z GHCR własnym tokenem tylko do odczytu.

## Przygotowanie hosta

1. Ubuntu z Docker Engine i wtyczką Compose, SSH tylko na klucz i zapora, która wpuszcza SSH, 80 i 443.
2. Użytkownik `deploy` bez sudo i z zablokowanym hasłem, w grupie `docker`, którego jedyny klucz ma wymuszoną komendę.
3. Skrypt zainstalowany jako własność roota przez `sudo install -m 0755 -o root -g root Infrastructure/deploy/deploy /usr/local/bin/deploy`.
4. `/srv/auctions` należący do `deploy`, repozytorium sklonowane do `/srv/auctions/repo` jako `deploy`, jednorazowe `gen-secrets.sh` i `docker login ghcr.io` z tokenem `read:packages`.
5. Rekord DNS A wskazujący domenę na host i pierwszy certyfikat wydany raz, przed pierwszym wdrożeniem, póki port 80 jest jeszcze wolny:

   ```bash
   docker run --rm -p 80:80 \
     -v auctions_letsencrypt:/etc/letsencrypt \
     certbot/certbot:v5.10.0 certonly --standalone \
     --cert-name auction -d <domena> -m <email> --agree-tos --no-eff-email
   ```

   `--cert-name auction` przypina nazwę linii certyfikatu, na którą wskazuje konfiguracja gatewaya, więc domena nigdy nie pojawia się w repozytorium. Bez plików certyfikatu kontener gatewaya nie wystartuje.
6. Środowisko `production` w repozytorium GitHub, ograniczone do `main`, z trzema sekretami.

## Znane ograniczenia

- Pierwszy certyfikat jest wydawany ręcznie, a gateway bez niego nie wystartuje, więc wdrożenie wejścia TLS na świeży host zaczyna się od kroku bootstrapu powyżej.
- Po restarcie hosta vault w trybie dev wraca pusty, a api restartuje się w pętli, dopóki `vault-init` nie uruchomi się ponownie (issue #24, [STATE.md](STATE.md#znane-luki)).
- Rollback uruchamia poprzedni commit z obrazami otagowanymi jego sha, więc zakłada, że każdy wdrożony commit pochodzi z `main`, gdzie CI publikuje te obrazy.
- Członkostwo w grupie `docker` jest równoważne rootowi, więc granicą bezpieczeństwa klucza wdrożeniowego jest wymuszona komenda, a nie grupa.

## Powiązane dokumenty

- [infrastructure.md](infrastructure.md) - usługi, które dopasowuje nakładka.
- [operations.md](operations.md) - pliki sekretów i cykl życia vaulta.
- [ARCHITECTURE.md](ARCHITECTURE.md#build-i-ci) - pipeline CI, który kończy się na `deploy`.
