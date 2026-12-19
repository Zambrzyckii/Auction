# Sceny canvas: rozruch, pokoje i inscenizacja

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/canvas-scenes.md](../../en/frontend/canvas-scenes.md)

Pixel art klienta jest rysowany na canvasach, a prawie każdy canvas jest uruchamiany jednym łańcuchem, który sprawdza przeglądarkę, czeka na fonty i dopiero wtedy ładuje kod rysujący. Ten rozdział opisuje role plików sceny, łańcuch rozruchu, `RoomHost`, który dzieli większość scen, sceny startujące bez niego oraz szczegół ładowania modułu, który ma znaczenie dla testów. Wygląd otaczających stron opisuje [design-system.md](design-system.md), a wstrzymanie, które trzyma wynik gry, dopóki scena go nie odegra, opisuje [casino.md](casino.md).

## Role plików

Scena to kilka plików, każdy z jednym zadaniem. Rodziny kasyna, banku, lombardu i portfela idą tym samym wzorcem, a pozostałe sceny idą jego częściami.

| Plik | Rola | Importuje Angulara |
|---|---|---|
| `*-scene.ts` | komponent Angulara, który hostuje canvas, przyjmuje wejścia i emituje wyjścia | tak |
| `*-room.ts` | środowisko canvas, które rysuje pokój i jest właścicielem jego pętli animacji | nie |
| `*-watch.ts` | czyste funkcje, które porównują dwa polle i nazywają kroki do odegrania | nie |
| `*-stage.ts` | klasa, która decyduje, czy krok jest inscenizowany, ustawia klasę hosta i zgłasza jego koniec | nie |

Pokój rysuje to, co mu kazano pokazać, i nie liczy żadnej reguły gry. Pokoje kasyna, banku i lombardu rozszerzają wspólny `Room` z [`pixel/casino/room.ts`](../../../Frontend/src/app/pixel/casino/room.ts), który jest właścicielem pętli. Pokój startuje ją na `resume()` albo przy pierwszym wywołaniu wymagającym ruchu i krokuje, dopóki nie przyjdzie `pause()` albo `destroy()`, a tylko host decyduje, kiedy to nastąpi. `pause()` uruchamia wywołania zwrotne i końce animacji, które są jeszcze należne, i kończy każdą animację, więc nic nie zostaje na wpół odegrane, gdy scena jest ukryta.

Przyrostki nie są uniwersalne. Te sceny używają innych nazw dla tych samych ról.

| Scena | Komponent | Środowisko |
|---|---|---|
| biurko portfela | `wallet-desk.ts` | `desk-view.ts`, które implementuje `RoomHandle` bez rozszerzania `Room` |
| plac wojny | `war-scene.ts` | `war-yard.ts` |
| warsztat | `workshop.ts` | `workshop-scene.ts` |
| drzwi | `door-scene.ts` | `door-view.ts` |
| przedmioty | `item-tile.ts` | `item-view.ts` |
| ulica | `street-scene.ts` | `scene.ts`, z `subway-scene.ts` jako jego częścią |

Każdy moduł środowiska z tej tabeli i każdy plik `*-room.ts` nie importuje niczego z `@angular`, co pozwala testować kod rysujący bez frameworka. Pliki etapów istnieją dla scen ruletki, blackjacka, banku i lombardu. Pliki watch istnieją dla tych czterech oraz dla kasjera, biurka portfela, placu wojny i warsztatu (`craft-watch.ts`). Dwa z nich opisują [bank.md](bank.md) i [pawnshop.md](pawnshop.md).

## Łańcuch rozruchu

Diagram prowadzi jedną scenę od komponentu do odegranego wyniku, z ruletką jako przykładem.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-canvas-scenes-01-scene-boot.dark.svg">
  <img alt="Diagram rozruchu sceny" src="../../diagrams/frontend-canvas-scenes-01-scene-boot.svg">
</picture>

