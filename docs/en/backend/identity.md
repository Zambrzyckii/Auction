# Identity module

> English version. Polish 1:1 counterpart: [../../pl/backend/identity.md](../../pl/backend/identity.md)

`AuctionServer.Modules.Identity` owns user accounts: registration, login with a JWT and a rotated refresh token, refresh and logout of that session, and API-key-protected provisioning of bot accounts, all under `/api/users`. It publishes one event, `UserRegisteredEvent`, and consumes none, so it has an outbox but no inbox. Since 2026-12-24, while `Oidc:Enabled` is true, every new account is also written to Keycloak, and a command without an endpoint copies the accounts that already exist.

## Overview

| Area | Files |
|---|---|
| Endpoints | [`Presentation/IdentityEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Presentation/IdentityEndpoints.cs), request records `RegisterRequest`, `LoginRequest`, `RefreshTokenRequest`, `RegisterBotRequest` |
| Commands | `Application/Commands/Register/`, `Application/Commands/Login/`, `Application/Commands/RefreshSession/`, `Application/Commands/Logout/`, `Application/Commands/RegisterBot/`, `Application/Commands/ImportUsers/` (command, handler and, for every command but login and `ImportUsers`, a validator, plus `UserImportReportDto` for the import) and `Application/Tokens/` (`JwtTokenFactory`, `RefreshTokenSecret`, `SessionTokensDto`) |
| Queries | `Application/Queries/GetUserIdByEmail/` (query and handler, sent only by the host's test-account seeder) |
| Ports and options | `Application/Interfaces/IUserDirectory.cs`, `Application/Options/UserDirectoryOptions.cs` |
| Domain | [`Domain/Entities/User.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/User.cs), [`Domain/Entities/Role.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Domain/Entities/Role.cs), `Domain/Entities/RefreshToken.cs`, `Domain/Exceptions/IdentityException.cs` |
| Infrastructure | `Persistence/` (`IdentityDbContext`, `AuthRepository`, `RefreshTokenRepository`, `Migrations/`), `Configuration/` (`IdentityConfiguration`, `RefreshTokenConfiguration`, `OutboxMessageConfiguration`), `UserDirectory/` (`KeycloakUserDirectory`, `NoOpUserDirectory` and, in `Request/`, the classes that describe Keycloak's JSON) |

[`IdentityModuleExtensions.AddIdentityModule`](../../../Backend/src/AuctionServer.Modules.Identity/IdentityModuleExtensions.cs) registers `IdentityDbContext` with Npgsql, `IAuthRepository` and `IRefreshTokenRepository` as scoped and the shared `OutboxProcessor<IdentityDbContext>` hosted service through `AddOutboxProcessor`; `MapIdentityEndpoints` maps the route group. The JWT bearer validation itself and the `ApiKey` scheme live in the host, see [README.md](README.md). The third parameter of `AddIdentityModule` is a `UserDirectoryOptions`. When its `Enabled` is true, the method registers the options as a singleton and, through `AddHttpClient`, `KeycloakUserDirectory` as the implementation of `IUserDirectory`, with a 10 s timeout. Otherwise it registers `NoOpUserDirectory` as a singleton, which writes nothing and answers false to `UserExistsAsync`.

## Running

```bash
# from Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Identity --startup-project src/AuctionServer.Api --context IdentityDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Identity --startup-project src/AuctionServer.Api --context IdentityDbContext
dotnet test tests/AuctionServer.Modules.Identity.Tests
```

Migrations live in [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Identity/Infrastructure/Persistence/Migrations): `20260815123208_Initial_Identity`, `20260816103415_Add_Outbox_DeadLetter_And_Backoff`, `20261101143634_Add_Outbox_Lease`, `20261114123053_Add_Unique_Username`, `20261115180018_Add_Identity_Refresh_Tokens` and `20261205123013_Tune_Outbox_Autovacuum`, which sets the autovacuum storage parameters of `IdentityOutboxMessages` with raw SQL (see [messaging.md](messaging.md)). `BotProvisioningApiTests` and `SessionApiTests` share one host booted through [`CustomApi`](../../../Backend/tests/AuctionServer.Modules.Identity.Tests/IntegrationTests/CustomApi.cs) (the `HostIntegration` collection) with a test JWT key and a test API key, so they need Docker like every integration test.

## Configuration

| Key | Used for | Where |
|---|---|---|
| `Jwt:Key` | signing tokens with HMAC-SHA256; a key shorter than 32 characters makes a login with valid credentials throw `MissingConfigurationException` (500), and a missing key fails every request earlier, in the host's bearer setup | [`JwtTokenFactory`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Tokens/JwtTokenFactory.cs), read through `IConfiguration` |
| `Jwt:Issuer`, `Jwt:Audience` | the `iss` and `aud` claims of issued tokens (`AuctionServer`, `AuctionServer.Client` by default) | `JwtTokenFactory` and the host's bearer validation |
| `Bots:ApiKey` | the `X-Api-Key` value that satisfies the `BotProvisioning` policy on `POST /api/users/bots` | the host's `ApiKeyAuthenticationHandler` |
| `Oidc:Enabled` | `true` selects `KeycloakUserDirectory`, `false` (the default) selects `NoOpUserDirectory` | `OidcOptions` in the host, passed on as `UserDirectoryOptions.Enabled` |
| `Oidc:AdminAddress` | the admin API of the realm, accounts are managed under `{AdminAddress}/users` | `OidcOptions`, passed on as `UserDirectoryOptions.AdminAddress` |
| `Oidc:TokenAddress` | where the adapter fetches its service token | `OidcOptions`, passed on as `UserDirectoryOptions.TokenAddress` |
| `Oidc:AdminClientId`, `Oidc:AdminClientSecret` | the client credentials behind that service token | `OidcOptions`, passed on as `UserDirectoryOptions.ClientId` and `ClientSecret` |
| `Oidc:ImportUsersOnStartup` | with `Oidc:Enabled`, sends `ImportUsersCommand` once at start, `false` by default | `OidcOptions`, read by the host's `UserImportExtensions` |

The module reads no `Oidc` key itself. The host loads them into [`OidcOptions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Authentication/OidcOptions.cs), and [`ModulesExtensions.AddModules`](../../../Backend/src/AuctionServer.Api/Infrastructure/Modules/ModulesExtensions.cs) copies the values the module needs into `UserDirectoryOptions`. With `Oidc:Enabled` true both addresses must be absolute http or https URLs and the client id and secret must not be empty, or startup fails.

