# Docs refresh design (2026-12-06)

## Intent and why

The documentation set under `docs/` describes the system one epoch behind the code.
The bots are documented as planned although 100 of them run in production. The frontend
is documented as a dev server although the gateway image builds and serves the Angular
bundle. The saga diagrams skip the delivery hop introduced by ADR-011. Hard-coded counts
(tables, events, tests, contexts) have drifted. A newcomer who starts at ARCHITECTURE.md
sees a fragment of the system, not the whole.

This change refreshes the whole `docs/` tree in one pass so that a newcomer first sees
the entire system at high level and only then drills down, and it gives the frontend and
the bot fleet the same chapter-folder treatment the backend already has.

Four read-only research agents collected the facts on 2026-12-06 against branch `ui-ux`
at `90f0baf`. Their reports are transcribed in `2026-12-06-docs-refresh-research/`
(`backend.md`, `frontend.md`, `bots.md`, `top-level.md`) and are the input to this
design. Goal 3 is done when every finding in those four files is either fixed or
rejected at write time with a stated reason. Every number they reported must be
re-verified at write time, because the branch keeps moving.

## Goals

1. `docs/en/frontend/` and `docs/en/bots/`, folders of chapters modeled on
   `docs/en/backend/`, replacing the single `frontend.md` and `bots.md` pages.
2. ARCHITECTURE.md opens with a whole-system view that matches reality, with a clear
   drill-down path (system context, then module layering, then messaging, then flows).
3. Every stale claim found by the research agents is fixed, in the top-level pages, in
   the ten backend module chapters and in the diagrams. All severities, including the
   column-type nits.
4. STATE.md, CHANGELOG.md and DECISIONS.md are backfilled through 2026-12-05.
5. EN/PL parity holds everywhere, including the two new folders.

## Non-goals

- No product code changes. The code bugs the research found (the hand-built outbox row
  in `FundsLockedEventHandler`, the bots' missing proactive re-login, the duplicated
  `MAX_LEVEL`, dead code in the fleet) are reported to the owner separately and stay
  untouched. The docs describe current behavior, gaps included.
- No ADR rewrites. ADRs are historical records. Only link targets change, wherever in
  an ADR body a link to a moved page sits (the audit found such links in ADR 008, 013,
  015, 016, 017 and 018, each with its PL twin).
- No CHANGELOG rewriting. Existing entries keep their prose. Two mechanical edits are
  allowed inside them, repointing links to moved pages and correcting the broken
  "limitation 17" cross-reference. New entries are added normally.
- performance.md gets no content work. The audit found no staleness there. Its one link
  to `bots.md` is repointed like every other inbound link.
- `Frontend/CLAUDE.md` keeps the per-template hook lists and pixel pass rules. The new
  frontend chapters link there instead of absorbing roughly 1200 lines.

## Anti-goals

- A doc claim that the code does not back. Every statement carries a file:line check at
  write time. When in doubt, the claim is dropped or marked as unverified.
- Breaking the EN/PL 1:1 rule (same file names, same line counts, same headings,
  language switch on line 3).
- Renumbering existing diagram files. That would churn 24 SVGs and every embed for
  cosmetic gain.

## Constraints

- Diagram pipeline. Sources are Mermaid in `docs/diagrams/src/`, rendered light and dark
  by `python3 docs/diagrams/render.py` through mermaid-cli. The dark variant works only
  for hex values listed in `PALETTE` in `render.py`. New colors need fill, stroke and
  text entries there. The `classDef` block is copied verbatim from an existing source.
- Diagram conventions. Naming is `<page>-<nn>-<section>.mmd`. Every diagram gets one
  intro sentence and numbered steps or a paragraph after it. Sequence diagrams stay
  within 8 participants. Diagrams must stay laptop-readable, split rather than grow.
- Class colors. client orange, host indigo (reserved for `AuctionServer.Api`), module
  colors per `docs/diagrams/README.md`, shared slate, db purple, planned grey dashed.
- Language. All pages in English with a Polish 1:1 twin. Code identifiers stay as in
  the code.
- The only code-adjacent file this change may touch is `docs/diagrams/render.py`, to add
  the `external` palette entries and the missing profiles and db subgraph fills. The
  owner approved this.

## Approaches considered

1. **Staged delivery** (audit first, then ARCHITECTURE and diagrams, then frontend
   folder, then bots folder, each as its own branch). Lower review load per step, but
   the pages cross-link so heavily that every stage would re-edit the previous stage's
   files, and the docs would be internally inconsistent between stages.
