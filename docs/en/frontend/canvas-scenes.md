# Canvas scenes: boot, rooms and staging

> English version. Polish 1:1 counterpart: [../../pl/frontend/canvas-scenes.md](../../pl/frontend/canvas-scenes.md)

The pixel art of the client is drawn on canvases, and nearly every canvas is booted by one chain that checks the browser, waits for the fonts and loads the drawing code only then. This chapter covers the file roles of a scene, the boot chain, the `RoomHost` that most scenes share, the scenes that boot without it and the module-load detail that matters for tests. The look of the surrounding pages is in [design-system.md](design-system.md), and the hold that keeps a game result back until the scene has played it is in [casino.md](casino.md).

## File roles

A scene is several files with one job each. The casino, bank, pawnshop and wallet families follow the same pattern, and the other scenes follow parts of it.

| File | Role | Imports Angular |
|---|---|---|
| `*-scene.ts` | the Angular component that hosts the canvas, takes inputs and emits outputs | yes |
| `*-room.ts` | the canvas runtime that draws a room and owns its animation loop | no |
| `*-watch.ts` | pure functions that compare two polls and name the steps to play | no |
| `*-stage.ts` | a class that decides whether a step is staged, sets the host class and reports when it ends | no |

A room draws what it is told to show and computes no game rule. The rooms of the casino, bank and pawnshop extend the shared `Room` in [`pixel/casino/room.ts`](../../../Frontend/src/app/pixel/casino/room.ts), which owns the loop. A room starts it on `resume()` or on the first call that needs motion and keeps stepping until `pause()` or `destroy()`, and only the host decides when that is. `pause()` runs the callbacks and animation ends that are still due and finishes every animation, so nothing is left half played while the scene is hidden.

The suffixes are not universal. These scenes use other names for the same roles.

| Scene | Component | Runtime |
|---|---|---|
| wallet desk | `wallet-desk.ts` | `desk-view.ts`, which implements `RoomHandle` without extending `Room` |
| war yard | `war-scene.ts` | `war-yard.ts` |
| workshop | `workshop.ts` | `workshop-scene.ts` |
| door | `door-scene.ts` | `door-view.ts` |
| items | `item-tile.ts` | `item-view.ts` |
| street | `street-scene.ts` | `scene.ts`, with `subway-scene.ts` as a part of it |

Every runtime module in this table and every `*-room.ts` file has no import from `@angular`, which keeps the drawing code testable without a framework. Stage files exist for the roulette, blackjack, bank and pawnshop scenes. Watch files exist for those four and for the cage, the wallet desk, the war yard and the workshop (`craft-watch.ts`). See [bank.md](bank.md) and [pawnshop.md](pawnshop.md) for two of them.

## Boot chain

The diagram follows one scene from its component to a played result, with the roulette as the example.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-canvas-scenes-01-scene-boot.dark.svg">
  <img alt="Scene boot diagram" src="../../diagrams/frontend-canvas-scenes-01-scene-boot.svg">
</picture>

