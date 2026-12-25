# Nawigacja: trasy, powłoka i hub

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/navigation.md](../../en/frontend/navigation.md)

Klient to aplikacja jednostronicowa, w której router mapuje adresy URL na leniwie ładowane komponenty stron, owija je w jedną powłokę i pokazuje nad stronami należącymi do budynku gry pasek z nazwą budynku. Ten rozdział opisuje tabelę tras z guardem i przekierowaniami, powłokę, pasek, ulicę powitalną oraz stronę hubu z jej HUD-em i efektami miernika.

## Trasy

Wszystkie trasy są zadeklarowane w [`app.routes.ts`](../../../Frontend/src/app/app.routes.ts), a router jest skonfigurowany w [`app.config.ts`](../../../Frontend/src/app/app.config.ts) przez `provideRouter(routes, withComponentInputBinding())`. Tablica ma 24 wpisy. 21 z nich ładuje komponent leniwie przez `loadComponent` i dynamiczny `import()`, więc kod strony jest pobierany przy pierwszej wizycie. Pozostałe trzy to przekierowania. 16 tras leniwych ma `canActivate: [authGuard]`, a 5 jest publicznych.

| Ścieżka | Komponent | Dostęp | Pasek |
|---|---|---|---|
| `''` (pełne dopasowanie) | przekierowanie na `hub`, gdy `Session.isLoggedIn()`, w przeciwnym razie na `welcome` | | |
| `auctions` | `AuctionList` | publiczna | Auction hall |
| `auctions/new`, `auctions/mine` | `CreateAuction`, `MyAuctions` | guard | Auction hall |
| `auctions/:id` | `AuctionDetail` | publiczna | Auction hall |
| `login`, `register` | `Login`, `Register` | publiczna | brak |
| `login/callback` | przekierowanie na adres powrotu zapisany przed logowaniem, w przeciwnym razie jak pusta ścieżka | | |
| `welcome` | `Welcome` | publiczna | brak |
| `hub` | `Hub` | guard | brak |
| `inventory`, `wallet` | `Inventory`, `Wallet` | guard | Your room |
| `profile`, `profiles/:id` | `OwnProfile`, `PlayerProfile` | guard | Your room |
| `transfers`, `bank` | `Transfers`, `Bank` | guard | Checks cashed |
| `casino`, `casino/roulette`, `casino/blackjack` | `Casino`, `Roulette`, `Blackjack` | guard | Card room |
| `pawnshop` | `Pawnshop` | guard | Pawnshop |
| `warehouses`, `warehouses/mine`, `warehouses/:id` | `WarehouseList`, `WarehouseHistory`, `WarehouseDetail` | guard | Storage yard |
| `**` | przekierowanie na `auctions` | | |

Trasy dopasowują się w kolejności deklaracji, więc ścieżki statyczne `auctions/new`, `auctions/mine` i `warehouses/mine` są zadeklarowane przed trasami `:id`, które w przeciwnym razie by je przechwyciły. Lista i szczegóły aukcji są publiczne, żeby odwiedzający mógł przeglądać przed rejestracją.

Diagram prowadzi jedną nawigację od adresu URL do wyrenderowanej strony.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-navigation-01-route-map.dark.svg">
  <img alt="Diagram mapy tras" src="../../diagrams/frontend-navigation-01-route-map.svg">
</picture>