Token lifetimes are constants in `JwtTokenFactory`, shared by login and refresh: `PlayerTokenLifetime` is 15 minutes and `BotTokenLifetime` is 24 hours, chosen by the user's role.

## Data model

| Column | Type | Notes |
|---|---|---|
| `Id` | `integer` | primary key, identity column |
| `PublicUserId` | `uuid` | generated by `Guid.NewGuid()`; the id carried in the token and copied by the other modules; no index |
| `Email` | `varchar(64)` | unique; the login name. Since 2026-12-24 registration and bot provisioning store it lower-cased, and lookups compare `lower("Email")`, so case does not matter. Older rows keep their case. The unique index does not serve these lookups |
| `PasswordHash` | `text` | BCrypt hash (`BCrypt.Net.BCrypt.HashPassword`) |
| `Username` | `varchar(32)` | unique since 2026-11-14; the validators allow at most 30 characters |
| `Name`, `Surname` | `varchar(32)` | the validators allow at most 30 characters |
| `Birthday` | `date` | must be before today |
| `IsDeleted` | `boolean` | global query filter `!IsDeleted` in `IdentityConfiguration`; set only by `DeleteThisUser`, which is called only from tests, so a query sees deleted users only through `IgnoreQueryFilters()` |
| `UserRoles` | `integer` | `Role.Admin = 0`, `Role.User = 1`, `Role.Bot = 2`; `User` by default, `Bot` after `ChangeRole` in bot registration, `Admin` never assigned |

The module also owns `IdentityOutboxMessages`, described in [messaging.md](messaging.md); since 2026-11-01 the entity is the shared one, so the Identity-only public setters on `Errors` and `IsDead` are gone. `User.ChangeEmail`, `ChangePassword` and `UpdateCredentials` exist but have no callers.

Since 2026-11-15 the module also owns `IdentityRefreshTokens`, one row per issued refresh token:

| Column | Type | Notes |
|---|---|---|
| `Id` | `uuid` | primary key, `Guid.NewGuid()` in `RefreshToken.Issue` |
| `UserId` | `integer` | `Users.Id`, indexed, without a foreign key or a navigation because `User` carries the `IsDeleted` query filter |
| `TokenHash` | `varchar(64)` | unique lowercase SHA-256 hex of the raw value, which is never stored |
| `FamilyId` | `uuid` | assigned at login, inherited by every successor on rotation, indexed |
| `CreatedOn` | `timestamptz` | issue time, also the age the purge in the rotation handler measures |
| `ExpiresOn` | `timestamptz` | `CreatedOn + 7 days` (`RefreshToken.Lifetime`), a rotation issues a successor with a fresh window |
| `RevokedOn` | `timestamptz`, nullable | `null` means active, set by `Revoke`, which wins once and bumps `Version` |
| `Version` | `uuid` | concurrency token regenerated by `Revoke` and by `RevokeFamilyAsync`, so a rotation staged against a stale row fails with 409 |

