# CLAUDE.md

This file covers the Angular client in `Frontend/`. The backend reference is `Backend/CLAUDE.md`,
the API contract a client must handle is `docs/en/frontend/README.md` with `docs/en/backend/README.md`,
and the stack decision is `docs/en/adr/015-angular-frontend-stack.md`.

## Commands

All commands run from `Frontend/` through `npx ng`. Do not run the global `ng` from the home
directory: a stray `/home/bob/package.json` makes `ng version` report misleading data there.

```bash
npm ci                      # restore dependencies from package-lock.json
npx ng serve                # dev server on :4200, /api proxied to the gateway (proxy.conf.json)
npx ng build                # production build into dist/
npx ng test --watch=false   # Vitest unit tests (jsdom), single run
```

API calls need the backend stack: `./Infrastructure/secrets/gen-secrets.sh` once, then
`docker compose up -d --build` from the repository root (gateway on `http://localhost:8080`).
The `gateway` service builds `Frontend/Dockerfile`, nginx with the production bundle and an
`index.html` fallback, so `http://localhost:8080` serves the whole game and CI ships the same
image to production (`docs/en/deployment.md`).

## Stack

Angular 22 with the CLI defaults: standalone components, signals, zoneless change detection,
Vitest, plain SCSS (no component library) and Signal Forms. Under zoneless change detection a
plain class field mutated in a `subscribe` callback does not refresh the view; state that the
template reads belongs in a signal. New npm packages beyond the scaffold need the owner's
consent (ADR-015) outside the UI/UX pass. Styling follows the UI/UX pass section below.

## UI/UX pass

The pixel-art UI/UX pass runs on the `ui-ux` branch since 2026-11-17 (`docs/en/DECISIONS.md`). These
rules bind every change it makes.

- Existing templates keep every class name, element type and visible text that a spec selects or
  asserts. New styling hooks onto them or wraps markup in new presentational components.
- Existing `.ts` files keep their logic. They may gain imports and `imports` entries. The one
  exceptions are the auction list (`features/auctions/auction-list.ts` and `auction-rules.ts`),
  which gained the leader, outbid and fast bid logic on the owner's request of 2026-12-05, and the
  quick list in `features/auctions/create-auction.ts` and `auction-rules.ts` of 2026-12-06. The item
  picker of 2026-12-06 is a further owner-requested exception for `create-auction.ts`, which gained
  `pickerItems`, `pickItem`, `touchItem` and the private `applyOfficialPrice`.
- The look lives in new files under `src/app/pixel/`, apart from the logic in `core/` and
  `features/`. `pixel/street/` holds the canvas scenes, whose drawing modules import nothing from
  Angular. `pixel/<feature>/` holds the frame that a page of `features/<feature>/` wraps itself in,
  such as `pixel/auth/door-page.ts` for login and register and `pixel/welcome/street-page.ts` for
  the welcome page. Presentational components take inputs, emit outputs and inject no services.
- Code in `pixel/` imports nothing from `core/` or `features/`, and `features/` holds no
  stylesheet. A page imports from `pixel/` only the frames and components it puts in its template
  and the types they take. `features/auth/reveal-password.ts` stays with the login and register
  forms, because it flips the type of the password field.
- Pixels stay crisp. Sprites scale by whole numbers with `image-rendering: pixelated` and no
  smoothing.
- Motion animates `transform` and `opacity` or draws on a canvas, honours `prefers-reduced-motion`
  and pauses off screen.
- The specs run on jsdom, which has no canvas, `matchMedia` or `IntersectionObserver`. Code that
  needs them checks for them first and loads its art with a dynamic import behind that check.
- The Angular unit-test builder (`@angular/build`) runs Vitest with `isolate: false`, so the spec
  files of one worker share modules, and `pixel/street/pix.ts` binds its measuring 2d context once
  at module load (`pix.ts:358-361`). A spec that stubs the canvas therefore calls
  `vi.resetModules()` before its dynamic imports, as `pixel/street/hud.spec.ts` and the casino
  room specs do.
- Packages that give a better pixel-art result are allowed for this pass, each named with its
  reason. The pass is not bound by the plain-SCSS rule or the per-package consent of 2026-11-08
  (`docs/en/DECISIONS.md:107` and `:132`).
- Fonts and other new third-party assets are CC0, CC-BY or OFL only, self-hosted under `public/`
  and listed with source and licence in `CREDITS.md`.
- `/welcome`, `/login`, `/register` and `/hub` show no top bar. The street's buildings are the
  navigation and the door pages lead back to the street. `styles.scss` hides the bar with
  `body:has(app-welcome, app-door-page, app-hub) .topbar`, so renaming those selectors or that class
  brings the bar back. Any visitor on a page that belongs to a building gets the nav strip
  instead (logged out its back button leads to `/welcome`, and cash, level and Log out are
  hidden), and `body:has(app-hub-strip .strip) .topbar { display: none; }` swaps the bar for it.
  Four `:has` selectors in three groups decide what a full-frame pixel page shows. `styles.scss`
  holds the bar hide list and the strip swap rule. The skin exclusions sit in `pixel/skin/_base.scss`
  and in the `inside` mixin of `pixel/skin/_tools.scss`. A new full-frame page joins the hide list
  and the skin exclusions, and the strip swap rule must still match only where the strip renders.
- `pixel/hub/` holds the hub frame (`hub-page.*`) and the nav strip (`nav-strip.*`). `features/hub/`
  holds the page (`hub.ts`), `hub-rules.ts`, the `HudData` read-only adapter (`hud-data.ts`, polls
  the wallet and the profile every 5 s while logged in and refreshes the wallet on the
  `WalletChanged` push) and the strip wrapper (`hub-strip.ts`, mounted once in `app.html`). The
  billboard HUD is drawn by `pixel/street/hud.ts` behind `Scene.setHud`. Its cash line is
  `cashLine` (`hud.ts:22`), which prints up to two decimals, the same text as the strip's `number`
  pipe for every stored amount (the wallet keeps two decimals), and falls back to whole dollars
  when the line is wider than the paper. Its level tag is `hudTag` (`hud.ts:28`), which reads
  `TOP LEVEL` at `MAX_LEVEL` (100, from `pixel/wallet/level-ladder.ts`). The street reacts to
  money events through `meter-rules.ts` and the `fx` input. `Hub` listens to the topics in
  `METER_TOPICS` (the five rows of `TOPIC_RULES` plus `WalletChanged`) and diffs each new HUD
  state and the total funds (available plus locked) against the previous ones with `buildFx`, so a
  lock move plays nothing. `meterTopic` (`meter-rules.ts`) picks the topic that names the
  building, the newest one of the last six seconds. `WalletChanged` is never picked itself. The
  two topics every player receives, `AuctionListChanged` and `WarehouseChanged`, count only when
  the player's own `WalletChanged` came in the same six seconds, and `AuctionChanged` (every bid)
  is not a meter topic. A transfer sends no push, so it plays a wire at the bank, unless a casino,
  loan or pawnshop topic (which needs no pairing) falls in the window. A transfer also plays SOLD or
  YOU WON when the player's own bid lock sent `WalletChanged` (`PushRoutes.cs:43`) within six
  seconds and any auction start or end anywhere broadcast `AuctionListChanged` (`PushRoutes.cs:29`
  and `:34`) in the same window, because that pairs the topic. WAR ENTRY, LOAN, CHIPS and the
  PAWNSHOP payment reach the client as `WalletChanged` alone (`PushRoutes.cs:44`, `:47`, `:50` and
  `:52`), so they play as a wire unless a matching topic falls in the window. `Hub` passes the
  result down `HubPage` and `StreetScene` to `Scene.play` or `Scene.playLevelUp`. The scaling of the
  effects (coin and bill counts, spotlight threshold, level-up reward) lives in the constants and
  formulas of `meter-rules.ts`, while `scene.ts` owns the drawing and its timings. `StreetScene`
  takes a `label` input for the aria-label of its canvas, which defaults to the welcome text
  (`STREET_LABEL`, `street-scene.ts:20`), and `hub-page.html` passes its own. The billboard is
  inert on `/welcome` and a link only where `StreetScene` gets a `boardTip` input, which turns on
  the scene options `onBoardPick` and `onBoardHover` (`scene.ts`, `bindPointer`). `boardHit`
  (`city.ts`) tests the board before the buildings, so the check cashing roof under it never gets
  the click. While the pointer is over the board the scene draws the same gold outline the
  buildings get (`boardHover` flag, `boardOutline` sprite sized from `boardRect`). `hub-page.html` passes `boardTip="Your profile"` and re-emits `boardPicked`, `Hub`
  navigates to `/profile` in `openProfile`, and the hidden `nav.sr` has a `Profile` link. `/`
  redirects a logged-in player to `/hub` and everyone else to `/welcome` (`redirectTo` function in
  `app.routes.ts`), and `/hub` sits behind `authGuard`. Login and register land on `/hub` too,
  through the `sanitizeReturnUrl` fallback in `features/auth/login.ts` and the register navigation
  (owner decision of 2026-11-22). Every logout lands on `/welcome`, the top bar's in `app.ts:33`,
  `hub.ts:87` and the strip's in `hub-strip.ts:52`.
- The pixel fonts, the `--m-*` tokens and the default `--u: 3px` live in
  `src/app/pixel/street/_street-theme.scss`, which `styles.scss` loads once. Components use the
  tokens and declare no `@font-face`.
- The global stylesheet holds no width or height media query. Chromium re-creates the `@font-face`
  faces of a stylesheet whose viewport media query flips, which drops the loaded pixel fonts and
  lets a canvas redraw its text in a fallback font. Each page frame switches `--u` to 2px up to
  700 px in its own stylesheet, and the door frame also below 916 px of window height.
- The welcome street fits the window height. `pixel/street/street-fit.ts` keeps the width scale and
  cuts up to `MAX_SKY_ROWS` (14) sky rows above the billboard, and drops to a smaller scale only
  where the 640-column street still covers the window. The street frame measures the pitch with
  `appHeightProbe` and passes it to `<app-street-scene>` as `reserve`. `settle` in
  `street-scene.ts:97` also pins the `.scene` wrapper to the canvas height after every resize. The
  wrapper scrolls sideways (`overflow-x: auto`, `street-scene.scss:3`), so with a classic
  scrollbar its bar of about 10 px lies over the bottom of the canvas instead of adding to the page
  height. On `/welcome` that bottom is the road, on `/hub` it is the platform of the station band, and
  either loses those 10 px. Overlay scrollbars see no change.
- The sign text of the auction hall, the pawnshop and the bank is placed from the layout constants in
  `pixel/street/signs.ts`, which `city.ts` reads. The plates once clipped their text because the
  lines with a `$` or a comma are 6 rows tall in Tiny5, one more than the capitals the plates were
  cut for, and the pawnshop plate left 1 row below the text. Every line keeps `SIGN_MARGIN` (2) art
  px between its ink and the inner edge of its plate on all four sides. `SIGN_FITS` lists the lines
  with the ink sizes measured in Firefox, and `signs.spec.ts` checks the rule. A new sign line joins
  that table, and a changed font or text needs its ink size measured again.
  The `FOR LEASE` plate on the boarded pawnshop (`LEASE_PLATE`) is 48 by 17 art px, because the old
  32 by 13 plate was narrower than its 41 px line, and the graffiti tags moved below it.
- The pitch strip under the welcome street (`pixel/welcome/welcome-pitch.*`) lays the three calls to
  action out as a grid across the full strip width (5fr, 4fr and 3fr), each 32 `--u` tall. The two
  buttons take the press feel of the auction fast bid button (`pixel/skin/_lots.scss`), `Browse
  auctions` is a bordered block, and the lead runs the full width. Up to 900 px the buttons share one
  row and the link takes the next, up to 700 px all three stack. The strip is 197 px high at
  1906x917 (it was 237 px), so the street keeps scale 4 and shows all 180 rows instead of cutting
  10 sky rows, and at 1280x800 it keeps scale 3 with no cut.
- The two people on the left of the street talk through `CHAT` in `pixel/street/dialogue.ts`, 18
  exchanges of two lines per speaker. `scene.ts` picks the next one with `nextExchange`, at random
  and never the one just shown. A line is at most `MAX_LINE_W` (61) art px wide, the width of the
  longest original line, which keeps the bubble from `CORE_X + 1` inside the tenement span. The
  spec sums the Tiny5 advances measured in Firefox (`ADVANCE` in `dialogue.ts`), so a new
  character needs its advance added to that table.
- The street crowd draws from the pools in `pixel/street/crowd.ts`. `WALKER_POOL` holds 15 looks
  (the `PEOPLE` table of `scene.ts`, minus the picker with the cart and the two talkers) and
  `CAR_POOL` holds 9 kinds (`CARS` in `actors.ts`). `CROWD` keeps its counts. A walker or car gets
  a random look from `pickLook` when it is created and again each time it wraps around the world,
  and the pick skips every look on screen while the pool has a free one. The stroller and the dog
  are props (`PropKind`, `Walker.prop`), drawn beside the walker with the walk frame, and `propOf`
  maps the look to its prop. The demo scenes keep their fixed actors.
  A person sprite (`person` in `actors.ts`) is 31 rows tall with the figure starting at row
  `PERSON_Y` (4), so the mohawk and the beanie keep their top row and outline on the bob frames of
  a walk. The scene anchors it at `wk.y - PERSON_LIFT` (29), which keeps the feet on the same
  ground line as the old 28 row sprite, and `actors.spec.ts` checks that no look touches the top
  row. The crouch of a behaviour splits the sprite at row 20.
- Walkers start idle behaviours (`pixel/street/behaviours.ts`, driven by `Scene.stepAct` in
  `scene.ts`). Each walker draws a start time 15 to 40 s ahead and, once it has passed, asks
  `pickBehaviour` for one of eight behaviours that fit where it stands. The contextual ones weigh
  three times the generic ones. A behaviour holds the walker still for 3 to 12 s (the hail up to 18 s), one at a time,
  and then it walks on. The watch, the shoe and the coin fit anywhere. The window needs a
  storefront (`WINDOW_TEXT`), the wave needs a second free walker, the hail needs a taxi in the
  near lane that slows and stops at the kerb (`Vehicle.hail`, `taxiFactor`). The walker picks only a
  taxi whose `hailTime` (stop, hold and pull away) fits the 18 s, so the hail lasts until the taxi is released, the shoo needs the
  pigeons ahead and the sniff is the dog walker at the hydrant (`city.hydrant`). Walkers with a
  cart or stroller never start one, and nothing starts beside the two talkers, off screen or
  under reduced motion, where the loop does not run. `Scene.update` runs only the timers, and the
  poses come from the `idle` and `gesture` frames that `build` makes for every look.
