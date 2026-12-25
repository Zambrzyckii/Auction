# Accounts and the gateway client

> English version. Polish 1:1 counterpart: [../../pl/bots/accounts-and-gateway.md](../../pl/bots/accounts-and-gateway.md)

Every bot is an ordinary account that the fleet creates or finds again on each start, and every call it makes goes through one HTTP client that spends two kinds of budget. This chapter covers how an identity derives from the API key, how provisioning and login behave, the registry that tells bots from humans, `GatewayClient` with its retries and typed errors, the two buckets and the login gate, and how the gateway's zones relate to them. The host side of provisioning is in [identity.md](../backend/identity.md).

## Overview

| File | Role |
|---|---|
| [`fleet/identity.py`](../../../Bots/src/auction_bots/fleet/identity.py) | `fingerprint`, `derive_identity`, `BotIdentity`, `BotSession`, `provision_or_login` and `read_jwt_claims` |
| [`fleet/registry.py`](../../../Bots/src/auction_bots/fleet/registry.py) | `FleetRegistry`, the set of fleet user ids |
| [`api/client.py`](../../../Bots/src/auction_bots/api/client.py) | `GatewayClient`, `TokenEndpoint`, the `MarketApi` protocol, the typed errors and `ClientStats` |
| [`api/budget.py`](../../../Bots/src/auction_bots/api/budget.py) | `TokenBucket` and `LoginGate` |
| [`api/models.py`](../../../Bots/src/auction_bots/api/models.py) | the DTOs, frozen pydantic models with camelCase aliases except `TokenGrant` |

## Identity

`fingerprint` is the first six hex characters of the SHA-256 of the API key. `derive_identity` builds everything about an account from the key, the bot index and the sampled persona, so a restart finds the same accounts.

| Field | Value |
|---|---|
| email | `bot-NNN-<fingerprint>@bots.auction.local` with the index padded to three digits |
| username | the persona's first name, the three-digit index and the first three characters of the fingerprint |
| name, surname | the persona's first name and surname |
| password | the first 20 characters of the URL-safe base64 of an HMAC-SHA256 over `bot-<index>-<fingerprint>` keyed with the API key, followed by `Aa1!` |
| birthday | `[persona].birthday` from the configuration, `1975-01-01` in `bots.toml` |

The password field has `repr=False`, so a `BotIdentity` printed in a log does not show it. Because the key feeds the email and the password, a rotated key creates a new set of accounts, and the old accounts stay in the database with their wallets and items while nothing logs in to them.

## Provisioning and login

`provision_or_login` always calls `POST /api/users/bots` first, with the key in the `X-Api-Key` header, and then logs in. The login is a password grant at Keycloak's token endpoint on the gateway. `GatewayClient.login` posts a form with `grant_type=password`, `client_id`, `client_secret`, `username` (the email of the bot) and `password` to `/auth/realms/auctionserver/protocol/openid-connect/token`. The path and the client id `bots` come from `[oidc]` in `bots.toml`, and [operations.md](operations.md) says where the secret comes from. The client decides what a 409 means by the message text, and the host checks the email before the username in [`RegisterBotCommandHandler`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/RegisterBot/RegisterBotCommandHandler.cs), which is why a restart, where both are taken, always gets the `EmailTaken` answer.

| Answer of the provisioning call | Result |
|---|---|
| 201 | the account is new, the bot logs in |
| 409 with `email` in the message (`EmailTaken`) | the account exists, the bot logs in |
| 409 with `username` in the message (`UsernameTaken`) | `provision_or_login` returns `None` and `run` skips the bot for the life of the process |
| `ApiUnavailable`, a 5xx or no answer | `run` tries the same bot again every 5 seconds until `startup_patience_s` has passed since the start, then skips it like the next row |
| any other `ApiError` | `run` logs a warning with the status and skips the bot |

After either of the first two rows the bot also has its account in Keycloak. On a 201 the host created it before it saved the user. On a 409 for the email the host first creates a missing Keycloak account, when the stored user has the role `Bot` and the password matches. When the host cannot reach Keycloak, the provisioning call answers 503 and the bot never gets to the token request. The API has a second way to create a missing account. With `Oidc:ImportUsersOnStartup` set, as in `compose.yaml`, [`UserImporter`](../../../Backend/src/AuctionServer.Api/Infrastructure/UserImport/UserImporter.cs) imports into Keycloak, once at the start of the API, every stored user that has no account there, bots included. It does not retry, so when Keycloak does not answer at that moment the import stops, and a bot gets its account from the 409 path instead.

