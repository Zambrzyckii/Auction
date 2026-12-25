# Sesja: tokeny, ciche odświeżanie, guard i interceptor

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/session.md](../../en/frontend/session.md)

Klient utrzymuje gracza zalogowanego, trzymając w `localStorage` krótko żyjący JWT i rotowany refresh token, odnawiając parę przed wygaśnięciem JWT i doklejając JWT do każdego wywołania API. Ten rozdział opisuje magazyn tokenów, sygnały `Session`, ciche odświeżanie z blokadą między kartami, interceptor HTTP, guard tras oraz formularze logowania i rejestracji. Stronę serwerową tego samego przepływu opisują [ADR-020](../adr/020-keycloak-issues-session-tokens.md) i [identity.md](../backend/identity.md). Od 2026-12-25 Keycloak wydaje i rotuje oba tokeny za tymi samymi trasami logowania, odświeżania i wylogowania w Identity. Klient sam nigdy nie woła Keycloaka i nic się w nim nie zmieniło.

## Przegląd

Cała infrastruktura siedzi w [`core/auth/`](../../../Frontend/src/app/core/auth), a oba formularze w [`features/auth/`](../../../Frontend/src/app/features/auth).

| Plik | Rola |
|---|---|
| [`token-storage.ts`](../../../Frontend/src/app/core/auth/token-storage.ts) | `TokenStorage`, jedyny kod dotykający `localStorage` w sprawie tokenów |
| [`jwt.ts`](../../../Frontend/src/app/core/auth/jwt.ts) | `decodeJwtClaims`, czyta payload JWT |
| [`session.ts`](../../../Frontend/src/app/core/auth/session.ts) | `Session`, sygnały czytane przez resztę aplikacji oraz logowanie, rejestracja i wylogowanie |
| [`session-refresher.ts`](../../../Frontend/src/app/core/auth/session-refresher.ts) | `SessionRefresher`, timer i żądanie odświeżenia |
| [`refresh-lock.ts`](../../../Frontend/src/app/core/auth/refresh-lock.ts) | `withRefreshLock`, jedno odświeżenie naraz we wszystkich kartach przeglądarki |
| [`auth.interceptor.ts`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) | `authInterceptor`, nagłówek bearer i reakcja na 401 |
| [`auth.guard.ts`](../../../Frontend/src/app/core/auth/auth.guard.ts) | `authGuard`, guard tras |
| [`unauthorized.ts`](../../../Frontend/src/app/core/auth/unauthorized.ts) | `handleUnauthorized` i `isOnGuardedRoute`, wspólne dla interceptora, refreshera i klienta push |
| [`login.ts`](../../../Frontend/src/app/features/auth/login.ts), [`register.ts`](../../../Frontend/src/app/features/auth/register.ts) | oba formularze, zbudowane na Signal Forms |

## Tokeny i magazyn

`TokenStorage` czyta i zapisuje dwa klucze, `auction.token` dla JWT i `auction.refresh` dla refresh tokena. `setRefresh` usuwa klucz, gdy dostanie pustą lub brakującą wartość, więc odpowiedź logowania bez refresh tokena nie zostawia po sobie starego.

`Session` trzyma JWT w sygnale zainicjowanym z magazynu i wyprowadza resztę z jego payloadu. `decodeJwtClaims` dzieli token, dekoduje środkowy segment jako base64url i parsuje go jako JSON. Nigdy nie sprawdza podpisu, więc claimy służą tylko do wyświetlania i routingu, a autorytetem pozostaje serwer. Klient czyta claimy `nameid` (wystawiony jako `userId`), `unique_name` (wystawiony jako `email`) i `exp`. `JwtClaims` deklaruje też `role`, którego żaden kod nie czyta. Client scope `game-claims` w [`realm.json`](../../../Infrastructure/keycloak/realm.json) sprawia, że Keycloak zapisuje `nameid` (czyli `PublicUserId`), `unique_name` (email) i `role` pod tymi nazwami.

| Sygnał | Wartość |
|---|---|
| `token` | zapisany JWT albo `null` |
| `claims` | zdekodowany payload albo `null`, gdy token jest pusty lub uszkodzony |
| `userId`, `email` | `nameid` i `unique_name` z claimów |
| `isLoggedIn` | `userId` nie jest `null`, ważność nie jest sprawdzana |

