# Przegląd frontendu

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/README.md](../../en/frontend/README.md)

Frontend to klient gry w Angularze, aplikacja jednostronicowa w [`Frontend/`](../../../Frontend), która rozmawia z backendem wyłącznie przez gateway nginx. Ta strona wylicza stack, trzy warstwy kodu, komendy, build i drogę wdrożenia, testy oraz stojące za nimi decyzje, a także indeksuje rozdziały tego folderu. Każda poniższa komenda biegnie z `Frontend/`, a reguły pikselowego UI leżą w [design-system.md](design-system.md) i [canvas-scenes.md](canvas-scenes.md).

## Stack

| Pakiet | Wersja | Rola |
|---|---|---|
| `@angular/common`, `compiler`, `core`, `forms`, `platform-browser`, `router` | ^22.0.0 | framework, z Signal Forms z `@angular/forms/signals` |
| `rxjs`, `tslib` | ~7.8.0, ^2.3.0 | strumienie HTTP i helpery kompilatora |
| `@angular/build`, `@angular/cli`, `@angular/compiler-cli` | ^22.0.7, ^22.0.7, ^22.0.0 | builder aplikacji, CLI i kompilator |
| `vitest`, `jsdom` | ^4.0.8, ^28.0.0 | runner testów i jego DOM |
| `typescript`, `prettier` | ~6.0.2, ^3.8.1 | język i formater |

Wersje pochodzą z [`package.json`](../../../Frontend/package.json), a menedżerem pakietów jest `npm@12.2.1`. Nie ma zależności `zone.js`, a [`app.config.ts`](../../../Frontend/src/app/app.config.ts) nie dostarcza detekcji zmian opartej na zone, co zgadza się z domyślnym trybem zoneless, który [ADR-015](../adr/015-angular-frontend-stack.md) zapisuje dla Angulara 22. To, że domyślny jest tryb zoneless, to twierdzenie ADR, kod pokazuje tylko, że nic go nie wyłącza. Stylowanie to zwykły SCSS bez biblioteki komponentów, a formularze używają Signal Forms.

[`main.ts`](../../../Frontend/src/main.ts) uruchamia `App` z `appConfig`, który rejestruje trzy providery.

| Provider | Skutek |
|---|---|
| `provideBrowserGlobalErrorListeners()` | kieruje nieprzechwycone błędy do obsługi błędów Angulara |
| `provideRouter(routes, withComponentInputBinding())` | trasy z [navigation.md](navigation.md) |
| `provideHttpClient(withFetch(), withInterceptors([authInterceptor]))` | `HttpClient` oparty na `fetch` z interceptorem bearer z [session.md](session.md) |

TypeScript jest skonfigurowany w [`tsconfig.json`](../../../Frontend/tsconfig.json) z opcjami `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch` oraz opcjami Angulara `strictInjectionParameters` i `strictInputAccessModifiers`. Prettier używa szerokości wydruku 100, apostrofów i parsera Angulara dla HTML ([`.prettierrc`](../../../Frontend/.prettierrc)).

## Układ

```text
Frontend/
├── src/
│   ├── main.ts, styles.scss, index.html
│   ├── testing/            push-stub.ts, storage-stub.ts, token-fixture.ts
│   └── app/
│       ├── app.ts, app.html, app.config.ts, app.routes.ts
│       ├── core/           actions, api, auth, format, polling, profiles, push, time
│       ├── features/       auctions, auth, bank, casino, hub, inventory, pawnshop,
│       │                   profiles, transfers, wallet, warehouses, welcome
│       └── pixel/          auctions, auth, bank, casino, hub, inventory, items, pawnshop,
│                           profiles, skin, storeroom, street, wallet, warehouse, welcome,
│                           and starting-funds.ts
├── public/                 fonts/, pixel/, street/ and favicon.ico
├── angular.json, proxy.conf.json, Dockerfile
└── package.json, tsconfig*.json
```

Trzy warstwy pod `src/app/` mają granicę, która dziś trzyma się w kodzie.

