# Session: Keycloak login, token renewal, guard and interceptor

> English version. Polish 1:1 counterpart: [../../pl/frontend/session.md](../../pl/frontend/session.md)

The client logs a player in through Keycloak with the authorization code flow and PKCE. The library `angular-auth-oidc-client` owns the protocol, the refresh token and the renewal, and the class `OidcSession` copies every access token it gets into the app's own `Session`, which the rest of the client reads. This chapter covers the library configuration, the token storage, the `Session` signals, the start of the app, the renewal, the HTTP interceptor, the route guard, the login door, the register form and the logout. The Keycloak side is described in [infrastructure.md](../infrastructure.md#oidc-provider).

## Overview

All of the plumbing lives in [`core/auth/`](../../../Frontend/src/app/core/auth), and the two pages live in [`features/auth/`](../../../Frontend/src/app/features/auth).

| File | Role |
|---|---|
| [`oidc-config.ts`](../../../Frontend/src/app/core/auth/oidc-config.ts) | `oidcConfig`, the settings of the library and the constants of the realm |
| [`oidc-session.ts`](../../../Frontend/src/app/core/auth/oidc-session.ts) | `OidcSession`, the bridge between the library and `Session`, with the start step, login, logout and renewal |
| [`oidc-storage.ts`](../../../Frontend/src/app/core/auth/oidc-storage.ts) | `OidcStorage`, the storage the library writes to, one `localStorage` key per field |
| [`token-storage.ts`](../../../Frontend/src/app/core/auth/token-storage.ts) | `TokenStorage`, the only code that touches `localStorage` for the app's copy of the access token |
| [`jwt.ts`](../../../Frontend/src/app/core/auth/jwt.ts) | `decodeJwtClaims`, reads the payload of a JWT |
| [`session.ts`](../../../Frontend/src/app/core/auth/session.ts) | `Session`, the signals the rest of the app reads, plus register |
| [`auth.interceptor.ts`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) | `authInterceptor`, the bearer header and the 401 reaction |
| [`auth.guard.ts`](../../../Frontend/src/app/core/auth/auth.guard.ts) | `authGuard`, the route guard |
| [`unauthorized.ts`](../../../Frontend/src/app/core/auth/unauthorized.ts) | `handleUnauthorized`, shared by the interceptor and the push client, and `isOnGuardedRoute`, used by `OidcSession` |
| [`login.ts`](../../../Frontend/src/app/features/auth/login.ts), [`register.ts`](../../../Frontend/src/app/features/auth/register.ts) | the login door and the register form, the form built with Signal Forms |

`Session` knows nothing about Keycloak. `OidcSession` is the only class that injects the library's `OidcSecurityService`, so every feature keeps reading `Session` and every feature spec keeps seeding a player with `TokenStorage`.

## Library configuration

[`app.config.ts`](../../../Frontend/src/app/app.config.ts) registers the library with `provideAuth({ config: oidcConfig(location.origin) })`. Keycloak sits behind the gateway under `/auth/`, so the app and the realm share one origin.

