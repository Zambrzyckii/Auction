# Docs refresh research: bots (2026-12-06)

Transcribed report of the bots research agent, run against branch `ui-ux` at `90f0baf`.
Working notes for `../2026-12-06-docs-refresh-design.md`. Re-verify every number and
line reference at write time. Paths are under `Bots/` unless noted. The fleet has about
2,600 lines of source in `Bots/src/auction_bots/`, plus a 616-line virtual-time
simulator and a 641-line live probe. Test count collected with `pytest --collect-only`,
155 tests.

## Why this split

The package already has six folders (`api/`, `feed/` with `market/`, `fleet/`,
`warehouses/`, `director/`, plus `app.py`, `config.py`, `logging.py`). Each chapter
follows one of them, the way each backend chapter follows one module. Operations gets
its own chapter because Compose, production, CI and the live probe live outside `src/`
and are what an operator reads. Tests stay in the README, as in
`docs/en/backend/README.md`. `trading.md` is the biggest chapter (personas plus agent
plus three policies). If it passes about 250 lines, split `personas.md` out of it.

## 1. Chapter outlines with evidence

### README.md (overview, package map, lifecycle, tests, limits)

- Purpose: one asyncio process for the whole fleet, size from config (`bots.toml:1-4`,
  `app.py:80-249`). ADR-018 gives the reasoning.
- Package map as an Area | Files table like the backend README.
- Startup order: personas and identities built per index with seed + index
  (`app.py:112-117`), a failed bot is skipped (`app.py:120-126`), first resync then
  outcomes switched on (`app.py:139-143`), saga bucket, director and auction gate
  created (`app.py:145-147`), then agents (`app.py:164-181`), then the watcher, whose
  coordinator is the lowest logged-in index (`app.py:183-196`).
- Concurrent tasks: consumer, director, watcher, summary loop, resync loop
  (`app.py:232-238`), plus one task per agent.
- Startup ramp: each agent's first tick waits `startup_ramp_s * position / count`
  (`app.py:239-242`).
- Shutdown: SIGTERM/SIGINT set the stop event (`app.py:271-272`), tasks get 5 s, then
  cancelled (`app.py:245-249`).
- The `fleet summary` line every 60 s (`app.py:41`, `:55-77`, `:199-220`).
  `bids_per_min` is the change since the last summary (`app.py:213-216`).
  `active_listings` counts every auction view in the state, players' auctions included
  (`app.py:70`, `state.py:74-75`). The outcome sums use `ledger.recent(500)`
  (`app.py:62`), but the ledger holds at most 100 outcomes (`app.py:95`).
- Invariants from `Bots/CLAUDE.md`. A bot is "human" when its id is not in the registry
  (`registry.py:17-18`).
- Tests (155 collected: 144 unit, 10 sim, 1 broker). `broker` marker
  (`pyproject.toml:31-33`, `tests/broker/test_consumer_broker.py:13`, `:61`).
  Simulator parts: `Scheduler` virtual clock (`tests/sim/scheduler.py:12-56`),
  `FakeMarket` delays and war constants (`tests/sim/fake_market.py:36-53`), `SimHuman`
  (`tests/sim/humans.py:13-31`). Guarantees: `test_guarantees.py:147`, `:191`, `:316`,
  `:370`. The convergence test (`:257-278`) is a plain numeric loop over `control_step`
  and does not use the simulator.
- Known gaps (see below).

### accounts-and-gateway.md (identities, sessions, GatewayClient, budgets)

- Identity. Fingerprint is sha256(key)[:6] (`identity.py:39-40`). Email, username and
  the HMAC password derived at `identity.py:43-57`, password excluded from repr
  (`identity.py:27`). Birthday from `[persona].birthday` (`bots.toml:76`, `app.py:117`).
- Provisioning. `POST /api/users/bots` always runs first (`identity.py:82-83`). An
  email conflict (409) means the account exists, so the bot logs in. A username
  conflict (409) skips that bot for the life of the process (`identity.py:84-88`).
  The client tells them apart by message text (`client.py:74-82`). The backend checks
  email before username (`RegisterBotCommandHandler.cs:14-18`), so a restart lands on
  the email branch.
- Session. User id and expiry read from JWT claims (`identity.py:60-64`). `relogin_at`
  is computed (`identity.py:91`) but never read.
- Re-login. Only after a 401, through `_authorized` (`agent.py:378-383`), repeating
  provision plus login (`app.py:149-161`).
