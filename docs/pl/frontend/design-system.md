# System wizualny: tokeny i arkusze stylów

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/design-system.md](../../en/frontend/design-system.md)

Wygląd klienta to zwykły SCSS w trzech warstwach, arkusz tokenów, jeden globalny skin i trzy skiny ładowane na żądanie, a nic z tego nie leży w `features/`. Ten rozdział opisuje tokeny i fonty, jak globalny skin jest składany i zawężany, leniwe skiny z kodem, który je ładuje, oraz zasady stylów komponentów. Reguły przejścia pixel UI zamykają stronę, a haki per szablon i pomiary zostają w kodzie.

## Warstwy

| Warstwa | Gdzie | Ładowana |
|---|---|---|
| baza | [`styles.scss`](../../../Frontend/src/styles.scss) | w początkowej paczce, zwykły jasny wygląd paska górnego, tabel, formularzy i klasy `.error` |
| motyw | [`_street-theme.scss`](../../../Frontend/src/app/pixel/street/_street-theme.scss) | `@use` w pierwszej linii `styles.scss`, zawiera fonty i tokeny |
| skin | [`pixel/skin/_skin.scss`](../../../Frontend/src/app/pixel/skin/_skin.scss) | `meta.load-css` w ostatniej linii `styles.scss`, więc w początkowej paczce |
| leniwe skiny | `pawnshop-skin`, `bank-skin`, `casino-skin` w [`pixel/skin/`](../../../Frontend/src/app/pixel/skin) | na żądanie, patrz niżej |
| style komponentów | `styleUrl` 15 komponentów, powłoki aplikacji i 14 w `pixel/` | razem z komponentem |

Arkusz drzwi, [`pixel/auth/_door-sheet.scss`](../../../Frontend/src/app/pixel/auth/_door-sheet.scss), jest również `@use`-owany przez `styles.scss` i stylizuje ramę logowania i rejestracji. Dwa budżety, które to wszystko ograniczają, czyli początkowa paczka i styl komponentu, są w sekcji Build w [README.md](README.md).

## Tokeny i fonty

`_street-theme.scss` deklaruje cztery reguły `@font-face` i własne właściwości `:root`. Fonty to cztery pikselowe kroje z `public/fonts/`, każdy to podzbiór latin w woff2 z `font-display: swap`, a [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md) wylicza ich licencje.