| Warstwa | Zawiera | Granica |
|---|---|---|
| `core/` | wspólną infrastrukturę, sesję, helpery API, polling i klienta push | importowana przez features i przez nic w `pixel/` |
| `features/` | po jednym folderze na obszar gry, strony routowane z plikami `*-rules.ts` na prechecki i logikę widoku | brak arkuszy stylów, wyszukanie `.scss` i `styleUrl` pod `features/` nic nie znajduje |
| `pixel/` | wygląd, ramki prezentacyjne, sceny canvas i skórkę SCSS | nie importuje niczego z `core/` ani `features/` |

Komponenty feature importują ramki pixel i przekazują im dane, na przykład `Login` importuje `DoorPage` z [`pixel/auth/door-page.ts`](../../../Frontend/src/app/pixel/auth/door-page.ts). Foldery feature podążają za modułami backendu, więc casino, pawnshop i warehouses istnieją po obu stronach, patrz [../backend/README.md](../backend/README.md).

## Komendy

| Komenda | Robi |
|---|---|
| `npm ci` | przywraca zależności z `package-lock.json` |
| `npx ng serve` | dev server na `:4200`, z `/api` proxowanym na `http://localhost:8080` przez [`proxy.conf.json`](../../../Frontend/proxy.conf.json) |
| `npx ng build` | build produkcyjny do `dist/auction-frontend/` |
| `npm run watch` | `ng build --watch --configuration development` |
| `npx ng test --watch=false` | zestaw Vitest w jsdom, jedno uruchomienie |

Używaj `npx ng`, a nie globalnego `ng`, jak tłumaczy `Frontend/CLAUDE.md`. Wywołania API potrzebują stacku backendu za gatewayem na `http://localhost:8080`, uruchamianego raz przez `./Infrastructure/secrets/gen-secrets.sh` i `docker compose up -d --build` z katalogu głównego repozytorium, patrz [backend/README.md](../backend/README.md).

## Build

[`angular.json`](../../../Frontend/angular.json) używa buildera `@angular/build:application` z `src/main.ts` jako punktem wejścia, katalogiem `public/` kopiowanym jako zasoby i konfiguracją produkcyjną jako domyślną. Style to jeden arkusz globalny `src/styles.scss` plus trzy wejścia skórek (`pawnshop-skin`, `bank-skin` i `casino-skin`) budowane jako osobne paczki z `inject: false`, więc strona ładuje swoją skórkę na żądanie zamiast w paczce początkowej. Konfiguracja produkcyjna ustawia te limity i dopisuje hasze do plików wyjściowych.

| Budżet | Ostrzeżenie | Błąd |
|---|---|---|
| paczka początkowa | 500 kB | 1 MB |
| styl dowolnego komponentu | 4 kB | 8 kB |

Cztery fonty pikselowe leżą w `public/fonts/` jako pliki woff2 razem z licencjami OFL, a źródła wylicza [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md).

## Wdrożenie

Obraz produkcyjny powstaje z [`Frontend/Dockerfile`](../../../Frontend/Dockerfile). Etap `node:26-slim` uruchamia `npm ci` i `npx ng build`, a wynik trafia do `nginx:1.31.7-alpine` razem z `3rdpartylicenses.txt`. Usługa `gateway` w [`compose.yaml`](../../../compose.yaml) buduje ten obraz z `./Frontend` i montuje na nim konfigurację gatewaya, więc jeden nginx serwuje paczkę i proxuje API. Żądanie nieznanej ścieżki wraca do `index.html` przez `try_files $uri /index.html` w [`server-common.conf`](../../../Infrastructure/gateway/server-common.conf), dzięki czemu router obsługuje głębokie linki. Gateway opisuje [infrastructure.md](../infrastructure.md), a drogę na produkcję [deployment.md](../deployment.md).

## Testy

Zestaw działa przez builder `@angular/build:unit-test`, który `angular.json` deklaruje bez opcji, na Vitest i jsdom. [`tsconfig.spec.json`](../../../Frontend/tsconfig.spec.json) ładuje typy `vitest/globals`, więc specyfikacje używają `describe`, `it` i `expect` bez importów.

| Obszar | Pliki spec |
|---|---|
| `core/` | 16 |
| `features/` | 41 |
| `pixel/` | 100 |
| `app.spec.ts` | 1 |
| razem | 158 |