- `GatewayClient._send` (`client.py:202-249`). Order: login gate, then token bucket
  (`client.py:215-217`), timeout 10 s (`client.py:175`). Transport errors and 5xx
  retry after 1, 2 and 4 s (`client.py:224-237`). 429 retries up to 3 times honouring
  `Retry-After` (`client.py:238-244`). 409 increments a counter (`client.py:245-246`).
  Statuses map to typed errors at `client.py:85-98`.
- `TokenBucket` (`budget.py:8-42`): `set_rate` is the director's lever
  (`budget.py:23-25`), one sleep capped at 5 s (`budget.py:42`).
- `LoginGate` (`budget.py:45-63`): provisioning and login both pass it
  (`client.py:257`, `client.py:266`).
- Gateway zones: 60 r/s per address authenticated, 20 r/s anonymous, 1 r/s login
  (`Infrastructure/gateway/nginx.conf:51-63`). Only login and register fall in the
  login zone (`server-common.conf:31-33`), so the 1.2 s gate on `/api/users/bots` is
  the fleet's own choice. The token-less `GET /api/auctions` resync uses the anonymous
  zone (`client.py:309`).
- API table. In use: the 14 endpoints in `client.py:251-345`. Defined but unused by
  the fleet: `get_auction` (`client.py:312-314`, used only by
  `scripts/live_probe.py:262`) and `leave_warehouse` (`client.py:336-337`). DTOs are
  camelCase and frozen (`models.py:27-30`), naive datetimes treated as UTC
  (`models.py:11-17`).

### market-feed.md (consumer, events, dedupe, MarketState, OutcomeLedger)

- Queue. Name is `queue_prefix` + fingerprint (`app.py:107`), durable, bound to the
  topic exchange with `#`, TTL and expiry arguments (`consumer.py:19-20`, `:59-67`,
  `bots.toml:16-25`). Prefetch set at `consumer.py:58`.
- Connection. `connect_robust` (`consumer.py:55`) plus the fleet's own backoff 1 to
  30 s when connecting fails (`consumer.py:72-79`). The broker publishes only the
  management port on localhost, not AMQP (`compose.yaml:113-116`).
- Handling a message. Type from AMQP `type`, routing key as fallback (`consumer.py:39`).
  Unknown or invalid bodies acked and dropped (`consumer.py:41-43`, `events.py:63-70`).
  Dedupe uses `MessageId`, event id as fallback (`consumer.py:44-47`), window holds
  10,000 ids (`dedupe.py:5-16`).
- Events. Four PascalCase models (`events.py:11-60`).
- `MarketState`. `AuctionView` at `state.py:21-32`. A bid at or below the current price
  is ignored (`state.py:116-117`), `human_bids` and `last_confirmed_at` updated at
  `state.py:120-122`. Finished and cancelled auctions removed (`state.py:125-135`).
  Resync and prune at `state.py:137-154`, resync only adds missing fields
  (`state.py:170-182`). Each subscriber queue holds 256 changes, drops the oldest when
  full (`state.py:63-66`, `:184-191`).
- Outcomes. Recorded only when exactly one side is human (`ledger.py:34-49`), margin
  sign per side at `ledger.py:25-31`, bounded deque (`ledger.py:52-60`). Recording
  starts only after the first resync (`state.py:68-69`, `app.py:143`).

### trading.md (personas, valuation, BotAgent, bid/listing/stock policies)

- Persona sampling (`persona.py:33-75`). Archetype drawn by share (`persona.py:36`),
  collector gets favourite rarities and taste words (`persona.py:41-46`), an archetype
  can fix activity (`persona.py:48-51`). Name pools: 60 first names
  (`archetypes.py:13`), 40 surnames (`archetypes.py:76`), 160 item names
  (`archetypes.py:119`), 10 taste words (`archetypes.py:282`). Table numbers from
  `bots.toml:63-135`.
- Valuation. Log-normal draw with sigma 0.15 around the middle multiplier
  (`valuation.py:18-19`). Collector bonuses never apply to Legendary
  (`valuation.py:20-24`).
- `decide_bid` (`bidding.py:40-97`). Final window 40 s (`bidding.py:51`), an auction
  without a known end counts as final (`bidding.py:61`). Yield formula
  `bidding.py:26-28`, opening floor `bidding.py:74-84`. The cap is
  `round(official * buy_cap) - 1`, strictly below `buy_cap` times the official price
  (`bidding.py:88-90`).
- BotAgent reaction (`agent.py:130-146`, `:189-271`). Saga latency measured when the
  bid is confirmed (`agent.py:196-205`), open-bid limit at `agent.py:211-213`,
  valuation cached per auction (`agent.py:214-224`). After the gate claim and the saga
  bucket, the bot decides again on fresh state before it bids (`agent.py:238-263`).
