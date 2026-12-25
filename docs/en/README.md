# AuctionServer documentation

> English version. Polish 1:1 counterpart: [../pl/README.md](../pl/README.md)

AuctionServer is a gamified auction house built as a .NET 10 modular monolith on PostgreSQL: nine modules in one process, talking through a transactional outbox and inbox. These pages describe how the system is put together, how an auction travels through it and what is planned; they are written for a developer who opens the repository for the first time. Every page exists in English and in Polish with the same structure.

## Reading order

1. [ARCHITECTURE.md](ARCHITECTURE.md) - the system context, the modules, the eight flows, the data model and the known limitations. Start here.
2. [backend/README.md](backend/README.md) - the projects, how to run and configure the host, the request pipeline, the error contract and the tests.
3. [backend/messaging.md](backend/messaging.md) - the outbox, the inbox, the retry policy and the catalog of integration events.
4. [backend/auctions.md](backend/auctions.md), [backend/inventory.md](backend/inventory.md), [backend/wallets.md](backend/wallets.md), [backend/warehouses.md](backend/warehouses.md), [backend/banking.md](backend/banking.md), [backend/pawnshop.md](backend/pawnshop.md), [backend/casino.md](backend/casino.md), [backend/profiles.md](backend/profiles.md), [backend/identity.md](backend/identity.md) - one chapter per module.
5. [STATE.md](STATE.md) and [VISION.md](VISION.md) - where the project stands and where it is going.
6. [CONVENTIONS.md](CONVENTIONS.md), [DECISIONS.md](DECISIONS.md) and [adr/](adr) - the rules and the reasons.
7. [frontend/README.md](frontend/README.md), [bots/README.md](bots/README.md), [infrastructure.md](infrastructure.md) - the frontend client, the bot fleet and the platform around the backend.
8. [operations.md](operations.md) - the hands-on runbook for secret files, the vault lifecycle, backups and restores and the bot fleet.
9. [deployment.md](deployment.md) - how a green commit on `main` reaches the production host.

## Map

| Document | Answers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | What are the moving parts, how does an auction travel through them, where are the limits? |
| [backend/README.md](backend/README.md) | Which projects exist, how do I run and configure the backend, what does a request go through, how are tests organised? |
| [backend/messaging.md](backend/messaging.md) | How do modules talk, what happens when a handler fails, which events exist? |
| [backend/auctions.md](backend/auctions.md) | How are auctions created, activated, bid on and closed, and how are they read? |
| [backend/inventory.md](backend/inventory.md) | What is an item, how are items minted, crafted, sold, locked and transferred? |
| [backend/wallets.md](backend/wallets.md) | How is money locked, unlocked, spent and credited, and what can never happen to a balance? |
| [backend/warehouses.md](backend/warehouses.md) | How is a warehouse war stocked, joined, bid on and settled, and what stays hidden until when? |
| [backend/banking.md](backend/banking.md) | How does a loan get granted through the turnover gate, collected at maturity and punished when it goes overdue? |
| [backend/pawnshop.md](backend/pawnshop.md) | How does a player buy premises through the turnover gate and hire a bot, and what happens to the goods the bot spawns? |
| [backend/casino.md](backend/casino.md) | How do wallet money and casino chips flow, and why does every game statistically favour the house? |
| [backend/profiles.md](backend/profiles.md) | Where do player levels and avatars come from, and why does the only consume-only module keep its files in SeaweedFS? |
| [backend/identity.md](backend/identity.md) | How do registration, the session routes backed by Keycloak and bot provisioning work? |
| [VISION.md](VISION.md) | What is the product, what do the terms mean, what is planned next? |
| [CONVENTIONS.md](CONVENTIONS.md) | How are code, tests and documentation kept, what is the definition of done? |
| [DECISIONS.md](DECISIONS.md) | Which decisions were taken when, and why? |
| [adr/](adr) | The twenty decisions with lasting consequences, in context, decision and consequences form. |
| [STATE.md](STATE.md) | What exists right now, what is the environment, what is the next step? |
| [CHANGELOG.md](CHANGELOG.md) | How did the project get here, milestone by milestone? |
| [frontend/README.md](frontend/README.md), [bots/README.md](bots/README.md), [infrastructure.md](infrastructure.md) | What the frontend client does, how the bot fleet trades with players, what the backend offers it and the platform that exists today. |
| [operations.md](operations.md) | How are the secrets generated and rotated, how does the vault behave, how are backups taken and restored, and how is the bot fleet run? |
| [deployment.md](deployment.md) | How does a commit reach the production host, and what keeps the deploy key from doing anything else? |
| [performance.md](performance.md) | How is performance measured, and what did each k6 run show? |
| [../diagrams/README.md](../diagrams/README.md) | How are the diagrams authored and re-rendered? |

## Conventions

- Every page under `docs/en/` has a Polish twin under `docs/pl/` with the same file name, the same number of lines and the same headings; line 3 of each page links to the other language.
- Diagrams are authored in [Mermaid](https://mermaid.js.org/) under [`../diagrams/src/`](../diagrams/src) and committed as pre-rendered SVGs with a light and a dark variant, embedded with `<picture>` so GitHub shows the variant matching the reader's theme at full size. Colours are consistent across pages: orange for clients, indigo for the host, amber for Identity, green for Wallets, blue for Auctions, rose for Inventory, teal for Warehouses, lime for Banking, fuchsia for Pawnshop, cyan for Casino, violet for Profiles, slate for shared pieces, purple for PostgreSQL, stone for systems outside the repository and dashed grey for planned parts. After editing a source run `python3 docs/diagrams/render.py`.
- Code is referenced by relative links to files rather than line numbers, so the links stay valid as files change; identifiers are quoted exactly as they appear in the code.
- Everything in the repository is written in English; the `docs/pl` side is the only Polish text.

Running the project is described in the [root README](../../README.md#quick-start).

## Related documents

- [../../README.md](../../README.md) - the repository front door.
- [../diagrams/README.md](../diagrams/README.md) - the diagram toolchain.
