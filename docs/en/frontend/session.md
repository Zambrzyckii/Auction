# Session: tokens, silent refresh, guard and interceptor

> English version. Polish 1:1 counterpart: [../../pl/frontend/session.md](../../pl/frontend/session.md)

The client keeps a player logged in by holding a short-lived JWT and a rotated refresh token in `localStorage`, renewing the pair before the JWT expires, and attaching the JWT to every API call. This chapter covers the token storage, the `Session` signals, the silent refresh with its cross-tab lock, the HTTP interceptor, the route guard and the login and register forms. The server side of the same flow is described in [ADR-020](../adr/020-keycloak-issues-session-tokens.md) and [identity.md](../backend/identity.md). Since 2026-12-25 Keycloak issues and rotates both tokens behind the same login, refresh and logout routes of Identity. The client never calls Keycloak itself, and nothing in it changed.

## Overview

All of the plumbing lives in [`core/auth/`](../../../Frontend/src/app/core/auth), and the two forms live in [`features/auth/`](../../../Frontend/src/app/features/auth).

| File | Role |
|---|---|
| [`token-storage.ts`](../../../Frontend/src/app/core/auth/token-storage.ts) | `TokenStorage`, the only code that touches `localStorage` for tokens |
| [`jwt.ts`](../../../Frontend/src/app/core/auth/jwt.ts) | `decodeJwtClaims`, reads the payload of a JWT |
| [`session.ts`](../../../Frontend/src/app/core/auth/session.ts) | `Session`, the signals the rest of the app reads, plus login, register, logout |
| [`session-refresher.ts`](../../../Frontend/src/app/core/auth/session-refresher.ts) | `SessionRefresher`, the timer and the refresh request |
| [`refresh-lock.ts`](../../../Frontend/src/app/core/auth/refresh-lock.ts) | `withRefreshLock`, one refresh at a time across browser tabs |
| [`auth.interceptor.ts`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) | `authInterceptor`, the bearer header and the 401 reaction |
| [`auth.guard.ts`](../../../Frontend/src/app/core/auth/auth.guard.ts) | `authGuard`, the route guard |
| [`unauthorized.ts`](../../../Frontend/src/app/core/auth/unauthorized.ts) | `handleUnauthorized` and `isOnGuardedRoute`, shared by the interceptor, the refresher and the push client |
| [`login.ts`](../../../Frontend/src/app/features/auth/login.ts), [`register.ts`](../../../Frontend/src/app/features/auth/register.ts) | the two forms, built with Signal Forms |

## Tokens and storage

`TokenStorage` reads and writes two keys, `auction.token` for the JWT and `auction.refresh` for the refresh token. `setRefresh` removes the key when it is given an empty or missing value, so a login response without a refresh token leaves no stale one behind.

`Session` holds the JWT in a signal initialised from storage and derives the rest from its payload. `decodeJwtClaims` splits the token, decodes the middle segment as base64url and parses it as JSON. It never checks the signature, so the claims are only a display and routing aid and the server stays the authority. The claims the client reads are `nameid` (exposed as `userId`), `unique_name` (exposed as `email`) and `exp`. `JwtClaims` also declares `role`, which no code reads. The client scope `game-claims` in [`realm.json`](../../../Infrastructure/keycloak/realm.json) makes Keycloak write `nameid` (the `PublicUserId`), `unique_name` (the e-mail) and `role` under these names.

| Signal | Value |
|---|---|
| `token` | the stored JWT, or `null` |
| `claims` | the decoded payload, or `null` when the token is missing or malformed |
| `userId`, `email` | `nameid` and `unique_name` from the claims |
| `isLoggedIn` | `userId` is not `null`, expiry is not checked |

`isLoggedIn` ignores `exp`, since the refresher renews the token in the background and the guard accepts a stored refresh token (see below). Code that must know whether the JWT is still valid, such as the guard, decodes it itself.

`Session` listens for the browser `storage` event and calls `syncFromStorage()` when the event concerns either key, or concerns all keys at once (a `null` key, which happens on `localStorage.clear()`). That is how a login, a refresh or a logout in one tab reaches every other tab.

Three actions change the pair.