1. Komponent sceny woła `boot()` z `afterNextRender`, czyta `prefersReducedMotion()` i przekazuje opcje do `RoomHost.start`. Host daje `bootStreet` canvas, opcje, zależności sceny i sprawdzenie `alive`.
2. `bootStreet` w [`street-boot.ts`](../../../Frontend/src/app/pixel/street/street-boot.ts) wykonuje sześć kroków po kolei. `canRun` wymaga `matchMedia`, `IntersectionObserver` i kontekstu 2d, a `roomDeps` dodaje `ResizeObserver`. Potem `fontsReady` ładuje cztery fonty sceny i przestaje czekać po 4 sekundach. Następnie działa sprawdzenie `alive`, potem `loadScene` robi dynamiczny import modułu pokoju, sprawdzenie `alive` działa ponownie, a fabryka buduje pokój.
3. Nieudane sprawdzenie, odrzucony import albo fabryka, która rzuca wyjątek, sprawiają, że `bootStreet` zwraca `null`. Scena nie ma wtedy pokoju, a strona dalej działa. Etap zgłasza wynik, który przychodzi bez pokoju, jako gotowy od razu, więc wstrzymanie salda przez stronę nie czeka na scenę, która nigdy nie przyszła.
4. Z pokojem `RoomHost` obserwuje ramkę przez `ResizeObserver`, nasłuchuje `resize` okna i `visibilitychange` oraz obserwuje canvas przez `IntersectionObserver`. Następnie woła `fit()` i `sync()`. Pierwsze `sync()` na widocznym canvasie nie woła ani `resume()`, ani `pause()`, bo host zaczyna od założenia, że scena jest pokazana, więc pokój startuje przy własnym pierwszym wywołaniu wymagającym ruchu. Późniejsze zmiany widoczności pauzują albo wznawiają pokój i informują scenę przez `onVisible`.
5. Scena podpina swój etap do pokoju i zapisuje pokój w sygnale, a jej efekty od tej chwili wpychają do niego zakłady, żetony i historię.
6. Nowy spin trafia do `SpinStage.see` z bieżącą widocznością. Gdy canvas jest widoczny, a ruch dozwolony, etap ustawia klasę hosta `rolling`, uzbraja watchdog `ROLL_WATCHDOG_MS` (8 sekund) i woła `room.roll`. Pokój zgłasza `onSettled`, a etap kończy rzut. W przeciwnym razie etap woła `room.roll`, jeśli pokój istnieje, i kończy rzut od razu.
7. Zakończenie rzutu emituje wyjście `settled`, a strona zwalnia wstrzymanie salda, ostatniego spinu i historii. Jeśli nic nie wyemituje, zwalnia je `RESULT_HOLD_MS`, 10 sekund.
8. Zniszczenie komponentu zatrzymuje etap, zatrzymuje host, który odłącza obserwatory, zdejmuje nasłuchiwacze i niszczy pokój, i czyści sygnał pokoju.

Sceny ulicy, drzwi, placu wojny i przedmiotów wołają `bootStreet` bezpośrednio, bez `RoomHost`, jak pokazuje kropkowana krawędź diagramu.

## RoomHost

[`RoomHost`](../../../Frontend/src/app/pixel/casino/room-host.ts) to wspólna część kroków 4 i 8. Jego `parts` to dwa gettery elementów, zależności sceny i opcjonalne wywołanie `onVisible`, a jego getter `visible` to `intersecting && !document.hidden`. `roomDeps` buduje zależności z loadera, ze sprawdzeniami powyżej i `fontsReady(document.fonts)`. `fit()` dopasowuje pokój do szerokości ramki i, gdy pokój jest szerszy niż ramka, przewija ramkę tak, by `focusX` pokoju został na środku.

Hosta używa sześć scen, `CageScene`, `RouletteScene` i `BlackjackScene` w kasynie, `BankScene`, `PawnshopScene` oraz biurko portfela, które ładuje `DeskView` przez to samo `roomDeps`. Wszystkie poza biurkiem portfela wołają też `loadSkin` dla swojego arkusza, patrz [design-system.md](design-system.md).

## Sceny bez hosta

Poniższe sceny same wołają `bootStreet` i same obserwują stronę.

| Scena | Zależności | Uwagi |
|---|---|---|
| `StreetScene`, z `browserDeps()` | `Scene` ulicy | ulica powitalna |
| `DoorScene` | `doorDeps()` | rama logowania i rejestracji, wymaga `ResizeObserver` |
| `WarScene` | `warYardDeps()` | własne obserwatory zmiany rozmiaru i przecięcia, bez nasłuchu `visibilitychange`, patrz [warehouses.md](warehouses.md) |
| `ItemTile`, `Workshop`, `AuctionBackdrop` | własne `*Deps()` | ikony przedmiotów, prasa rzemiosła i tło aukcji, które ładuje dwa moduły jednym dynamicznym importem |
| `PlayerCard`, `PixelPhoto`, `RequestPager` | `cardArtDeps()` | canvasy karty profilu, patrz [profiles.md](profiles.md) |

Przepis karty jest najmniejszy. [`cardArtDeps`](../../../Frontend/src/app/pixel/profiles/card-boot.ts) sprawdza tylko `canRunScene`, rozwiązuje `fontsReady` od razu i nie ma sprawdzenia `ResizeObserver`, więc jest lżejszym przepisem niż `roomDeps`. `Storeroom` importuje swoją grafikę zwykłym dynamicznym `import()` i nie używa `bootStreet`.

Liczba dynamicznych wywołań `import()` poza routerem to 15, z czego dwa w jednym wyrażeniu w `AuctionBackdrop`, a linie `typeof import` tylko dla typów w `card-boot.ts` i `storeroom.ts` się do nich nie wliczają. Kod strony przychodzi z jej trasą, a kod rysujący sceny przychodzi później, dopiero po przejściu sprawdzeń.

## Szczegół ładowania modułu dla testów

[`pix.ts`](../../../Frontend/src/app/pixel/street/pix.ts) rysuje tekst na canvasie i tworzy ten canvas oraz jego kontekst 2d raz, przy ładowaniu modułu. Builder testów jednostkowych Angulara uruchamia Vitest z `isolate: false`, więc pliki spec jednego workera dzielą moduły, a pierwszy import ustala, który canvas trzyma moduł. Spec, który podstawia atrapę canvasu, woła więc `vi.resetModules()` przed swoimi dynamicznymi importami. Pozostałe reguły scen i grafiki są poniżej.

