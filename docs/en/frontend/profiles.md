# Profiles: your page, other players and the card

> English version. Polish 1:1 counterpart: [../../pl/frontend/profiles.md](../../pl/frontend/profiles.md)

The player's profile is the one place where a player sees their own identity, manages friends and links and looks at other players. Two pages cover it, the own profile with its editing sections and the read-only page of another player, and both draw the same pixel trading card. This chapter covers what each page loads, the friend relation and its single button, the prechecks that mirror the host's limits and the card art that loads on demand. The endpoints are described in [backend/profiles.md](../backend/profiles.md).

## Overview

| Route | Component | Calls |
|---|---|---|
| `profile` | `OwnProfile` | `GET /api/profiles/me`, `PUT /api/profiles/me/privacy`, plus the calls of its sections |
| `profiles/:id` | `PlayerProfile` | `GET /api/profiles/{id}`, `GET /api/profiles/me`, `POST /api/profiles/friends/requests`, `POST /api/profiles/friends/requests/{id}/accept`, `DELETE /api/profiles/friends/{userId}` |

The pages and their sections live in [`features/profiles/`](../../../Frontend/src/app/features/profiles), with the prechecks in [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts) and [`social-links.ts`](../../../Frontend/src/app/features/profiles/social-links.ts). Both routes sit behind the guard and share the strip text `Your room`, see [navigation.md](navigation.md). Neither page has a push hook, so a change that comes from another player shows up within one poll.

## Own profile

[`OwnProfile`](../../../Frontend/src/app/features/profiles/own-profile.ts) polls `GET /api/profiles/me` every 5 seconds. The host answers 404 until the profile is created from the registration event, so the request is wrapped in a retry. A 404 is retried every 1.5 seconds (`PROVISIONING_RETRY_MS`) for the first 30 seconds after the page opened (`PROVISIONING_WINDOW_MS`) and the page reads `Setting up your profile…` meanwhile. After the window, or for any other error, the failure reaches the poller. The page has the same provisioning retry as the wallet, see [inventory-and-wallet.md](inventory-and-wallet.md). Every successful load writes the friends into the profile name cache with `remember`, see [data-flow.md](data-flow.md).

The page shows the `PlayerCard`, the XP bar, a link to the wallet, a table with the username, level, member since date and player id, and the visibility switch. `togglePrivacy` sends the opposite of `isPrivate` to `PUT /api/profiles/me/privacy` and refreshes the poller. Three sections take the profile and emit `changed`, which the page turns into a refresh.

### Friends

[`FriendsSection`](../../../Frontend/src/app/features/profiles/friends-section.ts) lists the friends, each with a Send funds link to `transfers` with the friend's id in the `to` query parameter and a Remove button. It lists the incoming and outgoing requests with Accept and Decline on the first kind and Cancel on the second, and it holds the add friend form. The form uses the `ProfilePicker` that the transfer page uses, see [bank.md](bank.md), so the player can type a name or an id. `addFriendProblem` guards the Add friend button.

| Order | Check | Message |
|---|---|---|
| 1 | the text is not a GUID | `Enter a player id (a GUID).` |
| 2 | the id is the player's own | `You cannot befriend yourself` |
| 3 | the id is already a friend or has an outgoing request | `Friendship or a pending request already exists` |
| 4 | the player already has `MAX_FRIENDS`, 100, friends | `You already have 100 friends.` |

`POST /api/profiles/friends/requests` answers `Accepted` when the other player had already asked, and the section then sets `You are now friends.` and `Request sent.` otherwise. Accepting and declining post to the request id. Removing a friend and cancelling an outgoing request are the same call, `DELETE /api/profiles/friends/{userId}`. A small `RequestPager` canvas next to the request list lights and buzzes when the incoming count grows.

### Avatar

[`AvatarSection`](../../../Frontend/src/app/features/profiles/avatar-section.ts) holds a file input and sends the chosen file as multipart form data to `PUT /api/profiles/me/avatar`. `avatarFileProblem` mirrors the limits of the host.

| Order | Check | Message |
|---|---|---|
| 1 | the file is larger than `AVATAR_MAX_BYTES`, 2 097 152 bytes | `Avatar file exceeds the limit of 2097152 bytes` |
| 2 | the file is empty | `Avatar file is empty` |
| 3 | the type is not `image/jpeg`, `image/png` or `image/webp` | `Avatar file must be a jpeg, png or webp image` |

The template shows the problem only after a file was chosen, and the upload button stays disabled until the check passes. Delete avatar appears when the profile has an avatar URL. The image itself is served by the host and reaches the card as `avatarUrl`.

### Social links

[`SocialLinksSection`](../../../Frontend/src/app/features/profiles/social-links-section.ts) edits a local copy, `workingLinks`, and sends the whole list with Save links to `PUT /api/profiles/me/socials`. A poll that arrives while the player has unsaved edits does not overwrite the copy, because the `linksDirty` flag stops the effect that mirrors the input. Saving clears the flag. `addProblem` guards the Add link button.