2. **One big change on one branch.** Everything lands together and the tree is
   consistent at every commit that touches links. Bigger diff to review.
3. **Diagram strategy inside either approach.** Either grow `architecture-01` into one
   mega-diagram covering dev and production, or split into a logical view and a
   deployment view. The mega-diagram would need "dev only" and "prod only" badges on
   half its nodes, because telemetry is dev-only and restic and the edge Caddy are
   production-only.

**Picked.** The owner picked approach 2, one big change, on branch `docs-refresh` cut
from `ui-ux` (the docs describe the code on `ui-ux`, which contains everything `main`
has plus the ongoing pixel pass). For diagrams, the split view. `architecture-01` is
rewritten in place as the logical whole-system view and a new
`deployment-01-production-path` diagram lands on deployment.md. Editing 01 in place
avoids renumbering.

**Owner decisions recorded on 2026-12-06.**

| Decision | Choice |
|---|---|
| vision-01-target-architecture | Retire it. VISION links to the new architecture-01 and keeps the parked targets (K8s, OIDC) as text. Remove the two SVGs and the source, and update the rendered-diagram count in STATE.md. |
| Color for external systems (edge Caddy, GitHub, GHCR, Backblaze B2) | Add an `external` class with new `PALETTE` entries in `render.py`. The planned class keeps meaning "does not exist". |
| Backend chapter fixes | All findings, including column-type and exception-table nits. |
| Work shape | One big change, branch `docs-refresh` off `ui-ux`. |

## The design

### 1. New folder docs/en/frontend/ (and the docs/pl/ twin)

README.md plus 12 chapters, following the three real layers of `Frontend/src/app/`
(`core/` plumbing, `features/` pages without styles, `pixel/` look). The two
cross-cutting core concerns get chapters the way `backend/messaging.md` does. Feature
chapters reuse backend module names so `frontend/casino.md` pairs with
`backend/casino.md`.

| File | Covers |
|---|---|
| README.md | Overview, stack, layout, layering rule, commands, build budgets, deploy through the gateway image, tests, the three frontend ADR pointers |
| session.md | TokenStorage, Session signals, SessionRefresher with the Web Lock, auth interceptor, guard, login, register |
| data-flow.md | No service layer, HttpClient per component, toApiError, actionState, startPolling with backoff, poll-rhythm table, ProfileDirectory, PushClient, SSE parser, refreshOn, topic map |
| navigation.md | Routes, guards, redirects, the shell, the hub strip, welcome, hub and HUD |
| auctions.md | List with fast bid, detail with bid confirmation, listing form, quick list, my auctions |
| inventory-and-wallet.md | Craft precheck, sell, wallet with the provisioning retry, level ladder |
| bank.md | Bank page, transfers, ProfilePicker |
| casino.md | Chips, roulette with the result hold, blackjack reconcile |
| pawnshop.md | Shop poll with the 404 meaning, buy, offers, sections |
| warehouses.md | List with invites, detail with join precheck and entry-fee detection, raises, history |
| profiles.md | Own profile, player profile, sections, mirrored limits |
| design-system.md | Tokens, global and lazy skins, budgets, link to Frontend/CLAUDE.md for pass rules |
| canvas-scenes.md | Boot chain, RoomHost, the scene, room, watch and stage file roles, the pix.ts module-load caveat |

That is 13 files + 1 extra. The count stands at README plus 12 chapters because
design-system.md and canvas-scenes.md split the pixel layer in two. The old
`frontend.md` is deleted and inbound links move to `frontend/README.md` or the
matching chapter.

### 2. New folder docs/en/bots/ (and the docs/pl/ twin)

README.md plus 6 chapters, following the package folders.

| File | Covers |
|---|---|
| README.md | Purpose, package map, startup order, concurrent tasks, ramp, shutdown, fleet summary line, invariants, tests, known gaps (including the ones listed under Non-goals, documented as behavior) |
| accounts-and-gateway.md | Identity derivation, provisioning with the two 409 meanings, sessions, GatewayClient retry ladder, TokenBucket, LoginGate, gateway rate zones, API table |
| market-feed.md | Queue and binding, robust connect, event models, dedupe, MarketState, OutcomeLedger |
| trading.md | Persona sampling, valuation, decide_bid, BotAgent reaction and tick, AuctionGate, decide_listing, allowance, saga bucket, minting names |
| warehouse-wars.md | Watcher loop, human detection, lobby filling, raising, value decoding, estimate variants, outcomes |
| director.md | Knobs, the three control laws, the two different saga medians, convergence evidence |
| operations.md | Configuration and secrets, logging, image, Compose, production pinning, CI, live probe |

