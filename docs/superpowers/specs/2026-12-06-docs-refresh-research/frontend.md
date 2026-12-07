# Docs refresh research: frontend (2026-12-06)

Transcribed report of the frontend research agent, run against branch `ui-ux` at
`90f0baf`. Working notes for `../2026-12-06-docs-refresh-design.md`. Re-verify every
number and line reference at write time. Paths are under `Frontend/src/app/` unless
noted. Note the agent's correction: `docs/en/backend/` has 10 chapters plus its README,
not 11.

## Why this split

The code has three layers with a boundary that holds today. `core/` is shared plumbing,
`features/` holds the pages with no stylesheets (no `.scss` or `styleUrl` under
`features/`), `pixel/` holds the look (a grep for imports from `core/` or `features/`
inside `pixel/` returns nothing). The two cross-cutting `core/` concerns (session, and
data flow with push) each get a chapter, the way `backend/messaging.md` does. Feature
chapters mirror the backend module names, so `frontend/casino.md` pairs with
`backend/casino.md`. The pixel layer splits into two chapters because its two mechanisms
differ, stylesheets (global and lazy skins) and the canvas runtime (scene, room, watch,
stage). The per-template hook lists, pixel measurements and pass rules stay in
`Frontend/CLAUDE.md` (1259 lines), chapters link there. Result: README plus 12 chapters.
The Polish mirror `docs/pl/frontend/` needs the same file set.

## 1. Chapter outlines with evidence

### README.md (overview, layout, commands, build, deploy, tests, decisions)

- Stack and dependencies in `Frontend/package.json:14-31` (Angular ^22, rxjs ~7.8,
  vitest ^4, jsdom ^28, typescript ~6.0). No zone.js dependency and no
  `provideZoneChangeDetection` in `app.config.ts:8-14`. That zoneless is the Angular 22
  default is ADR-015's claim, not checked in code.
- Bootstrap `main.ts:5`. Providers `app.config.ts:10-12`: global error listeners,
  router `withComponentInputBinding`,
  `provideHttpClient(withFetch(), withInterceptors([authInterceptor]))`.
- Layout: `core/` (actions, api, auth, format, polling, profiles, push, time),
  `features/` (12 folders), `pixel/` (15 folders plus `starting-funds.ts`),
  `src/testing/` (`push-stub.ts`, `storage-stub.ts`, `token-fixture.ts`).
- Size by `wc -l`, approximate: `pixel/` about 53k non-spec lines, `features/` about 5.5k.
- Features import pixel frames, for example `auction-list.ts:15-19`.
- Commands `package.json:4-9`. Dev server proxies `/api` to `http://localhost:8080`
  (`angular.json:83-87`, `proxy.conf.json:2-4`). Test builder
  `@angular/build:unit-test` with no options (`angular.json:98-100`).
- Build `angular.json:20-49`: `styles.scss` plus three lazy skin entries with
  `inject: false`. Budgets 500kB warning and 1MB error initial, 4kB and 8kB per
  component style (`angular.json:53-63`). `outputHashing: all` at `:65`.
- Deploy: `Frontend/Dockerfile:1-11` builds on `node:26-slim`, serves from
  `nginx:1.31.7-alpine`. The `gateway` service builds `./Frontend` and mounts the
  gateway configs (`compose.yaml:253-266`). SPA fallback `try_files $uri /index.html`
  (`Infrastructure/gateway/server-common.conf:115`).
- Tests: 158 spec files (core 16, features 41, pixel 100, plus `app.spec.ts`). About
  2,060 `it(`/`test(` calls, regex count, approximate. `tsconfig.spec.json` uses
  `vitest/globals`. CI job `frontend` runs `npm ci`, `ng build`, `ng test --watch=false`
  on Node 26 (`.github/workflows/ci.yml:99-113`).
- Tooling: `tsconfig.json:7,19-20` strictness, `.prettierrc` (printWidth 100, singleQuote).
- Assets: four OFL pixel fonts under `public/fonts/` (`CREDITS.md:8-11`).
- Decisions section moves from `frontend.md:107-113` (ADR-015, 016, 017).

### session.md (tokens, refresh, guard, interceptor, login, register)

- `TokenStorage` keeps `auction.token` and `auction.refresh` in localStorage
  (`core/auth/token-storage.ts:3-31`).
- `Session` signals from claims decoded on the client with no signature check
  (`session.ts:22-31`, `jwt.ts:8-22`). The `storage` event syncs tabs (`session.ts:33-40`).
