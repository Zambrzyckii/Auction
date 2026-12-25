# Dokumentacja AuctionServer

> Wersja polska. Angielski odpowiednik 1:1: [../en/README.md](../en/README.md)

AuctionServer to zgamifikowany dom aukcyjny zbudowany jako modular monolith w .NET 10 na PostgreSQL: dziewięć modułów w jednym procesie, rozmawiających przez transakcyjny outbox i inbox. Te strony opisują, jak system jest złożony, jak przechodzi przez niego aukcja i co jest planowane; są pisane dla dewelopera, który otwiera repozytorium po raz pierwszy. Każda strona istnieje po angielsku i po polsku w tej samej strukturze.

## Kolejność czytania

1. [ARCHITECTURE.md](ARCHITECTURE.md) - kontekst systemu, moduły, osiem przepływów, model danych i znane ograniczenia. Zacznij tutaj.
2. [backend/README.md](backend/README.md) - projekty, uruchomienie i konfiguracja hosta, pipeline żądania, kontrakt błędów i testy.
3. [backend/messaging.md](backend/messaging.md) - outbox, inbox, polityka ponowień i katalog zdarzeń integracyjnych.
4. [backend/auctions.md](backend/auctions.md), [backend/inventory.md](backend/inventory.md), [backend/wallets.md](backend/wallets.md), [backend/warehouses.md](backend/warehouses.md), [backend/banking.md](backend/banking.md), [backend/pawnshop.md](backend/pawnshop.md), [backend/casino.md](backend/casino.md), [backend/profiles.md](backend/profiles.md), [backend/identity.md](backend/identity.md) - jeden rozdział na moduł.
5. [STATE.md](STATE.md) i [VISION.md](VISION.md) - gdzie projekt stoi i dokąd zmierza.
6. [CONVENTIONS.md](CONVENTIONS.md), [DECISIONS.md](DECISIONS.md) i [adr/](adr) - reguły i powody.
7. [frontend/README.md](frontend/README.md), [bots/README.md](bots/README.md), [infrastructure.md](infrastructure.md) - klient frontendu, flota botów i platforma wokół backendu.
8. [operations.md](operations.md) - praktyczny runbook dla plików sekretów, cyklu życia vaulta, backupów i odtwarzania oraz floty botów.
9. [deployment.md](deployment.md) - jak zielony commit na `main` trafia na host produkcyjny.

## Mapa