1. Pusta ścieżka uruchamia funkcję przekierowującą. Zalogowany gracz trafia na `hub`, a każdy inny na `welcome`. `isLoggedIn` sprawdza tylko, czy istnieje token z id użytkownika, więc wygasły token też się liczy, a decyzję podejmuje potem guard.
2. Adres, którego nie dopasowała żadna trasa, wpada w trasę `**` i kończy na `auctions`.
3. Trasa publiczna renderuje się od razu.
4. Trasa strzeżona najpierw uruchamia `authGuard`. Wpuszcza nawigację, gdy zapisany jest token, który daje się zdekodować, wygasły lub nie, patrz [session.md](session.md), a w przeciwnym razie przekierowuje na `/login` z żądanym adresem jako `returnUrl`.
5. Drzwi logowania wysyłają gracza do Keycloaka, który wraca na `/login/callback`. Ta trasa przekierowuje na `returnUrl`, gdy `sanitizeReturnUrl` go przyjęło, a w przeciwnym razie na `/hub`. Logowanie, które się nie powiodło, kończy na `/welcome`.
6. Każda strona renderuje się wewnątrz poniższej powłoki, a pasek pojawia się tylko wtedy, gdy pierwszy segment adresu mapuje się na budynek.

Komponenty czytają parametry tras z migawki `ActivatedRoute`, czyli `auctions/:id` w `AuctionDetail`, `warehouses/:id` w `WarehouseDetail`, `profiles/:id` w `PlayerProfile` oraz parametr zapytania `to`, który uzupełnia odbiorcę w `Transfers`. Robią to, mimo że `withComponentInputBinding()` jest włączone, a żaden komponent routowany nie używa dziś wiązania wejść.

## Powłoka

[`App`](../../../Frontend/src/app/app.ts) to komponent główny. Jego szablon [`app.html`](../../../Frontend/src/app/app.html) zawiera po kolei trzy rzeczy, górny pasek, `<app-hub-strip />` oraz `<main>` z `<router-outlet />`. Górny pasek ma zwykły link do każdego modułu (Auctions, Warehouses, Inventory, Wallet, Transfers, Bank, Pawnshop, Casino, Profile), a po prawej email gracza z przyciskiem Log out albo linki Log in i Register.

Górny pasek ukrywają dwie reguły w [`styles.scss`](../../../Frontend/src/styles.scss). Jedna działa, gdy strona zawiera `app-welcome`, `app-door-page` (ramkę logowania i rejestracji) albo `app-hub`, druga, gdy strona zawiera wyrenderowany pasek budynku. Każda trasa z tabeli wyżej podpada pod którąś z nich, więc górny pasek jest dziś rozwiązaniem zapasowym, a nawigacją, którą widzą gracze, są pasek budynku i sceny ulicy.

`App` ma też jedno zadanie w tle. Efekt łączy lub rozłącza strumień push zależnie od tokena, patrz [data-flow.md](data-flow.md). Świeżość samego tokena utrzymuje `OidcSession`, która startuje przed pierwszą trasą, patrz [session.md](session.md).

## Pasek budynku

[`HubStrip`](../../../Frontend/src/app/features/hub/hub-strip.ts) owija prezentacyjny `NavStrip` z warstwy pixel. Śledzi bieżący adres (`urlAfterRedirects` każdego `NavigationEnd`) i pyta `stripWhere` w [`hub-rules.ts`](../../../Frontend/src/app/features/hub/hub-rules.ts) o nazwę budynku. Funkcja pomija query string i fragment, bierze pierwszy segment ścieżki i szuka go w mapie.

| Pierwszy segment | Budynek | Tekst paska |
|---|---|---|
| `auctions` | `auction` | Auction hall |
| `warehouses` | `storage` | Storage yard |
| `inventory`, `wallet`, `profile`, `profiles` | `room` | Your room |
| `transfers`, `bank` | `bank` | Checks cashed |
| `pawnshop` | `pawn` | Pawnshop |
| `casino` | `casino` | Card room |

Każdy inny segment (`hub`, `welcome`, `login`, `register`) zwraca `null` i pasek nie jest renderowany. Pasek dostaje link powrotny (`/hub` dla zalogowanego gracza, w przeciwnym razie `/welcome`), stan zalogowania, dostępne środki i poziom, a emituje `loggedOut`, które `HubStrip` zamienia na `OidcSession.logout()`. Środki i poziom pochodzą z `HudData`, jego polling opisuje [data-flow.md](data-flow.md).

## Welcome

