# Docs refresh research: top-level pages and diagrams (2026-12-06)

Transcribed report of the top-level docs audit agent, run against branch `ui-ux` at
`90f0baf`. Working notes for `../2026-12-06-docs-refresh-design.md`. Re-verify every
number and line reference at write time.

Line-count parity held at audit time. All 13 en/pl twins have identical line counts.
`pl/operations.md` shares the missing language-switch line with its English twin.

## 1. Staleness per page (most severe first)

### ARCHITECTURE.md

| Claim (doc:line) | Reality | Evidence |
|---|---|---|
| :9 and :28 say the AI bots are "planned" and drawn dashed. :16 says "the repository contains no bot code" | The bot fleet has shipped, runs as a Compose service and runs in production without a profile | `Bots/src/auction_bots/`, compose.yaml:340-366, compose.production.yaml:19-24 |
| :25 says the frontend is the "module views" on a "dev server outside Compose" | The `gateway` image is built from `Frontend/` and serves the Angular bundle in Compose and in production. The pixel-art pass is on main (PR #45) | Frontend/Dockerfile:8-10, compose.yaml:253-254, compose.production.yaml:5-7, infrastructure.md:15 |
| :18-28 component table | No rows for PgBouncer, Redis, OpenBao (with vault-init and vault-reseeder), pgbackup, restic with B2, the SSE push channel, the production host with its edge Caddy, or CD. The :23 Compose row lists only gateway, api, postgres, seaweedfs and telemetry | compose.yaml:25,44,82,106,123,145,166, compose.production.yaml:30, Program.cs:245 |
| :240 says "thirty-nine tables", :21 says 40 | The count is 40. `DeliveryMessages` is the 40th table, missing from diagram 06 and from the table at :249-282 | Shared.Infrastructure/Delivery/DeliveryDbContext.cs:12 |
| :247 says "All nine DbContexts" | There are ten. `DeliveryDbContext` uses the same database and has its own migrations | Program.cs:181, :233 |
| :32 and :39 say "the eight publishing modules also reference Shared.Infrastructure" | All nine reference it. Profiles references it for the inbox | Modules.Profiles.csproj:5, CHANGELOG.md:20 |
| :295-299 CI bullets | Do not mention the `frontend` and `bots` jobs | ci.yml:99, :115, :192 |
| :314 lists the polling services | Omits `DeliveryProcessor` (3 s poll) and `RabbitDeliveryConsumer` | DeliveryProcessor.cs:37, Program.cs:193 |
| :335-342 Related documents | Omits frontend.md, bots.md, infrastructure.md, deployment.md and backend/profiles.md (:340 lists eight modules) | n/a |

### VISION.md

| Claim | Reality | Evidence |
|---|---|---|
| :39 "A solid border runs today, a dashed border is the target" | vision-01 dashes Spa, Bots and Backup, and all three exist | vision-01:61-63, compose.yaml:44, :340 |
| :47 nginx gateway carries "TLS" | nginx listens on port 80 only. TLS terminates in the host's edge Caddy, outside the repo | server-edge.conf:4, :10-11, infrastructure.md:37, :111 |
| :57-65 "What exists today" | Lists eight modules, omits Profiles, the frontend, the bots and the platform (gateway, PgBouncer, Redis, RabbitMQ, OpenBao, telemetry, CD) | Backend/src, compose.yaml |
| :33 bots "intended for the planned AI market bots" | The fleet has shipped | bots.md:9 |
| :100 calls frontend.md, bots.md and infrastructure.md "the planned modules" | All three exist | n/a |
| :26 defines a dead letter as "an outbox row that failed five times" | Since ADR-011, consumer failures dead-letter on the per-recipient delivery row, outbox rows only on transport failures | ARCHITECTURE.md:73 |
| :49 backups listed as "cron pg_dump" only | Omits the off-host restic copy to Backblaze B2 | compose.production.yaml:30-62 |

### infrastructure.md

| Claim | Reality | Evidence |
|---|---|---|
| :13-31 service table | No `redis` row and no `rabbitmq` row | compose.yaml:82, :106 |
| :77 market exchange "the consume-only feed for the planned bots" | The bots are live | compose.production.yaml:19-24 |
| :105 "nine migration sets" | There are ten, Delivery has its own | Program.cs:233 |
| :107 CI "builds the application image to GHCR" | CI builds three images, `frontend` and `bots` jobs not mentioned | ci.yml:141-147, :99, :115 |
| :5 and :162 point at VISION / ARCHITECTURE "planned parts" | Both pointers lead to stale diagrams | see section 2 |

### STATE.md

- :5 "Last updated 2026-11-29", but :9 records 2026-12-04 events.
- :19 says the frontend is "run by the dev server outside Compose". Contradicts
  infrastructure.md:15 and Frontend/Dockerfile:8-10.
- :17 lists the Compose services without `vault-reseeder` (compose.yaml:166) and
  without the production-only `restic`.
- :9 records nothing from 2026-12-05 or 2026-12-06: security headers, outbox factory
  (PR #75), outbox autovacuum, fast bid, quick list (git log 7ab60a2, 3461d5f,
  60bc64e, 19af0ee, e00b1c5).

### deployment.md

- :5 says "CI builds two images per commit". The same page says three at :14, and
  ci.yml:141-147 has three.

### operations.md

- Line 3 is not the language switch. That breaks CONVENTIONS.md:17 and README.md:49.
  The pl twin has the same gap.
- :3 "Every step on this page was exercised ... on 2026-11-04", but the page now covers
  restic off-host copies (:52, added 2026-12-04) and the bot fleet (:92, added 2026-11-19).

### CONVENTIONS.md

- :9 "One long-lived branch, main ... otherwise committed directly". The repo now uses
  feature branches and GitHub PRs (PRs #66 to #78).
- :11 refers to `.env.example`. No `.env.example` is tracked. Secrets live in OpenBao
  and `Infrastructure/secrets/`.
- :12 says `CLAUDE.md` is ignored. `.gitignore` has no such entry and four `CLAUDE.md`
  files are tracked.
- :27 says modules reference Shared.Infrastructure "when they publish". Profiles
  publishes nothing and still references it (Profiles.csproj:5).
- :44 lists only unit-tests, integration-tests, gateway-config and frontend CI jobs.
  Omits `compose-config`, `bots`, `image` and `deploy` (ci.yml:192).
- :48 does not mention OpenBao as a configuration source (Program.cs:59).

### CHANGELOG.md

- No entry after 2026-11-29. Missing milestones: 2026-12-04 (public launch behind the
  edge Caddy, bots in production, restic to B2, vault reseeder, image retag) and
  2026-12-05 (security headers and CSP, outbox factory, outbox autovacuum, fast-bid
  lot cards).
- :10 cites "limitation 17 in ARCHITECTURE.md", but the list ends at 16
  (ARCHITECTURE.md:333).

### DECISIONS.md

- Last row dated 2026-11-29. No rows for the 2026-12-04 decisions: TLS at the shared
  edge Caddy instead of in the gateway (infrastructure.md:111 calls it a change from
  the original sketch), restic to B2, the fleet pinned to 100 in production, the vault
  reseeder. CONVENTIONS.md:22 requires a row for every decision. Whether each counts as
  a decision is the agent's assumption.

### frontend.md

- :9 "Since 2026-11-17 the pixel-art UI/UX pass runs on the `ui-ux` branch". It was
  merged to main on 2026-11-29 (5a95029) and continues through PRs #76 to #78.
- :5 intro does not mention the pixel pass.
- The page never says `Frontend/Dockerfile` produces the gateway image.
- :120 describes the gateway as the one the frontend "is meant to talk to". That
  wording predates production.

### bots.md

- :9 says 141 pytest tests. A `def test_` grep counts 155 (parametrization makes the
  grep approximate, the agent did not run pytest). The bots research agent collected
  155 with `pytest --collect-only`.

### README.md (docs index)

- :9 promises "the three auction flows". ARCHITECTURE now has eight flows.
- :50 colour list omits violet for Profiles, which diagrams/README.md:23 does list.

### performance.md

No staleness found. Newest entry dated 2026-12-05 (:25).

## 2. Diagram verdicts

| Diagram | Verdict | What changed |
|---|---|---|
| architecture-01-system-context | Stale, rewrite | Details below |
| architecture-02-module-layering | Stale | :20 says 37 event records, real count 38. :21 Shared.Infrastructure lists only the outbox, omits `Inbox/` and `Delivery/`. :25 omits the Profiles edge. :5 ApiInfra names only `InProcessEventPublisher`, omits Rabbit, Instrumented, Push, rate limiter, Vault provider |
| architecture-03-auction-creation-saga | Simplified, partly stale | :16, :20 go straight from OutboxProcessor to the handler, skip the DeliveryProcessor hop (ADR-011). :26 "two polling cycles" ignores the delivery hop (~0.5 s median per CHANGELOG.md:21) |
| architecture-04-bid-and-funds-lock | Simplified, partly stale | Same missing delivery hop (:17, :25, :31-33) |
| architecture-05-close-and-settlement | Simplified | Same missing hop. Recipient order still holds through `IntegrationEventRecipients` |
| architecture-06-data-model | Stale | 39 entities, lacks `DeliveryMessages`. Page text :240 repeats "thirty-nine" |
| architecture-07-ci-pipeline | Stale | Lacks `frontend`, `bots`, `deploy` jobs (ci.yml:99, :115, :190). :15 lists two images, omits `auction-bots` (ci.yml:147). No retag path (ci.yml:173-180) or deploy dependency on all jobs (:192) |
| architecture-08-warehouse-war | Stale | :38-41 has Inventory minting on `WarehouseWonEvent`, since 2026-11-01 it mints from `WarehouseSettledEvent` emitted by Wallets (ARCHITECTURE.md:97-98, :182). :31 says "5-10 s window", `RaiseWindow` is 10 s (Api/appsettings.json:37). :6 shows OutboxProcessors with no delivery hop |
| architecture-09-loan-lifecycle | Accurate at the level checked | n/a |
| architecture-10-pawnshop-lifecycle | Accurate at the level checked | n/a |
| architecture-11-casino | Accurate at the level checked | n/a |
| architecture-12-profiles | Stale in one label | :13 says "13 endpoints", Profiles/Presentation has 16 `Map*` calls |
| vision-01-target-architecture | Retired per owner decision | :61-63 dash Spa, Bots and Backup, which all exist. :10 says the gateway does TLS. Class misuse (`host` for nginx). Lacks restic, B2, edge Caddy, vault-reseeder, SSE push, CD. Only K8s and OIDC (:33-36) are still targets |

Missing counterparts.
- No deployment or production view anywhere. deployment.md and infrastructure.md have
  no diagram.
- No diagram shows the SSE push path to the browser or the bot fleet's place in the
  system. bots-01 is internal to the fleet.

### architecture-01: what it omits or mislabels

Omits:
1. PgBouncer. The api reaches Postgres only through `pgbouncer:6432`
   (vault-init.sh:20, compose.yaml:25).
2. Redis, the L2 read cache (compose.yaml:82, Program.cs:159-163, vault-init.sh:24).
3. OpenBao with vault-init and vault-reseeder (compose.yaml:123-187, Program.cs:59).
4. The telemetry stack. OTel Collector, Prometheus, Tempo and Grafana on in dev
   (compose.yaml:278-323), off in production (compose.production.yaml:17, :64-74).
   Loki optional (compose.loki.yaml).
5. pgbackup, dumping directly from Postgres (compose.yaml:44), and restic to
   Backblaze B2 in production only (compose.production.yaml:30-62).
6. RabbitMQ feeding back into the host. `auctionserver.events` feeds the
   `auctionserver.deliveries` queue, consumed by `RabbitDeliveryConsumer`
   (RabbitTopology.cs:7-20, Program.cs:193). The diagram shows only Api to Broker.
7. The SSE push channel `GET /api/push` to browsers (PushEndpoints.cs:16, Program.cs:245).
8. The production edge Caddy (TLS, outside the repo) and the player's HTTPS entry
   (deployment.md:72-84).
9. The CI/CD path: GitHub Actions, three GHCR images, an SSH forced command, the
   production host (ci.yml:132-209, Infrastructure/deploy/deploy).
10. k6, which talks to the api directly and bypasses the gateway (compose.yaml:325-338).

Mislabels:
- :24 draws the bots as "planned", dashed, with a dashed edge from RabbitMQ at :25.
  They exist (compose.yaml:340).
- :22 says the frontend is a "dev server on :4200". In Compose and production the
  gateway image serves the SPA (Frontend/Dockerfile:8-10), the dev server is only the
  local path (proxy.conf.json:3).
- :22 calls the gateway "the only published entry point". Postgres is published on
  5436 on all interfaces in dev (compose.yaml:13-14), Grafana and the RabbitMQ UI on
  the loopback.
- :19 says "39 tables", the count is 40.
- :19 draws modules talking to Postgres directly. In Compose they go through PgBouncer.

## 3. Proposal for the whole-system view (adopted by the design)

Split into two views. Rewrite `architecture-01-system-context.mmd` in place as the
logical whole-system view, and add `deployment-01-production-path.mmd` on deployment.md
as the deployment and CD view. Reasons: the laptop-readable rule asks to split instead
of grow, dev and production differ (telemetry off in production, restic production-only,
bots profile-free only in production), and editing 01 in place avoids renumbering 02-12
(24 SVGs plus the en and pl embeds).

### View A: logical (architecture-01), the nine modules collapsed into one host box

| Node | Class | Evidence |
|---|---|---|
| Player's browser | client | n/a |
| Bot fleet (Python, 100 personas) | client | compose.yaml:340 |
| nginx gateway, serving the Angular SPA bundle and the `/api` proxy with rate limits | shared | Frontend/Dockerfile:8-10, server-common.conf:43, :114 |
| AuctionServer.Api with the nine module names listed inside, plus outbox, delivery and push | host | Program.cs:172-184 |
| PgBouncer | db | compose.yaml:25 |
| PostgreSQL (40 tables, 10 contexts) | db | Program.cs:221-233 |
| Redis (read cache L2) | db | compose.yaml:82 |
| SeaweedFS (avatars) | db | compose.yaml:68 |
| RabbitMQ (`auctionserver.events`, `auctionserver.market`) | shared | RabbitTopology.cs:7-8 |
| OpenBao (secrets, AppRole) | shared | compose.yaml:123 |
| Telemetry (OTel Collector, Prometheus, Tempo, Grafana) | shared | compose.yaml:278-323 |

| From | To | Label |
|---|---|---|
| Browser | gateway | HTTPS in production, HTTP :8080 in dev. Serves the SPA and `/api` |
| gateway | Api | `/api/`, `/api/push` unbuffered (server-common.conf:36-46) |
| Api | Browser (through gateway) | SSE nudges `GET /api/push` |
| Bot fleet | gateway | provisioning with `X-Api-Key`, then JWT calls (bots.md:113-117) |
| RabbitMQ | Bot fleet | `auctionserver.market`, four public auction events (MarketEvents.cs:9-12) |
| Api | RabbitMQ | outbox publish with confirms on `auctionserver.events` |
| RabbitMQ | Api | `auctionserver.deliveries`, consumed by RabbitDeliveryConsumer |
| Api | PgBouncer | EF Core and Dapper, startup migrations included |
| PgBouncer | PostgreSQL | transaction pooling |
| Api | Redis | HybridCache L2 |
| Api | SeaweedFS | `IAvatarStorage`, S3 |
| Api | OpenBao | five secrets at startup (vault-init.sh:19-24) |
| Api | Telemetry | OTLP (compose.yaml:203) |

Keep pgbackup, restic, k6 and Caddy out of View A to keep it readable. They belong in
View B or in prose.

### View B: deployment and CD (deployment-01 on deployment.md)

| From | To | Label |
|---|---|---|
| git push to main | GitHub Actions CI | jobs as in architecture-07, referenced rather than redrawn |
| CI `image` | GHCR | `auction`, `auction-gateway`, `auction-bots` (ci.yml:141-147) |
| CI `deploy` | production host | SSH `auctions <sha>` to the forced command (ci.yml:209, Infrastructure/deploy/deploy) |
| production host | GHCR | pull images at the sha (deploy:17-25) |
| Internet | edge Caddy (external) | HTTPS, TLS, Let's Encrypt (deployment.md:72-84) |
| edge Caddy | gateway | `127.0.0.1:8080` (compose.production.yaml:8-9) |
| pgbackup | PostgreSQL | daily `pg_dump`, bypassing PgBouncer (infrastructure.md:85) |
| restic | Backblaze B2 | dumps and avatars every 24 h (compose.production.yaml:30-62) |

Inside the host box, show the `edge` and `data` networks (compose.yaml:368-373). Draw
the telemetry box as profile-gated and off.

Drill-down order for a newcomer: 1. architecture-01 (new logical view), 2.
architecture-02 (inside the host box), 3. backend-messaging-01 (how modules talk), then
the flows (03-05, 08-12) and 06 for data. Side branches: deployment-01 plus 07 for
operators, bots-01 for the fleet.

## 4. Diagram pipeline

How diagrams are made.
- Sources are Mermaid files in `docs/diagrams/src/*.mmd`, written for the light theme
  only (diagrams/README.md:3, :22).
- `python3 docs/diagrams/render.py [needle]` renders every matching source twice
  through `npx -y @mermaid-js/mermaid-cli -c <theme> -b transparent`
  (render.py:52-53, :58-69). Outputs `<name>.svg` with `theme.light.json` and
  `<name>.dark.svg` with `theme.dark.json` (render.py:19, :67). Needs Node 18+ and
  Python 3 (diagrams/README.md:7).
- Pages embed the pair with `<picture>`, dark `<source>` on `prefers-color-scheme: dark`,
  light `<img>` fallback (ARCHITECTURE.md:11-14).
- Labels are English only. The en and pl pages embed the same files.
- Every diagram is introduced by one sentence and followed by numbered steps or a
  paragraph (CONVENTIONS.md:20).

Rules a new diagram must follow.
- Dark variant. The dark SVG is produced only by swapping hex values listed in
  `PALETTE` (render.py:22-40, :44-45). Any other hex stays at its light value in dark
  mode. A new colour needs its fill, stroke and text triplet added to `PALETTE`.
- Classes. client orange, host indigo reserved for `AuctionServer.Api`, module colours
  per diagrams/README.md:23 (identity amber, wallets emerald, auctions sky, inventory
  rose, warehouses teal, banking lime, pawnshop fuchsia, casino cyan, profiles violet),
  shared slate, db purple, planned grey dashed.
- Copy the full `classDef` block verbatim from architecture-01:30-43. Subgraph fills
  come from `style X fill:...` with the fills listed in render.py:37-39.
- Gaps in the palette. No subgraph fill for profiles or db (architecture-12:29 borrows
  pawnshop's `#FDF4FF`). No class for external systems, `planned` means "does not
  exist". Owner decision 2026-12-06: add an `external` class with new `PALETTE` entries.
- Precedent. vision-01 used `shared` for broker, vault, telemetry and k6, `db` for the
  stores. Use `shared` for the gateway, as architecture-01:22 does.
- Naming. `<page>-<nn>-<section>.mmd` (diagrams/README.md:24).

Discrepancy. diagrams/README.md:24 says `nn` is the diagram's position on the page, but
ARCHITECTURE.md embeds 01, 02, 03, 04, 05, 08, 09, 10, 11, 12, 06, 07 in that order
(lines 13-292), so the rule already does not hold. Design decision: relax the rule's
wording instead of renumbering files.