- Login revokes the previously stored refresh token (`session.ts:42-50`). Logout
  revokes without waiting (`session.ts:63-67,78-80`).
- `SessionRefresher` constants `session-refresher.ts:13-14` (lead 60 s, minimum
  interval 30 s). Timer effect `:33-38`, startup call `:39`. One shared in-flight
  promise under a Web Lock `:51-55`, fallback when `navigator.locks` is missing
  (`refresh-lock.ts:1-6`).
- The refresher adopts a pair another tab already rotated (`:58-61`, `:71-74`). A 400
  ends the session, anything else keeps the pair (`:91-101`). After a 400 it redirects
  only from a guarded route (`:103-109`, `unauthorized.ts:19-26`).
- Interceptor skips non-`/api` URLs and the four auth routes
  (`auth.interceptor.ts:11-19`), refreshes before sending (`:39-41`), a 401 calls
  `handleUnauthorized` (`:31-33`, `unauthorized.ts:6-17`).
- Guard accepts a live JWT or a stored refresh token (`auth.guard.ts:6-15`).
- Login has `sanitizeReturnUrl` with a `/hub` fallback (`login.ts:10-20`) and maps 400
  and 401 to "Invalid credentials." (`:57-61`).
- Register mirrors the backend validators (`register.ts:21,52-69`), auto-logs in after
  registering (`:76-78`), maps 409 to a message (`:81`).
- Logouts land on `/welcome` (`app.ts:31-34`, `hub.ts:89-92`, `hub-strip.ts:50-53`).

### data-flow.md (API access, errors, actions, polling, profile names, push)

- No service layer. Components inject `HttpClient` and call relative `/api` URLs
  (27 files, for example `auction-list.ts:62`). DTOs in `core/api/models.ts` (352 lines).
- `toApiError` reads `{ error }`, fallback texts, parses `Retry-After` (`api-error.ts:9-52`).
- `actionState` allows one request in flight, failures become a notice
  (`action-state.ts:11-38`), used 20 times in `features/`.
- `startPolling` at `poll.ts:25-79`. `nextDelay` honours `Retry-After` on 429,
  otherwise backs off exponentially to 30 s on 0, 429 and 5xx (`:12-23`).
- Poll rhythm table, from the cited constants:
  auctions detail 2.5 s (`auction-detail.ts:23`), list 10 s (`auction-list.ts:37`),
  mine 10 s (`my-auctions.ts:15`), inventory 5 s (`inventory.ts:14`), wallet 5 s
  (`wallet.ts:13`), transfers 5 s and 10 s (`transfers.ts:23-24`), saga-driven views
  drop to 2 s while pending (loans `bank-rules.ts:3-8`, casino `casino-rules.ts:5-7`,
  pawnshop `pawnshop-rules.ts:12-19`), war detail 1 s or 2.5 s
  (`warehouse-rules.ts:75-77`), war list 5 s and invites 10 s
  (`warehouse-list.ts:15-16`), war history 10 s (`warehouse-history.ts:10`), game
  histories 10 s (`roulette.ts:21`, `blackjack.ts:19`), own profile 5 s
  (`own-profile.ts:18`), player 10 s plus "me" 5 s (`player-profile.ts:19-20`), HUD 5 s
  through a plain `setInterval` (`hud-data.ts:8,59`).
- Pollers stop on terminal states (`auction-detail.ts:117-126`,
  `warehouse-detail.ts:148-154`).
- Wallet and own profile retry a 404 every 1.5 s for 30 s during provisioning
  (`wallet.ts:14-15,33-41`, `own-profile.ts:56-63`).
- `ProfileDirectory` batches lookups per tick, 50 ids per request, retries a miss after
  30 s (`profile-directory.ts:6-7,54-65`), cleared on logout (`:24-30`).
- Push. `PushClient` uses `fetch` with a bearer token (`push-client.ts:85-88`), one
  stream per user (`:50-60`), dispatches events treating `connected` and `ping`
  specially (`:121-132`), reconnect policy `:134-161` with `failureOf` at `:169-184`,
  constants `:10-12`. Parser `sse.ts:7-44`. Only `App` starts the stream
  (`app.ts:21-28`). `refreshOn` skips the refresh while a poller backs off
  (`refresh-on.ts:30-64`), `idMatches` and `idIn` `:6-15`, topics `push-topics.ts:1-10`.