[`Welcome`](../../../Frontend/src/app/features/welcome/welcome.ts) to publiczna ulica. Przekazuje `BUILDING_LINKS` i `BUILDING_PATHS` z [`welcome-rules.ts`](../../../Frontend/src/app/features/welcome/welcome-rules.ts) do pikselowego `StreetPage` i nawiguje na ścieżkę budynku, który otworzy odwiedzający.

| Id budynku | Nazwa | Ścieżka |
|---|---|---|
| `room` | Your room | `/inventory` |
| `auction` | Auction hall | `/auctions` |
| `pawn` | Pawnshop | `/pawnshop` |
| `bank` | Checks cashed | `/bank` |
| `casino` | Card room | `/casino` |
| `storage` | Storage yard | `/warehouses` |

Niezalogowani odwiedzający trafiają tu po wylogowaniu i wtedy, gdy pusta ścieżka zostanie otwarta bez tokena. Ta sama tabela zasila hub i pasek.

## Hub

[`Hub`](../../../Frontend/src/app/features/hub/hub.ts) to zalogowana wersja ulicy. Otwiera te same budynki, dodaje profil gracza (`/profile`) i wylogowanie oraz animuje na scenie ulicy zmiany pieniędzy i poziomu gracza.

- **HUD.** `computed` łączy portfel, nazwę użytkownika i poziom z [`HudData`](../../../Frontend/src/app/features/hub/hud-data.ts) w `HudState` z nazwą, dostępnymi środkami, poziomem, postępem `share` do następnego poziomu i potrzebnym obrotem `nextAt`. Zostaje `null`, dopóki wszystkie trzy się nie załadują, i używa własnego sprawdzenia równości, żeby niezmieniony poll nie renderował od nowa. `playerXp` liczy postęp, poziom n zaczyna się od obrotu 1000 razy n do kwadratu, a na poziomie 100 postęp wynosi 1.
- **Suma.** Środki dostępne plus zablokowane. Efekty porównują tę liczbę między dwoma odczytami, więc przeniesienie pieniędzy do blokady jej nie zmienia.
- **Efekty.** Efekt porównuje każdy nowy odczyt z poprzednim i woła `buildFx` w [`meter-rules.ts`](../../../Frontend/src/app/features/hub/meter-rules.ts). Wyższy poziom daje efekt awansu z nagrodą 10 razy n do kwadratu za każdy zdobyty poziom. Każda inna zmiana sumy daje efekt zdarzenia przy budynku, zysk z monetami i banknotami, a strata z iskrami.
- **Który budynek.** `Hub` subskrybuje bezpośrednio sześć tematów push i zapisuje, kiedy każdy nadszedł. `meterTopic` wybiera najnowszy temat z ostatnich 6 sekund, a dwa tematy, które kod traktuje jako rozgłoszeniowe, `AuctionListChanged` i `WarehouseChanged`, liczą się tylko wtedy, gdy w tym samym oknie nadszedł własny `WalletChanged` gracza, co paruje zdarzenie ze zmianą portfela tego gracza. Bez użytecznego tematu efekt wraca do przelewu w banku.

| Temat | Budynek | Słowo przy zysku | Słowo przy stracie |
|---|---|---|---|
| `AuctionListChanged` | `auction` | `SOLD` | `YOU WON` |
| `WarehouseChanged` | `storage` | `WAR WON` | `WAR ENTRY` |
| `CasinoChanged` | `casino` | `CASHED OUT` | `CHIPS` |
| `LoanChanged` | `bank` | `LOAN` | `PAID BACK` |
| `PawnshopChanged` | `pawn` | `PAWNSHOP` | `PAWNSHOP` |
| brak użytecznego (zapas) | `bank` | `WIRE IN` | `WIRE OUT` |

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [session.md](session.md) - guard, przekierowania wokół logowania i wylogowanie.
- [data-flow.md](data-flow.md) - polling i push stojące za HUD-em.
- [../backend/wallets.md](../backend/wallets.md) - pola portfela i drabinka poziomów, które czyta HUD.
