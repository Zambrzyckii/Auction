# Bot fleet overview

> English version. Polish 1:1 counterpart: [../../pl/bots/README.md](../../pl/bots/README.md)

The bot fleet is a Python program in [`Bots/`](../../../Bots) that gives every player a counterparty on the market. It is one asyncio process that logs in 100 bot accounts with the default configuration, listens to the market events on RabbitMQ and acts through the nginx gateway exactly as a player does. The bots are scripted, not driven by a language model, and they are not the pawnshop bots, which are rows driven by `PawnshopKeeper` inside the backend ([pawnshop.md](../backend/pawnshop.md)). This page lists the package map, the lifecycle of the process, the summary line it logs, the invariants, the tests and the known gaps, and indexes the chapters of this folder. The reasoning behind the design is in [ADR-018](../adr/018-scripted-market-bots.md), and the commands for developers are in [`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md).

## Package map

The package [`auction_bots`](../../../Bots/src/auction_bots) has one folder per concern, and each chapter of this folder follows one or two of them.

| Area | Files | Chapter |
|---|---|---|
| entry point and wiring | [`app.py`](../../../Bots/src/auction_bots/app.py), [`__main__.py`](../../../Bots/src/auction_bots/__main__.py) | this page |
| configuration, logging, secrets | [`config.py`](../../../Bots/src/auction_bots/config.py), [`logging.py`](../../../Bots/src/auction_bots/logging.py), [`secrets.py`](../../../Bots/src/auction_bots/secrets.py) | [operations.md](operations.md) |
| HTTP access | [`api/client.py`](../../../Bots/src/auction_bots/api/client.py), [`api/budget.py`](../../../Bots/src/auction_bots/api/budget.py), [`api/models.py`](../../../Bots/src/auction_bots/api/models.py) | [accounts-and-gateway.md](accounts-and-gateway.md) |
| accounts | [`fleet/identity.py`](../../../Bots/src/auction_bots/fleet/identity.py), [`fleet/registry.py`](../../../Bots/src/auction_bots/fleet/registry.py) | [accounts-and-gateway.md](accounts-and-gateway.md) |
| market feed | [`feed/consumer.py`](../../../Bots/src/auction_bots/feed/consumer.py), [`feed/events.py`](../../../Bots/src/auction_bots/feed/events.py), [`feed/dedupe.py`](../../../Bots/src/auction_bots/feed/dedupe.py) | [market-feed.md](market-feed.md) |
| market view | [`market/state.py`](../../../Bots/src/auction_bots/market/state.py), [`market/ledger.py`](../../../Bots/src/auction_bots/market/ledger.py) | [market-feed.md](market-feed.md) |
| personas and agents | [`fleet/persona.py`](../../../Bots/src/auction_bots/fleet/persona.py), [`fleet/archetypes.py`](../../../Bots/src/auction_bots/fleet/archetypes.py), [`fleet/agent.py`](../../../Bots/src/auction_bots/fleet/agent.py) | [trading.md](trading.md) |
| auction policies | [`fleet/policies/bidding.py`](../../../Bots/src/auction_bots/fleet/policies/bidding.py), [`valuation.py`](../../../Bots/src/auction_bots/fleet/policies/valuation.py), [`listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py), [`stock.py`](../../../Bots/src/auction_bots/fleet/policies/stock.py) | [trading.md](trading.md) |
| warehouse wars | [`warehouses/watcher.py`](../../../Bots/src/auction_bots/warehouses/watcher.py), [`fleet/policies/warehouse.py`](../../../Bots/src/auction_bots/fleet/policies/warehouse.py) | [warehouse-wars.md](warehouse-wars.md) |
| steering | [`director/controller.py`](../../../Bots/src/auction_bots/director/controller.py), [`director/knobs.py`](../../../Bots/src/auction_bots/director/knobs.py) | [director.md](director.md) |
| outside the package | [`bots.toml`](../../../Bots/bots.toml), [`Dockerfile`](../../../Bots/Dockerfile), [`pyproject.toml`](../../../Bots/pyproject.toml), [`scripts/live_probe.py`](../../../Bots/scripts/live_probe.py), [`scripts/keycloak_token_check.py`](../../../Bots/scripts/keycloak_token_check.py), [`tests/`](../../../Bots/tests) | [operations.md](operations.md) |

## How the fleet runs

The diagram shows the data and the control flow between the parts of the process and the host it talks to.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-01-fleet-loop.dark.svg">
  <img alt="Bot fleet loop diagram" src="../../diagrams/bots-01-fleet-loop.svg">
</picture>