| Token | Wartość | Zastosowanie |
|---|---|---|
| `--u` | `3px` | jednostka obramowań, odstępów i przesunięć, używana jako `var(--u)` albo `calc(var(--u) * n)` |
| `--m-pixel` | `'Tiny5'`, `'Micro 5'`, potem monospace | tekst podstawowy i etykiety |
| `--m-head` | `'Jersey 15'`, `'Tiny5'`, potem sans-serif | duże nagłówki skina i ulicy |
| `--m-logo` | `'Jacquard 12'`, `'Jersey 15'`, potem serif | linia logo strony huba |
| `--m-ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | easing animacji skina |

Kolory mają wspólny prefiks `--m-` i tworzą rodziny.

| Rodzina | Tokeny |
|---|---|
| powierzchnie | `--m-ink`, `--m-night`, `--m-road`, `--m-panel`, `--m-panel2`, `--m-panel-hi`, `--m-line`, `--m-top`, `--m-field-lo`, `--m-felt`, `--m-slat`, `--m-slat-lo`, `--m-slat-edge`, `--m-picked` |
| papier i tekst | `--m-paper`, `--m-paper2`, `--m-paper3`, `--m-text`, `--m-mute` |
| akcenty | `--m-taxi`, `--m-taxi-hi`, `--m-taxi-lo`, `--m-red`, `--m-red-hi`, `--m-red-lo`, `--m-green`, `--m-pink`, `--m-lamp` |
| rzadkość | `--m-common`, `--m-rare`, `--m-epic`, `--m-legend` |
| refleksy | `--m-glint`, `--m-glint-soft` |

Arkusz drzwi dodaje na `app-door-page` kilka własnych tokenów, takich jak `--m-paper-hi` i `--m-board`. `--u` nie jest stałe. Strona huba, pasek nawigacji, strona ulicy powitalnej i strona drzwi ustawiają je na `2px` w media query wewnątrz `:host`, poniżej 700 pikseli szerokości, a strona drzwi robi to także poniżej 916 pikseli wysokości. Wszystko rysowane przez `calc(var(--u) * n)` kurczy się razem z nim.

Sceny canvas używają tych samych fontów, a scena czeka na nie przed rysowaniem, patrz [canvas-scenes.md](canvas-scenes.md).

## Globalny skin

`_skin.scss` to lista 22 linii `@use`, a każdy partial odpowiada za jedną sprawę. Kolejność to `lazy`, `base`, `strip`, `controls`, `forms`, `tables`, `panels`, `feedback`, potem strony, `casino`, `bank`, `profiles`, `player-card`, `warehouses`, `war`, `hall`, `auction`, `lots`, `links`, `inventory`, `workshop`, `wallet` i `alive`. Wspólne klocki leżą w partialach zestawów, które inne partiale `@use`-ują zamiast powtarzać, `_panel-kit` (mixiny panelu i listy wierszy), `_counter-kit` (przyciski, pieczątki, tabliczki i przyklejone okno) oraz `_casino-kit` (mixiny mosiądzu, filcu i żetonów kasyna). [`_tools.scss`](../../../Frontend/src/app/pixel/skin/_tools.scss) ma trzy mixiny.

| Mixin | Efekt |
|---|---|
| `cut-corners` | `clip-path`, który ścina cztery narożniki o jedno `--u` |
| `inside` | opakowuje swoją zawartość w `body:not(:has(app-welcome, app-door-page, app-hub))` |
| `page($host)` | `inside` plus selektor elementu hosta strony |

Skin jest zawężany przez `inside`. Strona powitalna, strony drzwi i hub to strony pełnoekranowe z własnymi stylami komponentów, a wyłączenie trzyma skin z dala od nich. [`_base.scss`](../../../Frontend/src/app/pixel/skin/_base.scss) ustawia `color-scheme: dark` na `:root` z tym samym wyłączeniem. Zwykła baza zostaje w `styles.scss` dla wszystkiego, czego skin nie przestylowuje. Nowa strona pełnoekranowa musi dołączyć do listy wyłączeń i do listy ukrywania górnego paska w `styles.scss`, zobacz [navigation.md](navigation.md).

Skin opiera się na kilku konwencjach widocznych w każdym partialu. Sprite'y i ramki używają `image-rendering: pixelated`, a ustawia je 22 arkuszy. Grafika ramek leży w [`public/pixel/`](../../../Frontend/public/pixel) jako pliki PNG, do których skin odwołuje się przez `url('/pixel/...')`, a grafika ulicy w `public/street/`. Ruch siedzi w blokach `prefers-reduced-motion: no-preference`, jak w `_alive.scss` i `_pawnshop.scss`.

## Leniwe skiny

Trzy najcięższe wyglądy budynków nie są w początkowej paczce. [`angular.json`](../../../Frontend/angular.json) wymienia je jako style globalne z `inject: false` i `bundleName`, więc builder emituje je jako osobne arkusze, których żadna strona domyślnie nie podlinkowuje. Każdy arkusz wejściowy `@use`-uje partiale stron swojego budynku i kończy się regułą, która robi stronę widoczną.

| Skin | Partiale | Host strony czyniony widocznym |
|---|---|---|
| `pawnshop-skin` | `pawnshop`, `pawnshop-board`, `pawnshop-shop`, `pawnshop-stock` | `app-pawnshop` |
| `bank-skin` | `bank-window`, `bank-offers`, `bank-loans` | `app-bank` |
| `casino-skin` | `casino-window`, `casino-cage`, `casino-roulette`, `casino-blackjack` | `app-casino`, `app-roulette`, `app-blackjack` |

`loadSkin(doc, name)` w [`lazy-skin.ts`](../../../Frontend/src/app/pixel/skin/lazy-skin.ts) ładuje jeden z nich. Trzyma obietnicę na dokument i nazwę, więc drugie wywołanie zwraca pierwszą. Ponownie używa `link`, który już jest w head, a w przeciwnym razie dopina `link` z `rel="stylesheet"` i `href` równym `<name>.css`. Obietnica rozwiązuje się, gdy link się załaduje, a także gdy się nie uda, a wtedy funkcja dodaje klasę `lazy-skin-failed` do elementu dokumentu. Komponenty scen wołają ją z konstruktorów jako `void loadSkin(inject(DOCUMENT), 'casino-skin')` i podobnie, `CageScene`, `RouletteScene` i `BlackjackScene` dla kasyna, `BankScene` i `PawnshopScene`.

[`_lazy.scss`](../../../Frontend/src/app/pixel/skin/_lazy.scss) jest w gorliwym skinie i ukrywa strony trzech budynków przez `visibility: hidden`, dopóki klasy `lazy-skin-failed` nie ma. Arkusz wejściowy każdego skina robi je znowu widocznymi po załadowaniu. W efekcie strona czeka na swój arkusz zamiast mignąć niestylowana, a nieudane ładowanie zdejmuje regułę ukrywania, więc strona pokazuje zwykły markup zamiast pozostać pusta. Lista w `_lazy.scss` wymienia `app-bank`, ale nie `app-transfers`, choć `Transfers` hostuje ten sam `BankScene` i też ładuje `bank-skin`, patrz [bank.md](bank.md).

Część reguł budynku zostaje celowo w gorliwym skinie. `_casino.scss` i `_bank.scss` trzymają ramę scen, a `_bank.scss` trzyma też reguły dla klasy `staging`, którą scena banku ustawia podczas gry. Są małe i potrzebne w chwili renderu sceny. Arkusze stron to duża część, i te są leniwe.

## Style komponentów

Arkusz komponentu należy wyłącznie do warstwy pixel. `features/` nie ma `.scss` ani `styleUrl`, co jest granicą warstw z [README.md](README.md), a 15 komponentów używa `styleUrl`, powłoka aplikacji i 14 komponentów prezentacyjnych, wśród nich `StreetScene`, `DoorScene`, `HubPage`, `NavStrip`, `ItemTile` i `Storeroom`. Stylizują własny `:host` i części, do których skin nie powinien sięgać, a obowiązuje je budżet `anyComponentStyle`.

## Reguły pikselowego UI

Przejście pixel-art UI szło na gałęzi `ui-ux` od 2026-11-17 ([DECISIONS.md](../DECISIONS.md)), a jego reguły nadal wiążą każdą zmianę wyglądu.

- Istniejące szablony zachowują każdą nazwę klasy, typ elementu i widoczny tekst, który spec wybiera albo sprawdza. Nowe style podpinają się pod nie albo owijają markup w nowe komponenty prezentacyjne.
- Istniejące pliki `.ts` zachowują swoją logikę i mogą zyskać tylko importy. Wyjątki na prośbę właściciela to logika lidera, przebicia i szybkiej oferty na liście aukcji (2026-12-05) oraz szybkie wystawienie i wybór przedmiotu w `create-auction.ts` (2026-12-06).
- Wygląd mieszka pod `src/app/pixel/`. `pixel/<feature>/` trzyma ramę, w którą owija się strona z `features/<feature>/`, a komponenty prezentacyjne przyjmują inputy, emitują outputy i nie wstrzykują serwisów. Strona importuje z `pixel/` tylko ramy i komponenty, które stawia w szablonie, oraz typy, które one przyjmują. `features/auth/reveal-password.ts` zostaje przy formularzach, bo zmienia typ pola hasła.
- Komponenty prezentacyjne nie mogą importować z `features/`, więc kilka wartości jest odwzorowanych, na przykład `MIN_LEAD_MS` i `MAX_LEAD_MS` w `pixel/auctions/calendar-rules.ts` kopiują `features/auctions/auction-rules.ts`. Zmieniaj obie strony razem.
- Sprite'y skalują się o całkowite wielokrotności z `image-rendering: pixelated` i bez wygładzania.
- Paczki, które dają lepszy efekt pixel-art, były dozwolone w tym przejściu, każda nazwana z powodem, poza regułą zwykłego SCSS i zgodą na każdą paczkę z 2026-11-08. Fonty i inne zasoby stron trzecich mają tylko licencje CC0, CC-BY albo OFL, są hostowane u siebie pod `public/` i wpisane ze źródłem i licencją do [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md).
- Budżety w `angular.json` zostają, jakie są, dopóki właściciel nie zdecyduje inaczej.

## Reguły skina

- Skin strony, który przepchnąłby początkowy bundle ponad ostrzeżenie 500 kB, idzie do własnego leniwego wejścia. Nowy leniwy skin potrzebuje wpisu `styles` w `angular.json` z `inject: false` i `bundleName`, reguły ukrywającej w `_lazy.scss`, tego samego selektora jako ostatniej reguły arkusza wejściowego i wywołania `loadSkin` z komponentu sceny strony. `loadSkin` polega na zwykłym, niehaszowanym `<name>.css`, który `outputHashing: all` daje dla wejścia z `bundleName`.
- Leniwe wejście kompiluje się osobno, więc każdy użyty przez nie partial, który emituje CSS, emituje go w nim ponownie. Leniwe partiale używają tylko kitów bez CSS (`_tools`, `_counter-kit`, `_casino-kit` i `_panel-kit`) i nigdy `_panels.scss`.
- Leniwy arkusz zostaje w `head` po wyjściu gracza ze strony i stoi ostatni w kaskadzie, więc każda jego reguła jest zawężona do hosta strony przez `tools.page(host)` albo `tools.inside` z hostem.
- Początkowy bundle stoi blisko ostrzeżenia, a ostrzeżenie dla stylów komponentu to 4 kB, więc ciężkie strony są stylowane z partiali skina, a ich komponenty nie mają arkusza. Wspólne reguły kart, żetonów i etykiet używają list `:is()` zbudowanych ze zmiennych Sass, jak w `_pawnshop-board.scss`, zamiast powtarzać długi prefiks `tools.inside`.
- Każda globalna reguła skina idzie przez `tools.inside`. Celowe wyjątki na `:root` to `color-scheme` w `_base.scss`, `scrollbar-gutter: stable` w `_wallet.scss` (żeby klasyczny pasek przewijania nie przełączył skali biurka) oraz reguły ukrywania i pokazywania leniwego skina na `:root:not(.lazy-skin-failed)`.
- Opakowanie `inside` dodaje dwa selektory typu, więc skin wygrywa z bazowymi regułami `styles.scss` specyficznością, nie kolejnością. Kilka selektorów ma celowo dodatkowe części i nie wolno ich upraszczać, wśród nich reguła trafionego wiersza w `_lots.scss`, która powtarza `x-drop` i `[data-hit]`, część `app-item-tile.lot ~` pieczątki końca 192 px, prefiksy `table.offers` i `table.loans` pól banku oraz kolejność ładowania `_profiles.scss` przed `_player-card.scss`. Nowe klasy haków nie mogą kolidować z klasami, które już styluje `_feedback.scss`, dlatego komórki historii blackjacka to `log-*`.
- Hak dodany do szablonu nie dodaje węzła tekstowego i nic nie zmienia tekstu, który czytają specy. Dodatkowe etykiety są rysowane przez `content` pseudo-elementu albo `content: attr(data-text)`, luźne słowa i separatory zostają w DOM pod `font-size: 0`, a wiersze nagłówków przestylowanych tabel są przycinane do 1 px, nigdy usuwane. W leniwych skinach budynków każda niepusta etykieta `content` używa formy z tekstem alternatywnym `content: 'Label' / ''`, żeby czytnik ekranu nie czytał jej dwa razy.
- Nowy akapit, który miesza tekst z linkiem, dołącza do listy chipów w `_links.scss`, a linki z własnym wyglądem są wymienione w `$own`.
- `_base.scss` ustawia `max-width: none` na `main`, bo `styles.scss` nadal ogranicza `main` do 56rem. Każdy `h2` strony jest wizualnie ukryty poza `app-warehouse-detail > h2`.
- Przyciski z mixinu `chunky` na ciemnych, lakierowanych, papierowych albo złotych powierzchniach przekazują kontrastowy `$ring`, bo domyślny atramentowy pierścień fokusu tam znika.
- Własne kontrolki `app-item-picker`, `app-price-stepper` i `app-date-picker` stoją zaraz po swojej etykiecie, nie w niej, bo naciśnięcie w etykiecie ponownie aktywuje jej pierwszą kontrolkę. Natywny `<select>` zostaje ukryty w DOM (przycięty, nie `display: none`), a formularz wystawienia ma `novalidate`, bo `FormField` wpisuje `required` na ten ukryty select. Selektory patrzące na rodzeństwo po etykiecie dopuszczają też wariant `+ style +`, bo build deweloperski wstawia tam element `<style>`.

## Reguły układu, ruchu i przeglądarek

- Globalny arkusz, skin i leniwe arkusze nie mają zapytania media o viewport. Chromium tworzy od nowa kroje `@font-face` arkusza, którego zapytanie o viewport się przełącza, co gubi wczytane fonty pikselowe i pozwala canvasowi przerysować tekst fontem zapasowym. Ramy stron przełączają `--u` we własnych arkuszach komponentów, a skin używa zapytań kontenerowych (`app-hall-nav` przy `@container (max-width: 339px)`) albo atrybutu hosta ustawianego ze skryptu (`data-wide` na `app-war-scene`).
- Skin nie ustawia `animation` na polach formularzy, bo Signal Forms śledzą poprawność przez animacje `ng-valid` i `ng-invalid`.
- `main:has(table)` w `_tables.scss` robi z `main` kontener przewijania, co wyłącza `position: sticky` pod nim. Strona z przyklejoną sceną ustawia `overflow-x: clip` na swoim `main`, jak robi mixin `sticky-window` w `_counter-kit.scss`, a strona bez tabeli, która i tak może się przelać, potrzebuje własnego `overflow-x: auto`.
- Ramy scen to PNG 9-slice nakładane przez `border-image: url(...) 12 / 24px repeat`. Używaj `repeat`, nigdy `round`, bo `round` ściska kafle poza całe piksele. W repozytorium są tylko PNG, skryptów generujących nie ma.
- Karty na półkach w `_inventory.scss` używają `content-visibility: auto` z `contain-intrinsic-size`, co trzyma czas stylowania w Firefoksie na stałym poziomie przy wielu kartach.
- Komponent opakowujący nie wystyluje treści rzutowanej do środka, bo emulowana enkapsulacja zawęża jego style do własnego szablonu. Strony drzwi stylują więc rzutowane formularze z globalnego `_door-sheet.scss`, każdą regułę pod `app-door-page`.
- Firefox trzyma pole tekstowe co najmniej tak wysokie jak normalna wysokość linii jego fontu, więc pola arkusza drzwi ustawiają `height: calc(27px + var(--u) * 6)`. Firefox rysuje też w `input[type='date']` ikonę kalendarza, której nie sięga żaden pseudo-element, więc w `@supports (-moz-appearance: none)` arkusz drzwi zakrywa ją przez `label:has(> input[type='date'])::after` z `pointer-events: none`, co wymaga otaczającego `label` z `register.html`.
- Ruch animuje `transform` i `opacity` albo rysuje na canvasie i zatrzymuje się poza ekranem. Każde `animation` i `transition` w skinie i w `item-tile.scss` stoi w `prefers-reduced-motion: no-preference`, poza przejściem przycisków w `_controls.scss`, które ma własny blok `reduce`. Poświaty to nakładki animowane przezroczystością, nigdy animowany `box-shadow`.
- Żeby restartować animację CSS przy każdym zdarzeniu, zdefiniuj dwa identyczne zestawy klatek kluczowych zakończone `-a` i `-b`, wygenerowane jedną pętlą `@each $v in a, b`, i przełączaj między nimi atrybut data (`data-hit`, `data-won`, `data-bump`). Jedna nazwa klatek się nie restartuje.
- Wejście `x-drop` wypełnia `backwards`, nigdy `both`, bo zatrzymana klatka końcowa wygrywa z przyciemnieniem niepasujących kart. `appDropOnce` dodaje `.dropped` na `animationend`, więc sortowanie, które przenosi węzły, nie odtwarza wejścia od nowa.
- Przyciski przytrzymania (`app-fast-bid`, `app-hold-button`) używają `aria-disabled` zamiast `disabled`, żeby zachować fokus klawiatury po zadziałaniu, a dekoracyjne canvasy i tekst rysowany w CSS mają `aria-hidden`.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu, budżety budowania i trzy warstwy.
- [canvas-scenes.md](canvas-scenes.md) - środowisko canvas, które dzieli fonty i zasady pikseli.
- [casino.md](casino.md) - wstrzymanie, które trzyma wynik gry, dopóki scena go nie odegra.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - komendy i krótka mapa dla agentów.
