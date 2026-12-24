# Navigation: routes, shell and hub

> English version. Polish 1:1 counterpart: [../../pl/frontend/navigation.md](../../pl/frontend/navigation.md)

The client is a single-page app whose router maps URLs to lazily loaded page components, wraps them in one shell and shows a strip of building names above the pages that belong to a building of the game. This chapter covers the route table with its guard and redirects, the shell, the strip, the welcome street and the hub page with its HUD and meter effects.

## Routes

All routes are declared in [`app.routes.ts`](../../../Frontend/src/app/app.routes.ts), and the router is configured in [`app.config.ts`](../../../Frontend/src/app/app.config.ts) with `provideRouter(routes, withComponentInputBinding())`. The array has 24 entries. 21 of them load a component lazily with `loadComponent` and a dynamic `import()`, so a page's code is fetched on the first visit. The other three are redirects. 16 of the lazy routes have `canActivate: [authGuard]` and 5 are public.

| Path | Component | Access | Strip |
|---|---|---|---|
| `''` (full match) | redirect to `hub` when `Session.isLoggedIn()`, otherwise to `welcome` | | |
| `auctions` | `AuctionList` | public | Auction hall |
| `auctions/new`, `auctions/mine` | `CreateAuction`, `MyAuctions` | guard | Auction hall |
| `auctions/:id` | `AuctionDetail` | public | Auction hall |
| `login`, `register` | `Login`, `Register` | public | none |
| `login/callback` | redirect to the return address stored before the login, otherwise as the empty path | | |
| `welcome` | `Welcome` | public | none |
| `hub` | `Hub` | guard | none |
| `inventory`, `wallet` | `Inventory`, `Wallet` | guard | Your room |
| `profile`, `profiles/:id` | `OwnProfile`, `PlayerProfile` | guard | Your room |
| `transfers`, `bank` | `Transfers`, `Bank` | guard | Checks cashed |
| `casino`, `casino/roulette`, `casino/blackjack` | `Casino`, `Roulette`, `Blackjack` | guard | Card room |
| `pawnshop` | `Pawnshop` | guard | Pawnshop |
| `warehouses`, `warehouses/mine`, `warehouses/:id` | `WarehouseList`, `WarehouseHistory`, `WarehouseDetail` | guard | Storage yard |
| `**` | redirect to `auctions` | | |

Routes match in declaration order, so the static paths `auctions/new`, `auctions/mine` and `warehouses/mine` are declared before the `:id` routes that would otherwise capture them. The auction list and detail are public so a visitor can browse before registering.

The diagram follows one navigation from the URL to the rendered page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-navigation-01-route-map.dark.svg">
  <img alt="Route map diagram" src="../../diagrams/frontend-navigation-01-route-map.svg">
</picture>

1. An empty path runs the redirect function. A logged-in player goes to `hub` and anyone else to `welcome`. `isLoggedIn` only checks that a token with a user id exists, so an expired token still counts and the guard decides afterwards.
2. A URL that no route matches falls to the `**` route and ends on `auctions`.
3. A public route renders at once.
4. A guarded route first runs `authGuard`. It lets the navigation through when a token that decodes is stored, expired or not, see [session.md](session.md), and otherwise redirects to `/login` with the requested URL as `returnUrl`.
5. The login door sends the player to Keycloak, which returns to `/login/callback`. That route redirects to `returnUrl` when `sanitizeReturnUrl` accepted it and to `/hub` otherwise. A login that did not succeed ends on `/welcome`.
6. Every page renders inside the shell below, and the strip appears only when the first URL segment maps to a building.

Components read route parameters from the `ActivatedRoute` snapshot, `auctions/:id` in `AuctionDetail`, `warehouses/:id` in `WarehouseDetail`, `profiles/:id` in `PlayerProfile`, and the `to` query parameter that pre-fills the recipient in `Transfers`. They do this although `withComponentInputBinding()` is enabled, and no routed component uses input binding today.

## Shell

[`App`](../../../Frontend/src/app/app.ts) is the root component. Its template [`app.html`](../../../Frontend/src/app/app.html) holds three things in order, a top bar, `<app-hub-strip />` and a `<main>` with the `<router-outlet />`. The top bar has a plain link per module (Auctions, Warehouses, Inventory, Wallet, Transfers, Bank, Pawnshop, Casino, Profile) and, on the right, the player's email with a Log out button or the Log in and Register links.

The top bar is hidden by two rules in [`styles.scss`](../../../Frontend/src/styles.scss). One applies while the page contains `app-welcome`, `app-door-page` (the login and register frame) or `app-hub`, the other while the page contains the rendered strip. Every route in the table above falls under one of them, so the bar is a fallback today and the strip or the street scenes are the navigation players see.