`isLoggedIn` pomija `exp`, bo refresher odnawia token w tle, a guard przyjmuje zapisany refresh token (patrz niżej). Kod, który musi wiedzieć, czy JWT jest jeszcze ważny, na przykład guard, dekoduje go sam.

`Session` nasłuchuje zdarzenia przeglądarki `storage` i woła `syncFromStorage()`, gdy dotyczy ono któregokolwiek z dwóch kluczy albo wszystkich kluczy naraz (klucz `null`, co zdarza się przy `localStorage.clear()`). Tak logowanie, odświeżenie lub wylogowanie w jednej karcie dociera do wszystkich pozostałych.

Parę zmieniają trzy akcje.

- **Logowanie** wysyła POST na `/api/users/login`, zapisuje nową parę przez `applyTokens`, a potem unieważnia refresh token zapisany wcześniej.
- **Wylogowanie** czyta refresh token, czyści oba klucze i sygnał, a potem wysyła POST na `/api/users/logout` ze starym tokenem bez czekania na odpowiedź. Nieudane unieważnienie jest ignorowane. Unieważnienie obejmuje tylko refresh token, więc porzucony access token pozostaje ważny po stronie serwera aż do wygaśnięcia.
- **Rejestracja** wysyła POST na `/api/users/register` i niczego nie zapisuje, formularz loguje dopiero potem.

## Ciche odświeżanie

JWT żyje 15 minut (`accessTokenLifespan` w [`realm.json`](../../../Infrastructure/keycloak/realm.json)), a `SessionRefresher` odnawia go przed tym terminem. Powstaje raz, bo `App` wstrzykuje go w konstruktorze, i od razu woła `ensureFresh()`, żeby złapać token, który wygasł, gdy strona była zamknięta.

Diagram pokazuje jedno wywołanie `ensureFresh()` od trzech możliwych wywołujących aż po jego możliwe wyniki.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-session-01-token-refresh.dark.svg">
  <img alt="Diagram odświeżania tokena" src="../../diagrams/frontend-session-01-token-refresh.svg">
</picture>

1. `ensureFresh()` jest wołane przy starcie, przez timer w efekcie odpalany 60 sekund przed `exp` oraz przez interceptor przed wywołaniem `/api`, gdy `shouldRefresh()` jest prawdziwe.
2. `shouldRefresh()` jest prawdziwe tylko wtedy, gdy zapisany jest refresh token, `needsRefresh` jest prawdziwe dla zapisanego JWT, a ostatnia rotacja w tej karcie miała miejsce co najmniej 30 sekund temu. `needsRefresh` jest prawdziwe, gdy JWT brakuje, nie da się go zdekodować albo do `exp` zostało mniej niż 60 sekund. Gdy `shouldRefresh()` jest fałszywe, zwracany jest zapisany JWT i nie powstaje żadne żądanie.
3. W przeciwnym razie wywołanie dołącza do jednej obiecanej operacji w toku na kartę i uruchamia `rotate()` pod Web Lockiem `auction.refresh`, więc karty odświeżają po kolei. Tam, gdzie brakuje `navigator.locks`, zadanie rusza od razu.
4. Wewnątrz blokady `rotate()` czyta parę ponownie. Jeśli inna karta już odnowiła JWT albo usunęła refresh token, woła `Session.syncFromStorage()`, przejmuje to, co tamta karta zapisała, i kończy bez żądania.
5. W przeciwnym razie wysyła zapisany refresh token na `/api/users/refresh` i zapamiętuje, jaką wartość wysłał.
6. Gdy po odpowiedzi zapisany refresh token nie jest już równy wysłanemu, niezależnie od tego, czy odpowiedź była sukcesem, czy błędem, inna karta zrotowała parę w międzyczasie i ta karta przejmuje jej parę.
7. Przy 200 `Session.applyTokens()` zapisuje oba tokeny, `SessionRefresher` zapisuje `lastRotationAt`, a zdarzenie `storage` niesie nową parę do pozostałych kart.
8. Przy 400 z niezmienioną parą refresh token jest nieprawidłowy, więc `endSession()` czyści `Session` i `ProfileDirectory` i przekierowuje na `/login` z `returnUrl`, ale tylko wtedy, gdy bieżąca trasa leży za `authGuard`. Na stronie publicznej gracz po prostu staje się anonimowy.
9. Przy każdym innym błędzie, takim jak awaria sieci, 429 czy 5xx, zapisana para zostaje, a następna próba ponawia odświeżenie.