- AuctionGate. One request in flight per auction and an 8 s quiet gap after a
  confirmed bid (`agent.py:44-64`, `agent.py:26`).
- Tick (`agent.py:148-159`). Open bids expire after 70 s even on skipped ticks
  (`agent.py:25`, `:149`, `:279-290`). The activity coin decides whether the rest runs
  (`agent.py:150`). Top-up `agent.py:292-304`, relist `agent.py:306-342` with
  reconciliation through `/mine` at `agent.py:344-355`.
- `decide_listing`. Constants `listing.py:12-21`, logic `listing.py:49-81`.
- Allowance. Listing rate x tick / configured fleet size, rounded by a coin flip
  (`agent.py:357-364`).
- Saga bucket. Covers bids, listings and shop sales (`agent.py:242`, `:330`, `:339`).
  Minting does not pass it (`agent.py:326-328`).
- Minting names. 20 locked names (`stock.py:8-29`), lock shares `stock.py:31-36`,
  `pick_name` `stock.py:49-53`.

### warehouse-wars.md (WarehouseWatcher and its policy)

- Loop. Details polled every `detail_poll_s`, the list every `list_poll_s`
  (`watcher.py:75-94`). The list call uses the coordinator's token (`watcher.py:97`).
- Human detection. Players above known fleet members mean humans are present
  (`watcher.py:100-101`). Any price change not caused by a fleet raise counts as a
  human raise (`watcher.py:160-163`). A new war's price starts at 0 in the backend
  (`WarehouseWar.cs:16`), so the first visit is not miscounted.
- Filling a lobby. The third-bot coin is rolled once per war (`watcher.py:108-109`).
  A war counts as bot-only while no human has been seen (`watcher.py:110-117`). A
  bot-only lobby stops at `MIN_PLAYERS` 3 (`watcher.py:26`, `:121-122`). A 409 on join
  blacklists that bot for the war (`watcher.py:140-141`). `decide_join` at
  `warehouse.py:45-61`.
- Raising. The bot-war target is drawn per war as a share of the mid estimate
  (`watcher.py:171-177`). The last fleet raiser never raises again in a row
  (`watcher.py:178-183`). Raises do not pass the saga bucket (`watcher.py:199`).
  `decide_raise` at `warehouse.py:64-86`, the limit being the cap against humans or
  the entry fee in a bot-only war (`warehouse.py:82`). The backend enforces the
  entry-fee limit as well (`WarehouseWar.cs:112`).
- Value decoding. `decode_true_value` and its tolerance at `warehouse.py:22-32`. When
  the band is ambiguous, the cap falls back to `estimateMin / 1.3` (`warehouse.py:35-42`).
- Estimate variants. Hard-coded at `watcher.py:27-31`. They match the multipliers in
  the backend config (`appsettings.json:114-130`), but the fleet ignores the backend
  weights 30/40/30 and gives each variant weight 1.
- Outcome. A `human_won_war` is recorded only when a war settles with a human leading
  and no fleet member is leader (`watcher.py:207-223`).

### director.md (knobs and control laws)

- Knobs derived from generosity at `knobs.py:12-21`.
- `control_step` `controller.py:17-27`, `liveness_step` `controller.py:30-37`,
  `saga_rate_step` `controller.py:40-54`. `saga_rate_step` halves the rate with no
  lower bound.
- `Director.step` runs every 60 s (`controller.py:85-121`) and sets the saga bucket
  rate (`controller.py:111`). Its `knobs` log line `controller.py:112-121`.
- Two different saga medians. The director uses a fleet-wide deque of the last 200
  latencies (`controller.py:73`, `:103`). The summary's `saga_p50_s` uses the last 20
  per agent (`app.py:206-208`).
- Agents feed latency through `on_saga_latency` (`app.py:179`).
- Convergence proof: `test_guarantees.py:257-278` (25 steps, median within 0.04 of
  target from step 20, at most 2 sign flips).

### operations.md (configuration, logging, Compose, production, CI, live probe)

- Configuration. pydantic settings `config.py:9-123`, environment overrides
  `config.py:126-133`. File lookup order `BOTS_CONFIG`, then `./bots.toml`, then the
  package-relative file (`app.py:252-259`). Secrets read from files with the trailing
  newline stripped (`secrets.py:4-5`).
- Logging. JSON lines on stdout (`logging.py:45-67`), redacting filter covers message,
  traceback and string extras (`logging.py:18-42`).
- Image. `Dockerfile:1-14` builds `python:3.14-slim`, runs as uid 1001.
  `pyproject.toml:9` and `:40` still target 3.13.
