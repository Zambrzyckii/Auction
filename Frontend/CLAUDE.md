# CLAUDE.md

Guidance for Claude Code in `Frontend/`, the Angular 22 client. This file keeps the commands, the
rules that break silently and a map of the docs. The docs explain, this file points. When a docs
page and the code disagree, the code wins and the drift is worth reporting.

Neighbours: [`../Backend/CLAUDE.md`](../Backend/CLAUDE.md) for the API,
[ADR-015](../docs/en/adr/015-angular-frontend-stack.md) for the stack decision.

## Commands

All commands run from `Frontend/` through `npx ng`. Do not run a global `ng` from the home directory,
because a stray `/home/bob/package.json` makes `ng version` report misleading data there.

```bash
npm ci                      # restore dependencies from package-lock.json
npx ng serve                # dev server on :4200, /api and /auth proxied to the gateway (proxy.conf.json)
npx ng build                # production build into dist/
npx ng test --watch=false   # Vitest unit tests (jsdom), single run
npx playwright test         # browser check of the Keycloak login, needs the stack on :8080
```

API calls need the backend stack. Run `./Infrastructure/secrets/gen-secrets.sh` once, then
`docker compose up -d --build` from the repository root (gateway on `http://localhost:8080`). The
`gateway` service builds `Frontend/Dockerfile`, so `:8080` serves the whole game and CI ships the same
image ([deployment.md](../docs/en/deployment.md)). Build, budgets and the spec list:
[frontend/README.md](../docs/en/frontend/README.md).

## Stack

Standalone components, signals, zoneless change detection, Vitest on jsdom, plain SCSS without a
component library, and Signal Forms.

- **Under zoneless change detection a plain field mutated in a `subscribe` callback does not refresh
  the view.** State the template reads belongs in a signal.
- New npm packages need the owner's consent (ADR-015). Ask before installing.

## Rules that break silently

Layers and the pixel UI ([design-system.md](../docs/en/frontend/design-system.md#pixel-ui-rules)):

- `core/` is plumbing, `features/` holds the pages and their `*-rules.ts` and no stylesheet, `pixel/`
  holds the look and imports nothing from `core/` or `features/`. Presentational components take
  inputs, emit outputs and inject no services.
- Templates keep every class name, element type and visible text that a spec selects or asserts. A
  style hook never adds a text node.
- `/welcome`, `/login`, `/register` and `/hub` are full-frame pages. A new one joins the top bar hide
  list in `styles.scss` and the skin exclusions in `pixel/skin/_base.scss` and the `inside` mixin of
  `pixel/skin/_tools.scss`. Renaming those selectors brings the top bar back.
- No viewport media query in the global stylesheet or the skin, because Chromium then re-creates the
  pixel fonts. Use container queries or the frame's own stylesheet.
- A page skin that would push the initial bundle past its warning becomes a lazy skin loaded by
  `loadSkin`. The budgets in `angular.json` stay unless the owner decides otherwise.
- Motion animates `transform` and `opacity`, honours `prefers-reduced-motion` and pauses off screen.
  Sprites scale by whole numbers with `image-rendering: pixelated`.
- Third-party fonts and assets are CC0, CC-BY or OFL only, self-hosted under `public/` and listed in
  `CREDITS.md`.

Tests ([canvas-scenes.md](../docs/en/frontend/canvas-scenes.md#rules-for-scenes-and-art)):

- jsdom has no canvas, `matchMedia` or `IntersectionObserver`. Code that needs them checks first and
  loads its art with a dynamic import behind the check.
- The unit-test builder runs Vitest with `isolate: false`, and `pixel/street/pix.ts` binds its 2d
  context once at module load. **A spec that stubs the canvas calls `vi.resetModules()` before its
  dynamic imports.**
- Canvas text is fitted against tables measured in Firefox (`SIGN_FITS`, `ADVANCE`). New text or a
  new font means measuring again.
- Specs replace `PushClient` with `pushStub()` from `src/testing/push-stub.ts`. Timer specs call
  `await vi.advanceTimersByTimeAsync(0)` before `TestBed.tick()`.

Session ([session.md](../docs/en/frontend/session.md)):

- `authInterceptor` returns early for non-`/api/` URLs and `AUTH_ROUTES` before it injects
  `OidcSession`. Moving that `inject` above the check risks a DI cycle (NG0200) at startup.
- `Session` never injects `ProfileDirectory` or `OidcSession`, because both inject `Session`.
  Code that ends a session clears the directory itself.
- Only `OidcSession` injects the library's `OidcSecurityService`. A spec whose code reaches
  `OidcSession` provides `oidcStub()` from `src/testing/oidc-stub.ts`, because only `provideAuth`
  provides what that service depends on.
- The library's storage is `OidcStorage`, one `localStorage` key per field. With the library's
  `DefaultLocalStorageService` two tabs overwrite each other's renewed tokens and the next renewal
  logs the player out.
- Any HTTP error from Keycloak's token endpoint during a renewal ends the session, a 429 or a 5xx
  included (owner decision of 2026-12-24). Only a network failure or a timeout keeps it.
- A browser test with its own login spends the gateway's `login` zone (1 r/s, burst 5 per address).
  A new scenario joins the journey in `e2e/keycloak-login.e2e.ts` as a step.

Push ([data-flow.md](../docs/en/frontend/data-flow.md)):

- `PushClient` is started only from `App`, which reconnects on token changes. A view never calls
  `connect()`. It adds one `refreshOn(poller, topic)` line and keeps its poller as the fallback.

## Documentation map

- [docs/en/frontend/README.md](../docs/en/frontend/README.md), stack, layers, commands, build, deploy, tests
  - [navigation.md](../docs/en/frontend/navigation.md), routes, guards, the top bar and the nav strip
  - [session.md](../docs/en/frontend/session.md), the Keycloak login, token renewal, interceptor, guard and logout
  - [data-flow.md](../docs/en/frontend/data-flow.md), API helpers, pollers, the push client and `refreshOn`
  - [design-system.md](../docs/en/frontend/design-system.md), tokens, global and lazy skins, pixel UI and browser rules
  - [canvas-scenes.md](../docs/en/frontend/canvas-scenes.md), scene boot, rooms, staging, rules for art and specs
  - feature pages: [auctions.md](../docs/en/frontend/auctions.md), [warehouses.md](../docs/en/frontend/warehouses.md), [bank.md](../docs/en/frontend/bank.md), [pawnshop.md](../docs/en/frontend/pawnshop.md), [casino.md](../docs/en/frontend/casino.md), [profiles.md](../docs/en/frontend/profiles.md), [inventory-and-wallet.md](../docs/en/frontend/inventory-and-wallet.md)
- [docs/en/backend/README.md](../docs/en/backend/README.md), the API contract and error shape
- [DECISIONS.md](../docs/en/DECISIONS.md), owner decisions, including the UI pass of 2026-11-17
- [CONVENTIONS.md](../docs/en/CONVENTIONS.md), code, docs and git rules

Every page has a Polish 1:1 counterpart under `docs/pl/`. A behaviour change updates the page in
both languages.
