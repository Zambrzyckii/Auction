# Design system: tokens and stylesheets

> English version. Polish 1:1 counterpart: [../../pl/frontend/design-system.md](../../pl/frontend/design-system.md)

The look of the client is plain SCSS in three layers, a token sheet, one global skin and three skins that load on demand, and none of it sits in `features/`. This chapter covers the tokens and fonts, how the global skin is assembled and scoped, the lazy skins with the code that loads them and the rules for component styles. The rules of the pixel UI pass close the page, and the per-template hooks and measurements are left to the code.

## Layers

| Layer | Where | Loaded |
|---|---|---|
| base | [`styles.scss`](../../../Frontend/src/styles.scss) | in the initial bundle, a plain light look for the top bar, tables, forms and the `.error` class |
| theme | [`_street-theme.scss`](../../../Frontend/src/app/pixel/street/_street-theme.scss) | `@use` on the first line of `styles.scss`, holds the fonts and the tokens |
| skin | [`pixel/skin/_skin.scss`](../../../Frontend/src/app/pixel/skin/_skin.scss) | `meta.load-css` on the last line of `styles.scss`, so in the initial bundle |
| lazy skins | `pawnshop-skin`, `bank-skin`, `casino-skin` in [`pixel/skin/`](../../../Frontend/src/app/pixel/skin) | on demand, see below |
| component styles | `styleUrl` of 15 components, the app shell and 14 in `pixel/` | with the component |

The door sheet, [`pixel/auth/_door-sheet.scss`](../../../Frontend/src/app/pixel/auth/_door-sheet.scss), is `@use`d by `styles.scss` as well and styles the login and register frame. The two budgets that bound all of this, the initial bundle and the component style, are in the Build section of [README.md](README.md).

## Tokens and fonts

`_street-theme.scss` declares four `@font-face` rules and the custom properties of `:root`. The fonts are the four pixel faces under `public/fonts/`, each a latin woff2 subset with `font-display: swap`, and [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md) lists their licences.