Kroki 8 i 9 zależą od tego, jak serwer traktuje refresh token. Keycloak rotuje go przy każdym użyciu. Zużyty token dostaje 400, a jego ponowne użycie kończy także nowszy token tej sesji, więc blokada z kroku 3 chroni też przed tym, żeby dwie karty zakończyły własną sesję. Sesja kończy się po 7 dniach bez odświeżenia, a najpóźniej po 365 dniach (`ssoSessionIdleTimeout` i `ssoSessionMaxLifespan` w [`realm.json`](../../../Infrastructure/keycloak/realm.json)). Trasa odświeżania odpowiada 400, gdy Keycloak zgłasza `invalid_grant`, na przykład dla zużytego tokena, tokena unieważnionego przez wylogowanie albo wydanego przed 2026-12-25. Każda inna awaria Keycloaka to 503, przy którym zapisana para zostaje, więc krótka niedostępność nikogo nie wylogowuje. Gdy awaria trwa do chwili, w której API przestaje przyjmować JWT, następne wywołanie chronionej trasy dostaje 401, a interceptor czyści sesję razem z refresh tokenem.

401 na zwykłym wywołaniu API to osobna ścieżka. Nie bierze blokady i nie rotuje, patrz interceptor niżej.

| Stała | Wartość | Znaczenie |
|---|---|---|
| `REFRESH_LEAD_MS` | 60 000 | ile przed `exp` odpala timer i `needsRefresh` staje się prawdziwe |
| `REFRESH_MIN_INTERVAL_MS` | 30 000 | najkrótszy odstęp między dwiema rotacjami jednej karty |
| `REFRESH_LOCK` | `auction.refresh` | nazwa Web Locka |

Timer to efekt nad `Session.token()`. Czeka najdłuższy z trzech opóźnień, czyli czas do 60 sekund przed `exp`, czas do 30 sekund po ostatniej rotacji oraz zero. Bez dekodowalnego tokena albo bez zapisanego refresh tokena timera nie ustawia. Zapas musi zostać wyraźnie poniżej 15-minutowego życia tokena, bo zapas równy mu lub większy rotowałby co `REFRESH_MIN_INTERVAL_MS`.

jsdom nie ma `navigator.locks`, więc w specach `withRefreshLock` uruchamia zadanie bez blokady. Specy timerów używają fałszywych timerów Vitesta i wołają `await vi.advanceTimersByTimeAsync(0)` przed `TestBed.tick()`, żeby kod po oczekiwanym POST zadziałał przed asercjami.

## Interceptor

[`authInterceptor`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) to jedyny interceptor HTTP, zarejestrowany w [`app.config.ts`](../../../Frontend/src/app/app.config.ts). Działa na adresach zaczynających się od `/api/` i przepuszcza wszystko inne bez zmian, tak samo jak cztery trasy z `AUTH_ROUTES` (`/api/users/login`, `/api/users/register`, `/api/users/refresh` i `/api/users/logout`).

Wczesny powrót dla adresów spoza `/api/` i dla `AUTH_ROUTES` stoi przed wstrzyknięciem `SessionRefresher` przez interceptor. Refresher może wysłać żądanie przez ten sam interceptor już w trakcie konstrukcji, więc przeniesienie tego `inject` nad sprawdzenie grozi cyklem wstrzykiwania zależności (NG0200) przy starcie. Z tego samego powodu `Session` nigdy nie wstrzykuje `ProfileDirectory` ani `SessionRefresher`, bo oba wstrzykują `Session`, a kod kończący sesję sam czyści katalog, jak robią to `handleUnauthorized` i ścieżka 400 refreshera.

Dla każdego innego wywołania najpierw pyta `shouldRefresh()`. Gdy wynik jest prawdziwy, czeka na `ensureFresh()` i wysyła żądanie z nowym tokenem, w przeciwnym razie od razu wysyła zapisany. Nagłówek `Authorization: Bearer` jest dodawany tylko wtedy, gdy token istnieje. Odpowiedź 401 woła `handleUnauthorized`, które nic nie robi, gdy router stoi na adresie `/login`, a w pozostałych przypadkach czyści `Session` i `ProfileDirectory` i nawiguje na `/login` z bieżącym adresem jako `returnUrl`. Nieudane żądanie nie jest ponawiane, błąd nadal trafia do wywołującego.