- The street runs a day cycle and sky events (`pixel/street/daycycle.ts`, drawn by `Scene.drawBackLayer`
  and `Scene.drawNight`). `compose` bakes two layers, `back` (sky, skyline and the four filler
  buildings) and `bg` (the six storefronts, the billboard, the sidewalk and the road), so the
  loop can put the sky tint, the stars and the sky events between them. The cycle is 480 s long
  and starts at dusk on every load, which is the baked look with no tint. `tintAt` gives a tint over
  the sky and skyline (`sky`), a lighter one over everything else (`street`, with the billboard
  rectangle left out) and a `night` amount from 0 to 1. The baked sprites are never re-painted.
  At night windows light up one by one (`city.lights`, the unlit windows that `win` logs plus
  dots on the skyline), the stars and the lamp light pools fade in, the moon shows only from `night` 0.5 (`moonAlpha`) and the car beams
  brighten. The speech bubbles and the billboard HUD are drawn after all of it, so they stay untinted. One event at a time
  starts 45 to 120 s after the last (plane with a banner from `BANNERS`, helicopter, blimp, a
  flock of birds, and a shooting star only while `night` is at least 0.6). Events are drawn
  before `bg`, so buildings and the billboard hide them and nothing flies over the HUD. Under
  reduced motion the loop never runs, so the scene stays on the first dusk frame and no event
  starts. The loop pauses the cycle with the rest of the scene when the canvas is off screen
  or the tab is hidden.
- `/hub` fills the band under the road with a cutaway of a subway station. `hub-page.html` sets the
  boolean `underground` input of `app-street-scene`, which reaches `Scene` as the `underground`
  option, and `/welcome` does not set it, so its fit and canvas stay as they were. The band is drawn by
  the same canvas and loop as the street, so it scrolls sideways with it and needs no second
  wrapper. `Scene.resize` first runs `streetFit` as before, then `underRows` (`subway.ts`) turns the
  css height left in the budget into whole art rows at the street's css pixel size, and the canvas,
  the snap buffer and the pointer maths take `vh + under` rows. The street itself is clipped to its
  own `vh` rows in `drawWorld`, and the band is drawn after the HUD, bubbles and effects with no tint,
  so the station looks the same at every hour. `bandLayout` gives the cut and the station rows. The
  station shows from `MIN_BAND_ROWS` (36) rows, which is `MIN_STATION_ROWS` (32, the smallest car, the
  rows under it and the ceiling) plus a cut of at least `MIN_CUT` (4), and it stops growing at
  `STATION_ROWS` (44), so the rows above go to the cut of soil and pipes and the station always sits
  on the bottom. Below 36 rows only the cut shows, at 0 rows
  nothing. The pure rules are in `subway.ts` (rows, layout, stairs, the train schedule, tubes,
  poster, idle moves, paths), the sprites in `subway-art.ts` (`bandArt` bakes the soil, pipes,
  station, the stair treads and the `front` canvas with the platform strip for one row count,
  `trainArt` the car and its door stages) and the
  runtime in `subway-scene.ts` (`Subway`, which `Scene.update` steps and `Scene.drawWorld` draws). A
  run starts 40 to 90 s after the last one (`nextStart`), one train at a time because the gap is
  longer than any run, and is a stop (7 s in, 8 s dwell with the doors open from 1 to 2 s and shut
  again from 6 to 7 s, 7 s out) or, one run in five, a pass through of 5 s with the doors shut. The car
  fills the station up to the ceiling (`carRows`, at most `CAR_ROWS` 36, about 1.3 people tall, from
  a station of 42 rows). Below that it shrinks to 27 rows at the 1906x917 band of 37 rows, about one
  person tall, because the station has no more room. Its windows sit at head height, its doors are
  14 columns wide, and the platform strip is drawn over its lowest 4 rows so the train sits below
  the platform edge. When the doors open
  one to three waiting people board and one to three step off and climb a stair. Two to five
  people wait on the platform with idle turns, shuffles and watch checks. The walker looks come
  from `WALKER_POOL` without the looks that carry a prop (`propOf`, `STATION_POOL` in `scene.ts`),
  because the station draws no prop, and the frames come from the scene's own `frames` and `poses`.
  Each stair (`stairs` in `subway.ts`) starts at band row 0 under the pavement and reaches the
  platform in flights of at most `FLIGHT_MAX` (24) rows with a landing between them, so at every band
  height people walk down from the street clip and up into it. `Subway` keeps its `folk` list and
  sorts it in place, filters it only when someone left, and draws through methods with no per-frame
  closures. Under reduced motion
  `Subway` is built `calm`, so the loop never steps it and it shows the parked train, the
  first poster and lit tubes. The band pauses with the rest of the scene. It has no click targets,
  because the pointer test only matches buildings above `GROUND`.
  The three wall signs (`SIGN_AT` in `subway.ts`, the name plate in the middle, `WATCH YOUR STEP` 108
  columns left and the rotating poster 107 right) are 11 rows tall (`SUBWAY_PLATE` in `signs.ts`),
  keep `SIGN_MARGIN` around every line like the street signs, and their lines have rows in
  `SIGN_FITS`. The stairs stay clear of the plates sideways, and waiting spots and shuffles stay
  within `SPOT_RANGE` (104) columns of the middle and outside the `SIGN_KEEP` zones (`pickSpot`,
  `shuffleTarget`), so no head covers a sign and every waiter is near a door while it is open.
  The hidden `.sr` paragraph and nav of `hub-page.html` used to sit at their static position at the
  end of the section and stretched the page by 17 px once the band filled the window, so Chromium
  showed a vertical scroll at 400x900. `.sr` in `hub-page.scss` now has `top: 0` and `left: 0`, which
  puts the 1 px boxes at the top of the page.
- A wrapper component cannot style content projected into it, because emulated encapsulation
  scopes its styles to its own template. The door pages therefore style the projected login and
  register forms from the global partial `src/app/pixel/auth/_door-sheet.scss`, with every rule
  under `app-door-page`. The street frame needs no such partial, because it renders the hidden
  building links itself from its `links` and `paths` inputs.
- Firefox keeps a text field at least as tall as the normal line height of its font and ignores a
  smaller `line-height`, so the door sheet inputs set `height: calc(27px + var(--u) * 6)`. Without
  it every field grows by about 5 px in Firefox and /register scrolls at 1906x917.
- Firefox draws a native calendar icon inside `input[type='date']` that no pseudo-element reaches,
  and it stays under `appearance` and `-moz-appearance` too, so the door sheet cannot restyle it
  the way it restyles `::-webkit-calendar-picker-indicator`. Inside
  `@supports (-moz-appearance: none)` it covers the icon instead with
  `label:has(> input[type='date'])::after`, a 24 px box that paints `calendar.png` on the field
  colour (plain, focused and error), with `pointer-events: none` so the click still reaches the
  native button. Its offsets follow `--u`. The rule needs the wrapping `label` that
  `register.html` has.
