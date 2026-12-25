# Frontend overview

> English version. Polish 1:1 counterpart: [../../pl/frontend/README.md](../../pl/frontend/README.md)

The frontend is the Angular client of the game, a single-page application in [`Frontend/`](../../../Frontend) that talks to the backend only through the nginx gateway. This page lists the stack, the three code layers, the commands, the build and its deploy path, the tests and the decisions behind them, and indexes the chapters of this folder. Every command below runs from `Frontend/`, and the rules of the pixel-art UI live in [design-system.md](design-system.md) and [canvas-scenes.md](canvas-scenes.md).

## Stack

| Package | Version | Role |
|---|---|---|
| `@angular/common`, `compiler`, `core`, `forms`, `platform-browser`, `router` | ^22.0.0 | the framework, with Signal Forms from `@angular/forms/signals` |
| `rxjs`, `tslib` | ~7.8.0, ^2.3.0 | HTTP streams and compiler helpers |
| `angular-auth-oidc-client` | ^22.0.4 | the OpenID Connect client behind the Keycloak login of [session.md](session.md) |
| `@angular/build`, `@angular/cli`, `@angular/compiler-cli` | ^22.0.7, ^22.0.7, ^22.0.0 | the application builder, the CLI and the compiler |
| `vitest`, `jsdom` | ^4.0.8, ^28.0.0 | the test runner and its DOM |
| `@playwright/test` | ^1.66.1 | the browser check of the login flow |
| `typescript`, `prettier` | ~6.0.2, ^3.8.1 | the language and the formatter |

The versions come from [`package.json`](../../../Frontend/package.json), the package manager is `npm@12.2.1`. There is no `zone.js` dependency and [`app.config.ts`](../../../Frontend/src/app/app.config.ts) provides no zone change detection, which matches the zoneless default that [ADR-015](../adr/015-angular-frontend-stack.md) records for Angular 22. That the default is zoneless is the ADR's claim, the code only shows that nothing opts out. Styling is plain SCSS with no component library, and the forms use Signal Forms.

[`main.ts`](../../../Frontend/src/main.ts) bootstraps `App` with `appConfig`, which registers six providers.