The table covers the provisioning call only. When the token request fails at the start with a 5xx or no answer, the bot goes through the same `startup_patience_s` wait, which repeats both calls. A 429 is retried by the client up to 3 times. Any other 4xx, or a 429 that stays, skips the bot.

A skipped bot is marked in the registry through `skip`, so `FleetRegistry.complete` can still become true, and `run` logs a warning when it does not. Only `access_token` is read from the answer of Keycloak, through `TokenGrant`, and `login` returns it as a `LoginResponse` whose `refresh_token` stays `None`. The client `bots` in [`realm.json`](../../../Infrastructure/keycloak/realm.json) has `use.refresh.tokens` set to `false` and `access.token.lifespan` set to 86400 seconds, so a token lasts 24 hours. `read_jwt_claims` takes the user id from `nameid` and the expiry from `exp` without checking the signature, and the result is a `BotSession`. The Keycloak token carries both claims, so the relogin schedule is unchanged.

`BotSession` also carries `relogin_at`, a moment 60 minutes plus up to 30 random minutes before the expiry. Nothing reads it. A bot logs in again only after a 401, through `_authorized` in [`agent.py`](../../../Bots/src/auction_bots/fleet/agent.py), which calls the `relogin` closure built in `app.py`. That closure repeats `provision_or_login`, stores the new session in the shared `sessions` map and raises `ApiUnavailable(503)` when the result is `None`. A relogin that fails is logged as a failed reaction, tick or bid. The old session stays, so the next 401 tries again.

## The registry

`FleetRegistry` is created with the expected fleet size. `add` stores a user id and the index, `skip` stores only the index, and `complete` is true once as many indexes are done as expected. `is_human` returns true for an id that is not `None` and not in the set, so every account outside the fleet counts as a human, including the accounts left over from an earlier API key. The registry is the only source of that decision, and `MarketState`, the policies and the watcher receive `is_human` as a function.

## GatewayClient

`GatewayClient` implements the `MarketApi` protocol and funnels every call through `_send`. The client has a 10 second timeout, and `ClientStats` counts `requests`, `rate_limited`, `conflicts` and `unavailable` and keeps the time of the last response. The constructor requires a `TokenEndpoint`, a frozen dataclass with the token path, the client id and the client secret, and its `repr` leaves the secret out. Each pass of the loop in `_send` takes these steps.

1. When the call is marked `through_login_gate`, which only `provision_bot` and `login` are, it waits for the `LoginGate`. The token request of `login` is therefore gated.
2. It waits for one of the 20 places in flight and then acquires one token from the request bucket.
3. It sends the request with the bearer token or the extra headers. `login` sends a form and every other body is JSON. Any response, also a 502, moves `last_response_at`. The place is free again before a retry waits.
4. A transport error or a status of 500 and above counts as unavailable and retries after 1, 2 and 4 seconds, and the fourth failure raises `ApiUnavailable`. When the fourth failure is a transport error, the client logs `gateway unreachable` with the class of the error.
5. A 429 counts as rate limited and retries up to 3 times after the `Retry-After` header, or after 1 second when it is missing or not a number, and then raises `RateLimited`.
6. Any other status of 400 and above raises a typed error, and a 409 is counted in `conflicts` first.

A retry goes through the gate and the bucket again, so retries spend budget like any other call. The message of an error is the `error` field of a JSON body, or the raw text.

| Status | Error |
|---|---|
| 400 | `BadRequest` |
| 401 | `Unauthorized` |
| 403 | `Forbidden` |
| 404 | `NotFound` |
| 409 | `Conflict`, or one of `BidInProgress` (message contains "bid is already being processed"), `EmailTaken` (contains "email") and `UsernameTaken` (contains "username") |
| 429 | `RateLimited` |
| 5xx, transport error | `ApiUnavailable` |
| other | `ApiError` |

The 409 subtypes depend on the English wording of the host's messages, for example `BidInProgressException` in the Auctions module and the two identity exceptions. A reworded message would turn them into a plain `Conflict`.

## The two buckets and the login gate

[`TokenBucket`](../../../Bots/src/auction_bots/api/budget.py) holds up to `burst` tokens and refills at `rate` per second. `acquire` takes one token or sleeps for the time one needs, in slices of at most 5 seconds. `set_rate` first refills at the old rate and then switches, which is the lever the director pulls on the saga bucket. At a rate of 0 `acquire` waits in 5 second slices until the rate changes. `LoginGate` allows one passage per `interval_s` and makes every other caller sleep until the next slot.