| Order | Check | Message |
|---|---|---|
| 1 | the links have not loaded yet | `Loading…` |
| 2 | the list already holds `MAX_SOCIAL_LINKS`, 6 | `You can keep at most 6 links.` |
| 3 | a link for the platform exists | `You already have a X link.` |
| 4 | the url is empty | `Enter a url.` |
| 5 | `socialLinkProblem` rejects the url | see below |

`socialLinkProblem` requires an absolute `https` url without user info. Seven of the eight `SOCIAL_PLATFORMS` (`Twitch`, `YouTube`, `X`, `Instagram`, `GitHub`, `Steam` and `Discord`) must point at their domain from `SOCIAL_DOMAINS` or a subdomain of it, and `Website` must not be `localhost`, an IP address or a host with a port. These rules mirror the host's, see [backend/profiles.md](../backend/profiles.md), and the lists live in the client as copies.

### XP bar

[`ProfileXp`](../../../Frontend/src/app/features/profiles/profile-xp.ts) takes the level from the profile and the lifetime turnover from the wallet that `HudData` already polls, so it adds no request. It feeds `playerXp` from [`hub-rules.ts`](../../../Frontend/src/app/features/hub/hub-rules.ts), the share between the turnover thresholds of the current and the next level, to the presentational `XpBar`, and the bar renders nothing until the wallet has loaded. The same ladder is behind the wallet desk, see [inventory-and-wallet.md](inventory-and-wallet.md).

## Player profile

[`PlayerProfile`](../../../Frontend/src/app/features/profiles/player-profile.ts) reads the id from the route snapshot and runs two pollers, `GET /api/profiles/{id}` every 10 seconds and the player's own profile every 5 seconds. The own profile is there only to compute the relation. Each load writes the profile and its friends into the name cache. A 404 reads `Player not found` and any other error shows its message.

`relationTo` in [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts) turns the own profile and the id into one of five relations, and the page draws one button for it.

| Relation | Rule | Button | Request |
|---|---|---|---|
| `self` | the id is the player's own | none | |
| `none` | nothing links the two | Add friend | `POST /api/profiles/friends/requests` |
| `incoming` | the id is in `incomingFriendRequests` | Accept request | `POST` to the accept route of that request |
| `outgoing` | the id is in `outgoingFriendRequests` | Cancel request | `DELETE /api/profiles/friends/{id}` |
| `friend` | the id is in `friends` | Remove friend | `DELETE /api/profiles/friends/{id}` |

`relationTo` tests `self`, `friend`, `incoming` and `outgoing` in that order and falls through to `none`, so an id that is a friend and also in a request list counts as a friend. After a request the page refreshes both pollers.

A private profile comes back with a `null` level. The page then shows `This profile is private.`, hides the level, the member since date, the friends and the links, and passes `sealed` to the card. A public profile lists the friends and the social links as read-only text.

## Card

[`PlayerCard`](../../../Frontend/src/app/pixel/profiles/player-card.ts) in [`pixel/profiles/`](../../../Frontend/src/app/pixel/profiles) is a presentational component that takes the username, level, member since date, user id, avatar URL and a `sealed` flag. The art is two canvases painted by [`card-art.ts`](../../../Frontend/src/app/pixel/profiles/card-art.ts), which the component loads through `cardArtDeps` in [`card-boot.ts`](../../../Frontend/src/app/pixel/profiles/card-boot.ts) and a dynamic import. The recipe differs from the room scenes, see [canvas-scenes.md](canvas-scenes.md). `PixelPhoto` and `RequestPager` use the same loader.

The card is derived from the data, not stored.

| Part | Source |
|---|---|
| tier | `tierOf` in `card-tier.ts`, `common` below level 10, `rare` from 10, `epic` from 30, `legend` from 60, `common` for a `null` level |
| card number | `cardNumber` in `card-print.ts`, a hash of the user id mapped to `001/300` through `300/300` |
| monogram tone | `MonogramTonePipe`, the same hash modulo 8, used for the friend chips |
| since line | the member since date as month and year |

A level that grows plays a short level up animation and a tier change adds a reprint animation, and both are skipped under reduced motion. The `sealed` flag slides a sleeve over the card. The own page sets it from `isPrivate` and the player page from a `null` level.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - the pollers and the profile name cache these pages fill.
- [bank.md](bank.md) - the `ProfilePicker` and the transfer page that the friend links lead to.
- [warehouses.md](warehouses.md) - the invite select that lists the friends.
- [canvas-scenes.md](canvas-scenes.md) - the loader that the card, the photo and the pager share.
- [../backend/profiles.md](../backend/profiles.md) - the endpoints, the limits and the privacy rules.
