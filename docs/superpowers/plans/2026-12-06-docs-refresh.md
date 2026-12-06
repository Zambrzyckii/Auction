# Docs Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the whole `docs/` tree up to date with the code and give the frontend and the bot fleet the same chapter-folder treatment the backend has.

**Architecture:** Research-driven rewrite. Four committed research reports hold the findings, every task re-verifies its claims against the code before writing. Diagrams are fixed before the pages that embed them, new chapter folders are written before the link sweep that deletes the old single pages, and the branch is rebased onto `ui-ux` before the final verification pass.

**Tech Stack:** Markdown, Mermaid via `docs/diagrams/render.py` (Python 3 plus `npx @mermaid-js/mermaid-cli`, Node 26 present), git.

**Spec:** `docs/superpowers/specs/2026-12-06-docs-refresh-design.md`. The research reports it binds are in `docs/superpowers/specs/2026-12-06-docs-refresh-research/` (`backend.md`, `frontend.md`, `bots.md`, `top-level.md`). Read the spec first, then the research file named by your task.

## Global Constraints

- Work in the worktree `.claude/worktrees/docs-refresh` on branch `docs-refresh`. Never touch the main checkout, which is in active use on `ui-ux`.
- EN/PL 1:1. Every page under `docs/en/` has a twin under `docs/pl/` with the same file name, the same line count, the same number of headings, and line 3 linking to the other language. A task that writes an EN page writes its PL twin in the same task.
- `docs/en/` pages are English, `docs/pl/` pages are Polish. Code identifiers, commands and diagram labels stay English in both.
- Every factual claim is verified against the code in this worktree at write time. The research files are leads, not truth. A research finding that no longer matches the code is dropped and noted in the task report.
- Only these paths may change: `docs/`, root `CLAUDE.md`, `README.md`, `README.pl.md`, `Backend/CLAUDE.md`, `Bots/CLAUDE.md`, `Frontend/CLAUDE.md`, `Frontend/README.md`. The one exception inside code territory is `docs/diagrams/render.py` (palette only). No other product code changes.
- Diagram conventions. Copy the `classDef` block verbatim from `docs/diagrams/src/architecture-01-system-context.mmd` (after Task 1 it includes `external`). Names follow `<page>-<nn>-<section>.mmd`. Each embedded diagram gets one intro sentence before it and numbered steps or a paragraph after it. Sequence diagrams stay within 8 participants. Pages embed SVG pairs with the `<picture>` pattern used at `docs/en/ARCHITECTURE.md:11-14`.
- Render with `python3 docs/diagrams/render.py <needle>` from the worktree root and commit the regenerated `.svg` and `.dark.svg` pairs with their sources.
- Commit messages are one imperative English sentence, 3 to 8 words, capital first letter, no period, no body, no AI markers.
- Prose style in every file touched. No em or en dashes, no semicolons, no colon inside a sentence, no arrow glyphs. Table cells, list bullets and labels are exempt.
- Every commit leaves the tree link-consistent. Never delete or rename a file in the same state another page still links to without fixing the link in that commit.

**Parity check, used by every page task:**

```bash
f=<relative page path, e.g. ARCHITECTURE.md>
diff <(wc -l < docs/en/$f) <(wc -l < docs/pl/$f) && \
diff <(grep -c '^#' docs/en/$f) <(grep -c '^#' docs/pl/$f) && \
sed -n 3p docs/en/$f | grep -q '../pl/' && sed -n 3p docs/pl/$f | grep -q '../en/'
```

Expected: no output from the diffs and exit 0 overall.

## Review Focus

1. A newcomer runs the manual migration commands and must get a working schema. Pinned in Task 10 (count of `dotnet ef database update` commands equals 10, Delivery and Profiles included).
2. The new `external` palette entries must actually swap in dark mode, otherwise dark SVGs show stuck light patches. Pinned in Task 1 (dark SVG grep for the light hex).
3. PL twins can match line counts yet drift in structure. Pinned by the heading-count half of the parity check in every page task.
4. A repointed link with an anchor can point at a heading that does not exist. Pinned in Task 18 (anchor resolution check).
5. The same number quoted on two pages can disagree (tables, events, contexts, tests). Pinned in Task 19 (cross-page number grep after the rebase).

