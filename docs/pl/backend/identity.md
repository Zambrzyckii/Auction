# Moduł Identity

> Wersja polska. Angielski odpowiednik 1:1: [../../en/backend/identity.md](../../en/backend/identity.md)

`AuctionServer.Modules.Identity` odpowiada za konta użytkowników: rejestrację, trasy logowania, odświeżania i wylogowania sesji oraz chroniony kluczem API provisioning kont botów, wszystko pod `/api/users`. Publikuje jedno zdarzenie, `UserRegisteredEvent`, i żadnego nie konsumuje, więc ma outbox, ale nie ma inboxa. Od 2026-12-24, gdy `Oidc:Enabled` ma wartość true, każde nowe konto jest zapisywane także w Keycloaku, a komenda bez endpointu kopiuje konta, które już istnieją. Od 2026-12-25 moduł sam nie wydaje żadnego tokenu. Trzy trasy sesji zachowują swój kontrakt i proszą Keycloaka o tokeny ([ADR-020](../adr/020-keycloak-issues-session-tokens.md)).

## Przegląd

| Obszar | Pliki |
|---|---|
| Endpointy | [`Presentation/IdentityEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Presentation/IdentityEndpoints.cs), rekordy żądań `RegisterRequest`, `LoginRequest`, `RefreshTokenRequest`, `RegisterBotRequest` |
| Komendy | `Application/Commands/Register/`, `Application/Commands/Login/`, `Application/Commands/RefreshSession/`, `Application/Commands/Logout/`, `Application/Commands/RegisterBot/`, `Application/Commands/ImportUsers/` (komenda, handler oraz, dla każdej komendy poza logowaniem i `ImportUsers`, walidator, a dla importu także `UserImportReportDto`) i `Application/Tokens/` (`SessionTokensDto`) |
| Zapytania | `Application/Queries/GetUserIdByEmail/` (zapytanie i handler, wysyłane tylko przez seeder konta testowego w hoście) |
| Porty i opcje | `Application/Interfaces/IUserDirectory.cs`, `Application/Interfaces/ISessionIssuer.cs`, `Application/Options/UserDirectoryOptions.cs`, `Application/Options/SessionIssuerOptions.cs` |
| Domena | [`Domain/Entities/User.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/User.cs), [`Domain/Entities/Role.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/Role.cs), `Domain/Entities/RefreshToken.cs`, `Domain/Exceptions/IdentityException.cs` |
| Infrastruktura | `Persistence/` (`IdentityDbContext`, `AuthRepository`, `Migrations/`), `Configuration/` (`IdentityConfiguration`, `RefreshTokenConfiguration`, `OutboxMessageConfiguration`), `UserDirectory/` (`KeycloakUserDirectory`, `NoOpUserDirectory` oraz, w `Request/`, klasy opisujące JSON Keycloaka), `SessionIssuer/` (`KeycloakSessionIssuer`, `DisabledSessionIssuer` oraz, w `Request/`, dwie klasy opisujące odpowiedzi Keycloaka z tokenami) |

[`IdentityModuleExtensions.AddIdentityModule`](../../../Backend/src/AuctionServer.Modules.Identity/IdentityModuleExtensions.cs) rejestruje `IdentityDbContext` z Npgsql, `IAuthRepository` jako scoped i współdzielony hosted service `OutboxProcessor<IdentityDbContext>` przez `AddOutboxProcessor`; `MapIdentityEndpoints` mapuje grupę tras. Sama walidacja bearera JWT i schemat `ApiKey` żyją w hoście, zobacz [README.md](README.md). Trzecim parametrem `AddIdentityModule` jest `UserDirectoryOptions`. Gdy jego `Enabled` ma wartość true, metoda rejestruje opcje jako singleton, a przez `AddHttpClient` rejestruje `KeycloakUserDirectory` jako implementację `IUserDirectory`, z limitem czasu 10 s. W przeciwnym razie rejestruje jako singleton `NoOpUserDirectory`, który niczego nie zapisuje, a na `UserExistsAsync` odpowiada false. Czwartym parametrem jest `SessionIssuerOptions` i działa tak samo. Gdy `Enabled` ma wartość true, metoda rejestruje opcje, a przez `AddHttpClient` rejestruje `KeycloakSessionIssuer` jako implementację `ISessionIssuer`, z limitem czasu 10 s. W przeciwnym razie rejestruje `DisabledSessionIssuer`, który odpowiada 503 na logowanie i odświeżenie, a przy wylogowaniu nic nie robi.

## Uruchomienie

```bash
# z Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Identity --startup-project src/AuctionServer.Api --context IdentityDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Identity --startup-project src/AuctionServer.Api --context IdentityDbContext
dotnet test tests/AuctionServer.Modules.Identity.Tests
```

Migracje leżą w [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Identity/Infrastructure/Persistence/Migrations): `20260815123208_Initial_Identity`, `20260816103415_Add_Outbox_DeadLetter_And_Backoff`, `20261101143634_Add_Outbox_Lease`, `20261114123053_Add_Unique_Username`, `20261115180018_Add_Identity_Refresh_Tokens` oraz `20261205123013_Tune_Outbox_Autovacuum`, która surowym SQL-em ustawia parametry autovacuum tabeli `IdentityOutboxMessages` (zob. [messaging.md](messaging.md)). `BotProvisioningApiTests` i `SessionApiTests` współdzielą jeden host podniesiony przez [`CustomApi`](../../../Backend/tests/AuctionServer.Modules.Identity.Tests/IntegrationTests/CustomApi.cs) (kolekcja `HostIntegration`) z testowymi tokenami i testowym kluczem API, więc jak każdy test integracyjny potrzebują Dockera.

## Konfiguracja

| Klucz | Do czego | Gdzie |
|---|---|---|
| `Bots:ApiKey` | wartość `X-Api-Key` spełniająca politykę `BotProvisioning` na `POST /api/users/bots` | `ApiKeyAuthenticationHandler` w hoście |
| `Oidc:Enabled` | `true` wybiera `KeycloakUserDirectory` i `KeycloakSessionIssuer`, `false` (wartość domyślna) wybiera `NoOpUserDirectory` i `DisabledSessionIssuer` | `OidcOptions` w hoście, przekazywane dalej jako `UserDirectoryOptions.Enabled` i `SessionIssuerOptions.Enabled` |
| `Oidc:Authority` | wystawca, którego musi nieść token bearer. Compose ustawia `http://localhost:8080/auth/realms/auctionserver`, a `compose.production.yaml` nadpisuje go na `https://auction-game.com/auth/realms/auctionserver` | `OidcOptions`, czytane przez `AuthenticationExtensions` w hoście |
| `Oidc:MetadataAddress` | dokument discovery realmu, z którego schemat bearer bierze klucze podpisu. Compose kieruje go na `keycloak:8080` po zwykłym http, a host ustawia `RequireHttpsMetadata` na false | `OidcOptions`, czytane przez `AuthenticationExtensions` |
| `Oidc:Audience` | odbiorca, którego musi nieść token bearer, `AuctionServer.Client` z `appsettings.json` | `OidcOptions`, czytane przez `AuthenticationExtensions` |
| `Oidc:AdminAddress` | admin API realmu, kontami zarządza się pod `{AdminAddress}/users` | `OidcOptions`, przekazywane dalej jako `UserDirectoryOptions.AdminAddress` |
| `Oidc:TokenAddress` | skąd adapter katalogu pobiera swój token serwisowy i dokąd adapter sesji wysyła password grant i refresh grant | `OidcOptions`, przekazywane dalej jako `TokenAddress` obu rekordów opcji |
| `Oidc:AdminClientId`, `Oidc:AdminClientSecret` | dane klienta, na które wydawany jest ten token serwisowy. Compose używa klienta `api-service`, którego konto serwisowe ma rolę `manage-users` z `realm-management` | `OidcOptions`, przekazywane dalej jako `UserDirectoryOptions.ClientId` i `ClientSecret` |
| `Oidc:RevocationAddress` | gdzie wylogowanie unieważnia refresh token | `OidcOptions`, przekazywane dalej jako `SessionIssuerOptions.RevocationAddress` |
| `Oidc:LoginClientId`, `Oidc:LoginClientSecret` | klient, którego trasy sesji przedstawiają Keycloakowi, w Compose `game-login` | `OidcOptions`, przekazywane dalej jako `SessionIssuerOptions.ClientId` i `ClientSecret` |
| `Oidc:ImportUsersOnStartup` | razem z `Oidc:Enabled` wysyła `ImportUsersCommand` raz przy starcie, domyślnie `false` | `OidcOptions`, czytane przez `UserImportExtensions` w hoście |

Moduł sam nie czyta żadnego klucza `Oidc`. Host ładuje je do [`OidcOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/OidcOptions.cs), a [`ModulesExtensions.AddModules`](../../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs) kopiuje potrzebne modułowi wartości do `UserDirectoryOptions` i `SessionIssuerOptions`. Gdy `Oidc:Enabled` ma wartość true, każdy adres musi być bezwzględnym adresem http lub https, a odbiorca oraz żadne id i żaden sekret klienta nie mogą być puste, inaczej start się nie powiedzie.

Moduł nie ustawia już żadnego czasu życia tokenu. Robi to realm, a token dostępu klienta `game-login` żyje 15 minut ([infrastructure.md](../infrastructure.md#dostawca-oidc)).

## Model danych

| Kolumna | Typ | Uwagi |
|---|---|---|
| `Id` | `integer` | klucz główny, kolumna identity |
| `PublicUserId` | `uuid` | generowany przez `Guid.NewGuid()`; id niesione w tokenie i kopiowane przez pozostałe moduły; bez indeksu |
| `Email` | `varchar(64)` | unikalny; nazwa logowania. Od 2026-12-24 rejestracja i provisioning botów zapisują go małymi literami, a wyszukiwania porównują `lower("Email")`, więc wielkość liter nie ma znaczenia. Starsze wiersze zachowują swoją wielkość liter. Indeks unikalny nie obsługuje tych wyszukiwań |
| `PasswordHash` | `text` | hash BCrypt (`BCrypt.Net.BCrypt.HashPassword`). Od 2026-12-25 logowanie już go nie czyta, a import kont i odtwarzanie bota nadal to robią |
| `Username` | `varchar(32)` | unikalny od 2026-11-14; walidatory dopuszczają najwyżej 30 znaków |
| `Name`, `Surname` | `varchar(32)` | walidatory dopuszczają najwyżej 30 znaków |
| `Birthday` | `date` | musi być przed dzisiejszą datą |
| `IsDeleted` | `boolean` | globalny filtr zapytań `!IsDeleted` w `IdentityConfiguration`; ustawiany tylko przez `DeleteThisUser`, wołane wyłącznie z testów, więc zapytanie widzi usuniętych użytkowników tylko przez `IgnoreQueryFilters()` |
| `UserRoles` | `integer` | `Role.Admin = 0`, `Role.User = 1`, `Role.Bot = 2`; domyślnie `User`, `Bot` po `ChangeRole` w rejestracji bota, `Admin` nigdy nie przypisywany |

Moduł posiada też `IdentityOutboxMessages`, opisane w [messaging.md](messaging.md); od 2026-11-01 encja jest tą współdzieloną, więc publiczne settery `Errors` i `IsDead`, które miało tylko Identity, zniknęły. `User.ChangeEmail`, `ChangePassword` i `UpdateCredentials` istnieją, ale nie mają wywołań.

Moduł wciąż mapuje `IdentityRefreshTokens`, tabelę refresh tokenów, które Identity wydawało od 2026-11-15 do 2026-12-25. Od tego czasu nic jej nie czyta ani nie zapisuje, a późniejsza zmiana ją usunie:

| Kolumna | Typ | Uwagi |
|---|---|---|
| `Id` | `uuid` | klucz główny, `Guid.NewGuid()` w `RefreshToken.Issue` |
| `UserId` | `integer` | `Users.Id`, z indeksem, bez klucza obcego i bez nawigacji, bo `User` ma filtr zapytań `IsDeleted` |
| `TokenHash` | `varchar(64)` | unikalny SHA-256 surowej wartości jako małe hex, sama wartość nigdy nie jest zapisywana |
| `FamilyId` | `uuid` | wspólny dla logowania i każdego tokenu z niego zrotowanego, z indeksem |
| `CreatedOn` | `timestamptz` | chwila wydania |
| `ExpiresOn` | `timestamptz` | `CreatedOn + 7 dni` (`RefreshToken.Lifetime`) |
| `RevokedOn` | `timestamptz`, nullable | `null` znaczy aktywny, ustawiany przez `Revoke`, które wygrywa raz i podbija `Version` |
| `Version` | `uuid` | token współbieżności odnawiany przez `Revoke` |

## API

Diagram pokazuje, jak host uwierzytelnia żądanie i jakiej polityki wymaga każdy endpoint systemu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-identity-01-authentication.dark.svg">
  <img alt="Diagram: uwierzytelnianie" src="../../diagrams/backend-identity-01-authentication.svg">
</picture>

Handler JWT bearer uwierzytelnia domyślnie każde żądanie, a schemat `ApiKey` bierze udział tylko w polityce `BotProvisioning`. Trasy anonimowe to cztery trasy sesji tego modułu (rejestracja, logowanie, odświeżenie i wylogowanie), `GET /api/auctions`, `GET /api/auctions/{id}`, `GET /api/auctions/{id}/bids`, `GET /api/profiles/{id}/avatar` i trzy trasy health. Dokument OpenAPI pod `/openapi/v1.json` też jest anonimowy, a diagram go pomija. Każda inna trasa wymaga poprawnego JWT, w tym `GET /api/push` i wszystkie trasy Warehouses, Banking, Pawnshop, Casino i Inventory. `GET /api/wallets/{id}` i `GET /api/wallets/{id}/transfers` dokładają sprawdzenie właściciela wewnątrz endpointu i odpowiadają 403, o ile `{id}` nie jest równe `NameIdentifier` wołającego. `POST /api/wallets/funds` i `POST /api/inventory/items` wymagają dodatkowo roli `Bot`, a `POST /api/users/bots` przyjmuje wyłącznie schemat `ApiKey`.

| Metoda i trasa | Auth | Żądanie | Odpowiedź | Handler |
|---|---|---|---|---|
| `POST /api/users/register` | anonimowy | `{ email, password, username, name, surname, birthday }` | 201 z pustym ciałem | `RegisterCommandHandler` |
| `POST /api/users/login` | anonimowy | `{ email, password }` | 200 `{ token, refreshToken }`, oba wydane przez Keycloaka | `LoginCommandHandler` |
| `POST /api/users/refresh` | anonimowy | `{ refreshToken }` | 200 `{ token, refreshToken }` z nową parą, przedstawiony token przestaje działać | `RefreshSessionCommandHandler` |
| `POST /api/users/logout` | anonimowy | `{ refreshToken }` | 200 z pustym ciałem, także dla tokenu, którego Keycloak nie zna | `LogoutCommandHandler` |
| `POST /api/users/bots` | nagłówek `X-Api-Key` (polityka `BotProvisioning`) | to samo ciało co rejestracja | 201 `{ publicUserId }` z `Location: /api/users/{id}` | `RegisterBotCommandHandler` |

Od 2026-12-25 każdy z trzech handlerów sesji zawiera jedno wywołanie portu `ISessionIssuer` ([ADR-020](../adr/020-keycloak-issues-session-tokens.md)). `KeycloakSessionIssuer` zamienia to wywołanie na post formularza, który niesie id i sekret klienta `game-login`. Logowanie wysyła password grant na `Oidc:TokenAddress`, a odświeżenie wysyła tam refresh grant. Wylogowanie wysyła refresh token na `Oidc:RevocationAddress`, co kończy tylko sesję, do której ten token należy. Para, którą zwraca Keycloak, wraca do wołającego jako `{ token, refreshToken }`, więc klient widzi ten sam kontrakt co wcześniej.

Adapter rozstrzyga po polu `error` odpowiedzi 400 lub 401. `invalid_grant` znaczy, że błąd leży po stronie wołającego, więc logowanie odpowiada 400 `Invalid credentials provided`, a odświeżenie 400 `Invalid refresh token`. Każda inna porażka znaczy, że zawodzi strona serwera, na przykład odrzucony sekret klienta, 5xx, błąd transportu albo przekroczenie limitu 10 s. Takie porażki kończą się 503 `Login is temporarily unavailable`, a 503 przy odświeżaniu zostawia klientowi zapisane tokeny ([session.md](../frontend/session.md#ciche-odświeżanie)). Odpowiedź, której adapter nie umie odczytać, nie jest mapowana. Sukces bez tokenu dostępu albo ciało, którego nie da się sparsować, kończy się 500 `Unhandled error occurred`. Wylogowanie odpowiada 200 dla tokenu, którego Keycloak nie zna, bo revocation endpoint go przyjmuje. Przy wyłączonym `Oidc` `DisabledSessionIssuer` odpowiada 503 na logowanie i odświeżenie, a 200 na wylogowanie.

Keycloak rotuje refresh token przy każdym użyciu. Token już raz użyty dostaje 400, a jego ponowne wysłanie kończy też nowszy token tej sesji, co przypina `Refresh_WhenAUsedTokenIsReplayed_ShouldEndTheNewerTokenToo`. Rotacja, którą wcześniej prowadziło Identity, robiła to samo przez unieważnienie całej rodziny ([ADR-017](../adr/017-refresh-token-rotation.md)). `RefreshSessionCommandValidator` i `LogoutCommandValidator` przyjmują refresh token o długości najwyżej 4096 znaków, bo refresh token Keycloaka to JWT i nie ma już 43 znaków.

`RegisterCommandValidator` i `RegisterBotCommandValidator` stosują te same reguły: poprawny adres e-mail; hasło o długości od 8 do 64 znaków i najwyżej 72 bajtów UTF-8, bo BCrypt pomija każdy bajt po 72., z małą literą, wielką literą, cyfrą i znakiem specjalnym; `Username`, `Name` i `Surname` o długości najwyżej 30 znaków; `Birthday` wcześniejsze niż dzisiaj (UTC). `RegisterCommandHandler` najpierw pyta `DoesUserWithThisEmailExists` i `DoesUserWithThisUsernameExists`. `RegisterBotCommandHandler` zamiast pierwszego pytania ładuje użytkownika przez `GetUserByEmailAsync`, a potem zadaje drugie. Oba traktują indeksy unikalne jako ostatnie zabezpieczenie. [`AuthRepository.AddUserWithOutboxAsync`](../../../Backend/src/AuctionServer.Modules.Identity/Infrastructure/Persistence/AuthRepository.cs) odczytuje nazwę naruszonego constraintu i zamienia naruszenie na ten sam błąd `This email is taken` lub `This username is taken`.

Od 2026-12-24 oba handlery zapisują konto także w Keycloaku przez `IUserDirectory` ([ADR-019](../adr/019-identity-writes-accounts-to-keycloak.md)). Najpierw zamieniają e-mail na małe litery. Konto w Keycloaku powstaje, zanim zostaną zapisane użytkownik i jego wiersz outboxa. Gdy którykolwiek z tych zapisów rzuci wyjątek, handler usuwa konto z Keycloaka po nowym `PublicUserId` z `CancellationToken.None` i rzuca wyjątek dalej. Obejmuje to tworzenie, którego odpowiedź nie dotarła, bo Keycloak mógł do tego czasu zapisać konto. Te dwa zapisy nie są jedną transakcją. Jeśli usuwanie też się nie powiedzie, wywołujący nadal dostaje pierwszy wyjątek, `KeycloakUserDirectory` loguje odmowę, a konto w Keycloaku zostaje.

Dla e-maila, który ma już użytkownika, `RegisterBotCommandHandler` może odtworzyć konto bota w Keycloaku. Woła `CreateUserAsync` tylko wtedy, gdy ten użytkownik ma rolę `Bot`, a `BCrypt.Verify` przyjmuje podane hasło, i ignoruje konto, które już tam jest. Potem jak dotąd odpowiada 409 `This email is taken`. Przy innej roli albo złym haśle niczego w Keycloaku nie dotyka.

W Keycloaku e-mail jest zarówno `username`, jak i `email`, atrybut `publicUserId` przechowuje `PublicUserId`, rola staje się jedną grupą (`/User`, `/Bot` lub `/Admin`) i jest jeden credential z hasłem. `KeycloakUserDirectory` pobiera token serwisowy przez client credentials przy każdym wywołaniu admin API i żadnego nie cache'uje. Błąd transportu albo przekroczenie limitu 10 s kończy się 503. Odpowiedź 409 przy tworzeniu kończy się 409 `This email is taken`, a istniejące konto nigdy nie jest przejmowane. Każdy inny status błędu kończy się 500 `Unhandled error occurred`. Żądanie anulowane przez wołającego nie jest zamieniane na 503. Żaden test nie zatrzymuje Keycloaka w działającym stacku, więc 503 jest sprawdzone tylko w testach adaptera i handlerów. Gdy `Oidc` jest wyłączone, nic nie trafia do Keycloaka.

| Status | Komunikat | Kiedy |
|---|---|---|
| 400 | `Invalid credentials provided` | `/login`, gdy Keycloak odpowiada `invalid_grant`, który dostaje zarówno nieznany e-mail, jak i złe hasło, więc komunikat jest ten sam w obu przypadkach |
| 400 | `Invalid refresh token` | `/refresh`, gdy Keycloak odpowiada `invalid_grant`. Testy obejmują token użyty dwa razy i token unieważniony przez wylogowanie |
| 401 | puste ciało | `POST /api/users/bots` bez poprawnego `X-Api-Key`; sam JWT bota też jest odrzucany |
| 409 | `This email is taken` | e-mail istnieje (wstępne sprawdzenie lub indeks unikalny) albo Keycloak ma już dla niego konto |
| 409 | `This username is taken` | username istnieje (wstępne sprawdzenie lub indeks unikalny), od 2026-11-14 |
| 503 | `Registration is temporarily unavailable` | rejestracja lub provisioning bota, gdy `Oidc` jest włączone, a Keycloak nie odpowiada (błąd transportu lub limit 10 s) |
| 503 | `Login is temporarily unavailable` | logowanie, odświeżenie lub wylogowanie, gdy Keycloak nie odpowiada albo zawodzi czymkolwiek innym niż `invalid_grant`, oraz logowanie lub odświeżenie przy wyłączonym `Oidc` |

Od 2026-12-25 każdy token pochodzi z Keycloaka, a host waliduje go kluczami podpisu realmu ([README.md](README.md#pipeline-żądania)). Sam token dostępu nigdy nie jest unieważniany i jest ważny do wygaśnięcia. Schemat bearer zostawia domyślny clock skew wynoszący pięć minut, więc po wylogowaniu ostatni token dostępu otwiera wywołania API jeszcze najwyżej przez 20 minut. `GET /api/push` jest surowszy i odrzuca wygasły token. Wylogowanie unieważnia refresh token, a z nim możliwość uzyskania kolejnego tokenu dostępu.

Token Keycloaka dociera do endpointów z trzema claimami, `nameid`, `unique_name` i `role`. Realm zapisuje je pod nazwami, które do 2026-12-25 niosły tokeny Identity, a klient Angular czyta z payloadu `nameid` i `unique_name` pod tymi samymi nazwami. Z `role` nie korzysta. Gracze dostają tokeny przez opisane wyżej trasy sesji klientem `game-login`, a flota botów loguje się w samym Keycloaku klientem `bots`. `sub` tokenu to własny identyfikator użytkownika w Keycloaku. Framework domyślnie mapuje zarówno `sub`, jak i `nameid` na `NameIdentifier`, więc host usuwa mapowanie `sub` i odrzuca token bez `nameid`. Bez tego token zawierający tylko `sub` dotarłby do endpointów z obcym identyfikatorem w miejscu `PublicUserId`. Realm i jego klientów opisuje [infrastructure.md](../infrastructure.md#dostawca-oidc).

### Import kont

`ImportUsersCommand` kopiuje konta z Identity do Keycloaka. Nie ma endpointu ani walidatora. Hosted service [`UserImporter`](../../../Backend/src/AuctionServer.Api/Infrastructure/UserImport/UserImporter.cs) z hosta wysyła ją raz przy starcie, gdy `Oidc:Enabled` i `Oidc:ImportUsersOnStartup` mają wartość true. Compose ustawia oba, a `compose.production.yaml` żadnego nie nadpisuje.

Handler czyta użytkowników przez `GetUsersReadOnlyAsync`, więc użytkownicy usunięci miękko są pomijani. Pomija też użytkownika, którego `publicUserId` Keycloak już ma. Dla pozostałych `ImportUserAsync` wysyła jako credential zapisany hash BCrypt i jego work factor. Provider BCrypt w Keycloaku weryfikuje ten hash, więc nikt nie musi ustawiać nowego hasła.

| Część `UserImportReportDto` | Zawartość |
|---|---|
| `Imported` | liczba utworzonych kont |
| `AlreadyPresent` | liczba użytkowników, których Keycloak już miał |
| `Conflicting` | `PublicUserId` każdego użytkownika, którego e-mail należy do innego konta w Keycloaku |
| `Rejected` | `PublicUserId` każdego użytkownika z nieczytelnym hashem albo takiego, przy którego wyszukaniu lub tworzeniu Keycloak odpowiedział statusem błędu |

Keycloak, który nie odpowiada, zatrzymuje przebieg. Status błędu dla jednego użytkownika, przy wyszukaniu albo przy tworzeniu, wpisuje tylko tego użytkownika do `Rejected`. `UserImporter` loguje cztery liczby na poziomie Information, id użytkowników konfliktowych i odrzuconych na poziomie Warning, a nieudany przebieg na poziomie Error. Nieudany przebieg nigdy nie zatrzymuje hosta i nie jest ponawiany przed następnym startem. Import zadziałał na hoście produkcyjnym 2026-12-24. Restart api o 21:04 UTC tego dnia zgłosił 0 zaimportowanych i 101 już obecnych.

## Zdarzenia

| Kierunek | Zdarzenie | Gdzie |
|---|---|---|
| publikowane | `UserRegisteredEvent(EventId, PublicUserId, Email, Username?)` | `RegisterCommandHandler` i `RegisterBotCommandHandler`, przez `AddUserWithOutboxAsync` w tym samym `SaveChangesAsync` co wiersz użytkownika. `Username` to parametr z wartością domyślną dodany dla snapshotu w Profiles, więc payloady sprzed pola deserializują się do null, a Profiles daje fallback `Player` |

Zdarzenie konsumują trzy moduły, jak pokazuje mapa adresatów w [`IntegrationEventRecipients`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs). Wallets tworzy portfel ze `Wallets:StartingFunds`, Inventory przyznaje paczkę startową, a Profiles tworzy profil z `Username`. Ponieważ zdarzenie nie niesie roli, konto bota dostaje te same środki i przedmioty startowe co gracz.

## Decyzje

- Hasła nadal są hashowane BCryptem przy rejestracji, bo import kont i odtwarzanie bota potrzebują hasha. Od 2026-12-25 hasło przy logowaniu weryfikuje Keycloak. Hash nigdy nie jest zwracany.
- E-mail jest nazwą logowania i, razem z username, jedną z dwóch kolumn unikalnych. `PublicUserId` to to, co opuszcza moduł, więc całkowitoliczbowe `Id` nigdy nie pojawia się w tokenie ani zdarzeniu.
- Usunięci użytkownicy są ukrywani globalnym filtrem zapytań, a nie usuwani, co utrzymuje rezerwację unikalnego e-maila.
- Provisioning botów używa osobnego schematu uwierzytelniania opartego na `X-Api-Key`; JWT z rolą `Bot` nie spełnia polityki `BotProvisioning`, co przypina `RegisterBot_WhenOnlyBotJwtIsPresented_ShouldReturnUnauthorized`.
- Logowanie odpowiada na nieznany e-mail i złe hasło tym samym komunikatem 400, więc odpowiedź nie zdradza, czy konto istnieje.
- Od 2026-12-25 Keycloak jest jedynym wystawcą tokenów. Trasy sesji zostają w Identity za portem `ISessionIssuer`, więc klient Angular i jego formularz logowania się nie zmieniły ([ADR-020](../adr/020-keycloak-issues-session-tokens.md)).
- Adapter sesji zamienia na 400 tylko `invalid_grant`. Każda inna porażka to 503, bo klient kończy sesję po 400 z `/refresh`, a zachowuje ją po 5xx.
- Rotacja z [ADR-017](../adr/017-refresh-token-rotation.md) została wycofana. Jej tabela `IdentityRefreshTokens` i kolumna `PasswordHash` zostają, aż późniejsza zmiana usunie je razem z importem kont.
- Identity pozostaje właścicielem kont i zapisuje kopię każdego w Keycloaku przez port `IUserDirectory`, więc handlery nic nie wiedzą o Keycloaku, a `Oidc:Enabled` może go wyłączyć. Najpierw zapisywany jest Keycloak, a gdy którykolwiek zapis się nie powiedzie, konto jest sprzątane ([ADR-019](../adr/019-identity-writes-accounts-to-keycloak.md)).
- Odpowiedź 409 z Keycloaka przy rejestracji to zawsze `This email is taken`. Przejęcie konta pozwoliłoby drugiemu żądaniu z podwójnego wysłania nadpisać konto pierwszego.
- Istniejące konta są importowane przy starcie API, za flagą `Oidc:ImportUsersOnStartup`, więc wdrożenie nie wymaga ręcznego kroku na hoście, a raport trafia do logu kontenera.
- Import pyta `UserExistsAsync`, zanim utworzy konto. Bez tego 409 znaczyłoby zarówno konto zaimportowane wcześniej, jak i e-mail zajęty przez inne konto.
- Nie ma raportu kont w Keycloaku, które nie mają użytkownika w Identity. Pominięto go 2026-12-24.
- W `Infrastructure/UserDirectory/` i `Infrastructure/SessionIssuer/` na wierzchu leżą tylko implementacje portu, a klasy opisujące JSON Keycloaka trafiają do `Request/`.

## Powiązane dokumenty

- [README.md](README.md) - przegląd backendu, schematy i polityki uwierzytelniania, kontrakt błędów.
- [../adr/020-keycloak-issues-session-tokens.md](../adr/020-keycloak-issues-session-tokens.md) - dlaczego trasy sesji zostały, a tokeny wydaje Keycloak.
- [messaging.md](messaging.md) - outbox i polityka ponowień.
- [wallets.md](wallets.md) - portfel tworzony z `UserRegisteredEvent`.
- [../bots/accounts-and-gateway.md](../bots/accounts-and-gateway.md) - do czego służą rola bota i endpoint provisioningu.
