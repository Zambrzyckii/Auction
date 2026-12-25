# Data flow: API access, polling and the push stream

> English version. Polish 1:1 counterpart: [../../pl/frontend/data-flow.md](../../pl/frontend/data-flow.md)

Every view reads the API by polling and, where the host offers a nudge, refreshes that poll early when a Server-Sent Events message arrives. This chapter covers how components call the API, how errors become messages, how a button press is guarded, the poller and its rhythm per view, the profile name cache and the push client that feeds the early refreshes. Polling stays the source of truth, the push stream only tells a poller to run now ([ADR-016](../adr/016-server-sent-events-push.md)).

## Overview

There is no service layer. Feature components inject `HttpClient` and call relative `/api/...` URLs, which the dev proxy or the gateway forwards to the host. The shared helpers live under [`core/`](../../../Frontend/src/app/core).

| Piece | File | Role |
|---|---|---|
| DTO types | [`api/models.ts`](../../../Frontend/src/app/core/api/models.ts) | the response and request shapes of every endpoint the client calls |
| `toApiError` | [`api/api-error.ts`](../../../Frontend/src/app/core/api/api-error.ts) | turns any failure into `{ status, message, retryAfterSeconds }` |
| `actionState` | [`actions/action-state.ts`](../../../Frontend/src/app/core/actions/action-state.ts) | one write request at a time, with a notice on failure |
| `startPolling` | [`polling/poll.ts`](../../../Frontend/src/app/core/polling/poll.ts) | the poller with backoff |
| `ProfileDirectory` | [`profiles/profile-directory.ts`](../../../Frontend/src/app/core/profiles/profile-directory.ts) | user id to username cache with batched lookups |
| `PushClient`, `refreshOn` | [`push/`](../../../Frontend/src/app/core/push) | the SSE stream and the glue to pollers |
| `clock` | [`time/clock.ts`](../../../Frontend/src/app/core/time/clock.ts) | a signal of the current time that ticks every second by default |

The authorization header is added by the interceptor described in [session.md](session.md), so none of these helpers handle tokens.

## Errors

The host answers every failure with `{ "error": "..." }` ([backend/README.md](../backend/README.md)). `toApiError` reads that field when it is a non-empty string and otherwise falls back to a fixed text per status. It also parses a numeric `Retry-After` header into `retryAfterSeconds`.

| Status | Fallback text |
|---|---|
| 0 (no response, or an error that is not an `HttpErrorResponse`) | `Can't connect to the server` |
| 400 | `Invalid request` |
| 401 | `Token expired, relogin please` |
| 403 | `Access denied` |
| 404 | `Doesn't exist` |
| 429 | `Too many requests` |
| 502 and 503 | `Server is down` |
| anything else | `Something went wrong` |

## Actions

`actionState()` returns `pending`, a writable `notice` and `run(request, onSuccess, onError)`. A call to `run` while `pending` is true does nothing, so a double click cannot send two requests. A failure puts `toApiError(err).message` into `notice`, and the view shows it. Features call `actionState()` in 20 places. The prechecks that keep a button from sending a request the server would refuse live in each feature's `*-rules.ts` file and mirror the server's guard order.

## Polling

`startPolling(load, baseMs)` calls `load()` at once and then again after each answer, so a slow request never overlaps the next one. It returns a `Poller` with the latest `value`, the latest `error`, `refresh()` and `stop()`. `baseMs` is either a number or a function of the latest value, which lets a view poll faster while something is pending. The timer stops when the component is destroyed.

The delay after a failure comes from `nextDelay`.

| Last result | Next delay |
|---|---|
| success | `baseMs` |
| 429 with `Retry-After` | that many seconds |
| status 0, 429 without `Retry-After`, or 5xx | `baseMs` times 2 to the number of consecutive failures, at most 30 seconds |
| any other error | `baseMs` |

The failure counter is increased before the delay is computed, so the first failed call already waits twice the base. A success resets it. `refresh()` cancels the pending timer and the running request and ticks at once, `stop()` ends the poller for good.

Each view picks its own rhythm.