| Provider | Effect |
|---|---|
| `provideBrowserGlobalErrorListeners()` | routes uncaught errors to Angular's error handler |
| `provideRouter(routes, withComponentInputBinding())` | the routes of [navigation.md](navigation.md) |
| `provideHttpClient(withFetch(), withInterceptors([authInterceptor]))` | `fetch`-based `HttpClient` with the bearer interceptor of [session.md](session.md) |
| `provideAuth({ config: oidcConfig(location.origin) })` | the OpenID Connect library with the settings listed in [session.md](session.md) |
| `AbstractSecurityStorage` as `OidcStorage` | the library keeps its tokens in `localStorage`, one key per field ([session.md](session.md#tokens-and-storage)) |
| `provideAppInitializer(() => inject(OidcSession).start())` | restores a session or finishes a login before the first route |

TypeScript is configured in [`tsconfig.json`](../../../Frontend/tsconfig.json) with `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch` and the Angular options `strictInjectionParameters` and `strictInputAccessModifiers`. Prettier uses a print width of 100, single quotes and the Angular parser for HTML ([`.prettierrc`](../../../Frontend/.prettierrc)).

## Layout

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

The three layers under `src/app/` have a boundary that holds in the code today.

| Layer | Holds | Boundary |
|---|---|---|
| `core/` | shared plumbing, the session, the API helpers, polling and the push client | imported by features and by nothing in `pixel/` |
| `features/` | one folder per area of the game, the routed pages with their `*-rules.ts` files for prechecks and view logic | no stylesheets, a search for `.scss` and `styleUrl` under `features/` finds none |
| `pixel/` | the look, presentational frames, the canvas scenes and the SCSS skin | imports nothing from `core/` or `features/` |

Feature components import pixel frames and pass them data, for example `Login` imports `DoorPage` from [`pixel/auth/door-page.ts`](../../../Frontend/src/app/pixel/auth/door-page.ts). The feature folders follow the backend modules, so casino, pawnshop and warehouses exist on both sides, see [../backend/README.md](../backend/README.md).

## Commands

| Command | Does |
|---|---|
| `npm ci` | restores the dependencies from `package-lock.json` |
| `npx ng serve` | the dev server on `:4200`, with `/api` and `/auth` proxied to `http://localhost:8080` by [`proxy.conf.json`](../../../Frontend/proxy.conf.json) |
| `npx ng build` | the production build into `dist/auction-frontend/` |
| `npm run watch` | `ng build --watch --configuration development` |
| `npx ng test --watch=false` | the Vitest suite in jsdom, one run |
| `npx playwright test` | the browser check in `e2e/`, which needs the stack on `http://localhost:8080` and a registered player in `E2E_EMAIL` and `E2E_PASSWORD` |

Use `npx ng`, not a global `ng`, as `Frontend/CLAUDE.md` explains. API calls need the backend stack behind the gateway on `http://localhost:8080`, started with `./Infrastructure/secrets/gen-secrets.sh` once and `docker compose up -d --build` from the repository root, see [backend/README.md](../backend/README.md).

## Build

[`angular.json`](../../../Frontend/angular.json) uses the `@angular/build:application` builder with `src/main.ts` as the entry, `public/` copied as assets and the production configuration as the default. Styles are one global sheet, `src/styles.scss`, plus three skin entries (`pawnshop-skin`, `bank-skin` and `casino-skin`) built as separate bundles with `inject: false`, so a page loads its skin on demand instead of in the initial bundle. The production configuration sets these limits and hashes the output files.

| Budget | Warning | Error |
|---|---|---|
| initial bundle | 650 kB | 1 MB |
| any component style | 4 kB | 8 kB |

Four pixel fonts sit under `public/fonts/` as woff2 files with their OFL licences, and [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md) lists the sources.

## Deploy

The production image comes from [`Frontend/Dockerfile`](../../../Frontend/Dockerfile). A `node:26-slim` stage runs `npm ci` and `npx ng build`, and the result is copied into `nginx:1.31.7-alpine` together with `3rdpartylicenses.txt`. The `gateway` service in [`compose.yaml`](../../../compose.yaml) builds that image from `./Frontend` and mounts the gateway configuration over it, so one nginx serves the bundle and proxies the API. A request for an unknown path falls back to `index.html` through `try_files $uri /index.html` in [`server-common.conf`](../../../Infrastructure/gateway/server-common.conf), which lets the router handle deep links. The gateway is described in [infrastructure.md](../infrastructure.md) and the path to production in [deployment.md](../deployment.md).

## Testing

The suite runs through the `@angular/build:unit-test` builder, which `angular.json` declares with no options, on Vitest and jsdom. [`tsconfig.spec.json`](../../../Frontend/tsconfig.spec.json) loads the `vitest/globals` types, so specs use `describe`, `it` and `expect` without imports.

| Area | Spec files |
|---|---|
| `core/` | 16 |
| `features/` | 41 |
| `pixel/` | 100 |
| `app.spec.ts` | 1 |
| total | 158 |

A text search for `it(` and `test(` counts about 2,070 cases, which is approximate because the pattern does not match `it.each(`, whose calls expand into several tests at runtime, so the search undercounts. Shared test doubles live in [`src/testing/`](../../../Frontend/src/testing), a push client stub, an `OidcSecurityService` stub, a `localStorage` stub and a token fixture. The `frontend` job in [`ci.yml`](../../../.github/workflows/ci.yml) runs `npm ci`, `npx ng build` and `npx ng test --watch=false` on Node 26.

A second suite runs in a real browser. [`playwright.config.ts`](../../../Frontend/playwright.config.ts) points Playwright at the files `e2e/*.e2e.ts`, at `http://localhost:8080` and at the Chrome installed on the machine (`channel: 'chrome'`), with one worker. [`keycloak-login.e2e.ts`](../../../Frontend/e2e/keycloak-login.e2e.ts) holds two tests. The first is one journey with a single login. A player logs in through Keycloak, reloads, returns with an expired access token in one tab and then in two tabs, and logs out. The second registers a new player through the form and follows the player to Keycloak. The `compose-keycloak` job runs the suite through [`browser-login.sh`](../../../Infrastructure/keycloak/checks/browser-login.sh), which registers the player and passes the credentials in `E2E_EMAIL` and `E2E_PASSWORD`.

The journey logs in once because of the gateway. Its `login` zone allows one request a second with a burst of five per address, and it covers Keycloak's form, Keycloak's token endpoint and the registration. Six tests with a login each got a 429 on the fifth. A new scenario therefore joins the journey as a step. When a test fails, [`trail.ts`](../../../Frontend/e2e/trail.ts) prints the page paths and the answers from 400 up without query strings, and the console errors, console warnings and page errors as the browser gave them.

## Chapters

| Chapter | What it explains |
|---|---|
| [README.md](README.md) | this overview, the stack, the layers, the commands, the build, the deploy and the tests |
| [session.md](session.md) | the Keycloak login, token storage and renewal, the interceptor, the guard, register and logout |
| [data-flow.md](data-flow.md) | API access and errors, `actionState`, polling and its rhythms, the profile name cache and the push stream |
| [navigation.md](navigation.md) | the route table, the shell, the strip, the welcome street and the hub |
| [auctions.md](auctions.md) | the auction list, the detail with bidding, the listing form and my auctions |
| [inventory-and-wallet.md](inventory-and-wallet.md) | the item shelf with crafting and selling, the wallet page and the level ladder |
| [bank.md](bank.md) | loan offers and repayment, transfers with the recipient picker and the shared bank scene |
| [casino.md](casino.md) | chips, roulette, blackjack and the hold that keeps a result back until the scene has played it |
| [pawnshop.md](pawnshop.md) | premises, the bot upgrade list, timed stock with withdrawal and the staged scene |
| [warehouses.md](warehouses.md) | the war list with invites, joining and raising, the rejected entry fee and the war yard |
| [profiles.md](profiles.md) | the own profile and its sections, other players, the friend relation and the card |
| [design-system.md](design-system.md) | tokens, fonts, the global skin and the lazy skins |
| [canvas-scenes.md](canvas-scenes.md) | the boot chain, the file roles of a scene, `RoomHost` and the scenes that boot without it |

## Decisions

- Angular 22 with the CLI defaults, plain SCSS and Signal Forms, decided on 2026-11-08, see [ADR-015](../adr/015-angular-frontend-stack.md).
- Server-Sent Events as a one-way nudge channel, with polling kept as the source of truth, decided on 2026-11-14 and accepted on 2026-11-15, see [ADR-016](../adr/016-server-sent-events-push.md).
- Rotated refresh tokens with a silent refresh in the client instead of a re-login every 15 minutes, accepted on 2026-11-15, see [ADR-017](../adr/017-refresh-token-rotation.md).
- Login through Keycloak with the library `angular-auth-oidc-client`, decided on 2026-12-24. Keycloak's refresh tokens replace that rotation in the client, see [session.md](session.md) and the rows of that day in [DECISIONS.md](../DECISIONS.md).
- Views for the remaining backend modules shipped before the market bots, on the existing API with no backend changes, decided on 2026-11-12, see the rows of that day in [DECISIONS.md](../DECISIONS.md).

## Related documents

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - how the whole system fits together.
- [../backend/README.md](../backend/README.md) - the error contract and the authentication schemes a client must handle.
- [../infrastructure.md](../infrastructure.md) - the gateway the client talks to.
- [../deployment.md](../deployment.md) - how a commit reaches the production host.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - the commands and the short map for agents.