The old `bots.md` is deleted. Anchored inbound links (`#limits-and-known-gaps`,
`#running-the-fleet` and their PL twins) get new targets in the folder.

### 3. Top-level pages

- **ARCHITECTURE.md.** Rewrite the system-context section around the new logical
  diagram. Replace the component table with columns Component, Runs in, Talks to,
  Documented in, and drop every "planned" row that exists. Fix the counts (38 events,
  40 tables, 10 contexts, 6 middlewares when the rate limiter is on). Describe the
  delivery hop wherever sagas are narrated. Extend the CI section with the frontend,
  bots and deploy jobs. Complete the polling-services list and the related-documents
  list. Distinguish the scripted market bots from pawnshop clerk bots in wording and
  stop calling the fleet "AI bots".
- **VISION.md.** Remove existence claims that are false (eight modules, planned bots,
  gateway TLS). Keep the product vision and glossary. Replace the vision-01 embed with
  a link to architecture-01 and a short parked-targets list (K8s, OIDC). Fix the
  dead-letter definition to match ADR-011 and mention the restic off-host copy.
- **STATE.md.** New snapshot date, events through 2026-12-05 (security headers, outbox
  factory, outbox autovacuum, fast bid, quick list), the full Compose service list,
  the gateway-served frontend, the corrected diagram count.
- **CHANGELOG.md.** New entries for 2026-12-04 (public launch behind the edge Caddy,
  bots in production, restic to B2, vault reseeder, image retag) and 2026-12-05
  (security headers and CSP, outbox factory, outbox autovacuum, fast-bid lot cards).
  Fix the limitation-number cross-reference.
- **DECISIONS.md.** Rows for the 2026-12-04 decisions. TLS at the shared edge Caddy,
  restic to B2, fleet pinned to 100 in production, vault reseeder. Repoint the two
  rows whose anchors move with the frontend split.
- **CONVENTIONS.md.** Feature branches and PRs instead of "committed directly", drop
  `.env.example`, correct the CLAUDE.md-ignored claim, full CI job list, OpenBao as a
  configuration source, Shared.Infrastructure referenced by all nine modules.
- **README.md (docs index).** Reading order and map updated for the two new folders,
  "three auction flows" corrected to the eight flows, violet added to the color list.
- **infrastructure.md.** Redis and RabbitMQ rows, ten migration sets, three CI images,
  live bots, repointed stale pointers.
- **deployment.md.** Three images on line 5, plus the new deployment-01 diagram with
  its narration.
- **operations.md.** Line 3 becomes the language switch (both languages), and the
  exercised-on claim gets scoped to the steps it actually covers.

### 4. Backend module chapters

Apply every finding from the backend audit. The highlights, all to re-verify at write
time. The manual migration path gains Profiles and the DeliveryDbContext commands. The
startup check claim, the binding-failure contract and the OutboxMessage.From claim are
corrected. The rate limiter gets documented (README pipeline section plus casino.md and
ARCHITECTURE.md corrections). Producer lists gain `AuctionCloser`. Migration tables gain
the `Add_Outbox_Lease` and `Tune_Outbox_Autovacuum` rows. The auctions chapter gains the
missing handlers, events, the second closer sweep and the missing exception rows. Column
types change to `character varying(n)` and `timestamp with time zone` where the
snapshots say so. Package versions, folder lists and test counts are re-measured and
corrected. The push routes and the market exchange get mentioned in the chapters that
own them.

### 5. Diagrams

