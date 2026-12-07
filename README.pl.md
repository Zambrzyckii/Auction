# AuctionServer

> Wersja polska. Angielski odpowiednik: [README.md](README.md)

**AuctionServer** to zgamifikowany dom aukcyjny zbudowany jako **modular monolith w .NET 10 na PostgreSQL**: użytkownicy rejestrują się, dostają wirtualny portfel, zbierają i craftują przedmioty, handlują nimi przez aukcje czasowe z ochroną anty-snajperską, automatycznym zamykaniem i rozliczeniem dokładnie raz, licytują w szybkich wojnach magazynowych o ukrytą zawartość, biorą pożyczki bankowe bramkowane całkowitym obrotem rynkowym, zarabiają pasywnie w lombardzie obsadzonym przez boty, przegrywają pieniądze w kasynie z ruletką i blackjackiem oraz pokazują to wszystko na profilu z poziomami napędzanymi obrotem, awatarem i znajomymi. To projekt portfolio i nauki, w którym chodzi o architekturę: ścisłe granice modułów, integrację przez zdarzenia z transakcyjnym outboxem i inboxem oraz gwarancje poprawności (idempotencja, optymistyczna współbieżność, atomowe zapisy), które projekty demo zwykle pomijają.

**Zagraj na żywo na [auction-game.com](https://auction-game.com).**

## Status

Backend jest kompletny dla głównego przepływu: dziewięć modułów (Identity, Wallets, Auctions, Inventory, Warehouses, Banking, Pawnshop, Casino, Profiles), 59 endpointów, 38 zdarzeń integracyjnych, 1059 metod testowych, pipeline CI na GitHub Actions, stack obserwowalności OpenTelemetry mierzony k6, gateway nginx przed API, PgBouncer przed PostgreSQL, cache TTL na Redisie dla gorących odczytów aukcji, RabbitMQ niosący zdarzenia integracyjne plus rynkowy feed tylko do konsumpcji dla botów, OpenBao serwujący sekrety aplikacji kanał push Server-Sent Events nudgujący klienta oraz rotowane refresh tokeny dla sesji graczy. Frontend Angular dowiózł widoki MVP 2026-11-10, widoki modułów 2026-11-14, widoki etapu trzeciego z klientem push 2026-11-15 i ciche odświeżanie sesji 2026-11-16, a pythonowa flota 100 skryptowych botów rynkowych weszła 2026-11-19 ([ADR-018](docs/pl/adr/018-scripted-market-bots.md)). Przejście UI/UX w pixel arcie weszło 2026-11-29, z ulicą z lat 90. o zmierzchu jako wejściem i hubem, sceną na canvasie dla każdego modułu, sprite'ami przedmiotów i pixelowym skinem na każdej stronie. Bieżący stan: [docs/pl/STATE.md](docs/pl/STATE.md).

## Szybki start

```bash
./Infrastructure/secrets/gen-secrets.sh   # raz: generuje lokalne pliki sekretów
docker compose up -d        # gateway nginx na http://localhost:8080 serwujący klienta Angulara przed API, PostgreSQL za PgBouncerem, Redis, RabbitMQ, OpenBao, SeaweedFS i telemetria, migracje aplikowane na starcie
```

Potem otwórz http://localhost:8080 i graj, albo steruj API ręcznie przez `POST /api/users/register`, `POST /api/users/login` i zwrócony token. Endpointy są wymienione w [docs/pl/backend/README.md](docs/pl/backend/README.md). Ręczna ścieżka pod IDE (lokalny PostgreSQL, user secrets, migracje per moduł, `dotnet run`) jest opisana w [docs/pl/backend/README.md#uruchomienie](docs/pl/backend/README.md#uruchomienie).

<details>
<summary>Testy</summary>

```bash
dotnet test AuctionServer.slnx      # projekty modułów stawiają PostgreSQL, a projekt hosta nginx przez Testcontainers, więc Docker musi działać
```

</details>

## Wymagania

- .NET SDK 10.0 i narzędzie `dotnet-ef` (`dotnet tool install --global dotnet-ef`)
- Docker, dla PostgreSQL i dla testów opartych na Testcontainers
- Node.js 18+ i Python 3 tylko do przerenderowania diagramów dokumentacji

## Dokumentacja

Dwujęzyczna EN/PL, struktura 1:1: [docs/en](docs/en) / [docs/pl](docs/pl). Zacznij od indeksu.

- [Indeks](docs/pl/README.md) - kolejność czytania i mapa każdej strony
- [Architektura](docs/pl/ARCHITECTURE.md) - kontekst systemu, moduły, przepływy aukcji, model danych, CI i znane ograniczenia, z diagramami
- [Backend](docs/pl/backend/README.md) - projekty, uruchomienie, konfiguracja, pipeline żądania, testy i jeden rozdział na moduł
- [Wizja](docs/pl/VISION.md) - słowniczek, docelowy system, co jest planowane dalej
- [Konwencje](docs/pl/CONVENTIONS.md) - jak utrzymywane są kod, testy i dokumentacja
- [Decyzje](docs/pl/DECISIONS.md) i [ADR-y](docs/pl/adr) - dlaczego jest zbudowany w ten sposób
- [Stan](docs/pl/STATE.md) i [Historia zmian](docs/pl/CHANGELOG.md) - gdzie projekt stoi i jak tu doszedł
- [Frontend](docs/pl/frontend/README.md), [Boty](docs/pl/bots/README.md), [Infrastruktura](docs/pl/infrastructure.md) - klient frontendu, flota botów i platforma
- [Wdrożenie](docs/pl/deployment.md) - ciągłe wdrażanie każdego zielonego `main` na host produkcyjny