- Compose (`compose.yaml:340-366`). Profile `bots`, resource limits, read-only
  filesystem, two secrets. The bots service waits for a healthy gateway
  (`compose.yaml:362-366`), the gateway for a healthy api (`compose.yaml:269-271`).
  Secret files from `compose.yaml:384-385`, `Infrastructure/secrets/gen-secrets.sh:13`,
  `Infrastructure/vault/vault-init.sh:22`.
- Production. `compose.production.yaml:19-24` removes the profile, uses the GHCR image
  and pins the size to 100. The deploy script runs `up -d --wait`
  (`Infrastructure/deploy/deploy:13-17`, `:24`).
- CI. The `bots` job runs ruff, format check and pytest on 3.14
  (`.github/workflows/ci.yml:115-130`). An image matrix leg builds the fleet
  (`ci.yml:147-149`), deploy needs the `bots` job (`ci.yml:192`).
- Live probe. Usage in its docstring (`scripts/live_probe.py:1-5`), phases P1 to P7
  from `live_probe.py:599-641`, helper bot at index 999 (`live_probe.py:45`), the
  expected active-listing band depends on fleet size (`live_probe.py:61`, `:527-559`),
  resilience checks `live_probe.py:562-596`.

### Known gaps for the README (facts from code, not fixes)

- No automatic recovery when every login fails. If no bot logs in (a wrong API key,
  for example), the process idles until stopped (`app.py:134-137`). It never exits, so
  `restart: unless-stopped` never restarts it.
- Re-login storm after 24 h. Tokens are refreshed only after a 401
  (`agent.py:378-383`) and `relogin_at` is unused (`identity.py:91`). The whole fleet
  logs in within minutes, so about 24 h later all bots get a 401 at about the same
  time, each needing 2 gated calls (`app.py:149-159`).
- The watcher never re-logs in. It does not handle 401 (`watcher.py:81-84`, `:138-142`,
  `:152-155`, `:200-202`) and relies on each agent's tick to refresh the shared
  session object. Assumption checked in code: `agent.session` returns `_session`,
  which `_authorized` replaces (`agent.py:117-119`, `:382`), so the watcher sees the
  refreshed token after the agent re-logs in.
- Dead code. `Persona.bot_war_cap` (`persona.py:69-71`) and `Persona.rarity_taste`
  (`persona.py:40`) are drawn but never read (they still consume RNG draws). The
  `knobs` parameter of `value_of` is unused (`valuation.py:15`). `leave_warehouse` is
  never called by the fleet (`client.py:336`).

## 2. Stale or wrong claims in docs/en/bots.md

| Doc line | Claim | Code evidence |
|---|---|---|
| 9 | "141 pytest tests" | 155 collected (144 unit, 10 sim, 1 broker) |
| 18 | "a 409 means it exists and the bot logs in instead" | Only the email conflict does. A username conflict skips the bot for the life of the process (`identity.py:84-88`) |
| 20 | first tick delayed by "`startup_ramp_s` times its position in the fleet" | It is `startup_ramp_s * position / count` (`app.py:241`) |
| 21 | "a 429 and a 409 are counted in the summary" | Incomplete. 429 retried 3 times with `Retry-After`, 5xx and transport errors retried after 1/2/4 s (`client.py:224-244`) |
| 21, 100 | budget "below the gateway's 60 for one address" | True only for authenticated calls. The token-less resync is in the 20 r/s anonymous zone (`client.py:309`, `nginx.conf:51-61`) |
| 54, 56 | cap at `buy_cap` times official, "at most 0.815" | The cap is `round(official*buy_cap) - 1`, strictly below (`bidding.py:89-90`) |
| 58 | "the knob sets the fleet-wide rate" | The activity skip comes first (`agent.py:150`) and the allowance divides by configured size, not logged-in count (`agent.py:359`). The real rate is about knob x mean activity x logged_in/size |
| 60 | estimate variants presented as the backend's | Multipliers match `appsettings.json:114-130`, but the fleet hard-codes them with weight 1 (`watcher.py:27-31`), ignoring the backend weights 30/40/30 |
| 60 | lobby without humans gets bots "while no other bot-only war is live" | Also capped at 3 players (`watcher.py:26`, `:121-122`) |
| 24 vs 64 | `saga_p50_s` and the director's median read as one measure | Summary uses last 20 per agent (`app.py:206-208`), director a fleet-wide deque of 200 (`controller.py:73`, `:103`) |
| 64 | the guarantee scenarios "prove in virtual time" | The convergence test is a numeric loop over `control_step` with no simulator (`test_guarantees.py:257-278`). The peak-traffic test uses 10 agents and checks token-bucket windows plus 35 sagas per 60 s (`test_guarantees.py:316-367`) |
| 75 | a restart "needs only the hundred logins, about two minutes" | Every start calls `POST /api/users/bots` first (`identity.py:82-83`), both calls pass the 1.2 s gate (`client.py:257`, `:266`). That is 200 gated calls, about 4 minutes |
| 93 | `[persona]` keys | Leaves out `birthday` (`bots.toml:76`, `config.py:94`) |
| 99 | "The saga bucket, not the gateway, bounds the fleet" | War joins and raises skip the saga bucket (`watcher.py:137`, `:199`). A join starts the entry-lock saga (`JoinWarehouseWarCommandHandler.cs:18`) |
| 104 | token lives 24 h | Leaves out that the fleet only re-logs in after a 401 and never reads `relogin_at` (`identity.py:91`) |
| 119 | client mirrors request and response shapes | It also defines `get_auction` and `leave_warehouse`, which the fleet never calls (`client.py:312`, `:336`) |
| `Bots/CLAUDE.md:3` | "The design lives in `docs/en/bots.md`" | Must point to `docs/en/bots/README.md` after the split |