- **Login** posts `/api/users/login`, stores the new pair through `applyTokens`, and then revokes the refresh token that was stored before.
- **Logout** reads the refresh token, clears both keys and the signal, and then posts `/api/users/logout` with the old token without waiting for the answer. A failed revoke is ignored. The revoke covers the refresh token only, so the discarded access token stays valid on the server until it expires.
- **Register** posts `/api/users/register` and stores nothing, the form logs in afterwards.

## Silent refresh

The JWT lives 15 minutes (`accessTokenLifespan` in [`realm.json`](../../../Infrastructure/keycloak/realm.json)), and `SessionRefresher` renews it before that. It is created once, because `App` injects it in its constructor, and it calls `ensureFresh()` right away to catch a token that expired while the page was closed.

The diagram shows one `ensureFresh()` call from the three possible callers down to its possible outcomes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-session-01-token-refresh.dark.svg">
  <img alt="Token refresh diagram" src="../../diagrams/frontend-session-01-token-refresh.svg">
</picture>

1. `ensureFresh()` is called at startup, by an effect timer that fires 60 seconds before `exp`, and by the interceptor before an `/api` call when `shouldRefresh()` is true.
2. `shouldRefresh()` is true only when a refresh token is stored, `needsRefresh` is true for the stored JWT and the last rotation by this tab is at least 30 seconds old. `needsRefresh` is true when the JWT is missing or cannot be decoded, or when it is within 60 seconds of `exp`. When `shouldRefresh()` is false the stored JWT is returned and no request is made.
3. Otherwise the call joins one in-flight promise per tab and runs `rotate()` under the Web Lock `auction.refresh`, so tabs refresh one at a time. Where `navigator.locks` is missing the task runs at once.
4. Inside the lock `rotate()` reads the pair again. If another tab already renewed the JWT or removed the refresh token, it calls `Session.syncFromStorage()`, adopts what that tab wrote and returns without a request.
5. Otherwise it posts the stored refresh token to `/api/users/refresh` and remembers which value it posted.
6. When the stored refresh token no longer equals the posted one after the answer, whether the answer was a success or an error, another tab rotated in the meantime and this tab adopts that pair.
7. On a 200, `Session.applyTokens()` writes both tokens, `SessionRefresher` records `lastRotationAt` and the `storage` event carries the new pair to the other tabs.
8. On a 400 with an unchanged pair the refresh token is invalid, so `endSession()` clears the `Session` and the `ProfileDirectory` and redirects to `/login` with a `returnUrl`, but only when the current route sits behind `authGuard`. On a public page the player simply turns anonymous.
9. On any other error, such as a network failure, a 429 or a 5xx, the stored pair is kept and the next attempt tries again.

Steps 8 and 9 depend on how the server treats the refresh token. Keycloak rotates it on every use. A used token answers 400, and its replay ends the newer token of that session too, so the lock of step 3 also keeps two tabs from ending their own session. A session ends after 7 days without a refresh and after 365 days at the latest (`ssoSessionIdleTimeout` and `ssoSessionMaxLifespan` in [`realm.json`](../../../Infrastructure/keycloak/realm.json)). The refresh route answers 400 when Keycloak reports `invalid_grant`, for example for a used token, a token revoked by logout or one issued before 2026-12-25. Every other Keycloak failure is a 503, which keeps the stored pair, so a short outage logs nobody out. When the outage lasts until the API no longer accepts the JWT, the next call to a protected route answers 401 and the interceptor clears the session, the refresh token included.

A 401 on an ordinary API call is a separate path. It takes no lock and does not rotate, see the interceptor below.

| Constant | Value | Meaning |
|---|---|---|
| `REFRESH_LEAD_MS` | 60 000 | how long before `exp` the timer fires and `needsRefresh` becomes true |
| `REFRESH_MIN_INTERVAL_MS` | 30 000 | the shortest gap between two rotations by one tab |
| `REFRESH_LOCK` | `auction.refresh` | the Web Lock name |

The timer is an effect over `Session.token()`. It waits for the longest of three delays, the time until 60 seconds before `exp`, the time until 30 seconds after the last rotation, and zero. With no decodable token or no stored refresh token it sets no timer. The lead has to stay well below the 15-minute lifetime, since a lead at or above it would rotate every `REFRESH_MIN_INTERVAL_MS`.

jsdom has no `navigator.locks`, so `withRefreshLock` runs the task without a lock in specs. Timer specs use Vitest fake timers and call `await vi.advanceTimersByTimeAsync(0)` before `TestBed.tick()`, so the code after an awaited POST runs before the assertions.