1. The API publishes the four public auction events from its outbox to the exchange `auctionserver.market` with publisher confirmations, and `FeedConsumer` reads them from the fleet's own durable queue, dropping duplicates by `MessageId`.
2. The events change `MarketState`, which holds one view per auction. Every 60 seconds the process also calls `GET /api/auctions` and merges the answer into the state, which is the dashed edge back from the API.
3. Each change is sent to the agents, so every `BotAgent` can react to it after the delay of its persona. When an auction finishes, the state also records an outcome in the `OutcomeLedger`, but only if exactly one side was a human.
4. The `Director` reads the human outcomes from the ledger, the number of live auctions from the state and the saga latencies from the agents, and every minute it publishes new knobs to the agents and to the `WarehouseWatcher`. It also sets the rate of the saga bucket.
5. An agent takes a token from the saga bucket before a bid, a listing or a sale to the shop, because each of them starts a saga on the host. The watcher raises and joins without that bucket and records the `human_won_war` outcomes in the ledger.
6. Every request of agents and watcher goes through one `GatewayClient`, whose token bucket stays under the gateway's limit for authenticated calls, and from there through nginx to the API. The logins of the fleet use the same client and go through nginx to Keycloak's token endpoint.

## Startup and shutdown

[`app.main`](../../../Bots/src/auction_bots/app.py) resolves the configuration file, reads the three secret files, configures the logging with those three values as the secrets to redact and installs handlers that set the stop event on SIGTERM and SIGINT. Then it runs `run`, which does the following in order.

| Step | What happens |
|---|---|
| objects | builds `FleetRegistry`, `OutcomeLedger` (capacity `max(window * 2, 100)`, so 100 with the default window of 50), `MarketState`, `RecentIds`, `TokenEndpoint`, `GatewayClient` and `FeedConsumer` |
| watchdog | starts `watch_for_stall`, which checks every 30 seconds and ends the process with code 1 when no response has arrived for `stall_timeout_s` (600 seconds) |
| accounts | for each index from 0 to `fleet.size - 1` samples a persona from `random.Random(seed + index)`, derives the identity and calls `provision_or_login` through `provision_with_patience`, which waits while the gateway is unavailable, a failed bot is skipped and noted in the registry |
| guard | when no bot could log in, logs an error and idles until the stop event or the watchdog |
| first resync | one `GET /api/auctions`, a failure is only logged, and the ledger starts recording through `enable_outcomes()` only after this call |
| control | creates the saga bucket, the `Director` and the `AuctionGate` |
| agents | one `BotAgent` per session in index order, each with its own `random.Random` seeded from `seed` and the index |
| watcher | one `WarehouseWatcher` whose coordinator is the session with the lowest index |
| tasks | starts the consumer, the director, the watcher, the summary loop and the resync loop, then one task per agent |

The first tick of an agent waits `startup_ramp_s * position / count` seconds, which is 600 seconds across the fleet by default. Reactions to the market start at once, only the tick work (the wallet, the top-up and the relisting) is spread out. On the stop event `run` gives the tasks 5 seconds to finish and cancels the rest.

## The fleet summary line

Every 60 seconds `summary_loop` logs the line `fleet summary`, and the director logs its own line `knobs` at the same pace ([director.md](director.md)). The summary carries these keys.

| Key | Meaning |
|---|---|
| `logged_in` | the number of sessions made at startup, it never drops afterwards |
| `topups` | the sum of the amounts the bots added to their wallets, in currency and not in calls |
| `paid_to_humans`, `received_from_humans` | sums of the final price over the outcomes in the ledger, `human_sold` counts as paid and the other two sides as received |
| `active_listings` | the number of views in `MarketState`, which includes the auctions of players |
| `pending_listings` | the listings the agents created and did not yet see leave their own live list |
| `bids_per_min` | the bids placed since the previous summary |
| `rate_limited`, `conflicts` | the counters of 429 and 409 responses of the `GatewayClient`, cumulative since start |
| `saga_p50_s` | the median of the last 20 saga latencies of each agent, pooled |
| `knobs` | the five values of the current `Knobs` |

The two sums read `ledger.recent(500)`, but the ledger keeps at most 100 outcomes with the default window, so they cover the last 100 outcomes and not the whole run. A `human_won_war` outcome counts as received, although the host burns the winner's payment.

## Invariants