| View | Poll | Rhythm |
|---|---|---|
| Auction detail and its bids | `auction-detail.ts` | 2.5 s |
| Auction list, my auctions | `auction-list.ts`, `my-auctions.ts` | 10 s |
| Inventory, wallet | `inventory.ts`, `wallet.ts` | 5 s |
| Transfers | `transfers.ts` | wallet 5 s, history 10 s |
| Bank | `bank.ts` with `bank-rules.ts` | loans 2 s while one is `PendingApproval` or `CollectionPending`, otherwise 5 s, wallet 5 s |
| Casino, roulette, blackjack | `casino-rules.ts` | the casino state 2 s while the latest chip purchase is `Pending`, otherwise 5 s, wallet 5 s on the casino page, game histories 10 s |
| Pawnshop | `pawnshop.ts` with `pawnshop-rules.ts` | 2 s while the shop is `PendingPayment` or a bot tier is pending, otherwise 5 s, wallet 5 s |
| Warehouse war detail | `warehouse-detail.ts` with `warehouse-rules.ts` | 1 s while the war is `Bidding`, otherwise 2.5 s, wallet 5 s |
| Warehouse list, invites, history | `warehouse-list.ts`, `warehouse-history.ts` | list 5 s, invites 10 s, history 10 s |
| Own profile | `own-profile.ts` | 5 s |
| Player profile | `player-profile.ts` | the profile 10 s, the viewer's own profile 5 s |
| HUD and hub strip | `hud-data.ts` | wallet and own profile every 5 s |

The HUD is the one exception to `startPolling`. [`HudData`](../../../Frontend/src/app/features/hub/hud-data.ts) uses a plain `setInterval`, swallows errors, never backs off and ignores `Retry-After`. It runs for every logged-in page, because `App` renders `HubStrip` unconditionally and `HubStrip` injects `HudData`, even where the strip itself is hidden.

Three more behaviours sit on top of the poller.

- **Terminal states stop the pollers.** The auction detail stops its pollers once the auction is `Closed` or `Cancelled`, and the warehouse detail stops both of its pollers once the war is `Settled` or `Cancelled`.
- **Provisioning retries.** A new account's wallet and profile are created asynchronously from the `UserRegisteredEvent` of Identity, so for a short time the first reads can answer 404. The wallet page and the own profile page retry a 404 every 1.5 seconds for the first 30 seconds after the page opens and show the error only after that.
- **A 404 can be an answer.** The pawnshop poll turns a 404 into the value `'none'`, meaning the player has no shop yet.

## Profile names

Most responses carry user ids, not names. `ProfileDirectory` turns them into usernames. A view calls `ensure(ids)` with the ids it shows, the directory collects the unknown ones during one tick and then calls `GET /api/profiles` with the ids in batches of at most 50 (`BATCH_SIZE`). An id the server did not return is not asked for again for 30 seconds (`MISS_RETRY_MS`). `label(id)` returns the username or the first 8 characters of the id while the name is unknown, and `labelWithId` adds the short id after the name. `remember(id, username)` lets a response that already carries a name fill the cache without a request. The cache is cleared whenever the session ends.

## Push stream

