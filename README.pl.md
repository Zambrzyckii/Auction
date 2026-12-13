<h1 align="center">Auction</h1>

<p align="center">
  <a href="https://auction-game.com"><img src="https://img.shields.io/badge/ZAGRAJ_NA_%C5%BBYWO-auction--game.com-f6dc6a?style=for-the-badge&labelColor=120f1c" alt="Zagraj na żywo na auction-game.com"></a>
</p>

<p align="center">Przetestuj wersję live na <a href="https://auction-game.com">auction-game.com</a>, prosto w przeglądarce.</p>

<p align="center"><a href="README.md">English</a> · <b>Polski</b></p>

Auction to przeglądarkowa gra o kupowaniu tanich rupieci i odsprzedawaniu ich z zyskiem. Gracz startuje z 300 dolarami, craftuje przedmioty, sprzedaje je na aukcjach czasowych z ochroną anty-snajperską, licytuje w wojnach magazynowych o ukrytą zawartość, pożycza w banku, prowadzi lombard oraz gra w ruletkę i blackjacka. Flota 100 skryptowych botów utrzymuje ruch na rynku przez całą dobę. Gra jest narysowana w pixel arcie, z ulicą z lat 90. o zmierzchu jako hubem i sceną na canvasie dla każdego budynku. Pod spodem działa modular monolith w .NET 10 na PostgreSQL z klientem w Angularze 22, a jego dziewięć modułów rozmawia wyłącznie przez zdarzenia integracyjne, z transakcyjnym outboxem po stronie nadawcy i inboxem typu apply-once po stronie odbiorcy. To projekt portfolio i nauki, w którym chodzi o architekturę.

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

## Zrzuty ekranu

| Ulica powitalna | Logowanie |
|---|---|
| ![Ulica powitalna o zmierzchu z billboardem i trzema przyciskami](docs/screenshots/welcome.png) | ![Formularz logowania przypięty do ceglanej ściany obok drzwi tylko dla członków](docs/screenshots/login.png) |
| **Hub** | **Hala aukcyjna** |
| ![Ulica huba z gotówką gracza na billboardzie i stacją metra poniżej](docs/screenshots/hub.png) | ![Karty lotów w hali aukcyjnej z cenami, licznikami czasu, liderami i przyciskami licytacji na przytrzymanie](docs/screenshots/auctions.png) |
| **Aukcja** | **Ekwipunek i warsztat** |
| ![Legendarny lot z historią ofert i parkietem giełdowym narysowanym po bokach](docs/screenshots/auction-detail.png) | ![Prasa warsztatu nad półką z kartami przedmiotów](docs/screenshots/inventory.png) |
| **Plac magazynów** | **Wojna magazynowa** |
| ![Wojny magazynowe jako rolowane bramy na placu magazynów](docs/screenshots/warehouses.png) | ![Wojna magazynowa w oknie podbić, z graczem na prowadzeniu i tablicą wyceny na placu](docs/screenshots/war.png) |
| **Bank** | **Lombard** |
| ![Oferty pożyczek jako czeki obok witryny banku](docs/screenshots/bank.png) | ![Lombard z tablicą ogłoszeń o pracę i sceną sklepu](docs/screenshots/pawnshop.png) |
| **Kasyno** | **Ruletka** |
| ![Kasa kasyna z wymianą żetonów, automatami i barem](docs/screenshots/casino.png) | ![Zakład na czerwone na kuponie, gdy stół do ruletki ogłasza koniec zakładów](docs/screenshots/roulette.png) |
| **Blackjack** | **Portfel** |
| ![Rozdana ręka blackjacka z przyciskami Hit, Stand i Double obok stołu](docs/screenshots/blackjack.png) | ![Biurko z portfelem pełnym gotówki, kasetką i kalkulatorem z taśmą](docs/screenshots/wallet.png) |