---

### Task 1: Diagram pipeline, external class and missing fills

**Files:**
- Modify: `docs/diagrams/render.py` (PALETTE block, lines 22-40)
- Modify: `docs/diagrams/src/architecture-01-system-context.mmd` (classDef block only)
- Modify: `docs/diagrams/README.md`

**Interfaces:**
- Produces: classDef `external` (fill `#F5F5F4`, stroke `#57534E`, color `#292524`, solid border) available to every later diagram task via the copied classDef block. Subgraph fills for profiles `#F5F3FF`, db `#FAF5FF`, external `#FAFAF9`.

- [ ] **Step 1: Add palette entries to `render.py`**

Three node triplet entries, light to dark: `#F5F5F4` to `#292524`, `#57534E` to `#A8A29E`, `#292524` to `#F5F5F4` (external, stone). Three subgraph fills: `#F5F3FF` to `#2E1065` (profiles), `#FAF5FF` to `#3B0764` (db), `#FAFAF9` to `#1C1917` (external). Before adding, grep PALETTE for each light hex to confirm no key collision. Note that `#292524` appears as both a dark value and a light key, which the existing palette already does for other colors (`to_dark` replaces left-to-right per match, keys are looked up on the light text only), so confirm by rendering, not by reasoning.

- [ ] **Step 2: Add `classDef external` to the architecture-01 classDef block**

`classDef external fill:#F5F5F4,stroke:#57534E,color:#292524` appended to the block at `docs/diagrams/src/architecture-01-system-context.mmd:30-43`. No node uses it yet in this task.

- [ ] **Step 3: Update `docs/diagrams/README.md`**

Add external to the class list (for systems outside the repository, such as the edge Caddy, GitHub, GHCR and Backblaze B2). Add the profiles and db subgraph fills to wherever fills are listed. Relax the sentence at `:24` claiming `nn` is the diagram's position on the page to say `nn` orders diagrams within their name prefix (the embed order on a page may differ).

- [ ] **Step 4: Verify the render and the dark swap**

Run: `python3 docs/diagrams/render.py architecture-01`
Expected: two files rendered, exit 0.
Run: `grep -c '#F5F5F4' docs/diagrams/architecture-01-system-context.dark.svg`
Expected: 0 (the light stone hex must not survive into the dark variant; if the classDef is unused by any node it may simply be absent, which also gives 0).

- [ ] **Step 5: Commit**

`Add external class to diagram palette`

### Task 2: Logical system-context diagram and deployment diagram

**Files:**
- Modify: `docs/diagrams/src/architecture-01-system-context.mmd` (full rewrite, keep the Task 1 classDef block)
- Create: `docs/diagrams/src/deployment-01-production-path.mmd`

**Interfaces:**
- Consumes: Task 1 classDef block.
- Produces: `architecture-01-system-context.svg/.dark.svg` (embedded by Task 6), `deployment-01-production-path.svg/.dark.svg` (embedded by Task 9).

- [ ] **Step 1: Rewrite architecture-01 as the logical whole-system view**

Nodes, classes and edges exactly as the two tables in `research/top-level.md` section "View A", with the nine module names listed inside the host box. Keep pgbackup, restic, k6 and Caddy out. Verify each edge against the cited evidence before drawing it.

- [ ] **Step 2: Write deployment-01 as the deployment and CD view**

Edges as the "View B" table in `research/top-level.md`. The edge Caddy, GitHub Actions, GHCR and Backblaze B2 use class `external`. Show the `edge` and `data` networks inside the host box (`compose.yaml:368-373`, verify) and draw the telemetry box as profile-gated and off in production.

- [ ] **Step 3: Render and inspect both**

Run: `python3 docs/diagrams/render.py architecture-01 && python3 docs/diagrams/render.py deployment-01`
Expected: four files rendered. Open both light SVGs and both dark SVGs and check no overlapping labels and no stuck light fills in dark.

- [ ] **Step 4: Commit**

`Redraw system context and add deployment view`