- The inner pages, everything but `/welcome`, `/login`, `/register` and `/hub`, get their look from
  the global skin in `src/app/pixel/skin/` (`_skin.scss` uses one partial per concern), which
  `styles.scss` loads as its last line through `meta.load-css`. A page skin that would push the
  initial bundle over its 500 kB warning lives in its own entry instead, listed in `angular.json`
  `styles` with `"inject": false` and a `bundleName`, so the build emits it under that plain name
  (`outputHashing: all` leaves a `bundleName` entry unhashed, checked on the pawnshop skin) outside
  the initial total. The page's own pixel component loads it with `loadSkin(doc, name)`
  (`pixel/skin/lazy-skin.ts`), which appends one `<link rel="stylesheet" href="<name>.css">` per
  name, never twice, resolves on load and on error and puts the class `lazy-skin-failed` on `html`
  when the sheet fails. To avoid an unstyled flash the global skin hides the page host
  (`_lazy.scss`, `:root:not(.lazy-skin-failed) app-pawnshop { visibility: hidden }`) and the lazy
  sheet shows it again with the same selector as its last rule, so the page appears styled on the
  first visit and a failed sheet still shows the page. The pawnshop is the first such page
  (`pawnshop-skin.scss` uses `_pawnshop.scss`, `_pawnshop-board.scss`, `_pawnshop-shop.scss` and
  `_pawnshop-stock.scss`, and `app-pawnshop-scene` loads it). The bank is the second one
  (`bank-skin.scss` uses `_bank-window.scss`, `_bank-offers.scss` and `_bank-loans.scss`, and
  `app-bank-scene` loads it). The casino is the third one (`casino-skin.scss` uses
  `_casino-window.scss`, `_casino-cage.scss`, `_casino-roulette.scss` and
  `_casino-blackjack.scss`, and the three casino scenes load it). The pages share the CSS-free kit
  `_counter-kit.scss`, whose mixins are `chunky` (the button, with a stretch flag, colour
  parameters and a focus ring colour), `stamp` (the rotated ink stamp), `stamped-note`,
  `sign-plate` (the riveted `h3` sign) and `sticky-window` (the size container and the two column
  sticky rule). The built `pawnshop-skin.css` and `bank-skin.css`
  were byte-identical before and after the kit was extracted. The bank scene also sits on
  `/transfers`, so the sheet loads there too and stays inert, because it hides and styles only `app-bank`, and `/transfers` keeps the global
  `_bank.scss` look. A new lazy page skin needs its own
  entry, its own hide rule and its own `loadSkin` call, and its rules come after every global
  partial in the cascade. The entry compiles on its own, so anything its partials `@use` that
  emits CSS is emitted again in it. They may therefore use only mixin kits that emit no CSS
  (`_panel-kit.scss` holds the `panel` and `row-list` mixins, `_panels.scss` uses and forwards it,
  and `_tools.scss` emits nothing). A lazy sheet also stays in `head` after the page is left and
  comes last in the cascade, so every rule in it is scoped to its page (the built `casino-skin.css`
  was checked to hold no selector without `app-casino`, `app-roulette` or `app-blackjack`). The `tools.page(host)`
  mixin wraps a partial in `tools.inside` plus the page host (`app-pawnshop`), and the few rules
  that cannot nest (`main:has(> app-pawnshop)`, the `pawnshop` container rule and the `staging`
  hide rule) start with the host themselves. The built `pawnshop-skin.css` was checked to hold no
  selector without `app-pawnshop`, `app-bot-section` or `app-stock-section`. Every skin rule sits under
  `body:not(:has(app-welcome, app-door-page, app-hub))` through the `tools.inside` mixin, except two
  rules that sit on `:root` because the viewport scrollbar reads the root element. They are the
  `color-scheme` rule (`_base.scss:3-5`, for the scrollbar colours) and the wallet's
  `scrollbar-gutter: stable` (`_wallet.scss:260-262`, for its gutter).
  The wrapper adds two type selectors, so the skin beats the old base rules at `styles.scss:5-75`
  by specificity, not by order. A later rule overrides the skin only when it reaches that
  specificity, for example `body main button` against the skin's `button`. The skin hooks only onto
  elements and classes the templates already have, so a new page gets the look without a template
  change and the three frame pages stay untouched. The exception is the item templates, the war
  page, the three casino pages, the bank and transfers pages, the pawnshop page, the auction detail
  and my auctions pages, the own and player profile pages with their friends and social links
  sections and the warehouse list, my wars and wallet pages, which gained these hooks for the item
  tiles, the shelf, the war scene, the casino scenes, the bank scene, the pawnshop scene, the
  auction extras, the player card with its binder, slips and stickers, the storage yard and the
  wallet desk, styled by `_hall.scss`, `_forms.scss`, `_inventory.scss`, `_workshop.scss`,
  `_war.scss`, `_casino.scss`, `_bank.scss`, `_bank-window.scss`, `_bank-offers.scss`,
  `_bank-loans.scss`, `_casino-window.scss`, `_casino-cage.scss`, `_casino-roulette.scss`,
  `_casino-blackjack.scss`, `_pawnshop.scss`, `_pawnshop-board.scss`, `_pawnshop-shop.scss`,
  `_pawnshop-stock.scss`, `_auction.scss`, `_lots.scss`, `_profiles.scss`, `_player-card.scss`,
  `_warehouses.scss` and `_wallet.scss`.
  - `auction-list.html` starts with `<app-hall-nav>`. Its old link paragraph stays in the markup, but
    `_lots.scss` hides it (`app-auction-list > h2 + p`), because the hall nav repeats its links. Each
    row is a lot card. The header row has a `Leader` column after `Current price`. The `tr` carries
    `data-lead` (`me` on a lot the user leads), `data-own` (`true` on the user's own lot),
    `data-hit` and `data-won` (`a` or `b`, flipped for each moment) and `data-outbid` (`true`). The
    price cell is `td.price` with an `app-price-bump`, the leader cell is `td.leader` with a `span`
    (`span.you` for `You`), the last cell is `td.act` with `<app-fast-bid>` before the `View` link,
    and the item tile has `size="lot"`. The rarity and countdown cells have no class, and the skin
    finds them with `td:has(> .rarity)` and `td:has(> app-countdown)`. The countdowns keep their
    `data-left` bands and the Legendary tiles their edge from `_hall.scss`.
  - The list logic lives in `auction-list.ts` and the pure rules in `auction-rules.ts`
    (`fastBidAmount`, `fastBidBlock`, `settleFastBid`, `fastBidNote`, `outbidBetween`,
    `leaderIds` and the constants `FAST_CONFIRM_MS` 20000, `NOTE_MS` 4000, `HIT_MS`
    1400, `WON_MS` 900 and `OUTBID_MS` 90000). The component refreshes on `AuctionListChanged` and
    on `AuctionChanged` (every bid, once more after `AUCTION_SETTLE_MS`), asks `ProfileDirectory`
    for the names of the leaders in the poll's `tap`, and diffs each poll with the previous one in
    that same `tap`, so two quick responses never merge. The first poll is the baseline and plays
    nothing. A fast bid marks its row pending when the hold completes, not when the POST succeeds,
    posts `{ amount }` to `/api/auctions/{id}/bid` and settles on the next polls. The `fire` of
    `app-fast-bid` is the only caller. A fast bid is confirmed when the user leads at exactly its
    amount, moved when another user leads at or above it, and not confirmed after
    `FAST_CONFIRM_MS`, and that timer forces the timeout, so a pending bid never waits for the
    next poll. A failed POST clears only the pending bid it belongs to (the same `placedAt`).
    `data-outbid` is set by a poll that takes the lead from the user and cleared by a timer after
    `OUTBID_MS`, by a poll that shows the user leading the lot again and by a confirmed fast bid.
    The label of the button is `Bid back` only while the mark is set and the user does not lead. The moments are `a` or `b`
    on purpose, so a second one restarts the animation. `app-price-bump` sits in `td.price` and
    prints `deltaText`, so the tag reads `+5` and not `+$5`.
  - `_lots.scss` turns the list table into the card grid (`repeat(auto-fill, minmax(min(100%,
    260px), 1fr))`), and keeps the header row for assistive tech clipped to 1 px. The cells are
    ordered with `order`, because the DOM order is lot, rarity, price, leader, ends and action.
    Three traps. The entrance animation `x-drop` of `_alive.scss:13` has specificity (0,2,4), so
    the hit rule lists `x-drop` again next to the shake and repeats `[data-hit]` to outrank it
    (a rule that only replaced it would also make the card drop in again when the attribute
    leaves). The `font` of the cells sits in the plain `td` rule and not in the `:hover` one,
    because a `:hover` rule outranks `td.lot`. The `tr` pseudo-elements are the flash and glow
    overlay (`::after`, opacity only) and the `OUTBID` stamp (`::before`), and `td.price::after` is
    the coin burst, so the glow is never an animated `box-shadow`. The `Price`, `Ends in` and `Leader` labels
    and the `Outbid` and `Your lot` chips on the leader strip are drawn with `content`, and the
    `$` of the price too, so the price cell is a flex row to keep the whitespace of the template
    out of the digits.
  - `auction-detail.html`, `create-auction.html` and `my-auctions.html` also start with
    `<app-hall-nav>`. The detail page and the listing form follow it with
    `<p class="back"><a routerLink="/auctions">Back to all lots</a></p>`, which `_lots.scss` draws
    with a `<` before it. The list and the detail page pass `session.isLoggedIn()` as `signedIn`, and
    the listing form and my auctions pass `true`, because both routes sit behind `authGuard`.
  - `my-auctions.html` has `td.lot` and `span.lot-row` in both tables, and no `.rarity`. Both
    tables also have `span.status[data-status]` in the status cell, and the finished table has
    `app-end-stamp` inside `span.lot-row`.
  - `auction-detail.html` has `td.lot`, `span.lot-row`, `.rarity` and `tr.leading`, the only auction
    template with the leading row. It also has `<app-auction-backdrop>` right after the `h2` with
    the `auction`, `bids`, `me` and `labelOf` inputs, `span.status[data-status]` in the status cell,
    `app-end-stamp` inside `span.lot-row`, `app-price-bump` inside `td.current-price` and
    `app-extension-tag` after the countdown. The `p.error` of the bid reason gets the class `hint`
    through `[class.hint]="!bidAmount()"`. A bidder label that is not a link sits in a `span`,
    which gets the class `you` only on your own bids. None of these adds text to a cell.
  - `warehouse-detail.html` (the manifest) and `stock-section.html` have `td.lot`, `span.lot-row`
    and `.rarity`.
  - `warehouse-detail.html` also has four war scene additions: the `<app-war-scene>` element,
    `p.stake` on the current price paragraph, `div.budget` (a progress bar with one inner `span`)
    and `p.heads` on the players paragraph. `_war.scss` styles the scene, `p.stake` and
    `div.budget`, and `p.heads` is an unstyled hook. The skin keys on the component's
    host. It gets the class `lit` when the door reveal of a settlement fires, which is at once under
    reduced motion. It gets it at once too when the page loads on a settled war or when no scene runs,
    and at the latest 4000 ms after a settlement the scene plays. A war that is not settled stays unlit.
    The host gets the attribute `data-wide="true"` when `window.innerWidth` is at least 1200. The
    attribute stands in for a width media query, which the global stylesheet may not hold.
  - `pawnshop.html` has `.rarity` on the tier table and `<app-pawnshop-scene>` right after the `h2`,
    with the `shop`, `offers`, `upgrades` and `canBuy` inputs. `_pawnshop.scss` frames the scene
    host like the bank scene, a bordered `.room` that scrolls sideways inside itself around a
    pixelated `canvas.scene`. The `.room` is at most 1008 px wide (the 960 px scene plus a 24 px
    frame on each side) and centred, so the room runs at scale 2 (400 px tall, 448 px framed) and
    never larger. The frame is `public/pixel/pawnshop/window-frame.png`, a 36 by 36 art px 9-slice
    (12 art px corners and edges) painted with the `pix.ts` ramps (`deskwood` for the stained wood
    with a lighter top and left edge and a dark bottom and right edge, `gunmetal` for the steel
    corner brackets with three rivets, and a 1 art px inner shadow line against the scene). It is
    applied as `border: 24px solid transparent` with `border-image: url(...) 12 / 24px repeat` and
    `image-rendering: pixelated`, so one art px is 2 css px (`repeat` keeps every edge tile at that
    size, `round` would squeeze the tiles off whole pixels). The generator is a one-off script
    outside the app (`.superpowers/ui/fixes-2026-12-06/pawnshop/frame.mjs`, it bundles `pix.ts` with
    the existing esbuild and draws in Playwright's Chromium), and only the PNG is committed. The
    `main` holding `app-pawnshop` is the size container `pawnshop`, and from 1550 px `app-pawnshop`
    becomes two columns like roulette, the panels on the left and the scene on the right. The scene
    host spans every row and is `position: sticky` with `top: max(0px, round(down, calc(50vh -
    224px), 1px))`, so the framed window stays in the vertical middle of the viewport while the left
    column scrolls, down to the last screen of the page (the rounding keeps the window top on whole
    pixels, and `0px` takes over when the window is taller than the viewport). That `main` gets
    `overflow-x: clip`, because `main:has(table)` in `_tables.scss` would otherwise make it a
    scrolling ancestor and switch the stickiness off, as on the war page.
    The premises paragraph has the class `premises-terms` and the funds paragraph `funds`, and
    `_pawnshop-board.scss` dresses them as a `FOR SALE` deed plate and a receipt strip. Every label
    the pawnshop partials draw with CSS `content` uses the alt text form (`content: 'Every' / ''`),
    so a screen reader does not read it twice. `table.tiers` is a cork board of hire cards, one per
    tier row (grid of 220 px cards, header row clipped to 1 px like `_lots.scss`). The `td`s carry
    the classes `tier-name`, `tier-rarity`, `tier-price`, `tier-every` and `tier-payout`, and the
    rules key on them. A Legendary card gets the gold edge of `_hall.scss` with its own `pawn-edge`
    pulse. The cork texture is `public/pixel/pawnshop/cork.png`. The card, chip, tag, line and button
    rules are shared between the tier rows, the stock tickets and the upgrade cards through `:is()`
    lists built from the Sass variables at the top of `_pawnshop-board.scss`, because every rule of
    the skin repeats the long `tools.inside` prefix and the initial bundle sits near its 500 kB
    warning. The `chunky` buttons (`button.buy-premises`, `button.buy-bot`, `button.withdraw`) are
    the gold button of the fast bid family with their own `:focus-visible` ring, an ink outline over
    a taxi ring, because the global taxi outline is invisible on paper and gold.
    `_pawnshop-shop.scss` holds the rest of the premises and bot look. `app-pawnshop > h3` is a
    wooden shop sign and the notes `p.shop-active`, `p.payment-pending`, `p.shop-rejection`,
    `p.shop-notice`, `p.bot-pending`, `p.bot-rejection`, `p.bot-notice` and `p.stock-notice` are
    double framed stamps. `bot-section.html` gained spans so the badge can be styled. `p.bot-current`
    holds `.bot-name`, a `.rarity` chip with `data-rarity`, `.bot-every` and `.bot-payout`, and each
    upgrade `li` holds `.up-name`, a `.rarity` chip and `.up-price`. The loose words and
    punctuation between those spans stay in the DOM and are hidden with `font-size: 0` on the
    parent, the same trick `_links.scss` uses for the ` · ` separators, so the text content of
    both is unchanged. The `.next-spawn` span starts with a space, so the text still reads
    `payout rate 0.62 — next spawn in ...`. It is an LED line, and `p.bot-none` an empty badge slot.
    The upgrade `li` is a grid whose button row sits at the card foot, and its loose text nodes
    become zero size grid items in the empty row and the implicit rows after it.
    `stock-section.html` gained `[attr.data-status]="item.status"` on each `tr` and the `td` classes
    `stock-rarity`, `stock-price`, `stock-payout`, `stock-status`, `stock-sells` and `stock-act`
    (the item cell keeps `lot`). `_pawnshop-stock.scss` turns `table.stock` into a grid of pawn
    tickets (240 px, header row clipped to 1 px). The item tile and name sit on a band
    in the rarity colour under a perforated top edge and a string hole, `InStock` reads as an
    `Open ticket` chip (the cell text is hidden with `font-size: 0`), `Sold` and `Withdrawn` keep
    their text as a tilted stamp, the sells cell is a countdown line (a date line labelled
    `Closed` once resolved) and `button.withdraw` is a `chunky` button with `span.withdraw-problem`
    as a small note under it.
  - `create-auction.html` has `app-item-preview` in the listing form and `<app-storeroom>` after the form, and after the `No available items` paragraph when there are none.
  - The listing form is one centred column. `_forms.scss` gives `app-create-auction form:has(app-item-preview)` a `max-width` of 440px with auto side margins, centres the preview in it and pulls a `p.error` up under its label, so an error appearing or clearing moves nothing sideways. The two-column rules of `_auction.scss` (`form > button[type='submit']` with `grid-column: 2`) sit under `app-auction-detail` and never reach this form.
  - `create-auction.html` has `(change)="onItemChange($event)"` on the item select. `onItemChange` reads the value from the event target and, for an item of `items()`, writes its `officialPrice` into the starting price. A typed price stays until the item changes again, and the empty option changes nothing. It is a handler and not an effect on purpose, because an effect would run after a price typed in the same tick and overwrite it.
  - `create-auction.html` has `<app-price-stepper>` right after the starting price label, not inside it, so the label text keeps naming the input only. `pixel/auctions/price-stepper.*` is a presentational component with the inputs `value` and `min` (1) and the output `change`, which `CreateAuction.setPrice` writes into the model. It has a pixel `-` and `+` button with the `aria-label`s `Lower the price` and `Raise the price`. A press steps by 1 at once, a hold repeats after `REPEAT_DELAY_MS` (400) every `REPEAT_EVERY_MS` (100), and `stepSize` (`price-stepper.ts`) gives 1 for the first 1.5 s, 10 up to 3 s and 100 after that. The value never drops below `min`, and the lower button is `aria-disabled` at the floor. Space and Enter press the focused button and holding the key repeats on the same timer (key repeat events are ignored). Only the button that started a hold can stop it, because a click moves focus and the old button's `blur` fires after the new one's `pointerdown`. The skin gives the host a zero height row of the form grid and gives the label before it a negative bottom margin of one grid gap, so the row starts at the bottom edge of the field (`_forms.scss`), and the buttons sit bottom aligned at the right end of the input. The same file hides the native spinners of `input[type='number']` under `app-create-auction` with `appearance: textfield` and the webkit spin pseudo-elements. Reduced motion turns off only the press transition.
  - `create-auction.html` has `<app-date-picker>` right after the `Ends on` label, with `[value]` (the `datetime-local` string of `endsOn`), `[now]` and `(change)`, which `CreateAuction.setEnds` writes into the model. `now` is a signal the page refreshes every 15 s, so the quick buttons never count from a stale clock. The input stays and typing still works. The skin hides Chromium's `::-webkit-calendar-picker-indicator` and the new calendar button covers Firefox's native icon, which no pseudo-element reaches (the button is 36 px wide at least and sits over the icon's place, so the input gets no extra right padding, which would only move the native icon left). `pixel/auctions/date-picker.*` is a presentational component that injects only `ElementRef` and `Injector`. Its button opens a `role=dialog` popover under the field with a month header, a Monday first grid of 42 days (`monthGrid`), hour (step 1) and minute (step 5) fields with `-` and `+` buttons, the quick ends `+1 h`, `+6 h`, `+24 h` and `+3 d` counted from `now`, and `Done`. `calendar-rules.ts` holds the pure rules. `MIN_LEAD_MS` and `MAX_LEAD_MS` there mirror `auction-rules.ts`, because `pixel/` may not import from `features/`. A day is pickable when any moment of it lies between the lowest pickable moment (`now` plus `CLAMP_LEAD_MS`, two minutes, rounded up to the minute) and 30 days from `now` (`isDayAllowed`), otherwise it is `aria-disabled` and ignores presses. A picked moment is clamped into the same window (`clampToWindow`, so the submit check of one minute still passes a minute later). The hour and minute buttons move the picked moment itself by 60 or 5 minutes, so a step carries over into the next hour or day, and clamp the result. A day button carries the full date as its `aria-label` (for example `Monday, 7 December 2026`), the picked day has `aria-current="date"` and the today ring is visual only. Out-of-month days keep a dimmer text colour, and only `aria-disabled` days get the dark look. Keyboard focus on a day is a wide light outline, apart from the gold today ring. The output is `toLocalInput`, `YYYY-MM-DDTHH:mm`. Only one day is in the tab order (roving `tabindex`). The arrow keys move the focused day by 1 or 7 and turn the month page when they leave it, Enter picks the focused day and Space or a click picks through the native button. The popover closes on `Done` and Escape (focus returns to the calendar button) and on a `pointerdown` outside the host (a `document:pointerdown` host listener). A `focusout` host handler also closes it without moving focus when focus goes to an element outside the host. A null `relatedTarget` is decided after a tick by the active element, so a day button replaced by a month turn or a window blur keeps it open. The dialog has `tabindex="-1"`, so a press on its non-focusable parts keeps focus inside. It traps nothing. Opening scrolls the popover into view. The skin gives the host a zero height row like the stepper, and the `<style>` element Angular puts before it in the dev build is allowed for in the `label:has(+ ...)` selectors of `_forms.scss`.
  - `pixel/auctions/item-picker.*` is a presentational pixel item picker with the inputs `items` (`PickerItem` with `itemId`, `name`, `rarity` and `officialPrice`, its own type because `pixel/` imports nothing from `features/`), `value` (the picked id or `''`) and `label` (the accessible name, default `Item`) and the outputs `change` (the picked id, not emitted when the picked item is chosen again) and `closed` (every time the list closes, for any reason, and when focus leaves the host while the list is shut, so a tab past the bar touches the field as a blur of the old select did). It injects only `ElementRef` and `Injector`. The bar is a `button` with `role=combobox`, `aria-haspopup=listbox`, `aria-expanded`, `aria-controls` (set only while open) and `aria-activedescendant`, and shows the `app-item-tile` (size `row`), the name, a `.rarity` chip (the global skin rule of `_hall.scss` colours it by `data-rarity`) and `$` with the official price, or a dashed empty slot and `Choose an item`, and a pixel chevron (inline SVG of whole squares). The popover is a `role=listbox` with one `role=option` row per item under the bar, one `--u` wider than the host on each side so it fully covers the labels below it, scrolling inside itself past about six rows (`max-height` of six rows, at most 70vh) and holding the picked row marked with a gold edge and `aria-selected`. The keys follow the APG select-only combobox. Down, Up, Home, End and typeahead (a repeated letter cycles, a longer prefix narrows, the buffer resets after 600 ms) move the active option and open a closed list, Enter and Space pick and close, Escape closes without picking and Tab picks the active option, closes and lets focus move on. Focus never leaves the bar, so a `mousedown` on the list is `preventDefault`ed. A `pointerdown` outside the host and a `focusout` to an outside element close the list (or only report `closed` when it is shut), and a null `relatedTarget` is decided after a tick by the active element, as in the date picker. The `keyup` of Space is `preventDefault`ed so Firefox does not click the bar again after the key pick. Opening scrolls the whole popover into view with `block: 'nearest'`, then the active row inside it. The only motion is the chevron turn, under `prefers-reduced-motion: no-preference`.
  - `create-auction.html` has `<app-item-picker>` right after the `Item` label, not inside it, because a press on a row inside a label would activate the label's first control again and click the bar. It takes `[items]` (`pickerItems`, the available items mapped like `shelf`), `[value]` (the `itemId` of the model), `(change)` (`pickItem`, which writes the id into the model and sets the starting price to the official price) and `(closed)` (`touchItem`, which calls `markAsTouched()` on the `itemId` field, so `Pick an item to list.` shows after a close without a pick, as it did on a blur of the select). `pickItem` and `onItemChange` share the private `applyOfficialPrice`, so the price rule lives once. The form has `novalidate`, because `FormField` writes the native `required` onto the hidden select and the browser would otherwise cancel the submit and focus it, so the error text never showed. The native `<select>` keeps its element, binding and options and gains `tabindex="-1"` and `aria-hidden="true"`. `_forms.scss` clips it to 1px (`clip-path: inset(50%)`, absolute, not `display: none`) and gives its label `pointer-events: none`, both only for the label that is followed by the picker (`label:has(+ app-item-picker)`, and the `+ style +` variant of the dev build), so a future select in the form stays visible, so a press on the label text does not focus the hidden select. The label also gets a bottom margin of minus `--u` times 3, which leaves `--u` times 2 between the label text and the picker bar. The popover overlays the fields below it.
  - The quick list rules are `QUICK_LIST` (`shop-price` 100% for 60 min, `quick-flip` 80% for 15 min
    and `long-haul` 120% for 1440 min, each with `id`, `label`, `factor` and `minutes`) and the pure
    `quickListing(preset, officialPrice, now)` in `auction-rules.ts`, which returns the starting price
    (`Math.max(1, Math.round(officialPrice * factor))`) and the end as an ISO UTC string. The
    backend only needs a price above zero and an end between one minute and 30 days from now.
    `CreateAuction.quickList(itemId, presetId)` posts the same body as `submitForm`, shares its
    `pending` signal, reports a failure in its own `quickError` signal and not in the form's `error`,
    does nothing while `pending` is set or when the item or preset is unknown, and navigates to the
    new auction on success.
  - `pixel/storeroom/hold-button.*` is `app-hold-button`, the hold-to-press button of the quick
    list. It is a sibling of `app-fast-bid` and not a reuse, because the fast bid has its `+5%` tag,
    its `Locking funds` text and its `Keep holding to bid.` note fixed in its template and `.ts`,
    which the quick list may not change. It takes `label`, `detail`, `pending`, `disabled` and
    `describedBy` (the id its `aria-describedby` points at), emits
    `fire` after `HOLD_MS` and imports `HOLD_MS` and `HINT_MS` from `pixel/auctions/fast-bid.ts`. An
    early release shows `Keep holding` in the label for `HINT_MS`, and a `pending` or `disabled`
    button is `aria-disabled` and never starts a hold.
  - `pixel/storeroom/` holds `app-storeroom` (`storeroom.*`), the back room under the listing form. It
    takes `items` (`StoreroomItem` with the preset prices the page computes through `quickPrice`),
    `presets`, `pending` and `message`, emits `pick` with `{ itemId, presetId }` and injects nothing.
    `CreateAuction` maps its items to `shelf()` and calls `quickList` from `onPick`. The `message`
    is the page's `quickError` signal, so a form error never shows over the lamp and a failed quick
    list shows once, as `p.note` on the room. Each board carries a `Hold to list` caption
    (`p.hold-note`, a unique id per item) that its three buttons reference with `aria-describedby`. The room is a `div[role=region]` and not a `section`, because the skin pads every
    `main section` as a panel. `storeroom-layout.ts` (`roomLayout`) is the pure geometry in art px,
    where `--u` is the scale. It gives the slots per row (slots at least `SLOT_MIN_PX` 248 wide
    after rounding up to whole art px, so `perRow` comes from `ceil(248 / scale)` art px),
    the rows (the item rows, or enough empty rows to reach the viewport bottom from the room's
    top) and a taller top band under `NARROW_ART` (170) art px, and the DOM grid reads the same
    numbers through `--per-row`, `--slot-w`, `--row-h` and `--pad-top`, so the slots land on the
    planks. `Storeroom` measures the content box of `.room` (inside its border) for the width, and
    re-measures the fill height when `.room`, the form above it or the page changes size, so a form
    error appearing or clearing moves the bottom edge. `choose` ignores a second hold while
    `chosen()` is set. `storeroom-art.ts` paints the brick wall, the steel shelving, the pegboard, the floor,
    the crates, the hand truck, the tag gun and the sign (`STOREROOM`, or `NOTHING TO SELL` with no
    items) with `pix.ts`, plus the lamp and the dust mote sprites. It is loaded with a dynamic
    import after `matchMedia`, `IntersectionObserver`, `ResizeObserver` and a 2d context are
    found, so jsdom paints nothing and the grid falls back to `auto-fill`. The lamp sways in whole `--u`
    steps with `translateX` on `steps()` timing, so the pixel grid never tilts, and two
    motes drift only under `prefers-reduced-motion: no-preference`, and `data-off` on the room pauses
    them while it is off screen. Only the pressed button shows `Listing` while a quick list is
    pending, the others are `aria-disabled`.
  - `inventory.html` has `app-workshop`, `app-shelf-sort` and `ul.shelf` (with `.picking` while the
    workshop is in picking mode) of `li.card` (with `.fresh` on the crafted card). A card holds `.pick`, `.name`,
    `.rarity`, `.price`, `.cue`, `.status`, `.fit` and `.sell`. Its checkbox is `[disabled]` while a
    craft is pending or the card shows a fit reason, so an unfit card cannot be picked. A picked card
    carries `.picked`, a card with a fit reason `.unfit` and a card whose entrance has played
    `.dropped`. `_inventory.scss` styles the picked and unfit states through those classes instead of
    per-card `:has()`, and gives `li.card` `content-visibility: auto` with
    `contain-intrinsic-size: auto 260px`, which keeps Firefox style time flat at 174 cards.
  - `casino.html`, `roulette.html` and `blackjack.html` have five additions between them.
    `casino.html` has `<app-cage-scene>` under the heading. `roulette.html` and `blackjack.html`
    have `<app-roulette-scene>` and `<app-blackjack-scene>` after the back link, and
    `p.chip-balance` on their chip balance paragraph, which keeps its text. `casino.html` has its
    own `p.chip-balance` (next bullet). `_casino.scss` styles the three scene hosts as a bordered
    `.room` frame that scrolls sideways inside itself around a pixelated `canvas.scene`.
  - `casino.html` has more additions for the lazy casino skin. `p.chip-balance` on the chip balance
    paragraph with `span.chip-count` around the number, `p.ledger-totals` and `p.ledger-funds` on the
    two ledger paragraphs, a `div.cashier` that holds two `div.cashier-window` wrappers (each with
    its `h3` and its form, so the windows sit side by side), and `a.door` with `a.roulette-door`
    or `a.blackjack-door` plus `span.door-name` around the link text on the two game links.
    `_casino-cage.scss` (lazy, under `app-casino`) styles them. `p.chip-balance` is a gold plaque
    with the label at 27 px and the number at 54 px, both centred on its vertical middle. The
    number keeps `margin-left: auto`, so it stays on the right edge when a large balance wraps
    below the label. The two ledger paragraphs are brass plates with a lacquer label
    (`Ledger`, `Account`), every `h3` is a gold riveted sign on black lacquer, and the two
    `cashier-window` are gold framed lacquer panels whose form is a dark teller opening with a
    brass label (`Cashier`, `Pay out`), a gold digit amount field (native spinners hidden) and a
    big `chunky` button, `button.buy-chips` emerald with a painted chip stack and `button.cash-out`
    burgundy with painted gold bars (`btn-chips.png`, `btn-bars.png`). The disabled look is the
    kit's grey face with a grey icon. `nav.games` holds two tall door cards with a painted icon
    (`door-roulette.png`, `door-blackjack.png`, 32 art px at 3 css px) above the game name in a
    sign with two bulb rows. A hover or focus lights the bulbs, and inside
    `prefers-reduced-motion: no-preference` the two rows chase with a `transform` animation (a 6u
    bulb period shifted by 3u, so the bulbs stay on whole pixels and inside the sign). The
    icons come from the one-off script `.superpowers/ui/fixes-2026-12-06/casino/icons.mjs`.
    `_casino-kit.scss` is the CSS-free kit of the casino skin (plaque, brass plate, field, note,
    premium button and the Art Deco `h3` sign over `sign-plate`). The premium button and
    `button.add-bet` pass a light gold `$ring` to `chunky`, because the default ink focus ring
    vanishes on lacquer and felt.
  - `roulette.html` has more additions for the lazy casino skin. `p.chip-balance` wraps its number in
    `span.chip-count`. The link in `p.buy-first` is `a.chip-link`. The bets table cells are
    `td.bet-type`, `td.bet-selection`, `td.bet-stake` and `td.bet-act`, and the paragraph under it
    is `p.total-stake`. In `section.last-spin`, `p.pocket` has `[attr.data-color]`, the result `tr`
    has `[class.won]="bet.payout > 0"` with `td.bet-type`, `td.bet-selection`, `td.bet-stake` and
    `td.bet-payout`, and `p.net` has `[class.won]` and `[class.lost]` (each one comparison of
    `totalPayout` with `totalStake`). The history `tr` has `[attr.data-color]="row.color"` and
    `[class.won]="row.totalPayout > row.totalStake"`, and its cells are `td.spin-placed`,
    `td.spin-pocket`, `td.spin-color`, `td.spin-stake` and `td.spin-payout`.
    `_casino-roulette.scss` (lazy, under `app-roulette`) styles them. `p.chip-balance` is the gold
    plaque, `p.buy-first` a burgundy velvet note with the link as a gold chip, `form.bet-form` a
    velvet betting slip (the `select` has `appearance: none` and the pixel `chevron.png`, the
    open list stays native) and `table.bets` is a green felt panel with a burgundy rail, each row a
    lacquer bar with the stake as a gold chip disc and `p.total-stake` hanging on the rail.
    `button.add-bet` is an emerald `chunky` button and `button.spin` a big gold one. The last spin
    is a lacquer plaque with a pocket disc in the pocket colour (`--disc` from `data-color`, a
    stepped `clip-path`), the payout card on ivory paper and a `p.net` that reads `Won` (emerald)
    or `Lost` (burgundy) beside a rotated `stamp`. The history is a column of lacquer cards with
    the pocket disc, the date, the colour word, the stake and the payout, and a won row has a gold
    edge and a green payout. `table.history` is a size container (`history`), and from 700 px of
    table width each card turns into one row with the five cells side by side. The header rows of `table.bets` and `table.history` are clipped to
    1 px. `.won` also exists globally (`_feedback.scss`, green text), so the skin sets the text
    colour of a `tr.won` itself.
  - `blackjack.html` has more additions for the lazy casino skin. `p.chip-balance` wraps its number in
    `span.chip-count` and the link in `p.buy-first` is `a.chip-link`. The labels `Dealer:` and
    `You:` are in `span.seat`, and every `span.card` has `[attr.data-suit]="cardLabel(code).slice(-1)"`,
    so the skin can colour the hearts and diamonds red without logic in the component. `p.outcome`
    has `[attr.data-outcome]="current.outcome"`. The history `tr` has `[attr.data-outcome]="row.outcome"`
    (`Win`, `Lose`, `Push` or `Blackjack`, `BlackjackOutcome` in `models.ts`) and its cells are
    `td.log-started`, `td.log-stake`, `td.log-player`, `td.log-dealer`, `td.log-outcome` and
    `td.log-payout` (not `hand-stake`, which `_feedback.scss` already styles as a class).
    `_casino-blackjack.scss` (lazy, under `app-blackjack`) styles them. The chip balance, the
    `buy-first` note and the deal slip come from the kit mixin `table-basics`, which the roulette
    partial uses too. `section.table` is an emerald felt panel on a burgundy rail, `span.card` an
    ivory card face that keeps its text (red for hearts and diamonds), `span.hidden-card` a
    burgundy card back with a gold lattice (its `??` is hidden with `font-size: 0`), the totals
    small gold chips, `p.hand-stake` and `p.auto-stand` dark felt labels, and `button.hit`,
    `button.stand` and `button.double` three big `chunky` buttons in a row (emerald, burgundy and
    gold). `p.outcome` is a result plaque that follows `data-outcome` (emerald, gold, burgundy or
    slate), and `button.new-hand` and `button.deal` are the big gold button. The history is a
    column of lacquer log cards with an outcome chip, the payout, the date and the stake with both
    totals (the chip never wraps). `table.history` is a size container (`history`), and from 780 px
    of table width each card turns into one row, the date first. The header row is clipped to 1 px.
  - The scenes set two host classes, which no skin rule uses now. `app-roulette-scene` gets
    `rolling` while its room stages a spin and `app-blackjack-scene` gets `dealing` while its room plays the steps of a deal. Roulette
    sets `rolling` when a spin with a new `publicSpinId` arrives, and blackjack sets `dealing` when
    the new hand needs at least one `card`, `hole`, `reveal` or `settle` step. The room clears the
    class from its `onSettled` callback (roulette) or its `onIdle` callback (blackjack). A watchdog
    clears it too, after 8000 ms (`ROLL_WATCHDOG_MS` in `roulette-stage.ts`) or 6000 ms
    (`DEAL_WATCHDOG_MS` in `blackjack-stage.ts`), restarted each time the class is set again. It
    also clears at once when the scene leaves the screen or the tab hides. Neither class is ever
    set under reduced motion, while the scene is off screen or the tab is hidden, or when no scene
    booted. A spin that is already there on load plays nothing. The blackjack page restores only
    the active in-progress hand on load (`blackjack.ts:152`, `casino.activeBlackjackHand`), so a
    settled hand never replays. That hand plays nothing when the casino poll answers before the
    room boots. When the poll is slower than fonts plus the chunk, `DealStage` sees the hand as a
    fresh deal and deals it from the shoe. No skin rule hides any page text while a class is set
    (the `visibility: hidden` rules of `_casino.scss` are gone). The page keeps the result text
    back by holding the values instead (next bullet), so the left column stays on screen for the
    whole round.
  - Both scenes have a `settled` output (`roulette-scene.ts:38`, `blackjack-scene.ts:36`) that
    emits the spin or the hand (`TableHand | null` for blackjack) once the room has played it.
    `SpinStage` and `DealStage` own the contract. Every new value they see ends in exactly one
    report, at once when nothing is staged (no room yet, a hidden scene, reduced motion, and for
    blackjack a hand with no step or no moving step) and at the end of the staged run otherwise,
    which is the room's settle or idle, a hidden scene or the watchdog. A newer value replaces the
    pending one, and nothing is reported after `stop`. The pages hold the result until that report.
    `Roulette` and `Blackjack` keep a `held` snapshot, set by `hold()` when the request is sent
    (spin, deal, hit, stand and double, `roulette.ts:153`, `blackjack.ts:205`), so a casino poll
    that lands before the POST answers cannot show the new balance. The success callback restarts
    the `RESULT_HOLD_MS` timer (`roulette.ts:158`, `blackjack.ts:210`), so the cap counts from the
    answer, and `release()` clears the snapshot. While the POST is still pending, the timer
    re-arms itself instead of releasing, up to `PENDING_HOLD_CAP_MS` (60000, in
    `casino-rules.ts:4`) since the hold began, so a slow answer cannot expose a history that
    already holds the new result. While the snapshot is set, `shownBalance` (and `shownHand` on
    blackjack, `shownLastSpin` on roulette), `shownHistory` and `shownHistoryError` return it.
    It also holds the last spin (roulette) and the history and its error, taken when the hold
    starts, so `Chip balance`, the bet or deal form, the last spin, the history and the hand with
    its Hit, Stand and Double stay as they were and the new values show on release, and the
    `holding` computed disables Spin, Hit, Stand, Double and Deal. The scenes still get the live
    `balance()`, `hand()` and `lastSpin()`, because the rooms keep their own rail and board.
    `Blackjack.shownHistory` also drops every row whose `publicHandId` is the hand held, the hand
    shown while holding, or a hand still in progress (`unrevealedHandIds`), because on an
    auto-stand the backend sends no push and a history poll can bring the finished hand before the
    casino poll sees it vanish. `onSettled` releases only for the value the page holds
    (`spin === lastSpin()`, or `hand === hand()` with no `lostHandId`), and a timer releases after
    `RESULT_HOLD_MS` (10000, in `casino-rules.ts:3`), so a scene that never reports cannot lock the
    page. A blackjack hand that vanishes from the casino poll (the auto-stand) takes the same hold
    in the casino effect (`blackjack.ts:181`), with the balance that the page showed before that
    poll (`balanceBeforeRun`), and stays held through the null settle until its history entry has
    been fed and settled. A refused POST releases the hold (`roulette.ts:165`, `blackjack.ts:220`),
    and the restored in-progress hand does not hold. In jsdom no room boots, so the scene reports at
    once and the page releases in the same change detection.
  - The lazy casino skin (`casino-skin.scss`, loaded by `app-cage-scene`, `app-roulette-scene` and
    `app-blackjack-scene` through `loadSkin(inject(DOCUMENT), 'casino-skin')`) seats the three
    pages. `_casino-window.scss` gives each scene `.room` a 24 px frame, `border-image:
    url('/pixel/casino/<page>-frame.png') 12 / 24px repeat`, at most 1008 px wide and centred, so
    the room runs at scale 2 (400 px tall, 448 px framed). The `main` that holds `app-casino`,
    `app-roulette` or `app-blackjack` is the size container `casino`, `roulette` or `blackjack`
    with `overflow-x: clip` (the `sticky-window` mixin of the kit), and from a `main` 1550 px wide
    the page grid has two columns, the controls on the left and the scene on the right across 24
    rows, sticky at `top: max(0px, round(down, calc(50vh - 224px), 1px))`, so the window sits in the
    vertical middle of the right column for the whole scroll. These rules moved out of
    `_casino.scss`, which keeps the scene host and canvas rules, the `.room` frame fallback, the
    flex fallback of `section.table` and the dealer and player
    rows with the card spans. `_lazy.scss` hides `app-casino`, `app-roulette` and `app-blackjack`
    until the sheet loads, and the sheet shows them again as its last rule. The three frames are
    36 by 36 art px 9-slice PNGs in `public/pixel/casino/` (`cage-frame.png`,
    `roulette-frame.png`, `blackjack-frame.png`), black lacquer between gold lines with dentil
    ticks, a dark inner shadow and a stepped corner plate with an emblem (gold coins, red and
    black diamonds, the four suits). The generator is a one-off script outside the app
    (`.superpowers/ui/fixes-2026-12-06/casino/frame.mjs`) and only the PNGs are committed.
  - `bank.html` and `transfers.html` have additions between them. Both have `<app-bank-scene>` right
    after the `h2`, with `focus="loans"` and the loans, wallet, offers, `asked` and `format` inputs
    on `/bank` and `focus="wires"` with `wires` and `me` on `/transfers`. `bank.html` has
    `table.offers` on the offers table, `p.funds` on the funds paragraph, `table.loans` on the loans
    table, the offer cell classes `offer-name`, `offer-principal`, `offer-rate`, `offer-total`,
    `offer-term`, `offer-turnover` and `offer-act`, `[attr.data-status]="loan.status"` on the loan
    `tr` and the loan cell classes `loan-name`, `loan-status`, `loan-total`, `loan-penalty`,
    `loan-repaid`, `loan-outstanding`, `loan-due` and `loan-act`. `transfers.html` has
    `table.history` on the history table. `_bank.scss` frames the scene host like the casino scenes,
    a bordered `.room` that scrolls sideways inside itself around a pixelated `canvas.scene`, and it
    is the only look `/transfers` gets.
  - `_bank-offers.scss` (lazy, under `app-bank`) turns `table.offers` into a grid of mint cheques (a
    crosshatch of CSS gradients for the security paper, a `Checks Cashed` header band, the name as
    the payee line, the principal in a 54 px amount box and the other four values as labelled
    fields, the labels are CSS `content` with alt text). The header row is clipped to 1 px. An offer
    with an `.offer-problem` is a grey cheque with a `VOID` stamp and a greyed amount box, the name
    cell reserves room for the stamp, every term keeps full contrast and the button is the disabled
    chunky button. `p.funds` is a green LCD cash machine panel, the two `h3` are gold lettered signs
    and `p.bank-notice` is a stamped note. A field rule must out-rank the cell reset `table.offers
    tr:has(> td) > td`, so the field rules start with `table.offers`.
  - `_bank-loans.scss` (lazy, under `app-bank`) turns `table.loans` into a column of IOU slips, a
    ruled paper with a red margin line, an `I owe the bank` band, the offer name and four labelled
    fields in two columns, an LED style due line (hidden when the cell is empty) and the chunky
    `button.repay` with `span.repay-hint` under it (the cell is hidden without the button). The
    `loan-status` text stays in the DOM at font size 0 and the stamp is a `::before` with the alt
    text form, keyed on `data-status` (`Active` a green `Open` tag in the band, `Overdue` a red
    `Overdue` stamp, `CollectionPending` an amber `Pending` stamp, `PendingApproval` an amber
    `Waiting` stamp, `Repaid` a green `Paid` stamp and `Rejected` a grey `Rejected` stamp). The
    `overdue-note` and `rejection` rows are pinned paper notes pulled up under the slip above them.
    `p.loan-notice` is a stamped note like `p.bank-notice`, and the `staging` rule from `_bank.scss`
    still hides `table.loans` and `p.loan-notice`. A cell rule must out-rank the generic
    `table.loans td` reset, so the field rules start with `table.loans`.
  - On `/bank` the lazy `_bank-window.scss` turns the `.room` border into a gold window frame. The
    `.room` is at most 1008 px wide (the 960 px scene plus a 24 px frame on each side) and centred,
    so the room runs at scale 2 (400 px tall, 448 px framed). The frame is
    `public/pixel/bank/window-frame.png`, a 36 by 36 art px 9-slice (12 art px corners and edges)
    painted with the `pix.ts` `gold` ramp (a gilded moulding with a pale lit top and left edge, a
    dark bottom and right edge and a bead row, a stamped coin in each corner and a 1 art px dark
    line against the scene). It is applied as `border: 24px solid transparent` with `border-image:
    url(...) 12 / 24px repeat` and `image-rendering: pixelated`, so one art px is 2 css px (`repeat`
    keeps every edge tile at that size, `round` would squeeze the tiles off whole pixels). The
    generator is a one-off script outside the app
    (`.superpowers/ui/fixes-2026-12-06/bank/frame.mjs`, like the pawnshop one), and only the PNG is
    committed. The `main` holding `app-bank` is the size container `bank` with `overflow-x: clip`,
    and from 1550 px `app-bank` becomes two columns, the controls left and the scene right. The
    scene host spans every row and is `position: sticky` with `top: max(0px, round(down, calc(50vh -
    224px), 1px))`, the same rule as the pawnshop. These rules live in `bank-skin.scss` and
    `/transfers` keeps the old `var(--u)` border.
  - `app-bank-scene` gets the host class `staging` while its stage holds a staged step. `BankStage`
    (`bank-stage.ts`) imports nothing from Angular. A run is staged when the scene is visible and
    not reduced, and a step in it is staged when its kind is in `STAGED_KINDS` (`approved`,
    `rejected`, `partial`, `repaid`, `overdue`, `wireOut` and `wireIn`, `bank-watch.ts`). The class
    is set before the room runs the steps. It clears at the reveal of the last staged step and when
    the room goes idle. It also clears at once when the scene leaves the screen or the tab hides,
    and after 12000 ms (`STAGE_WATCHDOG_MS`), restarted by each staged run. Staging never starts
    under reduced motion or for a run the scene was not visible for, and the first loans and the
    first history after load are baselines that play and stage nothing, whether they arrive before
    or after the room boots. Inside `prefers-reduced-motion: no-preference`, `_bank.scss` hides
    `table.loans` and `p.loan-notice` on `/bank` and `table.history` on `/transfers` with
    `visibility: hidden` while the class is set, so the layout holds. The funds lines are not
    hidden, because they come from the wallet poller and not from the poller that triggers the
    step.
  - `app-pawnshop-scene` gets the host class `staging` while its stage holds a staged step.
    `PawnshopStage` (`pawnshop-stage.ts`) imports nothing from Angular. A run is staged when the
    scene is visible and not reduced, and a step in it is staged when its kind is in `STAGED_KINDS`
    (`opened`, `rejected`, `workerHired` and `workerRejected`, `pawnshop-watch.ts:57`). The class is
    set before the room runs the steps. It clears at the reveal of the last staged step and when the
    room goes idle. It also clears at once when the scene leaves the screen or the tab hides, and
    after 14000 ms (`STAGE_WATCHDOG_MS`), restarted by each staged run and disarmed at the last
    staged reveal. Staging never starts under reduced motion or for a run the scene was not visible
    for, and the first shop after load is a baseline that plays and stages nothing, whether it
    arrives before or after the room boots. Inside `prefers-reduced-motion: no-preference`,
    `_pawnshop.scss` hides `p.shop-active`, `p.shop-rejection`, `p.premises-problem`,
    `button.buy-premises`, `app-bot-section` and `app-stock-section` with `visibility: hidden` while
    the class is set, so the layout holds. Deliveries, sales and withdrawals are not staged, so
    nothing is hidden for them.
  - `wallet.html` has `<app-wallet-desk [wallet]="poller.value()" />` right after the `h2`, outside
    the `@if` (`wallet.html:2`), so the desk is drawn shut while the poll has no value. Right under
    it sits `<p class="back"><a routerLink="/profile">Back to the profile</a></p>` (`wallet.html:3`).
    The other paragraphs overlay the desk, so `_wallet.scss:181-185` puts this one in the `head` grid
    area at the right edge of the heading row, and the overlay rule skips it (`:not(.error, .back)`).
    The host is
    `aria-hidden` and has `data-layout` (`wide` or `narrow`, set on each paint), `data-cash`
    (`empty` while `availableFunds` is 0) and `data-open` (an empty value while `lockedFunds` is 0)
    (`wallet-desk.ts:29-34`, `desk-watch.ts:58-64`). Its five canvases have `data-layer`, and the
    `tape`, `box` and `cash` canvases also have `data-m`, `a` or `b` (`wallet-desk.html:3-6`). The
    table and its paragraphs keep their markup. `_wallet.scss` lays the table over the front of the
    desk as a grid of 38fr, 28fr and 34fr, the `COLS` of the layout (`_wallet.scss:73-83`,
    `desk-kit.ts:5`), with `pointer-events: none`, so the three rows stand under the billfold, the
    lockbox and the machine. In the narrow layout the rows sit at 372, 256 and 165 art pixels
    (`_wallet.scss:169-179`). The figure of the first row turns grey on `data-cash="empty"` and the
    second on `data-open` (`_wallet.scss:151-154`). The error paragraph hides the desk
    (`_wallet.scss:69-71`) and the `Setting up your wallet…` paragraph sits low over the scene
    (`_wallet.scss:187-199`). The `animation: none` of the rows (`_wallet.scss:99`) is outranked by
    the entrance selector at `_alive.scss:13`, so the rows still drop in under `no-preference`, and
    the hover lift of `_alive.scss:4` is switched off at `_wallet.scss:106-113`.
  - `own-profile.html` has `<app-player-card>` at the top of the loaded profile with the inputs
    `username`, `level`, `memberSince`, `userId` and `avatarUrl` and `[sealed]="profile.isPrivate"`
    (`own-profile.html:3-12`). It projects `<app-profile-avatar>` into the card, so `img.avatar`
    stays inside it, and `<app-profile-xp [level]="profile.level" />` follows the card
    (`own-profile.html:13`). `a.wallet-link` to `/wallet` follows the XP bar, `_profiles.scss`
    styles it as the strip's taxi button and seats it beside the heading from 760 px. The table,
    the notice and the three sections keep their markup.
  - `player-profile.html` has the same card block with `[sealed]="profile.level === null"` and no XP
    bar (`player-profile.html:4-13`). Its friend `li` has `data-mono` (the first letter of the
    username), `data-tone` from `friend.userId | monogramTone` and `data-long` when the username is
    longer than 10 characters (`player-profile.html:61-63`). Its link `li` has `data-platform` set
    to the platform name (`player-profile.html:77`).
  - `friends-section.html` has the same three attributes on its friend `li`
    (`friends-section.html:8-10`) and `<app-request-pager>` with `[count]` bound to
    `incomingFriendRequests.length` right after `<h3>Friend requests</h3>`
    (`friends-section.html:28`). The request `li` gets no hook. `_profiles.scss` tints a slip that
    holds `button.accept` through `:has` (`_profiles.scss:416`).
  - `social-links-section.html` has `data-platform` on its link `li`
    (`social-links-section.html:8`). `_profiles.scss` maps each of the eight platform names to a
    glyph PNG (`_profiles.scss:552-581`). The card, the photo, the pager and the attribute hooks add
    no text node to a page, and the old `h3`, `ul`, `li` and button markup stays. The one addition
    that shows text is `app-profile-xp`. Once `HudData.wallet` is set it renders the label `XP`
    (`xp-bar.html:1`) and the value `turnover / nextAt` with `en-US` grouping (`xpLabel`,
    `xp-bar.ts:7-9`), for example `1,250 / 4,000`.
  - `warehouse-list.html` has `p.no-wars` for an empty list (`warehouse-list.html:32`). Each war
    `tr` has `[attr.data-tier]="war.tier"`, `[attr.data-status]="war.status"` and
    `[attr.data-unit]="war.publicWarehouseId | unitNumber"` (`warehouse-list.html:48-50`), and the
    players `td` has `[attr.data-players]="war.players"` (`warehouse-list.html:58`).
    `UnitNumberPipe` sits in the component's `imports` (`warehouse-list.ts:20`).
  - `warehouse-history.html` has `p.no-history` for an empty history (`warehouse-history.html:5`)
    and `[attr.data-outcome]="warOutcome(war)"` on `td.outcome` (`warehouse-history.html:23`). The
    value is `running`, `won`, `lost` or `cancelled` (`WarOutcome`, `warehouse-rules.ts:3`), and
    the cell keeps its text. The `tr` of this table has no hook.
  - Both tables keep their header row and every cell's text. `_warehouses.scss` adds its labels
    through pseudo-element `content`, so these hooks add no text node.
- The skin holds no viewport media query (the `@font-face` reason above), sets no `animation` on form
  fields, because signal forms watch validity through their `ng-valid` and `ng-invalid` animations,
  and keeps `--u` at 3px at every width. A table wider than the page scrolls inside `main` or inside
  its panel (`overflow-x: auto`), the document itself never scrolls sideways.
- `pixel/items/` holds the item art. `sprites/names.ts` mirrors the bots' `ITEM_NAMES` plus the
  starters. The catalog and `pix.ts` load lazily through `bootStreet` behind the `ResizeObserver`
  guard, so jsdom specs never touch a 2d context. A new item name shows the mystery sprite until
  it gets a function, and `catalog.spec.ts` fails when `names.ts` lists a name without one.
- `pixel/inventory/` is the inventory frame. It holds the `sortItems` and `benchFit` pipes (sort
  ties fall to name, then id), `craft-watch.ts`, the `appDropOnce` directive, the sort bar
  `app-shelf-sort`, the workshop
  `app-workshop` and its press scene `workshop-scene.ts`, which loads lazily through `bootStreet`
  behind the same guard as the item art. Its components carry no stylesheet, because the
  workshop's rules would pass the 4 kB component warning, so `_inventory.scss` and
  `_workshop.scss` dress them. The workshop reads the craft only from its `pending` and `picked`
  inputs. The room is always shown and the press scene boots after the first render. The workshop
  button `button.door` only toggles picking, `open()` is that flag, and it carries `aria-pressed`
  with the pull text `Load the press` or `Done loading`. While picking, `app-workshop` sticks to the
  top and the shelf gets `.picking`. The door keeps one size in both modes (big sign and hint
  always), and `.door-pull` has a `min-width` of the longer label so the wrapped layout never differs. A spent card stays hidden until a poll drops it, and the
  crafted card stays hidden until the press reveals it. The reveal comes at once when no scene ran
  or the scene is off screen, when the press loop pauses off screen, and in any case 4000 ms after
  the craft succeeds. A pick after the craft clears the result, so the crafted card shows at once. The card's pick banner
  (`li.card::before`) passes clicks through to the label.
- `pixel/warehouse/` is the war page frame. `war-yard.ts` is the canvas scene, which `war-scene.ts`
  loads lazily through `bootStreet` behind the same guard as the item art. `war-watch.ts` holds the
  pure helpers `warPhase`, `warLeader` and `warMove`, which turn two polls into the phase, the
  leader and the move (raise or settle) the scene plays. The `app-war-scene` component takes
  `status`, `players`, `isLeader`, `currentPrice` and `manifest` as inputs, and carries no
  stylesheet, because `_war.scss` dresses it. The estimate sign on the easel (`signSprite`,
  `war-yard.ts`) is straight and sized by `signWidth` from the widest line in the `micro` font, with
  a minimum of 34 art px. The widest line the server can send is `-2499980`, from 10 Legendary
  items at most 99,999 each (`Item.cs:109` in Inventory, `ItemCountMax` of Large in
  `appsettings.json`) and the 2.5 estimate multiplier. It gives a 40 px sign, the room between the
  easel at x 30 and the crate at x 70. `_war.scss` frames `.yard` with its ink border and two
  rings of box shadow outside it, so `WarScene.fit` still measures `clientWidth` inside the border.
  Between 310 and 363 px of yard width the scene runs at scale 2 when the height allows
  (`war-yard.ts:325`) with a camera of fewer than 182 art px, and the left of the sign is cut there
  (checked at a 360 px window). At 1200 px and up the scene is sticky and
  `_war.scss` sets `overflow-x: clip` on `main`, so a wide table is clipped there instead of
  scrolling, because any scrolling ancestor of a sticky element disables the stickiness.
  `unit-number.ts` holds the pure `UnitNumberPipe` (`unitNumber`, a plain name like `monogramTone`,
  `unit-number.ts:4`), which the war list uses for the number on each unit door. It returns
  `String((fnv1a(id) % 900) + 100)` (`unit-number.ts:7`), so the number runs from 100 to 999, with
  `fnv1a` from `profiles/card-print.ts:5`.
- `pixel/casino/` holds the three casino scenes, the cage on `/casino`, the roulette table and the
  blackjack table. The art modules are `sprites.ts` (chips, cards, plates, neon and the carpet and
  wallpaper builders), `floor.ts` (people, props and the slot machine), `rooms.ts` (the three baked
  rooms) and `wheel.ts` (the wheel painter). `wheel-math.ts` is the pure roulette model, with the
  pocket order, the ball's throw and its landing. Its `pocketAngle` places the ball, and the painter
  derives each pocket from the same `ORDER` and `STEP`, so a resting ball sits in the pocket drawn
  for its number. `room.ts` is the base class `Room`, a 480x200 art canvas with the loop, the chip
  fliers, the plates and the ambient neon, rings and slots. The three rooms (`cage-room.ts`,
  `roulette-room.ts`, `blackjack-room.ts`) extend it and load lazily through `bootStreet`, behind
  the same guard as the other scenes, which `roomDeps` in `room-host.ts` builds. `RoomHost` boots
  a room, fits it with a `ResizeObserver` on the frame and on window resize, and pauses it when
  it is off screen or the tab is hidden. The watch helpers are pure.
  `cage-watch.ts` turns two polls of the casino account into one move or none, `roulette-watch.ts`
  turns bets into felt zones and stacks, and `blackjack-watch.ts` turns the shown hand and the new
  hand into steps. `SpinStage` (`roulette-stage.ts`) and `DealStage` (`blackjack-stage.ts`) hold
  the rules for `rolling` and `dealing` and for the `settled` report, through an optional second
  constructor callback, and import nothing from Angular. The components
  `app-cage-scene`, `app-roulette-scene` and `app-blackjack-scene` take their data as inputs, the
  last two also emit `settled`, and carry no stylesheet, because `_casino.scss` dresses them. Their
  canvas is `aria-hidden`. `Room.resize` takes `coverScale` of the frame width, the smallest whole
  scale whose canvas covers the frame (`ceil(width / 480)`), one step less when that would trim more
  than a third of the canvas, clamped to 1 through 6 (`MAX_SCALE`). It has no height bound, so a
  scene may cover most of the window and the page scrolls. The canvas is then wider than the frame,
  the frame scrolls sideways inside itself (its scrollbar is hidden in `_casino.scss`, `_bank.scss`
  and `_pawnshop.scss`) and `RoomHost` centres the scene's `focusX`. `DeskView.resize` takes only a
  width, so the wallet desk is not affected. The rooms read every number from the server. The roulette room stages `pocket`,
  `totalStake`, `totalPayout` and each bet's `payout`, and the blackjack room stages the totals,
  outcome and payout of the hand. Neither
  computes a rule or a payout. The arithmetic on those numbers, in the rooms and the watch helpers,
  is for display only. Examples are the net of a settled spin or hand (`roulette-room.ts:277`,
  `blackjack-room.ts:403`), the rail count while a payout is held (`roulette-room.ts:177`), the
  chip that flies for a stake change (`roulette-room.ts:328`) and the amount of a cash-out
  (`cage-watch.ts:57`).
- `pixel/bank/` holds the bank scene, `app-bank-scene`, on `/bank` and `/transfers`. The art modules
  are `sprites.ts` (stamp, LED panel, walls, linoleum, brick and light cones, with the casino plates
  and neon re-exported), `people.ts` (the shark, the enforcer, you, the queue and the props) and
  `rooms.ts` (the baked 480x200 storefront). They come from the approved mockup. Three toolkit files
  outside `pixel/bank/` changed for it and casino output did not. `pix.ts` gained nine ramps in `R`
  (`sodium`, `teal`, `bile`, `cream`, `leather`, `gum`, `coat`, `hoodie` and `moss`), `neon()` in
  `casino/sprites.ts` takes a list of lines and a pitch besides one string, and `Room.textImg` in
  `casino/room.ts` is the cached text canvas that `Room.text` draws. `bank-room.ts` is `BankRoom`,
  one class on the casino `Room` loop, loaded lazily through `bankRoomDeps()` in `bank-scene.ts` and
  `bootStreet` behind the same guard as the other scenes. Only that loader reaches `sprites.ts`,
  `people.ts`, `rooms.ts`, `bank-labels.ts` and `bank-room.ts`, and `bank-scene.ts` and
  `bank-stage.ts` import them with `import type` at most. `bank-watch.ts` is pure and imports
  nothing. It holds the input types, `loanSteps` and `wireSteps`, which turn two polls into the
  steps the room plays, and `STAGED_KINDS`. `bank-labels.ts` holds the LED, board, neon, term and
  slip texts. `bank-stage.ts` holds `BankStage` and its two timings, `STAGE_WATCHDOG_MS` (12000) and
  `ASK_WINDOW_MS` (10000). The `focus` input picks the window the frame centres, `loans` at x 244
  and `wires` at x 372 (`FOCUS_X`, `bank-room.ts:28`). The scene follows only the newest loan,
  because the API returns loans newest first (`BankingRepository.cs:47`). It plays at most
  `MAX_WIRES` (2, `bank-watch.ts:68`) new history rows per poll, oldest first. The API does not say
  who collects, so `asked`, bound to `collection.pending()`, marks a collection seen within
  `ASK_WINDOW_MS` as yours. A collection of an Active loan before its `dueOn` is yours too, and the
  rest is the bank's. The room reads every number from the server and computes no bank rule. The
  display calculations are the growth of `amountRepaid` between two polls for PAID BACK
  (`bank-watch.ts:114`, `:138`), the MEMBERS ONLY rope that compares `lifetimeTurnover` with
  `requiredTurnover` (`bank-labels.ts:54`) and the term read as `10 MIN` (`bank-labels.ts:42`). The
  sign LATE FEE 20% is a mirror of the backend's `PenaltyRate` (`BOARD_FEE`, `bank-labels.ts:4`,
  `appsettings.json:133` in the Api project). `/transfers` loads no loans and no offers, so the loan
  side idles there. The LED shows only NEXT!, the board shows only its header and the facade neon is
  not drawn.
  - The facade neon sits in the green sign `L.sign` (`rooms.ts:107`, baked at `rooms.ts:170`). Its
    lines use the pitch `NEON_PITCH` (6, `bank-labels.ts:12`), so three lines take
    `neonBlockRows(3)` (18) of the 20 inner rows, and `bank-room.ts` centres the block on the inner
    rows from the sprite height. The widest line today is `LONG $5,000`, 44 art px of the 96 px
    inner width. The sign takes lines of roughly 23 characters (an estimate at 4 art px each) before the glyphs touch its edge,
    which fits any principal the offers can carry in practice (the backend only requires a positive
    `decimal`, `BankingModuleExtensions.cs:45-50`) but not a 64 character offer name. The banner
    `NO CREDIT? NO PROBLEM!` hangs straight. `drawTv` clips every rect of the race to the 28 by 18
    screen, so a horse leaving the right edge is cut at the glass.
- `pixel/pawnshop/` holds the pawnshop scene, `app-pawnshop-scene`, on `/pawnshop`. The art modules
  are `rooms.ts` (the baked 480x200 shop, `rooms.ts:27-28`), `crew.ts` (the four crew bodies and the
  stock minis), `player-actions.ts` (your poses) and `dust.ts` (the dust clumps and motes).
  `gait.ts` is the walk of the crew, the customers and you, `pawnshop-opening.ts` holds the beats
  of the opening, and `pawnshop-room.ts` is `PawnshopRoom`, one class on the casino `Room` loop. Three files outside `pixel/pawnshop/` changed for it and bank, casino and item output did
  not. `bank/people.ts` gained a `turn` option on `stander` and `youFront` and exports `prop`,
  `items/sprites/families.ts` splits `pawnedCore` out of `pawnedGood`, and `bulbOff` in
  `casino/sprites.ts` takes any target with a `set` method. The room loads lazily through
  `pawnshopRoomDeps()` in `pawnshop-scene.ts`, and only that loader reaches `rooms.ts`, `crew.ts`,
  `dust.ts`, `player-actions.ts` and `pawnshop-room.ts`, while `pawnshop-scene.ts` and
  `pawnshop-stage.ts` import the room with `import type` at most. `gait.ts`, `pawnshop-watch.ts` and
  `pawnshop-opening.ts` import nothing at runtime. The frame centres on a fixed x 238 (`FOCUS_X`,
  `pawnshop-room.ts:45`), because the scene has no `focus` input. `pawnshop-watch.ts` holds the
  input types, `shopSteps`, which turns two polls into the steps the room plays, and
  `STAGED_KINDS`. The step kinds are `snap`, `paying`, `opened`, `rejected`, `hiring`,
  `workerHired`, `workerRejected`, `itemDelivered`, `itemWithdrawn` and `itemSold`. The room reads
  every number from the server and computes no pawnshop rule. The display calculations are the
  dust level of a stock item, the share of its `spawnedOn` to `sellAfter` span that has passed, in
  five levels (`pawnshop-watch.ts:244`), the payout shown for a sale, which is the sum of the
  `payoutAmount` of the sold items (`pawnshop-watch.ts:178`), and the board rows, the first four
  offer tiers (`pawnshop-watch.ts:204`). The LED copy is `NEXT DELIVERY` over a countdown to
  `nextSpawnOn` (`pawnshop-watch.ts:218`), read as `N min S s`, as `H h M min` from 60 minutes on
  and as `ending...` once it is due, or `NO DELIVERIES` over `NO CREW YET` with no crew and no
  delivery pending (`pawnshop-watch.ts:234`). The crew body follows the rarity of the hired tier,
  Common is the clerk, Rare the appraiser, Epic the dealer and Legendary the magnate, and any other
  rarity falls back to Common (`crewKeyOf`, `crew.ts:37-43`). In `gait.ts` a foot that is planted
  keeps one x for the whole plant, so a walker does not skate. `gait.spec.ts:79-93` checks it at
  40 px/s over x 150 to 380 and back, with at least 5 frames per plant and 18 to 27 plants per
  direction.
- `pixel/auctions/` holds the trading floor backdrop, `app-auction-backdrop`, on the auction detail
  page, and the small components `app-price-bump`, `app-extension-tag`, `app-end-stamp`,
  `app-hall-nav` and `app-fast-bid`. `app-hall-nav` renders the `nav.hall-nav` with `Lots` (active on `/auctions` only),
  `My auctions` (only while its `signedIn` input is true) and `List an item`, each marked with
  `routerLinkActive` and `aria-current="page"`. `_lots.scss` dresses it as a row of equal full-width
  chunky buttons in the family of the fast bid button, with a hover lift, a pressed state, the
  skin's focus ring and the active tab gold and pressed in. `app-hall-nav` is a size container, and
  `@container (max-width: 339px)` stacks the tabs, because the skin holds no viewport media query.
  `app-fast-bid` is the hold-to-bid button of the lot cards. It takes `amount`, `reason`, `pending`,
  `label`, and the optional `note` and `tone` of the row, and emits `fire` once a hold reaches
  `HOLD_MS` (450, `fast-bid.ts`). Pointer down (primary button or touch) or Space or Enter (repeats
  ignored) starts the hold and sets `data-holding` on the host, and releasing, leaving, blurring or
  cancelling earlier shows `Keep holding to bid.` for `HINT_MS` (1800). A button with a `reason` or
  `pending` gets `aria-disabled="true"` instead of `disabled`, so it keeps keyboard focus after a
  hold fires, and it never starts a hold. The `reason` is its `title` and its note, and
  `aria-describedby` points the button at the note (`p.fast-note`, a unique id per instance). The
  fast bid amount is the price plus 5%, rounded up to a whole dollar and at least one dollar above
  the price (`fastBidAmount`). The
  hold rule is a safety rule, so it holds under reduced motion too. Only the fill animation is
  dropped there, and the bar then shows full while holding. The host gets `data-rel` `a` or `b`,
  flipped on each `fire`, which the skin turns into the release bounce through two identical
  keyframe sets. The pure
  rules are in `mood.ts` (`moodOf`, `infoOf` and `coherent`), which imports nothing at runtime.
  `backdrop-engine.ts` is `BackdropEngine`, the loop, and `scenes/board.ts` exports the `BOARD`
  scene, with `board-layout.ts`, `board-art.ts` and `board-live.ts` behind it. The engine and the
  scenes import nothing from Angular. Each loads in its own lazy chunk through the dynamic imports in
  `backdropDeps()` (`backdrop.ts:41-46`), so `backdrop.ts` reaches them only through `import type`.
  The host holds two `.bd-pane` cells with one canvas each, `data-side` left and right, and
  `_auction.scss` puts them in the page's side gutters behind the 240u column, with
  `pointer-events: none` and `z-index: -1` on `app-auction-backdrop` (`_auction.scss:18-29`) and
  `isolation: isolate` on the page host (`_auction.scss:13-16`). The column is set at
  `_auction.scss:5` and the pane cells at `:31-38`. The host is a flex row that spans the page, and
  each pane is `position: sticky; top: 0` with `height: min(100%, 100vh)`, so a pane is at most one
  window tall and both follow the scroll beside the viewport on a long page, like the war scene. A
  short page looks as it did. Because `main:has(table)` gives `main` `overflow-x: auto`, which would
  make `main` the scroll container and disable the stickiness, `_auction.scss:60-62` sets
  `overflow-x: clip` on the `main` that holds a pane canvas that is not `hidden` and carries a
  `width` attribute, the war page's solution. The engine sets that attribute only once a pane is
  sized (`backdrop-engine.ts:143`), so `main` clips only once a pane has drawn. Before the engine
  boots, in a window too narrow for any pane to draw, and when the engine never boots, `main` keeps
  `overflow-x: auto` and the bids table can still scroll.
  - `moodOf` returns one of six moods. A missing auction, a Pending auction, your own Active auction
    and an Active auction where you hold no bid are `idle`. On an Active auction you are `lead`
    when you hold the winning bid and `outbid` when you only hold an older bid. A Closed auction is
    `won` for the winner, `lost` for a bidder who did not win and `ended` for everyone else, and a
    Cancelled one is `ended`.
  - The backdrop feeds the engine nothing until the `bids` input is not null, so nothing boots on a
    half known page. `coherent` checks that the newest bid matches `currentPrice` and
    `currentWinningUserId`, or that there are no bids and no winner. The auction and its bids come
    from two polls, so when the pair disagrees the previous pair stays on screen, or
    nothing is fed when it is the first pair (`backdrop.ts:92`), for up to `HOLD_MS` (3000,
    `backdrop.ts:22`) and then the new pair is fed anyway. `first` is true when the
    auction id differs from the last fed id (`backdrop.ts:148`), which means the boot and an id
    change, and it suppresses the beat and clears `bidT` and `extT`. The template binds `labelOf`
    as the arrow `(bid) => bidderLabel(bid)` because `bidderLabel` reads `this`, and the `feed`
    computed calls it, so a username that resolves later reaches the board.
  - The engine draws at 30 fps (`fps` in `scenes/board.ts:111`, the throttle at
    `backdrop-engine.ts:246`). A pane is `floor(clientWidth / u)` by `floor(clientHeight / u)` art
    pixels (so at most one window tall, 305 art pixels at 917 px and `u` 3), with `u` read from
    `--u` (3 when it is missing), and a pane smaller than `MIN_W` 28 by `MIN_H` 60 hides its canvas
    (`backdrop-engine.ts:12-13` and `:130-137`). The loop runs only when motion is allowed, the host
    is on screen, the tab is visible and at least one pane is drawn (`wanted()`,
    `backdrop-engine.ts:233`). Under reduced motion nothing loops and each repaint draws one still
    at `since + 5` seconds (`backdrop-engine.ts:228`), on resize and on a mood or info change.
    `beatKind` (`backdrop-engine.ts:15`) maps a mood change to a beat, `surge` for entering `lead`
    (0.9 s), `hit` for `lead` to `outbid` (0.5 s), `cheer` for `won` (2 s) and `fade` for `lost` (1
    s), and none of them plays on `first` or under reduced motion (`backdrop-engine.ts:160-161`).
    `bidT` is stamped when the price changes and `extT` when the time left jumps up by more than 5 s
    (`backdrop-engine.ts:173-174`), and the scene reads both from the env.
  - `app-price-bump` sits in `td.current-price`. A new price puts a `.tag` with the signed change
    in `data-text` (`deltaText`, `price-bump.ts:19`) on the cell for `TAG_MS` (2000,
    `price-bump.ts:4`) and sets `data-lead` to `me` or `other`. Unless motion is reduced
    (`price-bump.ts:86`) it also sets `data-bump` to `a` or `b`, alternating, for `POP_MS` (750),
    and adds eight sparks. The two values select the identical keyframes `auction-pop-a` and
    `auction-pop-b` on `td.current-price` (`_auction.scss:423-429` and `:453-487`), so a second
    bump changes the animation name and restarts it. `data-lead` lives for the full 2000 ms of the
    tag and not only for the pop, because the tag colour reads `--bump-accent` from the host
    (`_auction.scss:282-289`). `app-extension-tag` sits after the countdown and shows `+N s`
    (`extensionText`, `extension-tag.ts:4`) for the same `TAG_MS` when `endsOn` grows. Both tags and
    the stamps keep their text in `data-text` and draw it with `::before` and
    `content: attr(data-text)` (`_auction.scss:328-330`, `_hall.scss:127-129`), so no cell gets a
    text node and the old cell text stays the same.
  - `app-countdown` gets `data-left` from `leftBand` (`countdown.ts:4`), `red` under 10 s, `amber`
    under 60 s and no attribute otherwise. The bands colour it on the detail page
    (`_auction.scss:295-306`) and in the list and the running table of my auctions
    (`_hall.scss:213-224`), and `red` also pulses every second.
  - `app-end-stamp` sits in `span.lot-row` on the detail page and in the finished table of my
    auctions. `endStampOf` (`end-stamp.ts:10`) gives SOLD for a Closed auction with a winner, NO
    SALE for a Closed one without, WITHDRAWN for a Cancelled one, three dots for a Pending one and
    nothing for an Active one. The stamp gets `.in`, the slam animation, only when the status
    changes from open to ended while the component lives (`slamsFor`, `end-stamp.ts:67`), so a page
    that loads on an ended auction shows the stamp already placed. The stamp box is 64 px by default,
    and the `row` tiles of my auctions use it with a 10 px stamp font (`_hall.scss:100-110` and
    `:143-148`). Next to a `lot` tile the box is 96 px (`_hall.scss:112`), and on the detail page it
    is 192 px (`_auction.scss:507`). The piece of the 192 px selector that matters is
    `app-item-tile.lot ~`. A plain `app-auction-detail td.lot app-end-stamp` has specificity (0,1,3)
    and loses to the 96 px rule `td.lot app-item-tile.lot ~ app-end-stamp` (0,2,3), while the 192 px
    selector reaches (0,2,4). Do not simplify it back.
  - `_auction.scss` also holds the lot card and bid bar skin (`_auction.scss:86-280`), the YOU chip
    on `span.you` (`_auction.scss:382`) and the grey `p.error.hint` (`_auction.scss:393-400`). The
    hint follows `!bidAmount()`, so an emptied field, where `valueAsNumber` is NaN, shows the grey
    hint like the initial 0. `_hall.scss` holds the status chips on `span.status[data-status]`, the
    end stamp, the list countdown bands and the Legendary edge on
    `app-item-tile[data-rarity='Legendary']` in the list and my auctions (`_hall.scss:226`).
- `pixel/profiles/` holds the player card, `app-player-card`, on `/profile` and `/profiles/:id`, and
  the small components `app-pixel-photo`, `app-xp-bar` and `app-request-pager`. `app-profile-xp`
  lives in `features/profiles/profile-xp.ts`. The pure rules are `card-tier.ts`, `card-print.ts` and
  `monogram-tone.ts` (the `monogramTone` pipe, `MONOGRAM_TONES` 8, `monogram-tone.ts:4`, a plain
  name because the repo's pipes carry no `.pipe` suffix). `card-art.ts` is the canvas art, and the
  components reach it only through `import type`. `cardArtDeps()` (`card-boot.ts:10`) is the
  `StreetBootDeps` that the card, the photo and the pager each pass to `bootStreet`, and its
  `loadScene` imports `./card-art` dynamically (`card-boot.ts:14`), so the art is its own lazy
  chunk. `fontsReady` resolves at once (`card-boot.ts:13`). When `canRunScene` fails (no
  `matchMedia`, no `IntersectionObserver` or no 2D context, `street-boot.ts:24-28`), nothing boots
  and the page keeps its markup without the art.
  - `readPalette` (`card-boot.ts:18`) reads the 17 `--m-*` tokens of `PALETTE_TOKENS`
    (`card-art.ts:23-41`) once from the host after the boot. The tokens already live in
    `pixel/street/_street-theme.scss`, and none was added. `RAMP_TONES` (`card-art.ts:72-77`) holds
    the literal `hi`, `lo` and `dk` tones of the four tiers, and `rampOf` (`card-art.ts:79-82`)
    takes `mid` from the `--m-common` to `--m-legend` tokens. The 18 fixed textures are PNGs in
    `public/pixel/profiles/`. They are the bands `band-glint`, `band-holo` and `band-foil` (widths
    `--bw` 84, 95 and 91 and `--half` 42, 47 and 45, `_player-card.scss:167-183`), `pocket`,
    `pocket-small`, `ring`, `perf`, `plastic`, `peel`, `awning` and the eight `glyph-<platform>`
    files, and the rules load them with `url('/pixel/profiles/...')`. The card faces, the pager and
    the photo are runtime canvas.
  - `tierOf` (`card-tier.ts:10-16`) gives `common` for a null level or one below 10, `rare` from 10,
    `epic` from 30 and `legend` from 60. `TIER_WORD` prints COMMON, RARE, EPIC and LEGEND. Epic
    sweeps a holo band and Legend a foil band (`sweepBandOf`), and Rare and Legend add the ring
    glint (`hasRingGlint`). The face is a computed `CardFace` with `equal: sameFace`
    (`player-card.ts:39-43` and `:78-87`). `sameFace` compares the tier, `noPhoto`, the since text
    and the number (`cardNumber`, `fnv1a(userId) % 300 + 1` as `NNN/300`), and skips the set code
    `ST93` (`SET_CODE`, `card-print.ts:1`), which is a constant. The base canvas repaints only when
    one of the compared fields changes and the top canvas only when the tier changes. The base
    prints NO PHOTO without an avatar (`card-art.ts:389`). A name of 13 characters or more gets
    `data-long` on the card (`LONG_NAME_FROM`, `card-print.ts:3`), and the binder's own `data-long`
    starts above 10.
  - The moments follow `onLevel` (`player-card.ts:154`). The first level is a baseline, and a level
    that is equal, lower or null on either side plays nothing, as does reduced motion. A rise sets
    `data-lvup` to `a` or `b`, alternating (`flip`, `player-card.ts:45`), for `LVUP_MS` 1200
    (`player-card.ts:22`). It plays `pc-pop` (0.5 s on the level digits) and `pc-sweep-once` (1.1 s
    of the holo band). A rise that also changes the tier sets `data-reprint` for `REPRINT_MS` 1700
    (`player-card.ts:23`) and plays `pc-reprint` (0.34 s), `pc-flash` (0.7 s) and `pc-stamp` (1.6 s,
    the tier word). Sass emits the `a` and `b` rules and the keyframes `pc-pop-*`,
    `pc-sweep-once-*`, `pc-reprint-*`, `pc-flash-*`, `pc-stamp-*`, `pg-buzz-*` and `pg-marks-*` from
    one `@each $v in a, b` loop (`_player-card.scss:317`), so a second moment changes the animation
    name and restarts it, as `app-price-bump` does. A pointer over `.pc-stage`
    (`player-card.html:1`) sets `--sheen` through `sheenOf` (`player-card.ts:28-32`), the pointer x
    clamped to 0 to 104 art pixels, and the sweeping bands of a Rare or higher card follow it
    (`_player-card.scss:310-315`). The hover lift is one art pixel (`_player-card.scss:28-30`) and
    there is no tilt, so a Common card only lifts. `app-request-pager` lights its screen and LED and
    sets `data-buzz` to `a` or `b` for `BUZZ_MS` 820 (`request-pager.ts:18`) when `count` grows, and
    plays `pg-buzz` and `pg-marks` for 0.8 s. The first count is a baseline, and under reduced
    motion the pager lights but nothing buzzes. Every timer is cleared on destroy.
  - `[sealed]` goes through `onSealed` (`player-card.ts:169`). The first value sets `shown` with no
    animation, and the host has `data-sealed` while `shown()` is true, which shows `.pc-sleeve` with
    the Private sticker (`_player-card.scss:273-275`). A later change slides the sleeve in for 0.4 s
    (`.pc-sleeve.in`) or out for 0.4 s (`.pc-sleeve.out`) and clears `shown` after `SLEEVE_OUT_MS`
    420 (`player-card.ts:24`), or at once under reduced motion. The own page seals with `isPrivate`
    and the player page with `level === null`, which prints `?` as the level (`levelText`,
    `card-print.ts:25`).
  - `app-pixel-photo` is one 40 by 40 canvas laid over the projected `img.avatar`
    (`.pc-photo > app-pixel-photo`, `_player-card.scss:70-81`). `follow` (`pixel-photo.ts:57`) runs
    when the avatar URL changes. It clears the canvas at once (`cv.width = cv.width`,
    `pixel-photo.ts:61`), so the sharp image shows while the new one decodes (`pixel-photo.ts:69`),
    and it drops a decode whose URL is no longer the requested one (`pixel-photo.ts:73`).
    `pixelPhoto` (`card-art.ts:446`) draws the centred square with smoothing.
  - `.pc-name`, `.pc-lv b`, `.pc-stamp` and `.pc-sticker` keep their words in `data-text` and draw
    them with `::before` and `content: attr(data-text)` (`_player-card.scss:125-129`), so the card
    adds no text node to a page. `aria-hidden="true"` sits on the two card canvases, `.pc-name`,
    `.pc-lv`, `.pc-stamp` and `.pc-sleeve` (`player-card.html:11`, `:16`, `:19`, `:23`, `:41` and
    `:43`) and on the hosts of `app-pixel-photo` (`pixel-photo.ts:20`) and `app-request-pager`
    (`request-pager.ts:33`). The card host stays visible, so the projected `img.avatar` with the alt
    "Avatar" is the accessible photo.
  - `app-profile-xp` reads `HudData.wallet` (`profile-xp.ts:18`), the signal the nav strip reads
    too, and renders nothing while it is null. Otherwise `playerXp(level, lifetimeTurnover)`
    (`hub-rules.ts:28`) gives `share` and `nextAt`, and `app-xp-bar` gets `share`, `turnover` and
    `nextAt` (`profile-xp.ts:21-24`). From level 100 (`MAX_LEVEL`, `hub-rules.ts:26`, a copy of the
    backend cap) `playerXp` returns a share of 1 and a `nextAt` of 10,000,000. The bar fills
    `round(share * XP_SEGMENTS)` segments, with `XP_SEGMENTS` 23 (`xp-bar.ts:3`), and prints
    `turnover / nextAt` through `xpLabel`. It follows the 5 s poll of `HudData`.
    `own-profile.spec.ts` provides a stub `HudData` with a null wallet signal
    (`own-profile.spec.ts:46` and `:54`), the one change to an old spec's setup, so the spec makes
    no wallet request.
  - `_profiles.scss` makes `main:has(> app-own-profile, > app-player-profile)`,
    `app-friends-section`, `app-social-links-section` and `app-player-profile` containers
    (`_profiles.scss:24-29`). The `main` of the player page scrolls sideways itself
    (`main:has(> app-player-profile)`, `_profiles.scss:31-33`), because a sealed page has no table
    for the `main:has(table)` rule (`_tables.scss:58-60`) and its 112u stage (`.pc-stage`,
    `_player-card.scss:15-18`) is wider than a 320 px window. The own page grid answers at 760 and
    1240 px (`:44`, `:121`), the player page at 760 px (`:219`) and the forms at 620 px (`:586`).
    The binder sizes its pockets with `round()`, and `@supports not (width: round(down, 1px, 1px))`
    hides the pocket tiles where it is missing (`_profiles.scss:390-394`). The ring and the flash
    keep a prefixed `-webkit-mask` next to the standard `mask` (`_player-card.scss:147-148` and
    `:189-190`). Two selectors are strong on purpose. The card back resets `tr:hover > *` inside
    its `table` block (`_profiles.scss:134` and `:182`), whose selector starts with
    `:is(app-own-profile, app-player-profile):has(> app-player-card)`, because the plain
    `tr:hover > *` of `_tables.scss:47` would turn the cream back dark. The booth is
    `app-own-profile > app-avatar-section` (`_profiles.scss:456`), because the bare
    `app-avatar-section` ties with the panel rule at `_profiles.scss:5-9`. The player table rule in
    the 760 query (`:219`) ties with the card back block (`:134`), so it must stay after it, and
    `_skin.scss:11-12` loads `_profiles.scss` before `_player-card.scss`.
- `_warehouses.scss` dresses the war list and my wars as a storage yard, and its first block
  (`:3-21`) is older and lays out `p.invites` and `p.raises` of the war page. The yard block
  declares the `--y-*` colours and the two padlock SVGs on `app-warehouse-list` and
  `app-warehouse-history` (`:24-42`). The base colours are the `--y-*` and the street's `--m-*`
  tokens, the fonts are `--m-pixel` and `--m-head`, and the shading inside gradients and shadows
  uses literal hex and rgba tones (for example `:158-160`, `:230-232`, `:390-391`). Both tables
  keep their header row for assistive tech and clip it to 1 px (`:73-79`, `:641-647`).
  - The list is a grid of unit doors, `repeat(auto-fit, minmax(min(100%, 340px), 1fr))`
    (`:46-72`). Each `tr:has(> td)` is one door with a named grid of six rows and is its own
    inline-size container (`:80-102`). Its `::before` is the `UNIT` plate that prints
    `attr(data-unit)` (`:112-125`) and its `::after` is the roll-up door (`:126-153`). On a
    `Bidding` war the door rides up and leaves a lit gap at the bottom (`:154-179`).
  - The nine cells are styled by position. 1 is the tier stencil, painted `--y-paint` by
    `data-tier` `Small`, `Medium` or `Large` and sized with `16cqi` of the door (`:180-208`). 2 is
    the status lamp, green, or amber on a `Bidding` war with a beacon in `::after` (`:209-265`).
    3 is the estimate on cardboard (`:266-299`), 4 the fee tag (`:300-325`), 5 the price slate
    (`:326-353`), 6 the item crate (`:354-377`), 8 the LED timing strip, which shows `- - : - -`
    while empty (`:378-403`), 7 the padlocks (`:404-468`) and 9 the Detail pull bar (`:469-490`).
    Cells 3 to 6 print their captions through `::before` or `::after`, and the template text stays.
  - The padlocks are one `::before` background of five hasps. `data-players` `1` to `5` closes that
    many, and any other count leaves all five open (`:444-468`). `maxPlayers` comes from the server
    options (`WarehousesOptions.cs:6`), and `Backend/src/AuctionServer.Api/appsettings.json:35` sets
    it to 5, so a larger limit would need more hasps.
  - `section.invites` is a fence with one pinned note per `li` (`:491-562`) and the Decline button
    shrinks (`:563-569`). `p.no-wars` is a closed gate (`:570-616`).
  - My wars is a clipboard with its clip at the top, and each `tr:has(> td)` is a receipt stub,
    with two rows in three tilted slightly (`:620-667`). Cells 1 to 7 are labelled by `::before`
    (`:689-711`), the Reason is handwritten and hidden while empty (`:712-723`) and the stamp is
    `td.outcome::after` (`:732-766`), `YOU WON` for `won`, `SOLD` for `lost`, `VOID` for
    `cancelled` and `LIVE` for `running`. `p.no-history` is an empty clipboard (`:767-791`).
  - The only animation is the beacon `y-beacon`, a 2 s rotation inside
    `prefers-reduced-motion: no-preference` (`:794-806`). Outside it the beam stays at
    `opacity: 0` (`:264`). One `@container (max-width: 699px)` block trims the door padding and gap
    (`:808-817`).
- `pixel/wallet/` holds the wallet desk, `app-wallet-desk`, on `/wallet`. It is a night desk with a
  leather billfold of cash, a lockbox and an adding machine with its level tape, and it comes from
  the approved mockup. The three numbers of the wallet table stand on the desk front, see the
  `wallet.html` hooks above.
  - `desk-watch.ts`, `cash-tier.ts`, `level-ladder.ts` and `tape-lines.ts` are pure and import
    nothing from the painter. `desk-watch.ts` holds the types, `deskFit`, `sameWallet`,
    `changedLayers`, `cashState` and `openState`. The painter is `desk-kit.ts` (the layout, `COLS`,
    `ell`, `hash`, `rivet` and `qmix`), `desk-room.ts`, `desk-cash.ts`, `desk-box.ts` and
    `desk-machine.ts`, and `paintDesk(W, mode, wallet)` in `desk-art.ts:31` returns the layout and
    five sprites, `room`, `tape`, `machine`, `box` and `cash`. `DeskView` copies them onto the five
    canvases (`desk-view.ts:57-64`). A null wallet paints the furniture shut (`desk-art.ts:30`). The
    art is 184 px high in the wide layout and 420 in the narrow one (`desk-kit.ts:33`, `:48`).
  - `walletDeskDeps()` (`wallet-desk.ts:20-24`) is `roomDeps` with a dynamic import of
    `desk-view.ts`, behind the same guard as the other scenes. `desk-view.ts` is the only importer
    of `desk-art.ts` (`desk-view.ts:2`), and `wallet-desk.ts` imports `desk-view.ts` with
    `import type` only (`wallet-desk.ts:16`), so the painter loads in a lazy chunk. `DeskView` is a
    `RoomHandle` on the casino `RoomHost` but runs no loop. `pause` and `resume` do nothing
    (`desk-view.ts:49-51`), and it paints only on a change.
  - `pix.ts` gained nine ramps in `R`, `hide`, `bill`, `gunmetal`, `beige`, `keycap`, `panel`,
    `deskwood`, `lcd` and `enamel` (`pix.ts:46-54`). The red of the rubber band stays a local
    `RUBBER` array (`desk-cash.ts:7`). Its darkest tone `#3a0e14` is also `over[0]` of the pawnshop
    clerk's look (`pawnshop/crew.ts:72`), and the outline next to it is ink today, because `rampOf`
    has no entry for that colour (`pix.ts:217-219`). A `rubber` ramp in `R` would make `rampOf`
    claim it and turn the clerk's ink outline red, so `pix.spec.ts:128-130` pins it unclaimed.
  - The scale and the layout come from container queries, not from the window. `_wallet.scss` makes
    `main:has(> app-wallet)` the container `wallet` (`_wallet.scss:4-6`) and sets `--wpx`, the size
    of one art pixel, and `--w-layout` on `app-wallet`. `--wpx` is 2 (`:9`), 1 below 330 px
    (`:13-17`), 3 from 1320 px (`:25-29`) and 4 from 1760 px (`:31-35`). `--w-layout` is `narrow`
    (`:10`) and `wide` from 880 px (`:19-23`). `deskFit` reads both with `getComputedStyle` on the
    host and paints `floor(width / --wpx)` art pixels wide (`desk-watch.ts:25-31`,
    `desk-view.ts:36`). Under `MIN_ART_WIDTH` (40, `desk-watch.ts:23`) nothing paints. The stage is
    sized to the art times `--wpx` (`desk-view.ts:65-68`) and the canvases are `pixelated`
    (`_wallet.scss:56-67`). The page reserves the scrollbar gutter on the root
    (`_wallet.scss:260-262`), so a classic scrollbar cannot shrink `main` and flip the scale.
  - `DeskView.resize` repaints only when the art width, the layout or `--wpx` changed
    (`desk-view.ts:39`) and `setWallet` only when one of the three numbers differs (`sameWallet`,
    `desk-watch.ts:33-40`, `desk-view.ts:44`), so a poll with the same numbers paints nothing.
    `WalletDesk.see` compares each value with the previous one (`wallet-desk.ts:77-84`).
    `changedLayers` names `cash` for `availableFunds`, `box` for `lockedFunds` and `tape` for
    `lifetimeTurnover`, and returns nothing when either side is null (`desk-watch.ts:42-52`), so the
    first value and the first value after a null are baselines. A moment flips `cashM`, `boxM` or
    `tapeM` between `a` and `b` (`nextFlip`, `desk-watch.ts:54-56`), which the template writes
    to `data-m`. Inside `prefers-reduced-motion: no-preference` the canvas runs `w-cash-a` or
    `w-cash-b` for 0.5 s (`_wallet.scss:204`), `w-box-*` for 0.42 s (`:208`) and `w-feed-*` for
    0.46 s (`:212`), and the two keyframe sets of a moment are the same except for the name, so a
    flip restarts the animation (`:211-251`). Cash and box drop in, and the tape slides up from
    9 art pixels below.
  - `cashTier` (`cash-tier.ts:3-10`) maps `availableFunds` to `empty` (0 or less), `crumbs` (under
    300), `start` (under 3000), `fat` (under 100000), `wad` (under 1000000) and `brick`. The lockbox
    is open while `lockedFunds` is 0 (`desk-art.ts:51`). `levelLadder` (`level-ladder.ts:25-37`)
    turns `lifetimeTurnover` into the level, the turnover that level took and the next level with
    its turnover to go, its reward and the share for the bar. Level `n` needs `1000 * n^2` turnover
    and pays `10 * n^2` (`level-ladder.ts:17-23`), and `MAX_LEVEL` is 100 (`level-ladder.ts:1`).
    They mirror `PlayerLevels.TurnoverRequired`, `Reward` and `MaxRewardedLevel`
    (`PlayerLevels.cs:5-8` in Wallets). `tapeLines` (`tape-lines.ts:23-39`) lists the tape, the
    level reached, a rule, `NEXT LV`, `TO GO`, `PAYS` and a bar, or `TOP LEVEL` at the cap. A label
    and figure that do not fit in `TAPE_COLS` (13, `tape-lines.ts:3`) split over two lines
    (`tape-lines.ts:14-21`). The machine display shows `lifetimeTurnover` capped at 99999999
    (`desk-machine.ts:201`).
- The skin sets the page density in `_base.scss` and `_panels.scss`. `main` has no max width, a
  `4u` top padding, each routed page is a grid with a `4u` gap between its blocks, and panels have a
  `4u` padding and a `3u` gap. `_base.scss` sets `max-width: none` on `main` because
  `src/styles.scss:18` still caps `main` at 56rem outside the skin, so deleting the declaration
  narrows every inner page to 896 px.
  `_links.scss` styles every link under `main` by context, as a pressed ghost button with a hover
  lift and the skin's focus ring and no underline. A link in a `p` is a full button, and a `p` with
  two or more links becomes a wrapping row with `font-size: 0`, which hides the ` · ` between them
  without a template change. A link in a `td` or `th` is a compact chip, and a link in a `li` or a
  `p.buy-first` (running text) is an inline chip, so a new paragraph that mixes text and a link
  needs its class added to that list. The links that keep their own look are listed in `$own`
  (`nav a`, `.act > a`, `.wallet-link`, `.wars a`, `.friends a`). The login and register links sit in the door
  sheet, so `pixel/auth/_door-sheet.scss` gives them the same inline chip in paper colours.
  `_wallet.scss` lays the three wallet rows over the wallet desk as plates with a figure under each
  and sets the container, the scale and the layout of the desk, see `pixel/wallet/` above.
  Every page `h2` is visually hidden by `main h2:not(app-warehouse-detail > h2)` in `_base.scss`
  (the standard clip pattern, so the heading stays for screen readers and specs and the grid gap
  closes under the bar or the hall nav). The war page keeps its heading, because the tier is shown
  nowhere else there, in a calm 27px style (`_war.scss`). `_alive.scss` holds the entrance of shelf
  cards, table rows and wallet rows, the hover lift, the stamped notices and the tile hop. The
  `x-stamp` of the notices starts transparent at its own size, with no scale in its first frame,
  because a doubled full-width `p.error` left Chromium a stale sideways overflow after the
  animation. The tile shine lives in `pixel/items/item-tile.scss`. The entrance `x-drop` fills
  `backwards`, never `both`, because a held end frame with `opacity: 1` would beat the dimming of
  unfit cards while picking, as animation values outrank normal declarations. A shelf card drops
  once. `appDropOnce` marks it `.dropped` on the drop's `animationend` and the entrance selector
  skips `.dropped`, because a sort press moves the `@for` nodes and a moved node restarts its CSS
  animation. Every animation and transition in `_alive.scss`, `_inventory.scss`, `_workshop.scss`,
  `_war.scss`, `_warehouses.scss`, `_wallet.scss`, `_auction.scss`, `_hall.scss`,
  `_player-card.scss` and `item-tile.scss` sits inside `prefers-reduced-motion: no-preference`, so
  the hover lift itself stays and only its transition goes. The button and games link transition in
  `_controls.scss` sits outside it, and a `prefers-reduced-motion: reduce` block there switches it
  off.
- The budgets in `angular.json` stay as they are unless the owner decides otherwise.

## Session

`Session` under `core/auth/` owns the token pair in `localStorage` (`auction.token` and
`auction.refresh`) and the token signal. `SessionRefresher` renews the JWT a minute before
`exp`, is injected once in `App` and is the only code that posts `/api/users/refresh`. Keep
these invariants:

- `authInterceptor` returns early for non-`/api/` URLs and the four `AUTH_ROUTES` before it
  injects `SessionRefresher`. The refresher's constructor may send a request through the
  same interceptor, so moving that `inject` above the check risks a DI cycle (NG0200) at startup.
- `Session` never injects `ProfileDirectory` or `SessionRefresher`, because both inject
  `Session`. Code that ends a session clears the directory itself (`handleUnauthorized` in
  `unauthorized.ts` and the refresher's 400 path).
- A 400 from `/refresh` is the only refresh outcome that ends the session. A network failure,
  409, 429 or 5xx keeps the pair and hands back the current JWT.
- jsdom has no `navigator.locks`, so `withRefreshLock` runs the task without a lock in specs.
- Timer specs use Vitest fake timers and call `await vi.advanceTimersByTimeAsync(0)` before
  `TestBed.tick()`, so the code after an awaited POST runs before the assertions.

## Push

`PushClient` under `core/push/` holds the `GET /api/push` stream and is started only from `App`,
whose effect on the session token calls `connect()` on every token change and disconnects on
logout. `connect()` is a no-op while a stream runs for the same `userId`, so a silent refresh
never restarts the stream, and `open()` reads `session.token()` each time it opens. A view never
calls `connect()`. It subscribes with one `refreshOn(poller, topic)` line in its constructor and
keeps its poller as the fallback. Specs replace `PushClient` with `pushStub()` from
`src/testing/push-stub.ts`.
