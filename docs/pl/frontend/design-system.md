# System wizualny: tokeny i arkusze stylów

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/design-system.md](../../en/frontend/design-system.md)

Wygląd klienta to zwykły SCSS w trzech warstwach, arkusz tokenów, jeden globalny skin i trzy skiny ładowane na żądanie, a nic z tego nie leży w `features/`. Ten rozdział opisuje tokeny i fonty, jak globalny skin jest składany i zawężany, leniwe skiny z kodem, który je ładuje, oraz zasady stylów komponentów. Reguły przejścia pixel UI, haki per szablon i pomiary zostają w [`Frontend/CLAUDE.md`](../../../Frontend/CLAUDE.md), a ta strona ich nie kopiuje.

## Warstwy

| Warstwa | Gdzie | Ładowana |
|---|---|---|
| baza | [`styles.scss`](../../../Frontend/src/styles.scss) | w początkowej paczce, zwykły jasny wygląd paska górnego, tabel, formularzy i klasy `.error` |
| motyw | [`_street-theme.scss`](../../../Frontend/src/app/pixel/street/_street-theme.scss) | `@use` w pierwszej linii `styles.scss`, zawiera fonty i tokeny |
| skin | [`pixel/skin/_skin.scss`](../../../Frontend/src/app/pixel/skin/_skin.scss) | `meta.load-css` w ostatniej linii `styles.scss`, więc w początkowej paczce |
| leniwe skiny | `pawnshop-skin`, `bank-skin`, `casino-skin` w [`pixel/skin/`](../../../Frontend/src/app/pixel/skin) | na żądanie, patrz niżej |
| style komponentów | `styleUrl` 15 komponentów, powłoki aplikacji i 14 w `pixel/` | razem z komponentem |

Arkusz drzwi, [`pixel/auth/_door-sheet.scss`](../../../Frontend/src/app/pixel/auth/_door-sheet.scss), jest również `@use`-owany przez `styles.scss` i stylizuje ramę logowania i rejestracji. Trzy budżety, które to wszystko ograniczają, czyli początkowa paczka i styl komponentu, są w sekcji Build w [README.md](README.md).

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

Skin jest zawężany przez `inside`. Strona powitalna, strony drzwi i hub to strony pełnoekranowe z własnymi stylami komponentów, a wyłączenie trzyma skin z dala od nich. [`_base.scss`](../../../Frontend/src/app/pixel/skin/_base.scss) ustawia `color-scheme: dark` na `:root` z tym samym wyłączeniem. Zwykła baza zostaje w `styles.scss` dla wszystkiego, czego skin nie przestylowuje. Nowa strona pełnoekranowa musi dołączyć do listy wyłączeń, jak mówią reguły przejścia w `Frontend/CLAUDE.md`.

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

Część reguł budynku zostaje celowo w gorliwym skinie. `_casino.scss` i `_bank.scss` trzymają ramę scen i reguły dla klas, które scena ustawia podczas gry, takich jak `rolling`. Są małe i potrzebne w chwili renderu sceny, patrz [casino.md](casino.md). Arkusze stron to duża część, i te są leniwe.

## Style komponentów

Arkusz komponentu należy wyłącznie do warstwy pixel. `features/` nie ma `.scss` ani `styleUrl`, co jest granicą warstw z [README.md](README.md), a 15 komponentów używa `styleUrl`, powłoka aplikacji i 14 komponentów prezentacyjnych, wśród nich `StreetScene`, `DoorScene`, `HubPage`, `NavStrip`, `ItemTile` i `Storeroom`. Stylizują własny `:host` i części, do których skin nie powinien sięgać, a obowiązuje je budżet `anyComponentStyle`.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu, budżety budowania i trzy warstwy.
- [canvas-scenes.md](canvas-scenes.md) - środowisko canvas, które dzieli fonty i zasady pikseli.
- [casino.md](casino.md) - klasy `rolling` i `dealing`, których używa gorliwy partial kasyna.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - reguły przejścia i szczegóły per szablon.