### Task 3: Fix the stale architecture diagrams

**Files:**
- Modify: `docs/diagrams/src/architecture-02-module-layering.mmd`, `architecture-03-auction-creation-saga.mmd`, `architecture-04-bid-and-funds-lock.mmd`, `architecture-05-close-and-settlement.mmd`, `architecture-06-data-model.mmd`, `architecture-07-ci-pipeline.mmd`, `architecture-08-warehouse-war.mmd`, `architecture-12-profiles.mmd`

**Interfaces:**
- Consumes: Task 1 classDef block.
- Produces: the regenerated SVG pairs Task 6 embeds unchanged by name.

- [ ] **Step 1: Apply each diagram's verdict**

The per-diagram changes are the "Diagram verdicts" table rows in `research/top-level.md` section 2 plus the matching rows in `research/backend.md` section 4 (02 through 06 appear in both, backend.md is more specific). The recurring fix for 03, 04, 05 and 08 is inserting the delivery hop, outbox row to `DeliveryDispatcher` to `DeliveryMessages` to `DeliveryProcessor` to the handler (verify in `Backend/src/AuctionServer.Api/Program.cs:181-184` and `Shared.Infrastructure/Delivery/`). Re-count before writing: events in `Shared.Integration/Messaging/IntegrationEventTypes.cs`, tables per module snapshot, Profiles `Map*` calls, CI jobs in `.github/workflows/ci.yml`.

- [ ] **Step 2: Render all eight and inspect**

Run: `python3 docs/diagrams/render.py architecture-0 && python3 docs/diagrams/render.py architecture-12`
Expected: 02 through 08 plus 12 re-rendered (01 re-renders too, unchanged content is fine). Spot-check 03 and 06 in both themes.

- [ ] **Step 3: Commit**

`Fix stale architecture diagrams`

### Task 4: Fix the backend and bots diagrams

**Files:**
- Modify: `docs/diagrams/src/backend-01-request-pipeline.mmd`, `backend-auctions-01-auction-status-lifecycle.mmd`, `backend-identity-01-authentication.mmd`, `backend-inventory-01-item-status-lifecycle.mmd`, `backend-messaging-01-outbox-to-inbox.mmd`, `bots-01-fleet-loop.mmd`

**Interfaces:**
- Consumes: Task 1 classDef block.
- Produces: regenerated SVG pairs embedded by Tasks 10 through 12 and 16 under their existing names. `bots-01-fleet-loop` keeps its name (the numbering rule was relaxed in Task 1, renaming would churn embeds for nothing).

- [ ] **Step 1: Apply each diagram's verdict**

`backend-*` rows are in `research/backend.md` section 4, `bots-01` in `research/bots.md` section 3. `backend-messaging-02` is accurate, leave it alone. Verify each change in code before drawing (the auction status methods in `Modules.Auctions/Domain/Auction.cs:66,84,98`, the saga bucket wiring in `Bots/src/auction_bots/app.py:145` and `agent.py:242,330,339`).

- [ ] **Step 2: Render and inspect**

Run: `python3 docs/diagrams/render.py backend- && python3 docs/diagrams/render.py bots-01`
Expected: six pairs re-rendered, both themes clean.

- [ ] **Step 3: Commit**

`Fix backend and fleet diagrams`

### Task 5: New frontend and bots diagrams

**Files:**
- Create: `docs/diagrams/src/frontend-navigation-01-route-map.mmd`, `frontend-session-01-token-refresh.mmd`, `frontend-data-flow-01-push-client-lifecycle.mmd`, `frontend-canvas-scenes-01-scene-boot.mmd`, `bots-trading-01-bid-decision.mmd`, `bots-director-01-control-loop.mmd`

**Interfaces:**
- Consumes: Task 1 classDef block.
- Produces: six SVG pairs. Tasks 13 through 15 embed the frontend ones in the chapter whose name matches the prefix, Task 16 embeds the bots ones in `bots/trading.md` and `bots/director.md`.

- [ ] **Step 1: Write the six sources**