| Setting | Value | Meaning |
|---|---|---|
| `authority` | the origin plus `/auth/realms/auctionserver` | the realm, read through its discovery document |
| `clientId` | `game-spa` | the public client of the realm, see [infrastructure.md](../infrastructure.md#oidc-provider) |
| `redirectUrl` | the origin plus `/login/callback` | where Keycloak returns after a login |
| `postLogoutRedirectUri` | the origin plus `/welcome` | where Keycloak returns after a logout |
| `scope`, `responseType` | `openid`, `code` | the authorization code flow, PKCE is added by the library |
| `silentRenew`, `useRefreshToken` | `true` | the library renews with the refresh token and uses no iframe |
| `useRefreshTokenLock` | `true` | tabs renew one at a time |
| `renewTimeBeforeTokenExpiresInSeconds` | 60, the constant `OIDC_RENEW_LEAD_S` | how long before `exp` a token counts as due for renewal |
| `maxIdTokenIatOffsetAllowedInSeconds` | 300, the constant `OIDC_CLOCK_SKEW_S` | how far the device clock may be off when the library checks the issue time of the id token, 120 by default |
| `triggerAuthorizationResultEvent` | `true` | the library does not navigate after the callback, the `login/callback` route does |
| `autoUserInfo` | `false` | the claims come from the access token, no userinfo request is made |
| `disableRefreshTokenOfflineAccessScopeWarning` | `true` | silences the library's warning about the missing `offline_access` scope |

`app.config.ts` also provides `OidcStorage` as the library's `AbstractSecurityStorage`. The library then keeps its tokens in `localStorage`, so a session survives a closed tab and is shared by all tabs.

The callback path must not start with `/auth/`, because the gateway proxies that prefix to Keycloak and the router would never see it.

## Tokens and storage

Two owners keep tokens in `localStorage`.

| Entry | Owner | Content |
|---|---|---|
| the keys `0-game-spa.<field>` | `angular-auth-oidc-client` through `OidcStorage` | one key per field of the library, among them `authnResult` with the access token, the id token and the refresh token, and `access_token_expires_at` |
| `auction.token` | `TokenStorage` | the app's copy of the access token |

The library hands its storage one JSON value with all of its fields, and every change of one field reads that value, changes the field and writes the whole value back. With the library's `DefaultLocalStorageService` a second tab that did this from a copy a millisecond old overwrote tokens the first tab had just renewed. The store then held a refresh token Keycloak had already spent, and the next renewal logged the player out. The browser check hit it twice on 2026-12-25, the second time in a run of 35 two-tab renewals in a row. `OidcStorage` splits the value. `read` builds it from the keys that start with the library's configuration id, `write` compares each field with its key and writes only the fields that differ, and it removes the keys of fields the library dropped. A tab that changes one field no longer touches the tokens. The library's own lock, `useRefreshTokenLock`, only keeps two tabs from renewing at once and does not cover the other writes.

`TokenStorage` has `get`, `set` and `clear`. `clear` also removes `auction.refresh`, the key under which the client kept its refresh token before Keycloak, so a browser loses that leftover on the first cleared session.

`Session` holds the JWT in a signal initialised from storage and derives the rest from its payload. `decodeJwtClaims` splits the token, decodes the middle segment as base64url and parses it as JSON. It never checks the signature, so the claims are only a display and routing aid and the server stays the authority. The claims the client reads are `nameid` (exposed as `userId`), `unique_name` (exposed as `email`), `role` and `exp`. Keycloak's tokens carry the same claims as the tokens Identity issued before.

| Signal | Value |
|---|---|
| `token` | the stored JWT, or `null` |
| `claims` | the decoded payload, or `null` when the token is missing or malformed |
| `userId`, `email` | `nameid` and `unique_name` from the claims |
| `isLoggedIn` | `userId` is not `null`, expiry is not checked |

`isLoggedIn` ignores `exp`, since `OidcSession` renews the token in the background and clears it when Keycloak refuses.

`Session` listens for the browser `storage` event and calls `syncFromStorage()` when the event concerns `auction.token`, or concerns all keys at once (a `null` key, which happens on `localStorage.clear()`). That is how a login, a renewal or a logout in one tab reaches `Session` in every other tab.

`Session` has three methods that matter here. `applyToken` writes the token to storage and to the signal, `clear` removes it from both, and `register` posts `/api/users/register` and stores nothing.

## Start of the app

`app.config.ts` runs `OidcSession.start()` through `provideAppInitializer`, so Angular waits for it before the first route. `start()` calls the library's `checkAuth()`, which also finishes a login when the URL is the callback with a `code`. It then asks the library for the stored refresh token and takes one of three paths.

| The library reports | `OidcSession` does |
|---|---|
| authenticated, the stored access token is valid or a login just finished | `Session.applyToken` with the access token |
| not authenticated, a refresh token is stored | starts `checkAuthIncludingServer()` in the background and keeps the token `Session` has |
| not authenticated, no refresh token | `Session.clear()` |

The middle row is the player who returns after the access token expired. `checkAuth()` alone does not use the refresh token, so `OidcSession` asks for the renewal itself. The app renders at once with the expired token, and the renewed one arrives through the subscription described below.

After the check, whether it succeeded or failed, `OidcSession` subscribes to the library's `isAuthenticated$` and skips its current value. Each later value is handled the same way.

- Authenticated means a new access token is stored. `OidcSession` reads it and calls `Session.applyToken`, but only while `Session` still holds a token. A token that arrives after a logout, in this tab or in another one, is dropped, and `logoffLocal()` removes the tokens the library just stored.
- Not authenticated means the library dropped its session. `end()` clears the `Session` and the `ProfileDirectory` and redirects to `/login` with a `returnUrl`, but only when the current route sits behind `authGuard`. On a public page the player simply turns anonymous. `end()` does nothing when `Session` already holds no player.

An error from `checkAuth()` is swallowed, and the app starts with the token `Session` already had. A failed code exchange leaves the player logged out. When the gateway answers 429 to it, the player lands on `/welcome` and sees no message.

## Renewal

The realm issues access tokens for 15 minutes (`accessTokenLifespan` in [`realm.json`](../../../Infrastructure/keycloak/realm.json)) and refresh tokens for a single use, and its session ends after 7 idle days. A token is due for renewal 60 seconds before `exp`.

The diagram shows one renewal from its callers down to its outcomes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/frontend-session-01-token-refresh.dark.svg">
  <img alt="Token renewal diagram" src="../../diagrams/frontend-session-01-token-refresh.svg">
</picture>

1. A renewal is asked for in three places. `start()` asks at the start of the app, the interceptor asks through `fresh()` before an `/api` call, and the library asks by its own periodic check, which starts in a tab when the start of the app there ends authenticated.
2. `fresh()` returns the token of `Session` at once when there is none or when it is not due for renewal. No request is made.
3. Otherwise `fresh()` joins one in-flight promise per tab and calls the library's `forceRefreshSession()`.
4. The library posts the refresh token to Keycloak's token endpoint. With `useRefreshTokenLock` one tab renews at a time.
5. On a 200 the library stores the new tokens and `isAuthenticated$` emits. `OidcSession` writes the access token through `Session.applyToken`, and the `storage` event carries it to `Session` in the other tabs.
6. On any HTTP error from Keycloak the library drops its session, and `end()` clears the `Session` as described above. This covers a 400 for a used or expired refresh token and also a 429 or a 5xx. `fresh()` resolves with no token and the request goes out anonymous.
7. On a network failure or a timeout the library keeps its session. `fresh()` resolves with the old token and the next call tries again. A 401 for that old token does not end the session, see the interceptor below.

A 401 on an ordinary API call is a separate path. It does not renew, see the interceptor below.

| Constant | Value | Meaning |
|---|---|---|
| `OIDC_RENEW_LEAD_S` | 60 | how long before `exp` the library renews and `needsRenewal` becomes true |

`needsRenewal` in `oidc-session.ts` is true when the JWT cannot be decoded or is within the lead of `exp`.

## Interceptor

[`authInterceptor`](../../../Frontend/src/app/core/auth/auth.interceptor.ts) is the only HTTP interceptor, registered in `app.config.ts`. It acts on URLs that start with `/api/` and passes everything else through untouched, as it does the one route in `AUTH_ROUTES`, `/api/users/register`.

The early return for non-`/api/` URLs and for `AUTH_ROUTES` comes before the interceptor injects `OidcSession`. The library sends its own requests to `/auth/` through the same `HttpClient`, so they reach this interceptor while `OidcSession` may still be under construction, and moving that `inject` above the check risks a dependency injection cycle (NG0200) at startup. For the same reason `Session` never injects `ProfileDirectory` or `OidcSession`, because both inject `Session`, and code that ends a session clears the directory itself, as `handleUnauthorized` and `OidcSession.end()` do.

For every other call it reads `Session.token()`. When the token is due for renewal it waits for `OidcSession.fresh()` and sends the request with the result, otherwise it sends the stored token at once. The `Authorization: Bearer` header is added only when a token exists. A 401 answer calls `handleUnauthorized`, unless the request carried a token that was due for renewal. Such a token is the old one left by a renewal that could not reach Keycloak, and its 401 says nothing about the session. `handleUnauthorized` does nothing while the router is on a `/login` URL. Otherwise it calls `OidcSession.forget()`, which clears the `Session` and the library's tokens without a request to Keycloak, clears the `ProfileDirectory` and navigates to `/login` with the current URL as `returnUrl`. The failed request is not retried, the error still reaches the caller.

The push stream does not pass through the interceptor, because [`PushClient`](../../../Frontend/src/app/core/push/push-client.ts) calls `fetch` directly. It sets its own bearer header and reacts to a 401 itself, see [data-flow.md](data-flow.md).

## Route guard

[`authGuard`](../../../Frontend/src/app/core/auth/auth.guard.ts) lets the navigation through when `auction.token` holds a JWT that decodes, expired or not. A stored token means a session `OidcSession` still expects to resume, because the start step and `end()` clear it otherwise. After a long pause the JWT has expired, and the renewal runs in the background or before the first API call of the page. Without such a token the guard returns a URL tree for `/login` with the requested URL as `returnUrl`.

`isOnGuardedRoute` walks the current router snapshot down its first children and reports whether any route has `authGuard` in `canActivate`. `OidcSession.end()` uses it to decide whether a lost session should redirect. [navigation.md](navigation.md) lists which routes are guarded.

## Login

`/login` is a door with one button and no fields. For a login the password is typed only on Keycloak's own page, which keeps its default theme.

1. `Login.enter()` calls `OidcSession.login` with the `returnUrl` query parameter when `sanitizeReturnUrl` accepts it, and with `/hub` otherwise. The function accepts only a value that starts with `/`, has no second `/` right after it and contains no backslash or control character, so the target is always a path on this site.
2. `OidcSession.login` first loads Keycloak's discovery document with the library's `preloadAuthWellKnownDocument()`. Then it stores the return address in `sessionStorage` under `auction.returnUrl` and calls the library's `authorize()`, which sends the browser to Keycloak. When the document cannot be loaded, the returned observable fails, and the door frees its button and shows `Login is unavailable right now. Try again in a moment.`
3. Keycloak returns to `/login/callback` with a `code`. The start step exchanges it for tokens before the router runs.
4. The route `login/callback` is a redirect. It calls `takeReturnUrl()`, which removes the stored address and returns it only when a player is logged in. Without one the route goes to `/hub` for a logged-in player and to `/welcome` otherwise.

The door does not send the browser to Keycloak on its own. The owner chose a page with a button over an automatic redirect.

## Register

The register form mirrors `RegisterCommandValidator` in the Identity module ([`RegisterCommandValidator.cs`](../../../Backend/src/AuctionServer.Modules.Identity/Application/Commands/Register/RegisterCommandValidator.cs)), so most refusals show before a request leaves.

| Field | Client rule |
|---|---|
| `email` | required, a valid email |
| `username`, `name`, `surname` | required, at most 30 characters |
| `password` | required, 8 to 64 characters and at most 72 UTF-8 bytes with a lowercase letter, an uppercase letter, a digit and a special character (the same rules as the validator) |
| `birthday` | required, before today by an ISO date comparison |

A successful registration calls `OidcSession.login('/hub', email)`. The email travels to Keycloak as `login_hint`, so its form opens with the email filled in and the player types the password once more. When that login cannot start, the form shows `Your account is ready, but login is unavailable right now. Use Log in in a moment.` A 409 shows `This email is already taken.`, and the backend also answers 409 for a taken username (`UsernameAlreadyTakenException`), so a taken username shows the email text. Other errors show the API message.

## Logout

Three places log out, the top bar of `App`, the `Hub` page and the `HubStrip`. Each calls `OidcSession.logout()` and navigates nowhere itself.

`logout()` clears the `Session` first and then asks the library for Keycloak's end session URL. With that URL the library's `logoff()` sends the browser to Keycloak, which ends its own session and returns to `/welcome`. Without it, which happens when the discovery document never loaded, `OidcSession` calls `forget()` and navigates to `/welcome` itself.

The signal change makes `App` disconnect the push stream, and the `ProfileDirectory` clears itself when `isLoggedIn` turns false.

## Testing

Only `provideAuth` provides the services `OidcSecurityService` depends on. A spec whose code reaches `OidcSession` therefore provides `oidcStub()` from [`src/testing/oidc-stub.ts`](../../../Frontend/src/testing/oidc-stub.ts) as `OidcSecurityService`, or replaces `OidcSession` with a plain object. The stub records the calls and lets a spec answer a pending renewal with `answerRenewal`, `refuseRenewal` or `cutRenewal`.

The stub is a model of the library. The real flow is checked in a browser by [`e2e/keycloak-login.e2e.ts`](../../../Frontend/e2e/keycloak-login.e2e.ts), which Playwright runs in the `compose-keycloak` job against the Compose stack, see [README.md](README.md#testing).

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - how API errors, polling and the push stream use the session.
- [navigation.md](navigation.md) - the routes the guard protects and the redirects around login.
- [../infrastructure.md](../infrastructure.md#oidc-provider) - the realm, its clients and the gateway paths under `/auth/`.
- [../backend/identity.md](../backend/identity.md) - the register endpoint the session calls.
- [../adr/017-refresh-token-rotation.md](../adr/017-refresh-token-rotation.md) - the refresh token rotation the client used before Keycloak.