`App` also owns one background task. An effect connects or disconnects the push stream with the token, see [data-flow.md](data-flow.md). The token itself is kept fresh by `OidcSession`, which starts before the first route, see [session.md](session.md).

## Strip

[`HubStrip`](../../../Frontend/src/app/features/hub/hub-strip.ts) wraps the presentational `NavStrip` of the pixel layer. It tracks the current URL (`urlAfterRedirects` of every `NavigationEnd`) and asks `stripWhere` in [`hub-rules.ts`](../../../Frontend/src/app/features/hub/hub-rules.ts) for a building name. The function ignores the query string and the fragment, takes the first path segment and looks it up.

| First segment | Building | Strip text |
|---|---|---|
| `auctions` | `auction` | Auction hall |
| `warehouses` | `storage` | Storage yard |
| `inventory`, `wallet`, `profile`, `profiles` | `room` | Your room |
| `transfers`, `bank` | `bank` | Checks cashed |
| `pawnshop` | `pawn` | Pawnshop |
| `casino` | `casino` | Card room |

Any other segment (`hub`, `welcome`, `login`, `register`) returns `null` and the strip is not rendered. The strip receives the back link (`/hub` for a logged-in player, `/welcome` otherwise), the sign-in state, the available funds and the level, and it emits `loggedOut`, which `HubStrip` turns into `OidcSession.logout()`. The funds and the level come from `HudData`, see [data-flow.md](data-flow.md) for its polling.

## Welcome

[`Welcome`](../../../Frontend/src/app/features/welcome/welcome.ts) is the public street. It passes `BUILDING_LINKS` and `BUILDING_PATHS` from [`welcome-rules.ts`](../../../Frontend/src/app/features/welcome/welcome-rules.ts) to the pixel `StreetPage` and navigates to the path of the building a visitor opens.

| Building id | Name | Path |
|---|---|---|
| `room` | Your room | `/inventory` |
| `auction` | Auction hall | `/auctions` |
| `pawn` | Pawnshop | `/pawnshop` |
| `bank` | Checks cashed | `/bank` |
| `casino` | Card room | `/casino` |
| `storage` | Storage yard | `/warehouses` |

Logged-out visitors end up here after a logout and when the empty path is opened without a token. The same table feeds the hub and the strip.

## Hub

[`Hub`](../../../Frontend/src/app/features/hub/hub.ts) is the signed-in version of the street. It opens the same buildings, adds the player profile (`/profile`) and a logout, and animates changes of the player's money and level on the street scene.

- **HUD.** A `computed` joins the wallet, the username and the level from [`HudData`](../../../Frontend/src/app/features/hub/hud-data.ts) into a `HudState` with the name, the available funds, the level, the progress `share` towards the next level and the turnover `nextAt` it needs. It stays `null` until all three have loaded and uses a custom equality check so an unchanged poll does not re-render. `playerXp` computes the progress, level n starts at a turnover of 1000 times n squared and the share is 1 at level 100.
- **Total.** Available plus locked funds. The effects compare this number between two readings, so moving money into a lock does not change it.
- **Effects.** An effect compares each new reading with the previous one and calls `buildFx` in [`meter-rules.ts`](../../../Frontend/src/app/features/hub/meter-rules.ts). A higher level produces a level-up effect with the reward of 10 times n squared for each level gained. Any other change of the total produces an event effect at a building, a gain with coins and bills and a loss with sparks.
- **Which building.** `Hub` subscribes directly to six push topics and records when each arrived. `meterTopic` picks the newest topic from the last 6 seconds, and the two topics the code treats as broadcast, `AuctionListChanged` and `WarehouseChanged`, count only when the player's own `WalletChanged` arrived in the same window, which pairs the event with a change of this player's wallet. Without a usable topic the effect falls back to a wire transfer at the bank.

| Topic | Building | Word for a gain | Word for a loss |
|---|---|---|---|
| `AuctionListChanged` | `auction` | `SOLD` | `YOU WON` |
| `WarehouseChanged` | `storage` | `WAR WON` | `WAR ENTRY` |
| `CasinoChanged` | `casino` | `CASHED OUT` | `CHIPS` |
| `LoanChanged` | `bank` | `LOAN` | `PAID BACK` |
| `PawnshopChanged` | `pawn` | `PAWNSHOP` | `PAWNSHOP` |
| none usable (fallback) | `bank` | `WIRE IN` | `WIRE OUT` |

## Related documents

- [README.md](README.md) - the frontend overview.
- [session.md](session.md) - the guard, the redirects around login and the logout.
- [data-flow.md](data-flow.md) - the polling and push behind the HUD.
- [../backend/wallets.md](../backend/wallets.md) - the wallet fields and the level ladder the HUD reads.