[`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) holds one SSE connection per user. Only `App` drives it, an effect calls `connect()` while a token exists and `disconnect()` when it becomes `null`. It uses `fetch` with a bearer header and `Accept: text/event-stream`, not `EventSource`, because `EventSource` cannot send headers. The reader feeds each chunk to `parseSseChunk` in [`sse.ts`](../../../Frontend/src/app/core/push/sse.ts), which splits on blank lines and returns `event`, `data` and `id` per message plus the unfinished rest.

The diagram shows the states of the client and what moves it between them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-data-flow-01-push-client-lifecycle.dark.svg">
  <img alt="Push client lifecycle diagram" src="../../diagrams/frontend-data-flow-01-push-client-lifecycle.svg">
</picture>

1. `connect()` opens a stream when the token has not expired yet and does nothing when a stream for the same user is already active, so a refreshed token does not restart it. A reconnect reads the current token at the moment it opens.
2. The stream becomes `Streaming` when the `connected` event arrives. A `ping` event is ignored, every other event goes to the handlers registered for that topic name.
3. When the stream ends, whether it was refused, failed or closed, `scheduleReconnect` chooses the next step from the status and the time the stream lived. A 2xx stream that lived 5 seconds or more reconnects at once and resets the failure counter.
4. A 429 with `Retry-After` waits that many seconds. An unreachable host, a 5xx, a 429 without the header and a stream that ended in under 5 seconds wait 1 second times 2 to the failure counter, at most 30 seconds, using the same `nextDelay` as the pollers. Any other 4xx waits 1 second. The counter resets when a stream lived 5 seconds or more, whatever its status.
5. A 401 stops the client. Unless the token expires within 5 minutes (`PUSH_CLOCK_SKEW_MS`, the window in which the API may still accept a token the push endpoint refuses), it calls `handleUnauthorized`, which does nothing on `/login` and otherwise clears the session. The cleared token usually makes `App` call `disconnect()` and the client lands in `Idle`. A token that has already expired stops the client as well, and the new token written by the refresher makes `App` call `connect()` again.
6. `disconnect()` aborts the request and cancels the pending timer from any state.

`PushClient.on(topic, handler)` registers a handler and returns a function that removes it. The topic names are the `PushTopic` type in [`push-topics.ts`](../../../Frontend/src/app/core/push/push-topics.ts), `AuctionChanged`, `AuctionListChanged`, `WalletChanged`, `WarehouseChanged`, `LoanChanged`, `CasinoChanged` and `PawnshopChanged`.

### From a nudge to a refresh

[`refreshOn(poller, topic, predicate?, settleMs?)`](../../../Frontend/src/app/core/push/refresh-on.ts) is the glue. It subscribes in the injection context of a component and unsubscribes when the component is destroyed. When the topic arrives and the optional predicate accepts the payload it calls `poller.refresh()`, except while that poller is backing off (its last error is status 0, 429 or 5xx), so a nudge cannot defeat the backoff. With `settleMs` it refreshes a second time after that delay. `idMatches(key, id)` and `idIn(key, ids)` build predicates that read a string field from the JSON payload.

A view never calls `connect()` itself. It subscribes with one `refreshOn(poller, topic)` line in its constructor and keeps its poller as the fallback. Specs replace `PushClient` with `pushStub()` from [`src/testing/push-stub.ts`](../../../Frontend/src/testing/push-stub.ts).

The auction views pass `AUCTION_SETTLE_MS`, 2000 ms. That equals the default 2-second TTL of the Auctions read cache ([`AuctionReadCacheOptions.cs`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Options/AuctionReadCacheOptions.cs), [ADR-009](../adr/009-hybrid-read-cache-in-auctions.md)), so a nudge can land inside the TTL and read a stale snapshot, and the second refresh catches up. This is the likely reason for the constant, the code carries no comment.

| Subscriber | Topic | Filter |
|---|---|---|
| auction list | `AuctionListChanged`, `AuctionChanged` | none, with the settle refresh |
| auction detail and its bids | `AuctionChanged` | the `auctionId` of the page, with the settle refresh |
| my auctions | `AuctionChanged` | any `auctionId` in the loaded list |
| wallet, bank, casino, pawnshop, transfers, warehouse detail | `WalletChanged` | none |
| bank | `LoanChanged` | none |
| casino, roulette, blackjack | `CasinoChanged` | none |
| pawnshop | `PawnshopChanged` | none |
| warehouse detail | `WarehouseChanged` | the `warehouseId` of the page |
| warehouse list | `WarehouseChanged` | none |
| warehouse history | `WarehouseChanged` | any `warehouseId` in the loaded list |
| `HudData` | `WalletChanged` | none, reloads the wallet through `push.on` directly |
| `Hub` | the five topics of `TOPIC_RULES` and `WalletChanged` | none, records the arrival time for the meter effects through `push.on` directly |

Not every poller has a push hook. The inventory, the own and player profiles, the warehouse invites, the transfer history and the roulette and blackjack histories only poll.

## Related documents

- [README.md](README.md) - the frontend overview.
- [session.md](session.md) - the interceptor and the refresh the stream depends on.
- [navigation.md](navigation.md) - the hub page that reads the meter topics.
- [../adr/016-server-sent-events-push.md](../adr/016-server-sent-events-push.md) - why the stream carries nudges and never data.
- [../backend/messaging.md](../backend/messaging.md) - the events behind the topics.