1. The scene component calls `boot()` from `afterNextRender`, reads `prefersReducedMotion()` and passes the options to `RoomHost.start`. The host hands `bootStreet` the canvas, the options, the scene's dependencies and an `alive` check.
2. `bootStreet` in [`street-boot.ts`](../../../Frontend/src/app/pixel/street/street-boot.ts) runs six steps in order. `canRun` needs `matchMedia`, `IntersectionObserver` and a 2d context, and `roomDeps` adds `ResizeObserver`. Then `fontsReady` loads the four scene fonts and stops waiting after 4 seconds. The `alive` check runs, then `loadScene` does the dynamic import of the room module, the `alive` check runs again and the factory builds the room.
3. A failed check, a rejected import or a factory that throws makes `bootStreet` return `null`. The scene then has no room and the page keeps working. The stage reports a result that arrives without a room as done at once, so the page's hold on the balance does not wait for a scene that never came.
4. With a room, `RoomHost` observes the frame with a `ResizeObserver`, listens to the window `resize` and `visibilitychange` and observes the canvas with an `IntersectionObserver`. It then calls `fit()` and `sync()`. The first `sync()` on a visible canvas calls neither `resume()` nor `pause()`, because the host starts out assuming the scene is shown, so the room starts on its own first call that needs motion. Later changes of visibility pause or resume the room and tell the scene through `onVisible`.
5. The scene attaches its stage to the room and stores the room in a signal, and its effects push the bets, chips and history into it from then on.
6. A new spin reaches `SpinStage.see` with the current visibility. When the canvas is visible and motion is allowed, the stage sets the `rolling` host class, arms a watchdog of `ROLL_WATCHDOG_MS` (8 seconds) and calls `room.roll`. The room reports `onSettled` and the stage ends the roll. Otherwise the stage calls `room.roll` if a room exists and ends the roll at once.
7. Ending the roll emits the `settled` output, and the page releases its hold on the balance, the last spin and the history. If nothing emits, `RESULT_HOLD_MS`, 10 seconds, releases it.
8. Destroying the component stops the stage, stops the host, which disconnects the observers, removes the listeners and destroys the room, and clears the room signal.

The street, the door, the war yard and the item scenes call `bootStreet` directly, without `RoomHost`, as the dotted edge of the diagram shows.

## RoomHost

[`RoomHost`](../../../Frontend/src/app/pixel/casino/room-host.ts) is the shared part of steps 4 and 8. Its `parts` are two element getters, the scene's dependencies and an optional `onVisible` callback, and its `visible` getter is `intersecting && !document.hidden`. `roomDeps` builds the dependencies from a loader, with the checks above and `fontsReady(document.fonts)`. `fit()` resizes the room to the frame width and, when the room is wider than the frame, scrolls the frame so that the room's `focusX` stays centered.

Six scenes use the host, `CageScene`, `RouletteScene` and `BlackjackScene` for the casino, `BankScene`, `PawnshopScene` and the wallet desk, which loads `DeskView` through the same `roomDeps`. All of them except the wallet desk also call `loadSkin` for their stylesheet, see [design-system.md](design-system.md).

## Scenes without the host

The scenes below call `bootStreet` themselves and observe the page on their own.

| Scene | Dependencies | Notes |
|---|---|---|
| `StreetScene`, with `browserDeps()` | the street `Scene` | the welcome street |
| `DoorScene` | `doorDeps()` | the login and register frame, needs `ResizeObserver` |
| `WarScene` | `warYardDeps()` | own resize and intersection observers, no `visibilitychange` listener, see [warehouses.md](warehouses.md) |
| `ItemTile`, `Workshop`, `AuctionBackdrop` | their own `*Deps()` | the item icons, the craft press and the auction backdrop, which loads two modules in one dynamic import |
| `PlayerCard`, `PixelPhoto`, `RequestPager` | `cardArtDeps()` | the profile card canvases, see [profiles.md](profiles.md) |

The card recipe is the smallest. [`cardArtDeps`](../../../Frontend/src/app/pixel/profiles/card-boot.ts) checks `canRunScene` only, resolves `fontsReady` at once and has no `ResizeObserver` check, so it is a lighter recipe than `roomDeps`. The `Storeroom` imports its art with a plain dynamic `import()` and does not use `bootStreet`.

Counting dynamic `import()` calls outside the router gives 15, two of them in one expression in `AuctionBackdrop`, and the type-only `typeof import` lines in `card-boot.ts` and `storeroom.ts` are not among them. A page's code arrives with its route, and a scene's drawing code arrives later, only after the checks pass.

## Module-load detail for tests

[`pix.ts`](../../../Frontend/src/app/pixel/street/pix.ts) draws text on a canvas and creates that canvas and its 2d context once, at module load. The Angular unit-test builder runs Vitest with `isolate: false`, so spec files of one worker share modules and the first import fixes which canvas the module holds. A spec that stubs the canvas therefore calls `vi.resetModules()` before its dynamic imports. The other rules for scenes and art follow below.