Tekstowe wyszukanie `it(` i `test(` zlicza około 2070 przypadków, co jest przybliżeniem, bo wzorzec nie łapie `it.each(`, którego wywołania rozwijają się w czasie działania w wiele testów, więc wyszukiwanie zaniża wynik. Wspólne atrapy testowe leżą w [`src/testing/`](../../../Frontend/src/testing), czyli atrapa klienta push, atrapa `localStorage` i fikstura tokena. Job `frontend` w [`ci.yml`](../../../.github/workflows/ci.yml) uruchamia `npm ci`, `npx ng build` i `npx ng test --watch=false` na Node 26.

## Rozdziały

| Rozdział | Co wyjaśnia |
|---|---|
| [README.md](README.md) | ten przegląd, stos, warstwy, komendy, budowanie, wdrożenie i testy |
| [session.md](session.md) | magazyn tokenów, ciche odświeżanie z blokadą między kartami, interceptor, guard, logowanie i rejestrację |
| [data-flow.md](data-flow.md) | dostęp do API i błędy, `actionState`, polling i jego rytmy, cache nazw profili i strumień push |
| [navigation.md](navigation.md) | tabelę tras, powłokę, pasek budynku, ulicę powitalną i hub |
| [auctions.md](auctions.md) | listę aukcji, szczegóły z licytacją, formularz wystawienia i moje aukcje |
| [inventory-and-wallet.md](inventory-and-wallet.md) | półkę z przedmiotami z rzemiosłem i sprzedażą, stronę portfela i drabinkę poziomów |
| [bank.md](bank.md) | oferty pożyczek i spłatę, przelewy z wyborem odbiorcy i wspólną scenę banku |
| [casino.md](casino.md) | żetony, ruletkę, blackjacka i wstrzymanie, które trzyma wynik, dopóki scena go nie odegra |
| [pawnshop.md](pawnshop.md) | lokal, listę ulepszeń bota, zapas z terminem i wypłatą oraz inscenizowaną scenę |
| [warehouses.md](warehouses.md) | listę wojen z zaproszeniami, dołączanie i podbijanie, odrzuconą opłatę wejściową i plac wojny |
| [profiles.md](profiles.md) | własny profil i jego sekcje, innych graczy, relację znajomości i kartę |
| [design-system.md](design-system.md) | tokeny, fonty, globalny skin i leniwe skiny |
| [canvas-scenes.md](canvas-scenes.md) | łańcuch rozruchu, role plików sceny, `RoomHost` i sceny startujące bez niego |

## Decyzje

- Angular 22 z domyślnymi ustawieniami CLI, zwykły SCSS i Signal Forms, decyzja z 2026-11-08, patrz [ADR-015](../adr/015-angular-frontend-stack.md).
- Server-Sent Events jako jednokierunkowy kanał nudge'ów z pollingiem jako źródłem prawdy, decyzja z 2026-11-14 i akceptacja 2026-11-15, patrz [ADR-016](../adr/016-server-sent-events-push.md).
- Rotowane refresh tokeny z cichym odświeżaniem w kliencie zamiast ponownego logowania co 15 minut, akceptacja 2026-11-15, patrz [ADR-017](../adr/017-refresh-token-rotation.md). Od 2026-12-25 Keycloak wydaje i rotuje je za tymi samymi trasami ([ADR-020](../adr/020-keycloak-issues-session-tokens.md)).
- Widoki pozostałych modułów backendu weszły przed botami rynkowymi, na istniejącym API bez zmian w backendzie, decyzja z 2026-11-12, patrz wiersze z tego dnia w [DECISIONS.md](../DECISIONS.md).

## Powiązane dokumenty

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - jak cały system się składa.
- [../backend/README.md](../backend/README.md) - kontrakt błędów i schematy uwierzytelniania, które musi obsłużyć klient.
- [../infrastructure.md](../infrastructure.md) - gateway, z którym rozmawia klient.
- [../deployment.md](../deployment.md) - jak commit trafia na host produkcyjny.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - komendy i krótka mapa dla agentów.