| Token | Value | Use |
|---|---|---|
| `--u` | `3px` | the unit of borders, gaps and offsets, used as `var(--u)` or `calc(var(--u) * n)` |
| `--m-pixel` | `'Tiny5'`, `'Micro 5'`, then monospace | body and label text |
| `--m-head` | `'Jersey 15'`, `'Tiny5'`, then sans-serif | the large headings of the skin and the street |
| `--m-logo` | `'Jacquard 12'`, `'Jersey 15'`, then serif | the hub page's logo line |
| `--m-ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | the easing of the skin's animations |

The colors share the prefix `--m-` and come in families.

| Family | Tokens |
|---|---|
| surfaces | `--m-ink`, `--m-night`, `--m-road`, `--m-panel`, `--m-panel2`, `--m-panel-hi`, `--m-line`, `--m-top`, `--m-field-lo`, `--m-felt`, `--m-slat`, `--m-slat-lo`, `--m-slat-edge`, `--m-picked` |
| paper and text | `--m-paper`, `--m-paper2`, `--m-paper3`, `--m-text`, `--m-mute` |
| accents | `--m-taxi`, `--m-taxi-hi`, `--m-taxi-lo`, `--m-red`, `--m-red-hi`, `--m-red-lo`, `--m-green`, `--m-pink`, `--m-lamp` |
| rarity | `--m-common`, `--m-rare`, `--m-epic`, `--m-legend` |
| highlights | `--m-glint`, `--m-glint-soft` |

The door sheet adds a few more tokens of its own on `app-door-page`, such as `--m-paper-hi` and `--m-board`. `--u` is not fixed. The hub page, the nav strip, the welcome street page and the door page set it to `2px` inside a `:host` media query, below 700 pixels of width, and the door page also does it below 916 pixels of height. Everything drawn with `calc(var(--u) * n)` shrinks with it.

The canvas scenes use the same fonts, and a scene waits for them before it draws, see [canvas-scenes.md](canvas-scenes.md).

## Global skin

`_skin.scss` is a list of 22 `@use` lines and each partial owns one concern. The order is `lazy`, `base`, `strip`, `controls`, `forms`, `tables`, `panels`, `feedback`, then the pages, `casino`, `bank`, `profiles`, `player-card`, `warehouses`, `war`, `hall`, `auction`, `lots`, `links`, `inventory`, `workshop`, `wallet` and `alive`. The shared building blocks sit in kit partials that other partials `@use` instead of repeating, `_panel-kit` (the panel and row list mixins), `_counter-kit` (buttons, stamps, plates and the sticky window) and `_casino-kit` (the casino's brass, felt and chip mixins). [`_tools.scss`](../../../Frontend/src/app/pixel/skin/_tools.scss) has three mixins.

| Mixin | Effect |
|---|---|
| `cut-corners` | a `clip-path` that cuts the four corners by one `--u` |
| `inside` | wraps its content in `body:not(:has(app-welcome, app-door-page, app-hub))` |
| `page($host)` | `inside` plus a selector for the page's host element |

The skin is scoped through `inside`. The welcome page, the door pages and the hub are full-frame pages with their own component styles, and the exclusion keeps the skin off them. [`_base.scss`](../../../Frontend/src/app/pixel/skin/_base.scss) sets `color-scheme: dark` on `:root` with the same exclusion. The plain base stays in `styles.scss` for everything the skin does not restyle. A new full-frame page has to join the exclusion list and the top bar hide list in `styles.scss`, see [navigation.md](navigation.md).

The skin relies on a few conventions that show in every partial. Sprites and frames use `image-rendering: pixelated`, and 22 stylesheets set it. Frame art lives under [`public/pixel/`](../../../Frontend/public/pixel) as PNG files that the skin references with `url('/pixel/...')`, and the street art sits under `public/street/`. Motion sits in `prefers-reduced-motion: no-preference` blocks, as in `_alive.scss` and `_pawnshop.scss`.

## Lazy skins

The three heaviest building looks are not in the initial bundle. [`angular.json`](../../../Frontend/angular.json) lists them as global styles with `inject: false` and a `bundleName`, so the builder emits them as separate stylesheets that no page links by default. Each entry sheet `@use`s the page partials of its building and ends with a rule that makes the page visible.

| Skin | Partials | Page host made visible |
|---|---|---|
| `pawnshop-skin` | `pawnshop`, `pawnshop-board`, `pawnshop-shop`, `pawnshop-stock` | `app-pawnshop` |
| `bank-skin` | `bank-window`, `bank-offers`, `bank-loans` | `app-bank` |
| `casino-skin` | `casino-window`, `casino-cage`, `casino-roulette`, `casino-blackjack` | `app-casino`, `app-roulette`, `app-blackjack` |

`loadSkin(doc, name)` in [`lazy-skin.ts`](../../../Frontend/src/app/pixel/skin/lazy-skin.ts) loads one. It keeps a promise per document and name, so a second call returns the first. It reuses a `link` that is already in the head, and otherwise appends a `link` of `rel="stylesheet"` with the `href` `<name>.css`. The promise resolves when the link loads, and also when it fails, in which case the function adds the class `lazy-skin-failed` to the document element. The scene components call it from their constructors with `void loadSkin(inject(DOCUMENT), 'casino-skin')` and the like, `CageScene`, `RouletteScene` and `BlackjackScene` for the casino, `BankScene` and `PawnshopScene`.

[`_lazy.scss`](../../../Frontend/src/app/pixel/skin/_lazy.scss) is in the eager skin and hides the pages of the three buildings with `visibility: hidden` while the class `lazy-skin-failed` is absent. The entry sheet of each skin turns them visible again once it loads. The result is that a page waits for its stylesheet instead of flashing unstyled, and a failed load drops the hidden rule, so the page shows plain markup instead of staying blank. The list in `_lazy.scss` names `app-bank` but not `app-transfers`, although `Transfers` hosts the same `BankScene` and so loads `bank-skin` too, see [bank.md](bank.md).

Some rules for a building stay in the eager skin on purpose. `_casino.scss` and `_bank.scss` hold the frame of the scenes, and `_bank.scss` also holds the rules for the `staging` class that the bank scene sets while it plays. They are small and needed the moment a scene renders. The page sheets are the large part, and those are lazy.

## Component styles

A component stylesheet belongs to the pixel layer only. `features/` has no `.scss` and no `styleUrl`, which is the layer boundary in [README.md](README.md), and 15 components use `styleUrl`, the app shell and 14 presentational components, among them `StreetScene`, `DoorScene`, `HubPage`, `NavStrip`, `ItemTile` and `Storeroom`. They style their own `:host` and the parts that the skin should not reach, and the `anyComponentStyle` budget applies to them.

## Pixel UI rules

The pixel-art UI pass ran on the `ui-ux` branch from 2026-11-17 ([DECISIONS.md](../DECISIONS.md)), and its rules still bind every change to the look.

- Existing templates keep every class name, element type and visible text that a spec selects or asserts. New styling hooks onto them or wraps markup in new presentational components.
- Existing `.ts` files keep their logic and may gain only imports. The owner-requested exceptions are the leader, outbid and fast bid logic of the auction list (2026-12-05) and the quick list and item picker in `create-auction.ts` (2026-12-06).
- The look lives under `src/app/pixel/`. `pixel/<feature>/` holds the frame a page of `features/<feature>/` wraps itself in, and presentational components take inputs, emit outputs and inject no services. A page imports from `pixel/` only the frames and components it puts in its template and the types they take. `features/auth/reveal-password.ts` stays with the forms because it flips the type of the password field.
- Presentational components cannot import from `features/`, so a few values are mirrored, for example `MIN_LEAD_MS` and `MAX_LEAD_MS` in `pixel/auctions/calendar-rules.ts` copy `features/auctions/auction-rules.ts`. Update both sides together.
- Sprites scale by whole numbers with `image-rendering: pixelated` and no smoothing.
- Packages that give a better pixel-art result were allowed for the pass, each named with its reason, outside the plain-SCSS rule and the per-package consent of 2026-11-08. Fonts and other third-party assets are CC0, CC-BY or OFL only, self-hosted under `public/` and listed with source and licence in [`Frontend/CREDITS.md`](../../../Frontend/CREDITS.md).
- The budgets in `angular.json` stay as they are unless the owner decides otherwise.

## Skin rules

- A page skin that would push the initial bundle past its 500 kB warning goes into its own lazy entry. A new lazy skin needs an `angular.json` `styles` entry with `inject: false` and a `bundleName`, a hide rule in `_lazy.scss`, the same selector as the last rule of its entry sheet and a `loadSkin` call from the page's scene component. `loadSkin` relies on the plain unhashed `<name>.css` that `outputHashing: all` produces for a `bundleName` entry.
- A lazy entry compiles on its own, so any partial it `@use`s that emits CSS is emitted again inside it. Lazy partials use only the CSS-free kits (`_tools`, `_counter-kit`, `_casino-kit` and `_panel-kit`) and never `_panels.scss`.
- A lazy sheet stays in `head` after the player leaves the page and comes last in the cascade, so every rule in it is scoped to its page host through `tools.page(host)` or `tools.inside` plus the host.
- The initial bundle sits near its warning and the component style warning is 4 kB, so heavy pages are styled from skin partials and their components carry no stylesheet. Shared card, chip and tag rules use `:is()` lists built from Sass variables, as in `_pawnshop-board.scss`, instead of repeating the long `tools.inside` prefix.
- Every global skin rule goes through `tools.inside`. The deliberate exceptions on `:root` are `color-scheme` in `_base.scss`, `scrollbar-gutter: stable` in `_wallet.scss` (so a classic scrollbar cannot flip the desk scale) and the lazy-skin hide and show rules on `:root:not(.lazy-skin-failed)`.
- The `inside` wrapper adds two type selectors, so the skin beats the base rules of `styles.scss` by specificity, not by order. Several selectors carry extra parts on purpose and must not be simplified, among them the hit-row rule in `_lots.scss` that repeats `x-drop` and `[data-hit]`, the `app-item-tile.lot ~` part of the 192 px end stamp, the `table.offers` and `table.loans` prefixes of the bank fields and the load order of `_profiles.scss` before `_player-card.scss`. New hook class names must not collide with classes that `_feedback.scss` already styles, which is why the blackjack history cells are `log-*`.
- A hook added to a template adds no text node, and nothing changes the text the specs read. Extra labels are drawn with pseudo-element `content` or `content: attr(data-text)`, loose words and separators stay in the DOM under `font-size: 0`, and header rows of restyled tables are clipped to 1 px, never removed. In the lazy building skins every non-empty `content` label uses the alt-text form `content: 'Label' / ''`, so a screen reader does not read it twice.
- A new paragraph that mixes running text with a link joins the inline-chip list in `_links.scss`, and links that keep their own look are listed in `$own`.
- `_base.scss` sets `max-width: none` on `main`, because `styles.scss` still caps `main` at 56rem. Every page `h2` is visually hidden except `app-warehouse-detail > h2`.
- Buttons built with the `chunky` mixin on dark, lacquer, paper or gold surfaces pass a contrasting `$ring`, because the default ink focus ring vanishes there.
- The custom controls `app-item-picker`, `app-price-stepper` and `app-date-picker` sit right after their label, not inside it, because a press inside a label activates its first control again. The native `<select>` stays hidden in the DOM (clipped, not `display: none`) and the create form is `novalidate`, because `FormField` writes `required` onto that hidden select. Selectors that look at the sibling after a label also allow a `+ style +` variant, because the dev build puts a `<style>` element there.

## Layout, motion and browser rules

- The global stylesheet, the skin and the lazy sheets hold no viewport media query. Chromium re-creates the `@font-face` faces of a stylesheet whose viewport media query flips, which drops the loaded pixel fonts and lets a canvas redraw its text in a fallback font. Page frames switch `--u` in their own component stylesheets, and the skin uses container queries (`app-hall-nav` at `@container (max-width: 339px)`) or a host attribute set from script (`data-wide` on `app-war-scene`).
- The skin sets no `animation` on form fields, because Signal Forms watch validity through the `ng-valid` and `ng-invalid` animations.
- `main:has(table)` in `_tables.scss` makes `main` a scroll container, which switches off `position: sticky` below it. A page with a sticky scene sets `overflow-x: clip` on its `main`, as the `sticky-window` mixin in `_counter-kit.scss` does, and a page without a table that can still overflow needs its own `overflow-x: auto`.
- Scene frames are 9-slice PNGs applied with `border-image: url(...) 12 / 24px repeat`. Use `repeat`, never `round`, because `round` squeezes the tiles off whole pixels. Only the PNGs are committed, the generator scripts are not in the repository.
- Shelf cards in `_inventory.scss` use `content-visibility: auto` with `contain-intrinsic-size`, which keeps Firefox style time flat with many cards.
- A wrapper component cannot style content projected into it, because emulated encapsulation scopes its styles to its own template. The door pages therefore style the projected forms from the global `_door-sheet.scss`, every rule under `app-door-page`.
- Firefox keeps a text field at least as tall as the normal line height of its font, so the door sheet inputs set `height: calc(27px + var(--u) * 6)`. Firefox also draws a calendar icon in `input[type='date']` that no pseudo-element reaches, so inside `@supports (-moz-appearance: none)` the door sheet covers it with `label:has(> input[type='date'])::after` and `pointer-events: none`, which needs the wrapping `label` of `register.html`.
- Motion animates `transform` and `opacity` or draws on a canvas, and pauses off screen. Every `animation` and `transition` in the skin and in `item-tile.scss` sits inside `prefers-reduced-motion: no-preference`, except the button transition in `_controls.scss`, which has its own `reduce` block. Glows are overlays animated by opacity, never an animated `box-shadow`.
- To restart a CSS animation on each event, define two identical keyframe sets ending in `-a` and `-b`, generated by one `@each $v in a, b` loop, and flip a data attribute between them (`data-hit`, `data-won`, `data-bump`). A single keyframe name does not restart.
- The entrance `x-drop` fills `backwards`, never `both`, because a held end frame beats the dimming of unfit cards. `appDropOnce` adds `.dropped` on `animationend`, so a sort that moves the nodes does not replay the entrance.
- Hold-to-press buttons (`app-fast-bid`, `app-hold-button`) use `aria-disabled` instead of `disabled`, so they keep keyboard focus after a hold fires, and decorative canvases and CSS-drawn text are `aria-hidden`.

## Related documents

- [README.md](README.md) - the frontend overview, the build budgets and the three layers.
- [canvas-scenes.md](canvas-scenes.md) - the canvas runtime that shares the fonts and the pixel rules.
- [casino.md](casino.md) - the hold that keeps a game result back until the scene has played it.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - the commands and the short map for agents.