## API

The diagram shows how a request is authenticated by the host and which policy each endpoint of the system requires.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-identity-01-authentication.dark.svg">
  <img alt="Authentication diagram" src="../../diagrams/backend-identity-01-authentication.svg">
</picture>

The JWT bearer handler authenticates every request by default, and the `ApiKey` scheme takes part only in the `BotProvisioning` policy. The anonymous routes are the four session routes of this module (register, login, refresh and logout), `GET /api/auctions`, `GET /api/auctions/{id}`, `GET /api/auctions/{id}/bids`, `GET /api/profiles/{id}/avatar` and the three health routes. The OpenAPI document at `/openapi/v1.json` is anonymous too, and the diagram leaves it out. Every other route requires a valid JWT, including `GET /api/push` and all routes of Warehouses, Banking, Pawnshop, Casino and Inventory. `GET /api/wallets/{id}` and `GET /api/wallets/{id}/transfers` add an owner check inside the endpoint and answer 403 unless `{id}` equals the caller's `NameIdentifier`. `POST /api/wallets/funds` and `POST /api/inventory/items` also need the `Bot` role, and `POST /api/users/bots` accepts only the `ApiKey` scheme.

| Method and route | Auth | Request | Response | Handler |
|---|---|---|---|---|
| `POST /api/users/register` | anonymous | `{ email, password, username, name, surname, birthday }` | 201 with an empty body | `RegisterCommandHandler` |
| `POST /api/users/login` | anonymous | `{ email, password }` | 200 `{ token, refreshToken }`, `refreshToken` is null for a bot | `LoginCommandHandler` |
| `POST /api/users/refresh` | anonymous | `{ refreshToken }` | 200 `{ token, refreshToken }` with a new pair, the presented token is revoked | `RefreshSessionCommandHandler` |
| `POST /api/users/logout` | anonymous | `{ refreshToken }` | 200 with an empty body, also for an unknown or already revoked token | `LogoutCommandHandler` |
| `POST /api/users/bots` | `X-Api-Key` header (`BotProvisioning` policy) | the same body as register | 201 `{ publicUserId }` with `Location: /api/users/{id}` | `RegisterBotCommandHandler` |

`RefreshSessionCommandHandler` hashes the presented value and loads the row by `TokenHash`. An unknown hash, an expired token or a token whose user no longer exists ends with 400. A token that is already revoked counts as reuse, so every active token of its `FamilyId` is revoked in one `ExecuteUpdateAsync` before the 400, and both the legitimate client and whoever replayed the old value must log in again. Otherwise the JWT is minted first, the presented row is revoked, a successor with the same `FamilyId` and a fresh seven-day window is added, the user's revoked or expired rows created more than `RefreshToken.Lifetime` ago are deleted, and everything is saved once. `LogoutCommandHandler` revokes only the presented token when it is active and returns quietly in every other case, because a stale token at logout is a race between two tabs, not an attack.

`RegisterCommandValidator` and `RegisterBotCommandValidator` apply the same rules: a valid e-mail address; a password of 8 to 64 characters and at most 72 UTF-8 bytes, because BCrypt ignores every byte past the 72nd, with a lowercase letter, an uppercase letter, a digit and a special character; `Username`, `Name` and `Surname` of at most 30 characters; a `Birthday` earlier than today (UTC). `RegisterCommandHandler` first asks `DoesUserWithThisEmailExists` and `DoesUserWithThisUsernameExists`. `RegisterBotCommandHandler` loads the user with `GetUserByEmailAsync` instead of the first question and then asks the second one. Both rely on the unique indexes as the last guard. [`AuthRepository.AddUserWithOutboxAsync`](../../../Backend/src/AuctionServer.Modules.Identity/Infrastructure/Persistence/AuthRepository.cs) reads the violated constraint name and turns the violation into the same `This email is taken` or `This username is taken` error.