| Gate | Configuration | Value | Who passes it |
|---|---|---|---|
| request bucket | `[budget] rate_per_s`, `burst` | 45 per second, burst 60 | every request of the `GatewayClient` |
| places in flight | `max_in_flight` of `GatewayClient` | 20 | every request of the `GatewayClient` |
| login gate | `[budget] login_interval_s` | 1.2 seconds | `provision_bot` and `login` |
| saga bucket | `[budget] saga_rate_per_s`, `saga_burst` | 0.5 per second, burst 5 | bids, listings and sales to the shop of the agents |

The request bucket belongs to the client and the saga bucket is a separate object created in `run`, which only agents acquire and only the director steers. Minting an item and the watcher's joins and raises do not pass the saga bucket. A join does start the entry-lock saga on the host ([`JoinWarehouseWarCommandHandler`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Command/JoinWarehouseWar/JoinWarehouseWarCommandHandler.cs)), so the saga bucket is not the whole bound of the load that reaches the delivery pipeline.

The request bucket bounds how many requests start per second, and the places in flight bound how many wait for an answer. The second bound must stay below the 100 connections of the httpx pool. httpcore 1.0.9 loses a pool slot for good when a request that queues for a connection times out just as it is given one, and a pool without slots answers every call with `PoolTimeout` until the process restarts. With at most 20 requests in flight no request ever queues in the pool. The agents help by sharing one wallet request per bot, because after a start no bot knows its wallet and the first resync wakes all of them for every live auction.

## The gateway zones

[`nginx.conf`](../../../Infrastructure/gateway/nginx.conf) defines three request zones and [`server-common.conf`](../../../Infrastructure/gateway/server-common.conf) applies them.

| Zone | Key | Rate | Applies to |
|---|---|---|---|
| `authenticated` | the address, for requests with an `Authorization` header | 60 per second | every `/api/` call with a bearer token, burst 120 |
| `anonymous` | the address, for requests without that header | 20 per second | every `/api/` call without it, burst 40 |
| `login` | the address | 1 per second | only `/api/users/login`, `/api/users/register` and Keycloak's token endpoint, burst 5 |

The 45 per second bucket is below the 60 for authenticated calls, which is where nearly all fleet traffic goes. Calls without a bearer token fall into the anonymous zone, and the bucket does not know that. The resync `GET /api/auctions` is one such call, once a minute, and `POST /api/users/bots` carries `X-Api-Key` and no `Authorization` header, so it is anonymous as well and is not in the login zone. The 1.2 second gate on provisioning is therefore the fleet's own choice, and the gate keeps provisioning and login together at no more than about 0.83 calls per second, under the 1 per second of the login zone. The token request is in that zone, because its location in `server-common.conf` applies the `login` zone and no other.

## The API in use

The `MarketApi` protocol has 17 methods and the fleet calls 15 of them.

| Area | Calls |
|---|---|
| accounts | `POST /api/users/bots`, `POST /auth/realms/auctionserver/protocol/openid-connect/token` (Keycloak) |
| wallet | `GET /api/wallets/{id}`, `POST /api/wallets/funds` (bot role only) |
| inventory | `GET /api/inventory`, `POST /api/inventory/items` (bot role only), `POST /api/inventory/{id}/sell` |
| auctions | `GET /api/auctions?limit=`, `GET /api/auctions/mine`, `POST /api/auctions`, `POST /api/auctions/{id}/bid` |
| warehouses | `GET /api/warehouses?limit=`, `GET /api/warehouses/{id}`, `POST /api/warehouses/{id}/join`, `POST /api/warehouses/{id}/bids` |
| defined, not used by the fleet | `get_auction` (only [`live_probe.py`](../../../Bots/scripts/live_probe.py) calls it) and `leave_warehouse` |

The DTOs in `models.py` inherit `CamelModel`, which maps snake_case fields to camelCase aliases, freezes the instance and ignores unknown fields, and `UtcDatetime` treats a naive datetime as UTC. `TokenGrant` is the exception. It is a plain frozen pydantic model that ignores unknown fields, because Keycloak names the field `access_token`. The events of the feed use a different base class with PascalCase aliases, see [market-feed.md](market-feed.md).

## Related documents

- [README.md](README.md) - the overview of the fleet and its known gaps.
- [trading.md](trading.md) - the agents that use the client and the saga bucket.
- [operations.md](operations.md) - the three secrets and the environment overrides.
- [../backend/identity.md](../backend/identity.md) - the `BotProvisioning` policy and the token lifetimes.
- [../infrastructure.md](../infrastructure.md) - the gateway and its limits.