## 3. Diagrams

The existing `bots-01-fleet-loop.mmd` is partly stale.
- Line 9 draws the "saga bucket at 0.5 r/s" inside `GatewayClient`, line 10 routes the
  Watcher into it. In code the saga bucket is a separate `TokenBucket` (`app.py:145`),
  only agents acquire it (`agent.py:242`, `:330`, `:339`), the director sets its rate
  (`controller.py:111`). `GatewayClient` holds only the 45 r/s bucket and the
  `LoginGate` (`client.py:158-162`).
- Missing the edge from agents to the Director carrying saga latency (`app.py:179`).
- Missing the edge from the Watcher to the OutcomeLedger carrying `human_won_war`
  (`watcher.py:222`).
- "60 r/s per address" holds for authenticated calls only.
- The rest still matches. Keep it as the README diagram, renamed to fit the folder.

New diagrams, named per `<page>-<nn>-<section>.mmd`.
1. `bots-trading-01-bid-decision.mmd`, a flowchart of `decide_bid` in rule order: wait,
   sell bonus, yield, sniper wait, opening floor, buy cap, wallet and price check
   (`bidding.py:53-97`).
2. `bots-director-01-control-loop.mmd`, the feedback loop. Ledger outcomes feed
   `control_step`, which sets generosity and then the knobs used by policies and the
   watcher. Active listings feed `liveness_step`, saga latency feeds `saga_rate_step`
   and the saga bucket (`controller.py:96-121`).
3. Optional `bots-warehouse-wars-01-war-tracking.mmd`, a sequence of list poll, fill,
   detail poll, raise, outcome (`watcher.py:75-223`).

## 4. Contradictions in ARCHITECTURE.md and elsewhere

- ARCHITECTURE.md:9 says the bots are "planned but not yet in the repository", :16 says
  "the repository contains no bot code", :28 has the row "AI bots (Python) | planned",
  and architecture-01-system-context.mmd:24 draws a planned dashed node. All contradict
  `Bots/src/`, `compose.yaml:340`, `compose.production.yaml:19-24` and ADR-018
  (accepted 2026-11-18).
- ARCHITECTURE.md contradicts itself. Line 299 already builds `Bots/Dockerfile` in CI,
  line 333 describes the fleet's saga bucket.
- ARCHITECTURE.md:326 "watch it once bots play" is stale, the fleet plays wars.
- ARCHITECTURE.md:329 uses "bot population" for pawnshop clerks, a different kind of
  bot. The new README should tell the two apart.
- "AI bots" naming. The fleet is scripted (ADR-018 title), so "AI bots" is wrong at
  ARCHITECTURE.md:9, :28 and in the diagram.
- VISION.md still says "planned" at :33 and :100.

## Migration notes

- The split breaks inbound links in 16 EN files and their PL twins, plus `README.md`,
  `README.pl.md`, `CLAUDE.md`, `Backend/CLAUDE.md` and `Bots/CLAUDE.md`.
- Anchored links need new targets. `ARCHITECTURE.md:333` `#limits-and-known-gaps`
  moves to `bots/README.md#known-gaps`, `operations.md:94` `#running-the-fleet` moves
  to `bots/operations.md`. Same for the PL anchors `#ograniczenia-i-znane-luki` and
  `#uruchamianie-floty`.
- The project rule is EN/PL 1:1, so `docs/pl/bots/` must mirror the split.
