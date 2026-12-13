<h1 align="center">Auction</h1>

<p align="center">
  <a href="https://auction-game.com"><img src="https://img.shields.io/badge/PLAY_LIVE-auction--game.com-f6dc6a?style=for-the-badge&labelColor=120f1c" alt="Play live at auction-game.com"></a>
</p>

<p align="center">Test the live version at <a href="https://auction-game.com">auction-game.com</a>, right in your browser.</p>

<p align="center"><b>English</b> · <a href="README.pl.md">Polski</a></p>

Auction is a browser game about buying junk cheap and flipping it for profit. Players start with $300, craft items, sell them in timed auctions with anti-sniping, bid on hidden stock in warehouse wars, borrow from the bank, run a pawnshop and gamble at roulette and blackjack. A fleet of 100 scripted bots keeps the market moving around the clock. The game is drawn in pixel art, with a 1990s street at dusk as the hub and a canvas scene for every building. Behind it runs a .NET 10 modular monolith on PostgreSQL with an Angular 22 client, and its nine modules talk only through integration events, with a transactional outbox on the sending side and an apply-once inbox on the receiving side. It is a portfolio and learning project whose point is the architecture.

## Documentation

Bilingual EN/PL, 1:1 structure: [docs/en](docs/en) / [docs/pl](docs/pl). Start with the index.

- [Index](docs/en/README.md) - reading order and a map of every page
- [Architecture](docs/en/ARCHITECTURE.md) - system context, modules, auction flows, data model, CI and known limitations, with diagrams
- [Backend](docs/en/backend/README.md) - projects, running, configuration, request pipeline, tests, and one chapter per module
- [Vision](docs/en/VISION.md) - glossary, target system, what is planned next
- [Conventions](docs/en/CONVENTIONS.md) - how the code, tests and documentation are kept
- [Decisions](docs/en/DECISIONS.md) and [ADRs](docs/en/adr) - why it is built this way
- [State](docs/en/STATE.md) and [Changelog](docs/en/CHANGELOG.md) - where the project stands and how it got here
- [Frontend](docs/en/frontend/README.md), [Bots](docs/en/bots/README.md), [Infrastructure](docs/en/infrastructure.md) - the frontend client, the bot fleet and the platform
- [Deployment](docs/en/deployment.md) - continuous deployment of every green `main` to the production host

<h1 align="center">Screenshot</h1>

| Welcome street | Log in |
|---|---|
| ![The welcome street at dusk with the billboard and the three calls to action](docs/screenshots/welcome.png) | ![The login form pinned to a brick wall next to the members only door](docs/screenshots/login.png) |
| **Hub** | **Auction hall** |
| ![The hub street with the player's cash on the billboard and the subway station below](docs/screenshots/hub.png) | ![Lot cards in the auction hall with prices, countdowns, leaders and hold-to-bid buttons](docs/screenshots/auctions.png) |
| **Auction** | **Inventory and workshop** |
| ![A legendary lot with its bid history and the trading floor drawn in the side gutters](docs/screenshots/auction-detail.png) | ![The workshop press above a shelf of item cards](docs/screenshots/inventory.png) |
| **Storage yard** | **Warehouse war** |
| ![Warehouse wars as roll-up doors in the storage yard](docs/screenshots/warehouses.png) | ![A warehouse war in its raise window, with the player in the lead and the estimate sign in the yard](docs/screenshots/war.png) |
| **Bank** | **Pawnshop** |
| ![Loan offers as cheques next to the bank storefront](docs/screenshots/bank.png) | ![The pawnshop with its hiring board and the shop scene](docs/screenshots/pawnshop.png) |
| **Casino** | **Roulette** |
| ![The casino cage with the chip cashier, the slots and the bar](docs/screenshots/casino.png) | ![A red bet on the betting slip while the roulette table calls no more bets](docs/screenshots/roulette.png) |
| **Blackjack** | **Wallet** |
| ![A blackjack hand in play with the Hit, Stand and Double buttons next to the table](docs/screenshots/blackjack.png) | ![The wallet desk with the billfold, the lockbox and the adding machine](docs/screenshots/wallet.png) |