- Topic map, one row per subscriber: `auction-list.ts:69-70`, `auction-detail.ts:115-116`,
  `my-auctions.ts:31`, `wallet.ts:30`, `transfers.ts:105`, `bank.ts:97-98`,
  `casino.ts:36-37`, `roulette.ts:44`, `blackjack.ts:132`, `pawnshop.ts:85-86`,
  `warehouse-detail.ts:142-143`, `warehouse-list.ts:45`, `warehouse-history.ts:26`,
  `hud-data.ts:60`, `hub.ts:63-65`.

### navigation.md (routes, shell, street, hub)

- `app.routes.ts` has 23 entries, 21 lazy `loadComponent` routes, 16 behind
  `authGuard`. The 5 public ones are `auctions`, `auctions/:id`, `login`, `register`,
  `welcome`. `''` redirects by a function (`:7-11`), `**` to `auctions` (`:115`).
  Static segments before `:id` (`:16-29`, `:84-95`).
- Route params read from the `ActivatedRoute` snapshot (`auction-detail.ts:44`,
  `warehouse-detail.ts:39`, `player-profile.ts:30`), `?to=` the same way
  (`transfers.ts:54`), even though `withComponentInputBinding` is on (`app.config.ts:11`).
- Shell `app.html:1-26`: top bar, `<app-hub-strip />`, outlet. Bar hiding
  `styles.scss:41-47`.
- Strip shows on building pages (`hub-strip.ts:13-24`). Segments map to buildings in
  `hub-rules.ts:4-24`.
- Welcome `welcome.ts:12-20`, building paths and links `welcome-rules.ts:3-19`.
- Hub: HUD computed `hub.ts:40-50`, total funds `:52-55`, effects effect `:62-78`.
  `HudData` `hud-data.ts:23-70`. Meter `meter-rules.ts:11-30`, broadcast topics pair
  with the player's own wallet push (`:50-63`), `buildFx` `:105-114`, `playerXp`
  `hub-rules.ts:26-34`.

### auctions.md (list, detail, listing form, my auctions)

- List diffs each poll inside a `tap` (`auction-list.ts:61-64`).
- Fast bid `:87-108`, marks the row pending at the press, a failed POST clears only the
  pending bid with the same `placedAt` (`:102-104`). Rules `fastBidAmount`
  (`auction-rules.ts:70-72`, at least 5% above the price, rounded up to a whole dollar)
  and `fastBidBlock` (`:74-85`), timings `:87-91`, `HOLD_MS` 450
  (`pixel/auctions/fast-bid.ts:4`).
- Detail: pollers `auction-detail.ts:49-60`, bid precheck `:83-100`, a bid counts as
  confirmed once it appears in the bids list (`:68-81`, `auction-rules.ts:17-25`),
  20 s wait (`:24`).
- Listing form `create-auction.ts:72-80`, `endsOnUtc` `auction-rules.ts:27-40`, only
  Available items load (`:85-88`). Quick list `:116-139` using `QUICK_LIST` and
  `quickListing` (`auction-rules.ts:49-68`), submit `:141-161`, shared price rule
  `:163-168`, `now` refreshes every 15 s (`:24,83`).
- My auctions grouped by `auctionGroups` (`auction-rules.ts:8-15`, `my-auctions.ts:25-36`).
- Backdrop art loads with a dynamic import (`pixel/auctions/backdrop.ts:46`).

### inventory-and-wallet.md ("Your room", `hub-rules.ts:7-10`)

- Craft precheck needs three Available items of one rarity, none Legendary
  (`inventory.ts:33-41`), craft `:47-58`, sell `:60-65`.
- Pixel imports: workshop, shelf sort, drop-once, bench fit (`inventory.ts:18`), the
  workshop loads its scene with a dynamic import (`pixel/inventory/workshop.ts:29`).
- Wallet `wallet.ts:27-41`, desk dynamic import (`pixel/wallet/wallet-desk.ts:22`),
  level ladder `pixel/wallet/level-ladder.ts:1-25`.

### bank.md (bank and transfers, both host `app-bank-scene`)

- Bank `bank.ts:29-37,66-102`, `bank-rules.ts:3-43` including `OPEN_LOAN_STATUSES`
  `:10-15`.
- Transfers: pollers `transfers.ts:37-48`, POST `:97`, friends seed `:112`, precheck
  `transfers-rules.ts:3-14`.