Strumień push nie przechodzi przez interceptor, bo [`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) woła `fetch` bezpośrednio. Ustawia własny nagłówek bearer i sam reaguje na 401, patrz [data-flow.md](data-flow.md).

## Guard tras

[`authGuard`](../../../Frontend/src/app/core/auth/auth.guard.ts) czyta zapisany JWT i wpuszcza nawigację w jednym z dwóch przypadków, gdy JWT się dekoduje, a jego `exp` leży jeszcze w przyszłości, albo gdy zapisany jest refresh token. Drugi przypadek ma znaczenie po długiej przerwie. JWT wygasł, ale sesja może jeszcze trwać, a interceptor odnawia go przed pierwszym wywołaniem API na stronie. Jeśli sesja już się skończyła, to odświeżenie dostaje 400 i działa krok 8 cichego odświeżania. Gdy żaden warunek nie zachodzi, guard zwraca drzewo URL dla `/login` z żądanym adresem jako `returnUrl`.

`isOnGuardedRoute` schodzi po pierwszych dzieciach bieżącej migawki routera i sprawdza, czy któraś trasa ma `authGuard` w `canActivate`. Refresher używa tego do decyzji, czy nieudane odświeżenie ma przekierować. [navigation.md](navigation.md) wylicza, które trasy są strzeżone.

## Logowanie i rejestracja

Formularz logowania waliduje wymagany, poprawny email i wymagane hasło. Po udanym logowaniu nawiguje do parametru zapytania `returnUrl`, gdy `sanitizeReturnUrl` go przyjmie, a w przeciwnym razie na `/hub`. Funkcja przyjmuje tylko wartość zaczynającą się od `/`, bez drugiego `/` tuż po nim i bez backslasha oraz znaku sterującego, więc cel jest zawsze ścieżką na tej stronie. 400 lub 401 pokazuje `Invalid credentials.`, każdy inny błąd pokazuje komunikat API z `toApiError`. Konstruktor woła `syncFromStorage()`, więc sygnał zgadza się z magazynem w chwili otwarcia strony.

Formularz rejestracji odzwierciedla `RegisterCommandValidator` w module Identity ([`RegisterCommandValidator.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/Register/RegisterCommandValidator.cs)), więc większość odmów pojawia się, zanim żądanie wyjdzie.

| Pole | Reguła klienta |
|---|---|
| `email` | wymagany, poprawny email |
| `username`, `name`, `surname` | wymagane, najwyżej 30 znaków |
| `password` | wymagane, od 8 do 64 znaków i najwyżej 72 bajtów UTF-8, z małą literą, wielką literą, cyfrą i znakiem specjalnym (te same reguły co w walidatorze) |
| `birthday` | wymagane, wcześniej niż dziś, porównaniem dat ISO |

Udana rejestracja loguje od razu tymi samymi danymi i nawiguje na `/hub`. 409 pokazuje `This email is already taken.`, a backend odpowiada 409 także dla zajętej nazwy użytkownika (`UsernameAlreadyTakenException`), więc zajęta nazwa pokazuje tekst o emailu. Inne błędy pokazują komunikat API.

## Wylogowanie

Wylogowują trzy miejsca, górny pasek w `App`, strona `Hub` i `HubStrip`. Każde woła `Session.logout()` i nawiguje na `/welcome`. Zmiana sygnału sprawia, że `App` rozłącza strumień push, a `ProfileDirectory` czyści się sam, gdy `isLoggedIn` zmienia się na fałsz.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - jak błędy API, polling i strumień push korzystają z sesji.
- [navigation.md](navigation.md) - trasy chronione przez guard i przekierowania wokół logowania.
- [../adr/017-refresh-token-rotation.md](../adr/017-refresh-token-rotation.md) - dlaczego klient odświeża po cichu. Strona serwerowa tej decyzji jest zastąpiona.
- [../adr/020-keycloak-issues-session-tokens.md](../adr/020-keycloak-issues-session-tokens.md) - skąd od 2026-12-25 pochodzą tokeny i co powoduje ponownie użyty refresh token.
- [../backend/identity.md](../backend/identity.md) - endpointy Identity, które woła sesja.