Content briefs are `research/frontend.md` section 3 (items 1 to 4) and `research/bots.md` section 3 (items 1 and 2). Frontend nodes use class `client` except shared plumbing, which uses `shared`. The session sequence has 6 participants (timer or interceptor caller, SessionRefresher, Web Lock, localStorage, API, other tab), within the limit of 8. The optional war-tracking sequence from `research/bots.md` is built only if it fits 8 participants, the builder decides and notes the decision.

- [ ] **Step 2: Render and inspect**

Run: `python3 docs/diagrams/render.py frontend- && python3 docs/diagrams/render.py bots-`
Expected: six (or seven) pairs rendered, both themes clean, labels at least 12px as rendered.

- [ ] **Step 3: Commit**

`Add frontend and bots diagrams`

### Task 6: ARCHITECTURE.md

**Files:**
- Modify: `docs/en/ARCHITECTURE.md`, `docs/pl/ARCHITECTURE.md`

**Interfaces:**
- Consumes: Task 2 and Task 3 SVGs.
- Produces: the anchor `#limits-and-known-gaps` keeps its heading (other pages link to it). Links to `bots.md` and `frontend.md` stay pointed at those still-existing pages in this task, Task 17 repoints them to the folders (`bots/README.md#known-gaps` exists only after Task 16).

- [ ] **Step 1: Rewrite the stale sections in EN**

Apply every ARCHITECTURE.md row from `research/top-level.md` section 1 and every ARCHITECTURE-tagged item in `research/backend.md` sections 1 and 2 (items 3, 5, 6, 7, 13, 14, 15, 16, 20). Component table becomes columns Component, Runs in, Talks to, Documented in, with no "planned" rows for things that exist. Narrate the delivery hop in the saga sections. Extend the CI section with the `frontend`, `bots` and `deploy` jobs. Complete the polling-services list and Related documents. Call the fleet "market bots" or "scripted bots", never "AI bots", and distinguish pawnshop clerk bots from the fleet where `:329` conflates them. Re-measure every count you write (events, tables, contexts, endpoints, middlewares).

- [ ] **Step 2: Mirror to PL and run the parity check**

Translate 1:1, same headings count and line count. Run the parity check with `f=ARCHITECTURE.md`. Expected: clean.

- [ ] **Step 3: Commit**

`Rewrite architecture page around real system`

### Task 7: VISION.md and vision-01 retirement

**Files:**
- Modify: `docs/en/VISION.md`, `docs/pl/VISION.md`
- Delete: `docs/diagrams/src/vision-01-target-architecture.mmd`, `docs/diagrams/vision-01-target-architecture.svg`, `docs/diagrams/vision-01-target-architecture.dark.svg`

- [ ] **Step 1: Update EN**

