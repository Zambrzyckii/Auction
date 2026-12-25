# Sesja: logowanie przez Keycloaka, odnawianie tokenu, guard i interceptor

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/session.md](../../en/frontend/session.md)

Klient loguje gracza przez Keycloaka przepływem authorization code z PKCE. Biblioteka `angular-auth-oidc-client` odpowiada za protokół, refresh token i odnawianie, a klasa `OidcSession` kopiuje każdy otrzymany access token do własnej klasy aplikacji `Session`, którą czyta reszta klienta. Ten rozdział opisuje konfigurację biblioteki, magazyn tokenów, sygnały `Session`, start aplikacji, odnawianie, interceptor HTTP, guard tras, drzwi logowania, formularz rejestracji i wylogowanie. Stronę Keycloaka opisuje [infrastructure.md](../infrastructure.md#dostawca-oidc).

## Przegląd

Cała infrastruktura siedzi w [`core/auth/`](../../../Frontend/src/app/core/auth), a obie strony w [`features/auth/`](../../../Frontend/src/app/features/auth).

| Plik | Rola |
|---|---|
| [`oidc-config.ts`](../../../Frontend/src/app/core/auth/oidc-config.ts) | `oidcConfig`, ustawienia biblioteki i stałe realmu |
| [`oidc-session.ts`](../../../Frontend/src/app/core/auth/oidc-session.ts) | `OidcSession`, most między biblioteką a `Session`, z krokiem startowym, logowaniem, wylogowaniem i odnawianiem |
| [`oidc-storage.ts`](../../../Frontend/src/app/core/auth/oidc-storage.ts) | `OidcStorage`, magazyn, do którego pisze biblioteka, jeden klucz `localStorage` na pole |
| [`token-storage.ts`](../../../Frontend/src/app/core/auth/token-storage.ts) | `TokenStorage`, jedyny kod dotykający `localStorage` w sprawie kopii access tokena należącej do aplikacji |
| [`jwt.ts`](../../../Frontend/src/app/core/auth/jwt.ts) | `decodeJwtClaims`, czyta payload JWT |
| [`session.ts`](../../../Frontend/src/app/core/auth/session.ts) | `Session`, sygnały czytane przez resztę aplikacji oraz rejestracja |
| [`auth.interceptor.ts`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) | `authInterceptor`, nagłówek bearer i reakcja na 401 |
| [`auth.guard.ts`](../../../Frontend/src/app/core/auth/auth.guard.ts) | `authGuard`, guard tras |
| [`unauthorized.ts`](../../../Frontend/src/app/core/auth/unauthorized.ts) | `handleUnauthorized`, wspólne dla interceptora i klienta push, oraz `isOnGuardedRoute`, używane przez `OidcSession` |
| [`login.ts`](../../../Frontend/src/app/features/auth/login.ts), [`register.ts`](../../../Frontend/src/app/features/auth/register.ts) | drzwi logowania i formularz rejestracji, formularz zbudowany na Signal Forms |

`Session` nic nie wie o Keycloaku. `OidcSession` jest jedyną klasą wstrzykującą `OidcSecurityService` z biblioteki, więc każda funkcja dalej czyta `Session`, a każdy spec funkcji dalej zasiewa gracza przez `TokenStorage`.

## Konfiguracja biblioteki

[`app.config.ts`](../../../Frontend/src/app/app.config.ts) rejestruje bibliotekę przez `provideAuth({ config: oidcConfig(location.origin) })`. Keycloak stoi za gatewayem pod `/auth/`, więc aplikacja i realm mają jeden origin.

| Ustawienie | Wartość | Znaczenie |
|---|---|---|
| `authority` | origin plus `/auth/realms/auctionserver` | realm, czytany przez jego dokument discovery |
| `clientId` | `game-spa` | publiczny klient realmu, patrz [infrastructure.md](../infrastructure.md#dostawca-oidc) |
| `redirectUrl` | origin plus `/login/callback` | dokąd Keycloak wraca po logowaniu |
| `postLogoutRedirectUri` | origin plus `/welcome` | dokąd Keycloak wraca po wylogowaniu |
| `scope`, `responseType` | `openid`, `code` | przepływ authorization code, PKCE dodaje biblioteka |
| `silentRenew`, `useRefreshToken` | `true` | biblioteka odnawia refresh tokenem i nie używa iframe |
| `useRefreshTokenLock` | `true` | karty odnawiają po jednej naraz |
| `renewTimeBeforeTokenExpiresInSeconds` | 60, stała `OIDC_RENEW_LEAD_S` | ile przed `exp` token uchodzi za wymagający odnowienia |
| `maxIdTokenIatOffsetAllowedInSeconds` | 300, stała `OIDC_CLOCK_SKEW_S` | o ile zegar urządzenia może się różnić, gdy biblioteka sprawdza czas wydania id tokena, domyślnie 120 |
| `triggerAuthorizationResultEvent` | `true` | biblioteka nie nawiguje po powrocie, robi to trasa `login/callback` |
| `autoUserInfo` | `false` | claimy pochodzą z access tokena, żądanie userinfo nie jest wysyłane |
| `disableRefreshTokenOfflineAccessScopeWarning` | `true` | wycisza ostrzeżenie biblioteki o brakującym scope `offline_access` |

`app.config.ts` dostarcza też `OidcStorage` jako `AbstractSecurityStorage` biblioteki. Biblioteka trzyma wtedy swoje tokeny w `localStorage`, więc sesja przeżywa zamknięcie karty i jest wspólna dla wszystkich kart.

Ścieżka powrotu nie może zaczynać się od `/auth/`, bo gateway przekazuje ten prefiks do Keycloaka i router nigdy by jej nie zobaczył.

## Tokeny i magazyn

Tokeny w `localStorage` trzyma dwóch właścicieli.

| Wpis | Właściciel | Zawartość |
|---|---|---|
| klucze `0-game-spa.<pole>` | `angular-auth-oidc-client` przez `OidcStorage` | jeden klucz na pole biblioteki, w tym `authnResult` z access tokenem, id tokenem i refresh tokenem oraz `access_token_expires_at` |
| `auction.token` | `TokenStorage` | kopia access tokena należąca do aplikacji |

Biblioteka przekazuje swojemu magazynowi jedną wartość JSON ze wszystkimi polami, a każda zmiana jednego pola czyta tę wartość, zmienia pole i zapisuje całość z powrotem. Z bibliotecznym `DefaultLocalStorageService` druga karta, która robiła to z kopii starej o milisekundę, nadpisywała tokeny odnowione przed chwilą przez pierwszą kartę. W magazynie zostawał refresh token, który Keycloak już zużył, i następne odnowienie wylogowywało gracza. Test w przeglądarce trafił na to dwa razy 2026-12-25, za drugim razem w serii 35 odnowień z dwiema kartami pod rząd. `OidcStorage` dzieli tę wartość. `read` składa ją z kluczy zaczynających się od identyfikatora konfiguracji biblioteki, `write` porównuje każde pole z jego kluczem i zapisuje tylko pola, które się różnią, oraz usuwa klucze pól porzuconych przez bibliotekę. Karta, która zmienia jedno pole, nie dotyka już tokenów. Własna blokada biblioteki, `useRefreshTokenLock`, pilnuje tylko tego, żeby dwie karty nie odnawiały naraz, i nie obejmuje pozostałych zapisów.

`TokenStorage` ma `get`, `set` i `clear`. `clear` usuwa też `auction.refresh`, klucz, pod którym klient trzymał swój refresh token przed Keycloakiem, więc przeglądarka traci tę pozostałość przy pierwszym wyczyszczeniu sesji.

`Session` trzyma JWT w sygnale zainicjowanym z magazynu i wyprowadza resztę z jego payloadu. `decodeJwtClaims` dzieli token, dekoduje środkowy segment jako base64url i parsuje go jako JSON. Nigdy nie sprawdza podpisu, więc claimy służą tylko do wyświetlania i routingu, a autorytetem pozostaje serwer. Klient czyta claimy `nameid` (wystawiony jako `userId`), `unique_name` (wystawiony jako `email`), `role` i `exp`. Tokeny Keycloaka niosą te same claimy co tokeny wystawiane wcześniej przez Identity.

| Sygnał | Wartość |
|---|---|
| `token` | zapisany JWT albo `null` |
| `claims` | zdekodowany payload albo `null`, gdy token jest pusty lub uszkodzony |
| `userId`, `email` | `nameid` i `unique_name` z claimów |
| `isLoggedIn` | `userId` nie jest `null`, ważność nie jest sprawdzana |

`isLoggedIn` pomija `exp`, bo `OidcSession` odnawia token w tle i czyści go, gdy Keycloak odmówi.

`Session` nasłuchuje zdarzenia przeglądarki `storage` i woła `syncFromStorage()`, gdy dotyczy ono `auction.token` albo wszystkich kluczy naraz (klucz `null`, co zdarza się przy `localStorage.clear()`). Tak logowanie, odnowienie lub wylogowanie w jednej karcie dociera do `Session` we wszystkich pozostałych.

`Session` ma trzy metody istotne w tym rozdziale. `applyToken` zapisuje token w magazynie i w sygnale, `clear` usuwa go z obu, a `register` wysyła POST na `/api/users/register` i niczego nie zapisuje.

## Start aplikacji

`app.config.ts` uruchamia `OidcSession.start()` przez `provideAppInitializer`, więc Angular czeka na nią przed pierwszą trasą. `start()` woła `checkAuth()` z biblioteki, która kończy też logowanie, gdy URL jest adresem powrotu z parametrem `code`. Potem pyta bibliotekę o zapisany refresh token i wybiera jedną z trzech ścieżek.

| Biblioteka zgłasza | `OidcSession` robi |
|---|---|
| uwierzytelniony, zapisany access token jest ważny albo logowanie właśnie się skończyło | `Session.applyToken` z access tokenem |
| nieuwierzytelniony, refresh token jest zapisany | uruchamia w tle `checkAuthIncludingServer()` i zostawia token, który ma `Session` |
| nieuwierzytelniony, brak refresh tokena | `Session.clear()` |

Środkowy wiersz to gracz wracający po wygaśnięciu access tokena. Samo `checkAuth()` nie używa refresh tokena, więc `OidcSession` prosi o odnowienie sama. Aplikacja renderuje się od razu z wygasłym tokenem, a odnowiony przychodzi przez subskrypcję opisaną niżej.

Po sprawdzeniu, udanym lub nie, `OidcSession` subskrybuje `isAuthenticated$` z biblioteki i pomija jego bieżącą wartość. Każda późniejsza wartość jest obsługiwana tak samo.

- Uwierzytelniony oznacza, że zapisano nowy access token. `OidcSession` czyta go i woła `Session.applyToken`, ale tylko wtedy, gdy `Session` nadal trzyma token. Token, który przychodzi po wylogowaniu, w tej karcie lub w innej, jest odrzucany, a `logoffLocal()` usuwa tokeny właśnie zapisane przez bibliotekę.
- Nieuwierzytelniony oznacza, że biblioteka porzuciła swoją sesję. `end()` czyści `Session` i `ProfileDirectory` i przekierowuje na `/login` z `returnUrl`, ale tylko wtedy, gdy bieżąca trasa stoi za `authGuard`. Na stronie publicznej gracz po prostu staje się anonimowy. `end()` nic nie robi, gdy `Session` już nie trzyma gracza.

Błąd z `checkAuth()` jest połykany, a aplikacja startuje z tokenem, który `Session` już miała. Nieudana wymiana kodu zostawia gracza wylogowanego. Gdy gateway odpowie na nią 429, gracz ląduje na `/welcome` i nie widzi żadnego komunikatu.

## Odnawianie

Realm wystawia access tokeny na 15 minut (`accessTokenLifespan` w [`realm.json`](../../../Infrastructure/keycloak/realm.json)), a refresh tokeny do jednorazowego użytku, a jego sesja kończy się po 7 dniach bezczynności. Token wymaga odnowienia 60 sekund przed `exp`.

Diagram pokazuje jedno odnowienie od wywołujących do możliwych wyników.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-session-01-token-refresh.dark.svg">
  <img alt="Diagram odnawiania tokenu" src="../../diagrams/frontend-session-01-token-refresh.svg">
</picture>

1. O odnowienie proszą trzy miejsca. `start()` prosi przy starcie aplikacji, interceptor prosi przez `fresh()` przed wywołaniem `/api`, a biblioteka prosi własnym okresowym sprawdzeniem, które rusza w karcie, gdy start aplikacji kończy się w niej uwierzytelnieniem.
2. `fresh()` zwraca token z `Session` od razu, gdy go nie ma albo gdy nie wymaga odnowienia. Żadne żądanie nie wychodzi.
3. W przeciwnym razie `fresh()` dołącza do jednej trwającej obietnicy na kartę i woła `forceRefreshSession()` z biblioteki.
4. Biblioteka wysyła refresh token na endpoint tokenów Keycloaka. Dzięki `useRefreshTokenLock` naraz odnawia jedna karta.
5. Przy 200 biblioteka zapisuje nowe tokeny, a `isAuthenticated$` emituje wartość. `OidcSession` zapisuje access token przez `Session.applyToken`, a zdarzenie `storage` niesie go do `Session` w pozostałych kartach.
6. Przy każdym błędzie HTTP z Keycloaka biblioteka porzuca swoją sesję, a `end()` czyści `Session` tak, jak opisano wyżej. Dotyczy to 400 dla zużytego lub wygasłego refresh tokena, a także 429 i 5xx. `fresh()` kończy się bez tokena, a żądanie wychodzi anonimowo.
7. Przy awarii sieci lub przekroczeniu czasu biblioteka zachowuje swoją sesję. `fresh()` kończy się starym tokenem, a następne wywołanie próbuje ponownie. 401 dla tego starego tokena nie kończy sesji, patrz interceptor niżej.

401 na zwykłym wywołaniu API to osobna ścieżka. Nie odnawia tokenu, patrz interceptor niżej.

| Stała | Wartość | Znaczenie |
|---|---|---|
| `OIDC_RENEW_LEAD_S` | 60 | ile przed `exp` biblioteka odnawia, a `needsRenewal` staje się prawdą |

`needsRenewal` w `oidc-session.ts` jest prawdą, gdy JWT nie daje się zdekodować albo jest w odległości wyprzedzenia od `exp`.

## Interceptor

[`authInterceptor`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) to jedyny interceptor HTTP, zarejestrowany w `app.config.ts`. Działa na URL-ach zaczynających się od `/api/`, a wszystko inne przepuszcza bez zmian, tak samo jak jedyną trasę z `AUTH_ROUTES`, czyli `/api/users/register`.

Wczesny powrót dla URL-i spoza `/api/` i dla `AUTH_ROUTES` następuje, zanim interceptor wstrzyknie `OidcSession`. Biblioteka wysyła własne żądania do `/auth/` przez ten sam `HttpClient`, więc trafiają one do tego interceptora, gdy `OidcSession` może być jeszcze w trakcie konstrukcji, a przeniesienie tego `inject` nad sprawdzenie grozi cyklem wstrzykiwania zależności (NG0200) przy starcie. Z tego samego powodu `Session` nigdy nie wstrzykuje `ProfileDirectory` ani `OidcSession`, bo obie wstrzykują `Session`, a kod kończący sesję czyści katalog sam, tak jak robią to `handleUnauthorized` i `OidcSession.end()`.

Dla każdego innego wywołania czyta `Session.token()`. Gdy token wymaga odnowienia, czeka na `OidcSession.fresh()` i wysyła żądanie z wynikiem, w przeciwnym razie wysyła zapisany token od razu. Nagłówek `Authorization: Bearer` jest dodawany tylko wtedy, gdy token istnieje. Odpowiedź 401 woła `handleUnauthorized`, chyba że żądanie niosło token wymagający odnowienia. Taki token to stary token pozostały po odnowieniu, które nie dotarło do Keycloaka, a jego 401 nic nie mówi o sesji. `handleUnauthorized` nic nie robi, gdy router jest na URL-u `/login`. W przeciwnym razie woła `OidcSession.forget()`, która czyści `Session` i tokeny biblioteki bez żądania do Keycloaka, czyści `ProfileDirectory` i nawiguje na `/login` z bieżącym URL-em jako `returnUrl`. Nieudane żądanie nie jest ponawiane, błąd nadal dociera do wywołującego.

Strumień push nie przechodzi przez interceptor, bo [`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) woła `fetch` bezpośrednio. Sam ustawia nagłówek bearer i sam reaguje na 401, patrz [data-flow.md](data-flow.md).

## Guard tras

[`authGuard`](../../../Frontend/src/app/core/auth/auth.guard.ts) przepuszcza nawigację, gdy `auction.token` trzyma JWT, który daje się zdekodować, wygasły lub nie. Zapisany token oznacza sesję, którą `OidcSession` nadal spodziewa się wznowić, bo krok startowy i `end()` czyszczą go w przeciwnym razie. Po długiej przerwie JWT wygasł, a odnowienie biegnie w tle albo przed pierwszym wywołaniem API strony. Bez takiego tokena guard zwraca drzewo URL dla `/login` z żądanym URL-em jako `returnUrl`.

`isOnGuardedRoute` schodzi po bieżącym snapshocie routera przez pierwsze dzieci i zgłasza, czy któraś trasa ma `authGuard` w `canActivate`. `OidcSession.end()` używa go, żeby zdecydować, czy utracona sesja ma przekierować. [navigation.md](navigation.md) wymienia chronione trasy.

## Logowanie

`/login` to drzwi z jednym przyciskiem i bez pól. Przy logowaniu hasło wpisuje się tylko na stronie Keycloaka, która zachowuje domyślny motyw.

1. `Login.enter()` woła `OidcSession.login` z parametrem zapytania `returnUrl`, gdy `sanitizeReturnUrl` go przyjmie, a z `/hub` w przeciwnym razie. Funkcja przyjmuje tylko wartość, która zaczyna się od `/`, nie ma drugiego `/` zaraz po nim i nie zawiera backslasha ani znaku sterującego, więc cel jest zawsze ścieżką w tej witrynie.
2. `OidcSession.login` najpierw ładuje dokument discovery Keycloaka przez `preloadAuthWellKnownDocument()` z biblioteki. Potem zapisuje adres powrotu w `sessionStorage` pod kluczem `auction.returnUrl` i woła `authorize()` z biblioteki, która wysyła przeglądarkę do Keycloaka. Gdy dokumentu nie da się załadować, zwrócone observable kończy się błędem, a drzwi odblokowują przycisk i pokazują `Login is unavailable right now. Try again in a moment.`
3. Keycloak wraca na `/login/callback` z parametrem `code`. Krok startowy wymienia go na tokeny, zanim ruszy router.
4. Trasa `login/callback` jest przekierowaniem. Woła `takeReturnUrl()`, która usuwa zapisany adres i zwraca go tylko wtedy, gdy gracz jest zalogowany. Bez adresu trasa prowadzi na `/hub` dla zalogowanego gracza, a na `/welcome` w przeciwnym razie.

Drzwi nie wysyłają przeglądarki do Keycloaka same. Właściciel wybrał stronę z przyciskiem zamiast automatycznego przekierowania.

## Rejestracja

Formularz rejestracji odwzorowuje `RegisterCommandValidator` z modułu Identity ([`RegisterCommandValidator.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/Register/RegisterCommandValidator.cs)), więc większość odmów widać, zanim żądanie wyjdzie.

| Pole | Reguła klienta |
|---|---|
| `email` | wymagane, poprawny email |
| `username`, `name`, `surname` | wymagane, najwyżej 30 znaków |
| `password` | wymagane, od 8 do 64 znaków i najwyżej 72 bajty UTF-8, z małą literą, wielką literą, cyfrą i znakiem specjalnym (te same reguły co w walidatorze) |
| `birthday` | wymagane, przed dzisiejszym dniem przez porównanie dat ISO |

Udana rejestracja woła `OidcSession.login('/hub', email)`. Email trafia do Keycloaka jako `login_hint`, więc jego formularz otwiera się z wpisanym emailem, a gracz wpisuje hasło jeszcze raz. Gdy to logowanie nie może się zacząć, formularz pokazuje `Your account is ready, but login is unavailable right now. Use Log in in a moment.` 409 pokazuje `This email is already taken.`, a backend odpowiada 409 także dla zajętej nazwy użytkownika (`UsernameAlreadyTakenException`), więc zajęta nazwa pokazuje tekst o emailu. Inne błędy pokazują komunikat API.

## Wylogowanie

Wylogowują trzy miejsca, górny pasek `App`, strona `Hub` i `HubStrip`. Każde woła `OidcSession.logout()` i samo nigdzie nie nawiguje.

`logout()` najpierw czyści `Session`, a potem pyta bibliotekę o adres zakończenia sesji w Keycloaku. Z tym adresem `logoff()` z biblioteki wysyła przeglądarkę do Keycloaka, który kończy własną sesję i wraca na `/welcome`. Bez niego, co zdarza się, gdy dokument discovery nigdy się nie załadował, `OidcSession` woła `forget()` i sama nawiguje na `/welcome`.

Zmiana sygnału sprawia, że `App` rozłącza strumień push, a `ProfileDirectory` czyści się sam, gdy `isLoggedIn` staje się fałszem.

## Testowanie

Serwisy, od których zależy `OidcSecurityService`, dostarcza tylko `provideAuth`. Spec, którego kod sięga do `OidcSession`, dostarcza więc `oidcStub()` z [`src/testing/oidc-stub.ts`](../../../Frontend/src/testing/oidc-stub.ts) jako `OidcSecurityService` albo zastępuje `OidcSession` zwykłym obiektem. Zaślepka zapisuje wywołania i pozwala specowi odpowiedzieć na oczekujące odnowienie przez `answerRenewal`, `refuseRenewal` lub `cutRenewal`.

Zaślepka jest modelem biblioteki. Prawdziwy przepływ sprawdza w przeglądarce [`e2e/keycloak-login.e2e.ts`](../../../Frontend/e2e/keycloak-login.e2e.ts), który Playwright uruchamia w zadaniu `compose-keycloak` na stosie Compose, patrz [README.md](README.md#testy).

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - jak błędy API, polling i strumień push korzystają z sesji.
- [navigation.md](navigation.md) - trasy chronione przez guard i przekierowania wokół logowania.
- [../infrastructure.md](../infrastructure.md#dostawca-oidc) - realm, jego klienci i ścieżki gatewaya pod `/auth/`.
- [../backend/identity.md](../backend/identity.md) - endpoint rejestracji wołany przez sesję.
- [../adr/017-refresh-token-rotation.md](../adr/017-refresh-token-rotation.md) - rotacja refresh tokenów, której klient używał przed Keycloakiem.