## Rules for scenes and art

- The specs run on jsdom, which has no canvas, `matchMedia` or `IntersectionObserver`. Code that needs them checks for them first and loads its art with a dynamic import behind that check.
- Scene components and stage files reach their room and art modules only through `import type`. The single loader (`bankRoomDeps()`, `pawnshopRoomDeps()`, `cardArtDeps()`, `walletDeskDeps()`, `backdropDeps()`) holds the dynamic `import()`, so the art stays in its own lazy chunk.
- `pixel/` imports nothing from `core/` or `features/`. The drawing modules under `pixel/street/` and the pure rule files (`*-watch.ts`, `*-stage.ts`, `mood.ts`, `gait.ts`) import nothing from Angular and at most `import type` from their painters.
- Text on canvas is fitted against tables measured in Firefox. `SIGN_FITS` in `pixel/street/signs.ts` lists every sign line with its ink size, and each line keeps `SIGN_MARGIN` art px inside its plate, which `signs.spec.ts` checks. `ADVANCE` in `pixel/street/dialogue.ts` holds the Tiny5 advances that cap a speech line at `MAX_LINE_W`. A new sign line or character joins its table, and a changed font or text needs its size measured again.
- Text-sized art is sized from the widest line the server can send. `signWidth` in `war-yard.ts` derives the war estimate sign from `ItemCountMax` and `MaxMultiplier`, so recheck it when those limits change.
- Values that art modules copy from the backend are updated by hand. `BOARD_FEE` mirrors `PenaltyRate` in the API `appsettings.json`, `level-ladder.ts` and `MAX_LEVEL` mirror `PlayerLevels`, and the five padlock hasps of `_warehouses.scss` match `MaxPlayers` of 5.
- `pixel/items/sprites/names.ts` mirrors the bots' `ITEM_NAMES` plus three starters. A new name draws the mystery sprite until it gets a sprite function, and `catalog.spec.ts` pins both the sprite coverage and the name count.
- The card art reads `--m-*` tokens by name (`PALETTE_TOKENS` in `card-art.ts`). Renaming or removing a token in `_street-theme.scss` silently changes the canvas colours, so update `PALETTE_TOKENS` with it.
- Do not add a `rubber` ramp to `R` in `pix.ts`. `rampOf` would then claim `#3a0e14`, the darkest tone of the pawnshop clerk, and turn the clerk's outline red. `pix.spec.ts` pins this.
- A person sprite keeps its top row empty so hats keep their outline on the bob frames, which `actors.spec.ts` checks. `gait.spec.ts` pins that a planted foot keeps one x for the whole plant.
- The storeroom canvas and its DOM grid share one geometry. `roomLayout` in `storeroom-layout.ts` feeds the canvas, and the grid reads the same numbers through `--per-row`, `--slot-w`, `--row-h` and `--pad-top`. Change them together.
- A `*-stage.ts` class owns the `settled` contract of its scene. Every new value ends in exactly one report, a newer value replaces the pending one and nothing is reported after `stop`. Pages keep their own `RESULT_HOLD_MS` timer and do not rely on the scene for release.
- A spec for a page that embeds `app-profile-xp` provides a stub `HudData` with a null wallet signal, as `own-profile.spec.ts` does, or the page sends a wallet request.

## Related documents

- [README.md](README.md) - the frontend overview.
- [design-system.md](design-system.md) - the lazy skins that scenes load and the fonts they wait for.
- [casino.md](casino.md) - the result hold, the stages and the watchdogs of the casino scenes.
- [bank.md](bank.md) - the bank scene and its stage.
- [pawnshop.md](pawnshop.md) - the pawnshop scene and its steps.
- [warehouses.md](warehouses.md) - the war yard, which boots without the host.