| Action | Diagram |
|---|---|
| Rewrite in place | architecture-01-system-context, as the logical whole-system view. Nodes and edges per the audit proposal (browser, bot fleet, gateway serving the SPA, host with nine modules plus outbox, delivery and push, PgBouncer, PostgreSQL, Redis, SeaweedFS, RabbitMQ with both exchanges and the deliveries queue, OpenBao, telemetry). pgbackup, restic, k6 and Caddy stay out of this view. |
| New | deployment-01-production-path on deployment.md. CI jobs to GHCR images, the SSH forced command, the edge Caddy, the edge and data networks, pgbackup and restic, telemetry drawn off. |
| Fix | architecture-02 (38 events, Inbox and Delivery in the SharedInfra box, Profiles edge, fuller ApiInfra), 03, 04 and 05 (delivery hop, closer timeouts, recipient map), 06 (DeliveryMessages, missing columns, unique index), 07 (frontend, bots and deploy jobs, three images, retag path), 08 (WarehouseSettledEvent minting, 10 s raise window, delivery hop), 12 (endpoint count). |
| Fix | backend-01 (full middleware list, all nine modules, push and health), backend-auctions-01 (RequestBid, ConfirmPendingBid, RejectPendingBid, activation-timeout cancel), backend-identity-01 (correct anonymous set), backend-inventory-01 (UnlockItem, three missing creation paths), backend-messaging-01 (SpendLock name, market exchange no longer planned). |
| Fix | bots-01-fleet-loop (saga bucket outside the client, director edges, ledger edge, rate caveat). |
| New | frontend-navigation-01-route-map, frontend-session-01-token-refresh, frontend-data-flow-01-push-client-lifecycle, frontend-canvas-scenes-01-scene-boot. |
| New | bots-trading-01-bid-decision, bots-director-01-control-loop. The optional war-tracking sequence is left to the builder's judgment against the 8-participant limit. |
| Retire | vision-01-target-architecture, source and both SVGs. |
| Pipeline | `render.py` gains the `external` class palette entries plus subgraph fills for profiles and db. `docs/diagrams/README.md` gains the external class row and relaxes the numbering sentence to match the existing embed order instead of renumbering files. |

All touched diagrams are re-rendered with `python3 docs/diagrams/render.py` and the
results checked in both themes.

### 6. Cross-links and pointers

Update inbound links in the EN and PL pages that point at `frontend.md` or `bots.md`,
plus root `CLAUDE.md`, `README.md`, `README.pl.md`, `Backend/CLAUDE.md`,
`Bots/CLAUDE.md`, `Frontend/CLAUDE.md`, `Frontend/README.md` and the line-3 pointers of
ADR-015 and ADR-016. The builder greps for both old paths and both old anchors before
closing.

## Builder-check resolutions (2026-12-06)

A fresh reviewer read this document as a builder. Four questions came back. The
resolutions, all the author's calls except where noted.

1. Research reports. Committed next to this spec (see Intent). Goal 3's definition of
   done now points at them.
2. Historical links. Repointing a link is maintenance, not rewriting history. ADR
   bodies, old CHANGELOG entries and performance.md get their links repointed, nothing
   else. The Non-goals section states this.
3. Branch and moving target. The checkout's `ui-ux` keeps moving under the pixel pass,
   so the docs work happens in a dedicated worktree on `docs-refresh`. The branch is
   rebased onto `ui-ux` right before the final verification pass, and the PR targets
   `ui-ux`, so the docs land together with the code they describe and flow to `main`
   with the next pixel-pass PR. The two commits `origin/main` has beyond `ui-ux` are
   merge commits of PRs #76 and #77 from `ui-ux` itself, so no content is missing on
   this side. Features such as fast bid and quick list are described as live, because
   on the rebased tree they are.
4. Facts that live outside the repository (the edge Caddy config, the Backblaze B2
   account). They are cited from what the repo does hold, `compose.production.yaml`,
   the comments in `Infrastructure/gateway/server-edge.conf` and
   `Infrastructure/README.md`, and deployment.md's own record, and the page says
   explicitly that the artifact itself sits outside the repository. Their nodes in
   deployment-01 use the `external` class.

## Verification

- Every numeric claim is re-measured on the branch at write time, not copied from the
  research reports.
- `python3 docs/diagrams/render.py` runs clean and the dark variants show no stuck
  light colors.
- `wc -l` parity between every EN page and its PL twin.
- A grep over `docs/`, the root and the three subproject CLAUDE.md files finds no link
  to `en/frontend.md`, `pl/frontend.md`, `en/bots.md`, `pl/bots.md` or the two retired
  anchors.
- Line 3 of every page is the language switch, operations.md included.

## Left to the builder

- The prose itself, following the backend chapters' register (factual prose, tables,
  one idea per sentence).
- The internal layout of each new chapter, as long as the chapter list above holds.
- Final Mermaid layouts within the stated conventions.
- Whether the optional bots war-tracking sequence diagram fits in 8 participants.
- Commit slicing, as long as every commit leaves the tree link-consistent.