Apply the VISION.md rows from `research/top-level.md` section 1. Replace the vision-01 embed with a link to the architecture-01 view in ARCHITECTURE.md plus a short parked-targets list (K8s, OIDC, from the old diagram's `:33-36`). Fix the dead-letter definition per ADR-011 and the backup description (pg_dump plus restic to B2). "What exists today" lists all nine modules and the platform. The deletion of the three vision-01 files happens in this same commit, after this page and its PL twin stop embedding them. First run `grep -rn 'vision-01' docs/ README.md README.pl.md CLAUDE.md` and fix every other reference it finds in this commit too.

- [ ] **Step 2: Mirror to PL, parity check with `f=VISION.md`**

- [ ] **Step 3: Verify no dangling embeds**

Run: `grep -rn 'vision-01' docs/ README.md README.pl.md CLAUDE.md`
Expected: no matches.

- [ ] **Step 4: Commit**

`Retire target diagram and refresh vision`

### Task 8: STATE, CHANGELOG and DECISIONS backfill

**Files:**
- Modify: `docs/en/STATE.md`, `docs/en/CHANGELOG.md`, `docs/en/DECISIONS.md` and the three PL twins

- [ ] **Step 1: Update the three EN pages**

Findings are the STATE.md, CHANGELOG.md and DECISIONS.md parts of `research/top-level.md` section 1. Date the STATE snapshot to the day of writing and re-derive the event list and diagram count from the tree (vision-01 is gone, new diagrams exist). CHANGELOG gains 2026-12-04 and 2026-12-05 entries and the "limitation 17" reference is corrected to the real list position after Task 6 settles the list. DECISIONS gains the four 2026-12-04 rows (edge Caddy TLS, restic to B2, fleet pinned to 100, vault reseeder). Scan `git log --oneline` since 2026-12-05 for later milestones worth a row or an entry, the pixel pass continuing is already covered by existing entries.

- [ ] **Step 2: Mirror to PL, parity check for each of the three**

- [ ] **Step 3: Commit**

`Backfill state changelog and decisions`

### Task 9: Remaining top-level pages

**Files:**
- Modify: `docs/en/CONVENTIONS.md`, `docs/en/README.md`, `docs/en/infrastructure.md`, `docs/en/deployment.md`, `docs/en/operations.md` and the five PL twins

**Interfaces:**
- Consumes: Task 2 `deployment-01` SVGs.
- Produces: `docs/en/README.md` reading order includes `frontend/README.md` and `bots/README.md`, which exist only after Tasks 13 and 16. To keep every commit link-consistent, this task keeps the index pointing at `frontend.md` and `bots.md` and Task 18 repoints it.

- [ ] **Step 1: Update the five EN pages**

Findings are the matching parts of `research/top-level.md` section 1. deployment.md embeds deployment-01 with an intro sentence and a narration paragraph and says three images. operations.md gets the language switch inserted as line 3 (both languages, the one page where line counts change together) and the exercised-on claim scoped to the steps the 2026-11-04 drill actually covered. CONVENTIONS reflects feature branches and PRs, drops `.env.example`, corrects the CLAUDE.md claim, lists all CI jobs from `ci.yml`, and names OpenBao as a configuration source. README fixes "three auction flows" and the colour list. infrastructure gains redis and rabbitmq rows, ten migration sets, three CI images and live bots.

- [ ] **Step 2: Mirror to PL, parity check for each of the five**

- [ ] **Step 3: Commit**

`Refresh conventions index and platform pages`

### Task 10: backend/README.md and backend/messaging.md

**Files:**
- Modify: `docs/en/backend/README.md`, `docs/en/backend/messaging.md` and the two PL twins

- [ ] **Step 1: Apply the findings**

`research/backend.md` section 1 items 1, 2, 3, 4, 5, 6 (README half), 17, 18, 19 and section 2 (config table, push routes, market exchange). The migration how-to lists all ten contexts. The pipeline section names all six middlewares and links the rate limiter. messaging.md corrects the `OutboxMessage.From` claim (name the one hand-built row) and the `FundsUnlockRequestedEvent` producers.

- [ ] **Step 2: Verify the migration how-to**

Run: `grep -c 'dotnet ef database update' docs/en/backend/README.md`
Expected: 10.

- [ ] **Step 3: Mirror to PL, parity check for both pages**

- [ ] **Step 4: Commit**

`Fix backend readme and messaging chapters`

### Task 11: Auctions, inventory, wallets and identity chapters

**Files:**
- Modify: `docs/en/backend/auctions.md`, `inventory.md`, `wallets.md`, `identity.md` and the four PL twins

- [ ] **Step 1: Apply the findings**

`research/backend.md` items 7, 8, 9 (the four rows), 10, 11, 12, 17 (the four rows) plus the Low-list rows for these modules and the push-route and market-exchange mentions from section 2. Re-read each module's migration folder before writing its list.

- [ ] **Step 2: Mirror to PL, parity check for each of the four**

- [ ] **Step 3: Commit**

`Fix auctions inventory wallets identity chapters`

### Task 12: Warehouses, banking, pawnshop, casino and profiles chapters

**Files:**
- Modify: `docs/en/backend/warehouses.md`, `banking.md`, `pawnshop.md`, `casino.md`, `profiles.md` and the five PL twins

- [ ] **Step 1: Apply the findings**

`research/backend.md` items 5 (profiles half), 6 (casino half), 9 and 17 (their rows) plus the whole Low list for these modules (column types, missing exceptions, 304, keeper sweeps, concurrency-test claim lives in wallets but the counterpart claims live here). Push routes per module from section 2.

- [ ] **Step 2: Mirror to PL, parity check for each of the five**

- [ ] **Step 3: Commit**

`Fix remaining backend module chapters`

### Task 13: frontend/ folder, plumbing chapters

**Files:**
- Create: `docs/en/frontend/README.md`, `session.md`, `data-flow.md`, `navigation.md` and the four PL twins

**Interfaces:**
- Consumes: Task 5 frontend SVGs (`frontend-session-01` in session.md, `frontend-data-flow-01` in data-flow.md, `frontend-navigation-01` in navigation.md).
- Produces: `docs/en/frontend/README.md` as the folder index linking all twelve chapters (chapters created by Tasks 14 and 15 may be listed as links in the index even before they exist only if this breaks no check, otherwise the index's chapter table is completed in Task 15 and this task lists the four files it ships). Chapter file names are fixed by the spec's table.

- [ ] **Step 1: Write the four EN pages**

Content outlines with evidence are in `research/frontend.md` section 1 (README, session.md, data-flow.md, navigation.md). Match the register of `docs/en/backend/README.md` and one module chapter (factual prose, tables, file:line-verifiable claims). README carries the Decisions section (ADR-015, 016, 017 pointers) and the test and command facts. Re-verify every cited constant in `Frontend/src/app/` before writing it.

- [ ] **Step 2: Mirror to PL, parity check for each of the four** (paths are `frontend/<name>.md`)

- [ ] **Step 3: Commit**

`Add frontend plumbing chapters`

### Task 14: frontend/ folder, feature chapters

**Files:**
- Create: `docs/en/frontend/auctions.md`, `inventory-and-wallet.md`, `bank.md`, `casino.md` and the four PL twins

- [ ] **Step 1: Write the four EN pages**

Outlines in `research/frontend.md` section 1. Each pairs with its backend chapter by name and links to it on first mention of the API it calls.

- [ ] **Step 2: Mirror to PL, parity check for each**

- [ ] **Step 3: Commit**

`Add frontend feature chapters`

### Task 15: frontend/ folder, remaining chapters and index completion

**Files:**
- Create: `docs/en/frontend/pawnshop.md`, `warehouses.md`, `profiles.md`, `design-system.md`, `canvas-scenes.md` and the five PL twins
- Modify: `docs/en/frontend/README.md` and PL twin (chapter table now complete)

**Interfaces:**
- Consumes: Task 5 `frontend-canvas-scenes-01` SVGs (embedded in canvas-scenes.md).

- [ ] **Step 1: Write the five EN pages and complete the README chapter table**

Outlines in `research/frontend.md` section 1. design-system.md links `Frontend/CLAUDE.md` for the pass rules instead of copying them.

- [ ] **Step 2: Mirror to PL, parity check for each touched file**

- [ ] **Step 3: Commit**

`Add frontend pixel and view chapters`

### Task 16: bots/ folder

**Files:**
- Create: `docs/en/bots/README.md`, `accounts-and-gateway.md`, `market-feed.md`, `trading.md`, `warehouse-wars.md`, `director.md`, `operations.md` and the seven PL twins

**Interfaces:**
- Consumes: Task 4 `bots-01-fleet-loop` SVGs (README), Task 5 `bots-trading-01` and `bots-director-01` SVGs.
- Produces: `docs/en/bots/README.md` with a `## Known gaps` heading (anchor `#known-gaps`, consumed by ARCHITECTURE.md) and `docs/en/bots/operations.md` (consumed by `docs/en/operations.md`). The PL README's gaps heading is `## Znane luki` and PL inbound links use its slug.

- [ ] **Step 1: Write the seven EN pages**

Outlines with evidence are `research/bots.md` section 1, the corrections to fold in are section 2. If trading.md passes about 250 lines, split `personas.md` out and add it to the README table (the spec allows this). Re-run the test count (`pytest --collect-only -q 2>/dev/null | tail -1` from `Bots/`, or count via the CI command) before writing it.

- [ ] **Step 2: Mirror to PL, parity check for each of the seven**

- [ ] **Step 3: Commit**

`Add bot fleet chapters`

### Task 17: Delete old pages and sweep the links

**Files:**
- Delete: `docs/en/frontend.md`, `docs/pl/frontend.md`, `docs/en/bots.md`, `docs/pl/bots.md`
- Modify: every file a grep finds, at least `docs/en/README.md`, `docs/en/ARCHITECTURE.md`, `docs/en/VISION.md`, `docs/en/infrastructure.md`, `docs/en/operations.md`, `docs/en/performance.md`, `docs/en/DECISIONS.md`, `docs/en/adr/008,013,015,016,017,018`, all their PL twins, root `CLAUDE.md`, `README.md`, `README.pl.md`, `Backend/CLAUDE.md`, `Bots/CLAUDE.md`, `Frontend/CLAUDE.md`, `Frontend/README.md`

- [ ] **Step 1: Enumerate and repoint**

Run: `grep -rln 'frontend\.md\|bots\.md' docs/ CLAUDE.md README.md README.pl.md Backend/CLAUDE.md Bots/CLAUDE.md Frontend/CLAUDE.md Frontend/README.md`
Repoint each hit to `frontend/README.md`, `bots/README.md` or the specific chapter when the link's context names one (the migration notes in `research/bots.md` and the links list in `research/frontend.md` give the known anchored cases, `#limits-and-known-gaps` style anchors move to the folder targets from Task 16's Interfaces). `docs/en/README.md` reading order and map now list the folders. DECISIONS rows that cited sections of the old pages get the new anchors.

- [ ] **Step 2: Delete the four old pages in the same commit**

- [ ] **Step 3: Verify zero dangling references and resolving anchors**

Run: `grep -rn 'en/frontend\.md\|pl/frontend\.md\|en/bots\.md\|pl/bots\.md\|](frontend\.md\|](bots\.md' docs/ CLAUDE.md README.md README.pl.md Backend/CLAUDE.md Bots/CLAUDE.md Frontend/CLAUDE.md Frontend/README.md`
Expected: no matches.
For every link containing `#` that this task touched, confirm the target file contains a heading whose slug matches.

- [ ] **Step 4: Commit**

`Replace single pages with chapter folders`

### Task 18: Anchor audit across the tree

**Files:**
- Modify: any page whose anchored link fails

- [ ] **Step 1: Check every anchored intra-docs link**

Extract `](...#...)` occurrences under `docs/`, resolve each target file and confirm a matching heading slug exists (GitHub slug rules, lowercase, spaces to dashes, punctuation dropped). Fix failures. This catches anchors broken by the Task 6 through 12 rewrites, not only the moves.

- [ ] **Step 2: Commit (skip if clean)**

`Fix broken documentation anchors`

### Task 19: Rebase onto ui-ux and final verification

**Files:**
- Modify: whatever the recheck demands

- [ ] **Step 1: Rebase**

Run: `git fetch origin && git rebase ui-ux` (the local branch, which the owner moves). Resolve conflicts preferring the docs-refresh side for `docs/` and the ui-ux side for everything else.

- [ ] **Step 2: Recheck facts against the commits that arrived**

Run: `git log --oneline 90f0baf..ui-ux -- Backend Frontend Bots Infrastructure .github compose*.yaml`
For each commit, ask whether it invalidates a page written in this plan (new endpoints, renamed files, changed constants) and fix the page. Re-measure the headline numbers (events, tables, contexts, endpoints, frontend specs, bots tests) and correct any page that quotes them.

- [ ] **Step 3: Full verification pass**

Run, each expected clean:
- `python3 docs/diagrams/render.py` (everything renders)
- the parity check in a loop over every `docs/en/**/*.md`
- `sed -n 3p` over every page, both languages, must contain the cross-language link
- the Task 17 dangling-reference grep
- a cross-page number grep, e.g. `grep -rn 'thirty-nine\|39 tables\|nine DbContexts\|37 event' docs/en/` must return nothing, and the current measured counts must appear consistently where quoted

- [ ] **Step 4: Commit fixes if any, then report**

`Align docs with rebased branch`

The branch is then ready for a PR targeting `ui-ux`. Opening the PR is the session owner's step, not part of this plan.