Since 2026-12-24 both handlers also write the account to Keycloak through `IUserDirectory` ([ADR-019](../adr/019-identity-writes-accounts-to-keycloak.md)). They lower-case the e-mail first. The Keycloak account is created before the user and its outbox row are saved. When either write throws, the handler removes the Keycloak account by the new `PublicUserId` with `CancellationToken.None` and rethrows. That covers a create whose answer never arrived, because Keycloak may have stored the account by then. The two writes are not one transaction. If the removal fails too, the caller still gets the first exception, `KeycloakUserDirectory` logs the refusal and the Keycloak account stays.

For an e-mail that already has a user, `RegisterBotCommandHandler` may restore the Keycloak account of a bot. It calls `CreateUserAsync` only when that user has the role `Bot` and `BCrypt.Verify` accepts the presented password, and it ignores an account that is already there. It then answers 409 `This email is taken` as before. For another role or a wrong password it touches nothing in Keycloak.

In Keycloak the e-mail is both `username` and `email`, the attribute `publicUserId` holds the `PublicUserId`, the role becomes one group (`/User`, `/Bot` or `/Admin`) and there is one password credential. `KeycloakUserDirectory` fetches a service token by client credentials for every call to the admin API and caches none. A transport error or the 10 s timeout ends with 503. A 409 on create ends with 409 `This email is taken`, and the existing account is never taken over. Any other failure status ends with 500 `Unhandled error occurred`. A request cancelled by its caller is not turned into 503. No test stops Keycloak in a running stack, so the 503 is tested in the adapter and the handlers only. With `Oidc` off nothing is written to Keycloak.

| Status | Message | When |
|---|---|---|
| 400 | `Invalid credentials provided` | unknown e-mail or wrong password; the message is the same in both cases |
| 400 | `Invalid refresh token` | `/refresh` with an unknown, revoked or expired token or for a deleted user, where a revoked token first revokes its whole family |
| 401 | empty body | `POST /api/users/bots` without a valid `X-Api-Key`; a bot JWT alone is rejected too |
| 409 | `This email is taken` | the e-mail exists (pre-check or unique index) or Keycloak already holds an account for it |
| 409 | `This username is taken` | the username exists (pre-check or unique index), since 2026-11-14 |
| 409 | `Data corrupted, try again` | two rotations of the same token at the same instant, the loser's `Version` check fails in `SaveChangesAsync` |
| 500 | `Server configuration error` | a login with valid credentials or a refresh with a valid token while `Jwt:Key` is shorter than 32 characters; without any key every request fails earlier with `Unhandled error occurred` |
| 503 | `Registration is temporarily unavailable` | registration or bot provisioning while `Oidc` is enabled and Keycloak does not answer (a transport error or the 10 s timeout) |

A token issued by `JwtTokenFactory` is a JWT signed with `HmacSha256Signature` whose claims are `ClaimTypes.Name` = e-mail, `ClaimTypes.NameIdentifier` = `PublicUserId` and `ClaimTypes.Role` = `UserRoles.ToString()`, with `Issuer`, `Audience` and `Expires` from the configuration and the role-based lifetime. The JWT itself is never revoked and stays valid until it expires, so a logout takes effect for API calls after at most 15 minutes. What a logout or a detected reuse revokes is the refresh token, and with it the ability to get another JWT.

