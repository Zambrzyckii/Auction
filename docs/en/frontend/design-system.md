# Design system: tokens and stylesheets

> English version. Polish 1:1 counterpart: [../../pl/frontend/design-system.md](../../pl/frontend/design-system.md)

The look of the client is plain SCSS in three layers, a token sheet, one global skin and three skins that load on demand, and none of it sits in `features/`. This chapter covers the tokens and fonts, how the global skin is assembled and scoped, the lazy skins with the code that loads them and the rules for component styles. The pixel UI pass rules, the per-template hooks and the measurements stay in [`Frontend/CLAUDE.md`](../../../Frontend/CLAUDE.md), and this page does not copy them.

## Layers

| Layer | Where | Loaded |
|---|---|---|
| base | [`styles.scss`](../../../Frontend/src/styles.scss) | in the initial bundle, a plain light look for the top bar, tables, forms and the `.error` class |
| theme | [`_street-theme.scss`](../../../Frontend/src/app/pixel/street/_street-theme.scss) | `@use` on the first line of `styles.scss`, holds the fonts and the tokens |
| skin | [`pixel/skin/_skin.scss`](../../../Frontend/src/app/pixel/skin/_skin.scss) | `meta.load-css` on the last line of `styles.scss`, so in the initial bundle |
| lazy skins | `pawnshop-skin`, `bank-skin`, `casino-skin` in [`pixel/skin/`](../../../Frontend/src/app/pixel/skin) | on demand, see below |
| component styles | `styleUrl` of 15 components, the app shell and 14 in `pixel/` | with the component |

The door sheet, [`pixel/auth/_door-sheet.scss`](../../../Frontend/src/app/pixel/auth/_door-sheet.scss), is `@use`d by `styles.scss` as well and styles the login and register frame. The three budgets that bound all of this, the initial bundle and the component style, are in the Build section of [README.md](README.md).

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

The skin is scoped through `inside`. The welcome page, the door pages and the hub are full-frame pages with their own component styles, and the exclusion keeps the skin off them. [`_base.scss`](../../../Frontend/src/app/pixel/skin/_base.scss) sets `color-scheme: dark` on `:root` with the same exclusion. The plain base stays in `styles.scss` for everything the skin does not restyle. A new full-frame page has to join the exclusion list, as the pass rules in `Frontend/CLAUDE.md` say.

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

Some rules for a building stay in the eager skin on purpose. `_casino.scss` and `_bank.scss` hold the frame of the scenes and the rules for the classes a scene sets while it plays, such as `rolling`. They are small and needed the moment a scene renders, see [casino.md](casino.md). The page sheets are the large part, and those are lazy.

## Component styles

A component stylesheet belongs to the pixel layer only. `features/` has no `.scss` and no `styleUrl`, which is the layer boundary in [README.md](README.md), and 15 components use `styleUrl`, the app shell and 14 presentational components, among them `StreetScene`, `DoorScene`, `HubPage`, `NavStrip`, `ItemTile` and `Storeroom`. They style their own `:host` and the parts that the skin should not reach, and the `anyComponentStyle` budget applies to them.

## Related documents

- [README.md](README.md) - the frontend overview, the build budgets and the three layers.
- [canvas-scenes.md](canvas-scenes.md) - the canvas runtime that shares the fonts and the pixel rules.
- [casino.md](casino.md) - the `rolling` and `dealing` classes that the eager casino partial uses.
- [../../../Frontend/CLAUDE.md](../../../Frontend/CLAUDE.md) - the pass rules and the per-template details.
