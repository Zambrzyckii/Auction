# AuctionServer — working conventions

> English version. Polish 1:1 counterpart: [../pl/CONVENTIONS.md](../pl/CONVENTIONS.md)

These are the rules the repository follows today, taken from the code and the git history, plus the documentation rules introduced with this documentation set. Where the code deviates from a rule, the deviation is recorded in [ARCHITECTURE.md](ARCHITECTURE.md#known-limitations) rather than hidden here.

## 1. Repository and git

- One long-lived branch, `main`. Work happens on short-lived feature branches named after the change (`outbox-factory`, `image-retag`) and reaches `main` through a GitHub pull request, on which CI runs before the merge.
- Commit messages are short English sentences describing the change (`Add inbox to Inventory Module`), without type prefixes.
- Secrets never enter the repository. Compose generates its passwords into the gitignored `Infrastructure/secrets/` directory, the api reads its application secrets from OpenBao, and a run outside Compose takes them from user secrets or environment variables.
- `bin/`, `obj/`, `.idea/`, `.env`, the Python caches and virtual environment, the k6 results and the generated secret files are ignored. The four `CLAUDE.md` files (repository root, `Backend/`, `Frontend/` and `Bots/`) and `Backend/AuctionServer.sln.DotSettings.user` are tracked.

## 2. Documentation

- Documentation is bilingual: every file under `docs/en/` has a twin with the same name under `docs/pl/`, the same number of lines, the same headings on the same lines and the same table rows; root `README.md` pairs with `README.pl.md`.
- Line 3 of every page is the language switch (`> English version. Polish 1:1 counterpart: ...` / `> Wersja polska. Angielski odpowiednik 1:1: ...`); ADRs carry the link in their **Status** bullet instead.
- One paragraph is one line, so the two languages can be compared line by line; identifiers, paths, ports and commands stay in English in both.
- Code is referenced by relative links to files, never by line numbers; identifiers are quoted exactly as they appear in the code.
- Diagrams are Mermaid sources under `docs/diagrams/src/`, named `<page>-<nn>-<section>.mmd`, rendered by `python3 docs/diagrams/render.py` into a light and a dark SVG and embedded with `<picture>`; labels are English only and shared by both languages. A diagram is introduced by one sentence and followed by numbered steps or an explanatory paragraph.
- Every page ends with `## Related documents`. Module chapters follow Overview, Running, Configuration, Data model, API, Events, Decisions.
- Standing documents and when they change: `VISION.md` on scope changes, `CONVENTIONS.md` on rule changes, `DECISIONS.md` on every decision, `STATE.md` after every state-changing session, `CHANGELOG.md` at milestones, `ARCHITECTURE.md` and its diagrams on every architecture change, `adr/NNN-title.md` for decisions with lasting consequences (Status, Context, Decision, Consequences).

## 3. Code conventions

- One module is one `.csproj` with `Presentation/`, `Application/`, `Domain/` and `Infrastructure/`; the host wires it with `Add<Name>Module` and `Map<Name>Endpoints`.
- Every module references `AuctionServer.Shared.Integration` for contracts and `AuctionServer.Shared.Infrastructure` for the outbox, inbox and delivery implementation (Profiles uses it for the inbox only). Modules never reference each other and never query another module's tables.
- Integration events are `record` types with `Guid EventId` as the first parameter, registered by name in `IntegrationEventTypes`; the outbox row `Id` is the event's `EventId`.
- Domain exceptions are nested classes in one static container per module (`AuctionExceptions`, `WalletExceptions`, `InventoryException`, `IdentityException`) deriving from `AppException(message, statusCode)`; endpoints contain no try/catch.
- Validators live next to their command (`<Command>Validator : AbstractValidator<Command>`), use the lambda overloads for time-dependent rules and are executed by `ValidationBehaviour`.
- Every aggregate (`Auction`, `Wallet`, `Item`) carries a `Guid Version` concurrency token regenerated inside every mutating method; invariants are checked in the entity, not in handlers.
- Saves that move money or settle state pass `CancellationToken.None`; reads pass the request token.
- Table names carry the module prefix (`WalletsOutboxMessages`, `InventoryItems`); the Auctions `OutboxMessages` table predates the rule.
- Migrations are created per module context with `--startup-project src/AuctionServer.Api` and the module's `--output-dir`.
- Uniqueness with a condition uses a filtered unique index (`HasFilter`), not application checks alone.
- Authorization policies are referenced by their string names `"Bot"` and `"BotProvisioning"`.
- Names, comments, commits and branches are English; comments appear only where the code is not self-explanatory.

## 4. Testing

- Each module has one xUnit project with offline tests (`Application/`, `Domain/`, `Infrastructure/`) and an `IntegrationTests/` namespace that runs against PostgreSQL started by Testcontainers (`postgres:16-alpine` through the shared `TestDatabase.Image` constant), never against a mocked database.
- Integration fixtures are collection fixtures named `<Module>PostgresFixture`; API-level tests use `WebApplicationFactory<Program>` (`CustomApi`).
- Test methods are named `Method_WhenCondition_ShouldResult` and follow arrange, act, assert.
- CI runs on every push and pull request to `main`. `build` compiles the solution, `unit-tests` runs the offline Auctions tests, `integration-tests` everything else, `gateway-config` runs `nginx -t` on the dev and the edge gateway configuration, `compose-config` validates `compose.yaml` alone and with the production override, `frontend` builds Angular and runs Vitest, `bots` runs ruff and pytest and `image` builds the three images and pushes them only on a push to `main`. `deploy` follows on a push and needs all of them, and every job must pass.

## 5. Configuration and secrets

- Settings are read through `IConfiguration`. Local values come from `dotnet user-secrets` on `src/AuctionServer.Api`, CI and containers use environment variables with `__`, and with the `Vault` section enabled OpenBao is added as the last source, so its values win over the environment.
- Required keys: `ConnectionStrings:DefaultConnection`, `Jwt:Key` (at least 32 characters), `Bots:ApiKey`, `Wallets:StartingFunds`; `Jwt:Issuer` and `Jwt:Audience` have defaults in `appsettings.json`.
- Migrations are applied by `dotnet ef database update` in development. The host also applies them at startup when `Database:MigrateOnStartup` is true, which `compose.yaml` sets for the api container.

## 6. Definition of done

1. The code builds and the relevant tests pass, including the integration tests of the touched module.
2. New or changed behaviour is described in the module chapter and, when it crosses modules, in `ARCHITECTURE.md`, in English and Polish.
3. Diagrams touched by the change are updated in `docs/diagrams/src/` and re-rendered.
4. `STATE.md` reflects the new state; a decision with lasting consequences gets a row in `DECISIONS.md` or an ADR.
5. The parity of `docs/en` and `docs/pl` holds (same files, same line counts, same headings).

## Related documents

- [README.md](README.md) - documentation index.
- [ARCHITECTURE.md](ARCHITECTURE.md) - where the conventions are visible in the structure.
- [backend/README.md](backend/README.md) - running, configuration and tests in detail.