## Interceptor

[`authInterceptor`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) is the only HTTP interceptor, registered in [`app.config.ts`](../../../Frontend/src/app/app.config.ts). It acts on URLs that start with `/api/` and passes everything else through untouched, as it does the four routes in `AUTH_ROUTES` (`/api/users/login`, `/api/users/register`, `/api/users/refresh` and `/api/users/logout`).

The early return for non-`/api/` URLs and for `AUTH_ROUTES` comes before the interceptor injects `SessionRefresher`. The refresher may send a request through this same interceptor while it is being constructed, so moving that `inject` above the check risks a dependency injection cycle (NG0200) at startup. For the same reason `Session` never injects `ProfileDirectory` or `SessionRefresher`, because both inject `Session`, and code that ends a session clears the directory itself, as `handleUnauthorized` and the refresher's 400 path do.

For every other call it first asks `shouldRefresh()`. When that is true it waits for `ensureFresh()` and sends the request with the new token, otherwise it sends the stored one at once. The `Authorization: Bearer` header is added only when a token exists. A 401 answer calls `handleUnauthorized`, which does nothing while the router is on a `/login` URL and otherwise clears the `Session` and the `ProfileDirectory` and navigates to `/login` with the current URL as `returnUrl`. The failed request is not retried, the error still reaches the caller.

The push stream does not pass through the interceptor, because [`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) calls `fetch` directly. It sets its own bearer header and reacts to a 401 itself, see [data-flow.md](data-flow.md).

## Route guard

[`authGuard`](../../../Frontend/src/app/core/auth/auth.guard.ts) reads the stored JWT and lets the navigation through in either of two cases, the JWT decodes and its `exp` is still in the future, or a refresh token is stored. The second case matters after a long pause. The JWT has expired but the session may still be alive, and the interceptor renews it before the first API call of the page. Once the session has ended, that refresh answers 400 and step 8 of the silent refresh applies. When neither case holds the guard returns a URL tree for `/login` with the requested URL as `returnUrl`.

`isOnGuardedRoute` walks the current router snapshot down its first children and reports whether any route has `authGuard` in `canActivate`. The refresher uses it to decide whether a failed refresh should redirect. [navigation.md](navigation.md) lists which routes are guarded.

## Login and register

The login form validates a required, well-formed email and a required password. After a successful login it navigates to the `returnUrl` query parameter when `sanitizeReturnUrl` accepts it, and to `/hub` otherwise. The function accepts only a value that starts with `/`, has no second `/` right after it and contains no backslash or control character, so the target is always a path on this site. A 400 or a 401 shows `Invalid credentials.`, any other error shows the API message from `toApiError`. The constructor calls `syncFromStorage()`, so the signal matches the storage when the page opens.

The register form mirrors `RegisterCommandValidator` in the Identity module ([`RegisterCommandValidator.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/Register/RegisterCommandValidator.cs)), so most refusals show before a request leaves.

| Field | Client rule |
|---|---|
| `email` | required, a valid email |
| `username`, `name`, `surname` | required, at most 30 characters |
| `password` | required, 8 to 64 characters and at most 72 UTF-8 bytes with a lowercase letter, an uppercase letter, a digit and a special character (the same rules as the validator) |
| `birthday` | required, before today by an ISO date comparison |

A successful registration logs in at once with the same credentials and navigates to `/hub`. A 409 shows `This email is already taken.`, and the backend also answers 409 for a taken username (`UsernameAlreadyTakenException`), so a taken username shows the email text. Other errors show the API message.

## Logout

Three places log out, the top bar of `App`, the `Hub` page and the `HubStrip`. Each calls `Session.logout()` and then navigates to `/welcome`. The signal change makes `App` disconnect the push stream, and the `ProfileDirectory` clears itself when `isLoggedIn` turns false.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - how API errors, polling and the push stream use the session.
- [navigation.md](navigation.md) - the routes the guard protects and the redirects around login.
- [../adr/017-refresh-token-rotation.md](../adr/017-refresh-token-rotation.md) - why the client refreshes silently. Its server side is superseded.
- [../adr/020-keycloak-issues-session-tokens.md](../adr/020-keycloak-issues-session-tokens.md) - where the tokens come from since 2026-12-25 and what a replayed refresh token causes.
- [../backend/identity.md](../backend/identity.md) - the Identity endpoints the session calls.