[`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md) states the invariants of the fleet, and the code backs each of them.

- The policy functions in [`fleet/policies/`](../../../Bots/src/auction_bots/fleet/policies) decide from their arguments only. They import no IO and no clock, and the same holds for the director's `control_step`.
- Every HTTP request goes through one `GatewayClient`, and its 20 places in flight, its bucket and the login gate are the only gates in front of the network. The saga bucket is a second `TokenBucket`, but only agents and the director touch it.
- An account is human when its id is not in the registry. [`FleetRegistry.is_human`](../../../Bots/src/auction_bots/fleet/registry.py) is true for any id that is not `None` and not registered, so the backend needs no flag for it.
- Secrets stay out of logs and `repr`. The logging filter replaces the API key, the AMQP password and the Keycloak client secret, `TokenEndpoint` leaves that secret out of its `repr`, and the derived bot passwords are kept out by `repr=False` on the field and by never being logged.
- The fleet changes nothing in `Backend/` or `Frontend/`. It uses the public API, the bot-only endpoints, Keycloak's token endpoint and the market feed.

## Testing

The suite has 174 tests, counted with `pytest --collect-only -q`. Run from `Bots/` after creating the virtual environment described in [`Bots/CLAUDE.md`](../../../Bots/CLAUDE.md).

| Group | Tests | What it covers |
|---|---|---|
| `tests/unit/` | 163 | the policies, the director, the state and ledger, the client and budget, identity, the consumer, the watcher and the agent, in 24 files |
| `tests/sim/` | 10 | the virtual-time simulator, 5 tests of the fake market and 5 guarantee scenarios |
| `tests/broker/` | 1 | the consumer against a real RabbitMQ container, marked `broker` |

The simulator in [`tests/sim/`](../../../Bots/tests/sim) has three parts. `Scheduler` is a virtual UTC clock with a heap of callbacks and a `sleep` that agents use instead of the real one, `FakeMarket` is an in-memory host with saga delays, anti-sniping and warehouse constants, and `SimHuman` is a scripted account outside the registry. The five guarantees in [`test_guarantees.py`](../../../Bots/tests/sim/test_guarantees.py) are that a human buyer never pays above `buy_cap`, that a human seller gets at least the official price, that the director converges in 20 steps, that the peak request rate stays inside the gateway limits and that the fleet never bids on its own auctions. The convergence test is the exception, because it is a plain numeric loop over `control_step` and does not use the simulator.

The `broker` marker is declared in [`pyproject.toml`](../../../Bots/pyproject.toml), so `pytest -m "not broker"` runs everything that needs no Docker. The `bots` job of CI runs `ruff check`, `ruff format --check` and `pytest -q` on Python 3.14 ([operations.md](operations.md)).

## Known gaps

These are facts about the current code, not plans.

- When no bot can log in, for example because of a wrong API key or because Keycloak is down, `run` logs an error and idles. The watchdog ends the process after 10 minutes of silence and `restart: unless-stopped` starts it again, so the fleet repeats the logins in a loop until the cause is gone.
- A bot refreshes its token only after a 401. `BotSession.relogin_at` is computed and never read, and the whole fleet logs in within a few minutes. The tokens therefore expire within the same few minutes about 24 hours later, and the re-logins queue behind the 1.2 second login gate, which serves two calls per bot.
- The watcher has no re-login path. It handles `ApiError` as a log line and relies on the tick of an agent to replace the shared session object, which `agent.session` returns. That the watcher then sees the new token is read from the code and not observed.
- A gateway outage longer than 10 minutes restarts the fleet while the gateway is still down. A bot whose login fails is skipped until the next restart, and the fleet then treats its old auctions as human ones.
- `Persona.bot_war_cap` and `Persona.rarity_taste` are drawn and never read, they only consume random draws. The `knobs` parameter of `value_of` is unused, and `leave_warehouse` is defined and never called.
- Bot money is minted. A bot below its top-up threshold calls the bot-only `POST /api/wallets/funds`, so a fleet that trades with itself adds currency, and nothing removes it. [performance.md](../performance.md) measured 278 thousand added in ten minutes through the `topups` counter.
- The ledger and the summary sums are bounded by the ledger capacity of 100, not by the 500 the summary asks for.

## Chapters

| Chapter | What it explains |
|---|---|
| [README.md](README.md) | this overview, the package map, the lifecycle, the summary line, the invariants, the tests and the known gaps |
| [accounts-and-gateway.md](accounts-and-gateway.md) | the derived identities, provisioning and login, the registry, `GatewayClient`, the two buckets and the gateway zones |
| [market-feed.md](market-feed.md) | the queue and the consumer, the four events, deduplication, `MarketState`, resync and the `OutcomeLedger` |
| [trading.md](trading.md) | personas and archetypes, valuation, the reaction and the tick of `BotAgent`, `decide_bid`, listing and minting |
| [warehouse-wars.md](warehouse-wars.md) | `WarehouseWatcher`, human detection, filling a lobby, raising, the decoded value and the war outcome |
| [director.md](director.md) | the knobs and the three control laws, the control loop and the two different saga medians |
| [operations.md](operations.md) | configuration, logging, the image, Compose, production, CI and the live probe |

## Decisions

- One scripted process for the whole fleet, one token bucket under the gateway limit and one saga bucket, instead of one process per bot, accepted on 2026-11-18, see [ADR-018](../adr/018-scripted-market-bots.md).
- The bots are ordinary accounts with the `Bot` role, so every market action passes the same validation and events as a player's action, see [identity.md](../backend/identity.md).
- Mutating requests are never queued, for bots or for players, see [ADR-008](../adr/008-synchronous-writes-outbox-boundary.md).

## Related documents

- [../ARCHITECTURE.md](../ARCHITECTURE.md) - how the whole system fits together.
- [../backend/identity.md](../backend/identity.md) - bot provisioning, the `Bot` role and the token lifetimes.
- [../backend/warehouses.md](../backend/warehouses.md) - the wars the watcher joins.
- [../backend/messaging.md](../backend/messaging.md) - the outbox and the event catalog behind the feed.
- [../infrastructure.md](../infrastructure.md) - the gateway and the broker the fleet depends on.
- [../../../Bots/CLAUDE.md](../../../Bots/CLAUDE.md) - developer commands and the invariants.