- `ProfilePicker` debounces 300 ms, searches through the API (`profile-picker.ts:8,49-73`),
  queries gated by `profile-rules.ts:40-47`.

### casino.md (chips, roulette, blackjack)

- Chips `casino.ts:25-37,62,84`, prechecks and notices `casino-rules.ts:9-46`.
- Roulette holds the shown result until the scene has played it (`roulette.ts:118-136`),
  bet types `roulette-rules.ts:8-18`.
- Blackjack: pollers `blackjack.ts:31-39`, deal and actions `:102-120`, reconcile
  effect `:134-155`, lost hand restored from history `:156-166`, request hold and
  release `:169-190`. `cardLabel` `blackjack-rules.ts:4-9`, `RESULT_HOLD_MS`
  `casino-rules.ts:3`.
- Roulette scene contract: `rolling` host class and `settled` output
  (`pixel/casino/roulette-scene.ts:31,38,45-48`).

### pawnshop.md

- A 404 on the shop poll means "no shop yet" (`pawnshop.ts:32-42`). Wallet poll, buy,
  offers and pushes `:44-47,77-90`.
- Rules `pawnshop-rules.ts:12-61`: poll rhythm, payout rounding, the 2 s withdraw
  margin, the strict rarity ladder, the premises check.
- Sections `bot-section.ts:17-26`, `stock-section.ts:19,33`, scene dynamic import
  (`pixel/pawnshop/pawnshop-scene.ts:23`).

### warehouses.md

- List `warehouse-list.ts:27-35`, invite decline `:61-68`.
- Detail: rhythm `warehouse-detail.ts:44-50`, join precheck `:67-74` with
  `warehouse-rules.ts:15-32`.
- The client detects an entry fee the wallet rejected from its own join timestamp
  (`warehouse-detail.ts:76-82`, `warehouse-rules.ts:42-44`).
- Actions `:88-134`, raise rules `warehouse-rules.ts:46-73`.
- History and outcome `warehouse-history.ts:20-31`, `warehouse-rules.ts:5-13`, war
  scene dynamic import (`pixel/warehouse/war-scene.ts:26`).

### profiles.md

- Own profile `own-profile.ts:41-70`, sections `friends-section.ts:39-65`,
  `avatar-section.ts:39,46`, `social-links-section.ts:73`.
- XP bar reads the wallet from `HudData` (`profile-xp.ts:15-25`).
- Player profile `player-profile.ts:33-105`, relations `profile-rules.ts:5-11`.
- Mirrored limits `profile-rules.ts:13-47` and `social-links.ts:3-16`, card art dynamic
  import (`pixel/profiles/card-boot.ts:14`).

### design-system.md (tokens and stylesheets)

- `--u` and the `--m-*` tokens `pixel/street/_street-theme.scss:46-77`, four
  `@font-face` rules `:1-35`.
- `styles.scss:1-3` loads the theme and the door sheet, `:81` loads the skin.
- The skin uses one partial per concern (`pixel/skin/_skin.scss:1-22`).
- Lazy skins `angular.json:34-48` and `loadSkin` (`lazy-skin.ts:5-28`), pages stay
  hidden until their sheet loads (`_lazy.scss:1-11`), example caller
  `roulette-scene.ts:59`.
- Budgets as in README. Link `Frontend/CLAUDE.md:38-80` for pass rules instead of copying.

### canvas-scenes.md (canvas runtime)

- Boot chain: `canRunScene` (`street-boot.ts:24-28`) needs `matchMedia`,
  `IntersectionObserver` and a 2d context. `bootStreet` `:38-55`.
- `roomDeps` also needs `ResizeObserver` (`room-host.ts:13-21`),
  `prefersReducedMotion` `:23-25`, `RoomHost` pauses off screen and in hidden tabs
  (`:27-80`). RoomHost users: three casino scenes, the bank and pawnshop scenes, the
  wallet desk.
- File roles: `*-scene.ts` Angular host, `*-room.ts` canvas runtime with no Angular
  imports, `*-watch.ts` turns polls into steps, `*-stage.ts` sets staging host classes.
  Fifteen dynamic-import entry points (grep).
- `pix.ts:357-361` builds a text canvas at module load, which is why specs that stub
  the canvas call `vi.resetModules()`.

## 2. Stale or wrong claims in docs/en/frontend.md