| Dokument | Odpowiada na pytanie |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Jakie są ruchome części, jak przechodzi przez nie aukcja, gdzie są granice? |
| [backend/README.md](backend/README.md) | Jakie projekty istnieją, jak uruchomić i skonfigurować backend, przez co przechodzi żądanie, jak zorganizowane są testy? |
| [backend/messaging.md](backend/messaging.md) | Jak rozmawiają moduły, co się dzieje, gdy handler zawiedzie, jakie zdarzenia istnieją? |
| [backend/auctions.md](backend/auctions.md) | Jak aukcje są tworzone, aktywowane, licytowane i zamykane oraz jak są czytane? |
| [backend/inventory.md](backend/inventory.md) | Czym jest przedmiot, jak przedmioty są tworzone, craftowane, sprzedawane, blokowane i przenoszone? |
| [backend/wallets.md](backend/wallets.md) | Jak pieniądze są blokowane, odblokowywane, wydawane i dopisywane oraz co nigdy nie może się stać z saldem? |
| [backend/warehouses.md](backend/warehouses.md) | Jak wojna magazynowa jest zaopatrywana, dołączana, licytowana i rozliczana oraz co do kiedy pozostaje ukryte? |
| [backend/banking.md](backend/banking.md) | Jak pożyczka jest udzielana przez bramkę obrotu, pobierana w terminie zapadalności i karana po przeterminowaniu? |
| [backend/pawnshop.md](backend/pawnshop.md) | Jak gracz kupuje lokal przez bramkę obrotu i zatrudnia bota oraz co dzieje się z towarem, który bot tworzy? |
| [backend/casino.md](backend/casino.md) | Jak płyną pieniądze portfela i żetony kasyna oraz dlaczego każda gra statystycznie sprzyja kasynu? |
| [backend/profiles.md](backend/profiles.md) | Skąd biorą się poziomy graczy i awatary oraz czemu jedyny wyłącznie konsumujący moduł trzyma pliki w SeaweedFS? |
| [backend/identity.md](backend/identity.md) | Jak działają rejestracja, trasy sesji oparte na Keycloaku i provisioning botów? |
| [VISION.md](VISION.md) | Czym jest produkt, co znaczą pojęcia, co jest planowane dalej? |
| [CONVENTIONS.md](CONVENTIONS.md) | Jak utrzymywane są kod, testy i dokumentacja, czym jest definition of done? |
| [DECISIONS.md](DECISIONS.md) | Jakie decyzje podjęto kiedy i dlaczego? |
| [adr/](adr) | Dwadzieścia decyzji o trwałych konsekwencjach, w formie kontekst, decyzja i konsekwencje. |
| [STATE.md](STATE.md) | Co istnieje w tej chwili, jakie jest środowisko, jaki jest następny krok? |
| [CHANGELOG.md](CHANGELOG.md) | Jak projekt tu doszedł, kamień milowy po kamieniu milowym? |
| [frontend/README.md](frontend/README.md), [bots/README.md](bots/README.md), [infrastructure.md](infrastructure.md) | Co robi klient frontendu, jak flota botów handluje z graczami, co backend jej oferuje i jaka platforma istnieje dziś. |
| [operations.md](operations.md) | Jak generuje się i rotuje sekrety, jak zachowuje się vault, jak robi się i odtwarza backupy oraz jak uruchamia się flotę botów? |
| [deployment.md](deployment.md) | Jak commit trafia na host produkcyjny i co sprawia, że klucz wdrożeniowy nie zrobi nic innego? |
| [performance.md](performance.md) | Jak mierzona jest wydajność i co pokazał każdy przebieg k6? |
| [../diagrams/README.md](../diagrams/README.md) | Jak diagramy są tworzone i przerenderowywane? |

## Konwencje

- Każda strona w `docs/en/` ma polskiego bliźniaka w `docs/pl/` o tej samej nazwie pliku, tej samej liczbie linii i tych samych nagłówkach; linia 3 każdej strony linkuje do drugiego języka.
- Diagramy są tworzone w [Mermaid](https://mermaid.js.org/) w [`../diagrams/src/`](../diagrams/src) i commitowane jako wyrenderowane SVG w wariancie jasnym i ciemnym, osadzane przez `<picture>`, dzięki czemu GitHub pokazuje wariant pasujący do motywu czytelnika w pełnym rozmiarze. Kolory są spójne na wszystkich stronach: pomarańczowy dla klientów, indygo dla hosta, bursztynowy dla Identity, zielony dla Wallets, niebieski dla Auctions, różowy dla Inventory, morski dla Warehouses, limonkowy dla Banking, fuksjowy dla Pawnshop, cyjanowy dla Casino, liliowy dla Profiles, szaroniebieski dla części wspólnych, fioletowy dla PostgreSQL, ciepły szary dla systemów poza repozytorium i przerywany szary dla części planowanych. Po edycji źródła uruchom `python3 docs/diagrams/render.py`.
- Kod jest przywoływany relatywnymi linkami do plików, a nie numerami linii, więc linki pozostają ważne, gdy pliki się zmieniają; identyfikatory są cytowane dokładnie tak, jak występują w kodzie.
- Wszystko w repozytorium jest pisane po angielsku; strona `docs/pl` to jedyny tekst po polsku.

Uruchomienie projektu jest opisane w [głównym README](../../README.pl.md#szybki-start).

## Powiązane dokumenty

- [../../README.pl.md](../../README.pl.md) - front door repozytorium.
- [../diagrams/README.md](../diagrams/README.md) - toolchain diagramów.