## Reguły scen i grafiki

- Specy biegną na jsdom, który nie ma canvasu, `matchMedia` ani `IntersectionObserver`. Kod, który ich potrzebuje, najpierw sprawdza ich obecność i wczytuje swoją grafikę dynamicznym importem za tym sprawdzeniem.
- Komponenty scen i pliki etapów sięgają do modułów pokoi i grafiki tylko przez `import type`. Jedyny loader (`bankRoomDeps()`, `pawnshopRoomDeps()`, `cardArtDeps()`, `walletDeskDeps()`, `backdropDeps()`) trzyma dynamiczny `import()`, więc grafika zostaje we własnym leniwym chunku.
- `pixel/` nie importuje niczego z `core/` ani `features/`. Moduły rysujące pod `pixel/street/` i czyste pliki reguł (`*-watch.ts`, `*-stage.ts`, `mood.ts`, `gait.ts`) nie importują niczego z Angulara, a ze swoich malarzy najwyżej `import type`.
- Tekst na canvasie jest dopasowany do tabel zmierzonych w Firefoksie. `SIGN_FITS` w `pixel/street/signs.ts` wymienia każdą linię szyldu z rozmiarem atramentu, a każda linia trzyma `SIGN_MARGIN` pikseli grafiki wewnątrz tabliczki, co sprawdza `signs.spec.ts`. `ADVANCE` w `pixel/street/dialogue.ts` trzyma szerokości znaków Tiny5, które ograniczają linię dymku do `MAX_LINE_W`. Nowa linia szyldu albo nowy znak dołącza do swojej tabeli, a zmieniony font albo tekst wymaga ponownego pomiaru.
- Grafika na miarę tekstu jest liczona z najszerszej linii, jaką może wysłać serwer. `signWidth` w `war-yard.ts` wyprowadza szyld wyceny wojny z `ItemCountMax` i `MaxMultiplier`, więc sprawdź go ponownie, gdy te limity się zmienią.
- Wartości, które moduły grafiki kopiują z backendu, aktualizuje się ręcznie. `BOARD_FEE` odwzorowuje `PenaltyRate` z `appsettings.json` API, `level-ladder.ts` i `MAX_LEVEL` odwzorowują `PlayerLevels`, a pięć zaczepów kłódki w `_warehouses.scss` odpowiada `MaxPlayers` równemu 5.
- `pixel/items/sprites/names.ts` odwzorowuje `ITEM_NAMES` botów i trzy przedmioty startowe. Nowa nazwa rysuje tajemniczy sprite, dopóki nie dostanie funkcji sprite'a, a `catalog.spec.ts` pilnuje zarówno pokrycia sprite'ami, jak i liczby nazw.
- Grafika karty czyta tokeny `--m-*` po nazwie (`PALETTE_TOKENS` w `card-art.ts`). Zmiana nazwy albo usunięcie tokenu w `_street-theme.scss` po cichu zmienia kolory canvasu, więc aktualizuj razem z nim `PALETTE_TOKENS`.
- Nie dodawaj rampy `rubber` do `R` w `pix.ts`. `rampOf` zająłby wtedy `#3a0e14`, najciemniejszy ton sprzedawcy lombardu, i zmienił jego obrys na czerwony. Pilnuje tego `pix.spec.ts`.
- Sprite postaci zostawia pusty górny wiersz, żeby czapki zachowały obrys w klatkach kołysania, co sprawdza `actors.spec.ts`. `gait.spec.ts` pilnuje, żeby postawiona stopa trzymała jedno x przez cały krok.
- Canvas magazynku i jego siatka DOM dzielą jedną geometrię. `roomLayout` w `storeroom-layout.ts` zasila canvas, a siatka czyta te same liczby przez `--per-row`, `--slot-w`, `--row-h` i `--pad-top`. Zmieniaj je razem.
- Klasa `*-stage.ts` jest właścicielem kontraktu `settled` swojej sceny. Każda nowa wartość kończy się dokładnie jednym raportem, nowsza wartość zastępuje oczekującą, a po `stop` nic nie jest raportowane. Strony trzymają własny timer `RESULT_HOLD_MS` i nie polegają na scenie przy zwolnieniu.
- Spec strony, która osadza `app-profile-xp`, dostarcza atrapę `HudData` z pustym sygnałem portfela, jak robi `own-profile.spec.ts`, inaczej strona wysyła żądanie portfela.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [design-system.md](design-system.md) - leniwe skiny, które ładują sceny, i fonty, na które czekają.
- [casino.md](casino.md) - wstrzymanie wyniku, etapy i watchdogi scen kasyna.
- [bank.md](bank.md) - scena banku i jej etap.
- [pawnshop.md](pawnshop.md) - scena lombardu i jej kroki.
- [warehouses.md](warehouses.md) - plac wojny, który startuje bez hosta.