1. `:39-61` views table has no `/hub` row (`app.routes.ts:106-110`, calling
   `hud-data.ts:39,47`), omits the `/` redirect function (`:7-11`) and the `**`
   redirect (`:115`).
2. `:56` warehouse list row omits the invite decline POST (`warehouse-list.ts:61-64`).
3. `:27` casino row omits `GET /api/casino/blackjack/hands`. The backend maps it
   (`CasinoEndpoints.cs:74`) and the client polls it (`blackjack.ts:37`). The page's
   own `:54` lists it.
4. `:79` WalletChanged row and the rest of the topic table omit `HudData`
   (`hud-data.ts:60`) and `Hub`, which subscribes to all six meter topics
   (`hub.ts:63-65`, `meter-rules.ts:30`).
5. `:71` "one `refreshOn` line per poller". `HudData` and `Hub` call `push.on`
   directly, and several pollers have no push hook at all (`warehouse-list.ts:32`,
   `roulette.ts:38`, `blackjack.ts:36`, `inventory.ts:24`, `own-profile.ts:41`,
   `player-profile.ts:33,46`).
6. `:9` "the poller backs off exponentially up to 30 s". The HUD poll is a plain
   `setInterval` (`hud-data.ts:59`) that swallows errors (`:41,49`), never backs off,
   ignores `Retry-After`.
7. `:87` "Ten features". There are 12 `*-rules.ts` files, the list misses
   `hub-rules.ts` and `meter-rules.ts`.
8. Missing facts: the gateway builds and serves the bundle with an `index.html`
   fallback (`compose.yaml:254`, `Dockerfile:1-11`, `server-common.conf:115`), the 404
   provisioning retry, pollers stopping on terminal states, the poll rhythms of own
   profile, player profile, my auctions and war history.
9. `:11` "Target design" framed as a plan, but every listed flow exists in `app.routes.ts`.

## 3. Proposed diagrams

No frontend diagram exists in `docs/diagrams/src/`. Proposals:

1. `frontend-navigation-01-route-map.mmd`: routes, guard, redirects, lazy loading, the
   building each segment maps to.
2. `frontend-session-01-token-refresh.mmd` (sequence): caller (timer or interceptor),
   SessionRefresher, Web Lock, localStorage, API, another tab. Shows the adopt path
   and the 400 path.
3. `frontend-data-flow-01-push-client-lifecycle.mmd` (state diagram): idle, streaming,
   backoff, stopped, transitions for 401, expiry, 429, 5xx, short streams.
4. `frontend-canvas-scenes-01-scene-boot.mmd`: scene component, guard chain, dynamic
   import, RoomHost observers, stage, the `settled` output, the page releasing its hold.

## 4. Contradictions with docs/en/ARCHITECTURE.md

1. `:25` "dev server outside Compose". Compose builds the gateway from `./Frontend` and
   serves the bundle (`compose.yaml:253-254`, `Frontend/Dockerfile:1-11`,
   `infrastructure.md:15`). ARCHITECTURE.md contradicts itself at `:298-299`.
2. `:16` "MVP views since 2026-11-10" is stale. The client has module views, the hub
   and the push client (`app.routes.ts`).
3. `architecture-01-system-context.mmd` labels the frontend "(dev server on :4200,
   /api proxied)". The production path, where the gateway serves it, is missing.
4. The CI section `:295-299` and `architecture-07-ci-pipeline.mmd` list no `frontend`
   job (ci.yml:99-113 defines one), nor the `bots` job.

## Links to update (each with its PL twin)

- Root `CLAUDE.md:18`, `Frontend/CLAUDE.md:4`, `Frontend/README.md:3-5`.
- `README.md:48` and `README.pl.md:48`.
- `docs/{en,pl}/README.md:15,41`, `infrastructure.md:164`, `VISION.md:100`,
  `ARCHITECTURE.md:25`.
- ADR-015 `:4` and ADR-016 `:4`.
- `DECISIONS.md:113,122` cite the "Views table" and the "What is missing" section, so
  they need new anchors.
- Leave the CHANGELOG entries' prose alone, they are historical (links may be repointed
  per the design's decision).

## Code observations, not changed

- `MAX_LEVEL` is duplicated in `hub-rules.ts:26` and `pixel/wallet/level-ladder.ts:1`.
- The route-param snapshots could keep a stale id when only the param changes, for
  example one profile linking to another. Assumption based on Angular's default
  component reuse, not checked at runtime.