Since 2026-12-23 the host also accepts tokens issued by Keycloak when its `Oidc` section is enabled ([README.md](README.md#request-pipeline)). Identity issues none of them. Since 2026-12-24 the bot fleet presents such tokens, and since 2026-12-25 the players of the Angular client do too. A Keycloak token reaches the endpoints with the same three claims, because the realm writes `nameid`, `unique_name` and `role`, the names a `JwtTokenFactory` token carries on the wire. Its `sub` is Keycloak's own user id. The framework maps both `sub` and `nameid` to `NameIdentifier` by default, so for these tokens the host drops the `sub` mapping and rejects a token without `nameid`. Without that a token holding only `sub` would reach the endpoints with a foreign id in place of the `PublicUserId`. The realm and its clients are described in [infrastructure.md](../infrastructure.md#oidc-provider).

### Account import

`ImportUsersCommand` copies the accounts of Identity into Keycloak. It has no endpoint and no validator. The host's hosted service [`UserImporter`](../../../Backend/src/AuctionServer.Api/Infrastructure/UserImport/UserImporter.cs) sends it once at start when `Oidc:Enabled` and `Oidc:ImportUsersOnStartup` are both true. Compose sets both, and `compose.production.yaml` overrides neither.

The handler reads the users with `GetUsersReadOnlyAsync`, so soft-deleted users are left out. It skips a user whose `publicUserId` Keycloak already holds. For the others `ImportUserAsync` sends the stored BCrypt hash and its work factor as the credential. The BCrypt provider in Keycloak verifies that hash, so nobody has to set a new password.

| Part of `UserImportReportDto` | Content |
|---|---|
| `Imported` | number of accounts created |
| `AlreadyPresent` | number of users Keycloak already held |
| `Conflicting` | `PublicUserId` of each user whose e-mail belongs to another Keycloak account |
| `Rejected` | `PublicUserId` of each user with an unreadable hash, or whose lookup or creation Keycloak answered with an error status |

A Keycloak that does not answer stops the run. An error status for one user, on the lookup or on the creation, only puts that user into `Rejected`. `UserImporter` logs the four counts at Information, the ids of conflicting and rejected users at Warning and a failed run at Error. A failed run never stops the host and is not retried before the next start. The import has not run on the production host yet. It runs with the first deploy after the merge.

## Events

| Direction | Event | Where |
|---|---|---|
| published | `UserRegisteredEvent(EventId, PublicUserId, Email, Username?)` | `RegisterCommandHandler` and `RegisterBotCommandHandler`, through `AddUserWithOutboxAsync` in the same `SaveChangesAsync` as the user row. `Username` is a defaulted parameter added for the Profiles snapshot, so payloads from before the field deserialize to null and Profiles falls back to `Player` |

Three modules consume the event, as the recipient map in [`IntegrationEventRecipients`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs) shows. Wallets creates the wallet with `Wallets:StartingFunds`, Inventory grants the starter pack and Profiles creates the profile from `Username`. Because the event carries no role, a bot account receives the same starting funds and starter items as a player.

## Decisions

- Passwords are hashed with BCrypt and verified with `BCrypt.Net.BCrypt.Verify`; the hash is never returned.
- The e-mail is the login name and, with the username, one of the two unique columns. `PublicUserId` is what leaves the module, so the integer `Id` never appears in a token or an event.
- Deleted users are hidden by a global query filter rather than removed, which keeps the unique e-mail reserved.
- Bot provisioning uses a separate authentication scheme keyed by `X-Api-Key`; a JWT with the `Bot` role does not satisfy the `BotProvisioning` policy, which `RegisterBot_WhenOnlyBotJwtIsPresented_ShouldReturnUnauthorized` pins down.
- Login answers an unknown e-mail and a wrong password with the same 400 message, so the response does not reveal whether an account exists.
- A refresh token is stored only as the SHA-256 hash of 32 random bytes, so a database leak yields nothing a client could present, and the raw value exists only in the login or refresh response ([ADR-017](../adr/017-refresh-token-rotation.md)).
- Every token carries the `FamilyId` of the login it descends from, and a revoked token presented again revokes the whole family, which is how a stolen value replayed after the legitimate rotation is caught.
- The expiry slides because a rotation issues a successor with a fresh seven-day window, so an active user never has to log in again, while seven idle days end the session.
- Dead rows are purged by the rotation handler itself, for the rotating user only, once they are older than `RefreshToken.Lifetime`, so the table stays small without a background service.
- Identity stays the owner of accounts and writes a copy of each to Keycloak through the port `IUserDirectory`, so the handlers know nothing about Keycloak and `Oidc:Enabled` can switch it off. Keycloak is written first and cleaned up when either write fails ([ADR-019](../adr/019-identity-writes-accounts-to-keycloak.md)).
- A 409 from Keycloak during registration is always `This email is taken`. Taking the account over would let the second request of a double submit overwrite the account of the first.
- Existing accounts are imported when the API starts, behind `Oidc:ImportUsersOnStartup`, so a deploy needs no manual step on the host and the report lands in the container log.
- The import asks `UserExistsAsync` before it creates an account. Without that a 409 would mean both an account imported earlier and an e-mail held by another account.
- There is no report of Keycloak accounts that have no user in Identity. It was left out on 2026-12-24.
- In `Infrastructure/UserDirectory/` only the implementations of the port sit at the top, and the classes that describe Keycloak's JSON go to `Request/`.

## Related documents

- [README.md](README.md) - backend overview, the authentication schemes and policies, the error contract.
- [messaging.md](messaging.md) - outbox and retry policy.
- [wallets.md](wallets.md) - the wallet created from `UserRegisteredEvent`.
- [../bots/accounts-and-gateway.md](../bots/accounts-and-gateway.md) - what the bot role and the provisioning endpoint are for.
