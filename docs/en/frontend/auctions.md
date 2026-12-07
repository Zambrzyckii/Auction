# Auctions: list, detail, listing form and my auctions

> English version. Polish 1:1 counterpart: [../../pl/frontend/auctions.md](../../pl/frontend/auctions.md)

The auction views are the part of the client that players use most. They show the open lots, take bids, list an item for sale and follow the player's own auctions. This chapter covers the four pages, the fast bid on the list, the bid confirmation on the detail page, the listing form with its quick list and the rules file they share. The endpoints they call are described in [backend/auctions.md](../backend/auctions.md), the polling and push behind them in [data-flow.md](data-flow.md).

## Overview

The pages live in [`features/auctions/`](../../../Frontend/src/app/features/auctions). Each page renders `HallNav`, the Lots, My auctions and List an item links, from [`pixel/auctions/`](../../../Frontend/src/app/pixel/auctions) and passes data to pixel frames, the convention of [README.md](README.md).

| Route | Component | Calls |
|---|---|---|
| `auctions` | `AuctionList` | `GET /api/auctions?limit=50`, `POST /api/auctions/{id}/bid` |
| `auctions/:id` | `AuctionDetail` | `GET /api/auctions/{id}`, `GET /api/auctions/{id}/bids`, `POST /api/auctions/{id}/bid` |
| `auctions/new` | `CreateAuction` | `GET /api/inventory`, `POST /api/auctions` |
| `auctions/mine` | `MyAuctions` | `GET /api/auctions/mine` |

The list and the detail are public, the other two sit behind the guard, see [navigation.md](navigation.md). [`auction-rules.ts`](../../../Frontend/src/app/features/auctions/auction-rules.ts) holds the pure functions of the four pages, the prechecks, the fast bid maths, the quick list presets and the grouping, so the components only wire them to signals.

## Auction list

[`AuctionList`](../../../Frontend/src/app/features/auctions/auction-list.ts) polls `GET /api/auctions?limit=50` every 10 seconds (`POLL_MS`). The host answers with `Active` auctions only. Each result goes through `onPoll` inside a `tap`, which does three things in order. It asks `ProfileDirectory` for the names of the leaders other than the player (`leaderIds`), compares the rows with the previous poll to find lots the player was just outbid on (`outbidBetween`), and settles any pending fast bid (`settleFastBid`).

A row shows the item, the rarity, the price with `PriceBump`, the leader, a countdown and the fast bid button next to a View link. `leaderOf` prints `No bids yet`, `You` or the cached username.

### Fast bid

The `FastBid` button of the pixel layer asks the player to hold it. A press by pointer or by Space or Enter has to last `HOLD_MS`, 450 ms, in [`fast-bid.ts`](../../../Frontend/src/app/pixel/auctions/fast-bid.ts). Releasing earlier shows `Keep holding to bid.` for 1.8 seconds. The button stays blocked while `fastBidBlock` returns a reason (not logged in, the player is the seller, the player already leads) or while a bid on that row is pending.

1. `fastBid` computes the amount with `fastBidAmount`. It is the price plus 5 percent rounded up to a whole dollar and never less than one dollar above the price, so 100 becomes 105, 10 becomes 11 and 1 becomes 2. The 5 percent is a client choice, the host only requires a higher price.
2. The row becomes pending with `{ amount, placedAt }` and a timer of 20 seconds (`FAST_CONFIRM_MS`) starts.
3. The page sends `POST /api/auctions/{id}/bid` and ignores a success body. A 200 only means the bid was accepted for processing, the host confirms the funds later through the saga described in [backend/auctions.md](../backend/auctions.md).
4. A failed POST clears the pending entry only when its `placedAt` still matches, so an answer that arrives late cannot clear a newer bid on the same row. The error text shows as a note for 4 seconds (`NOTE_MS`).
5. The outcome comes from the polls. `settleFastBid` compares the row with the pending bid after every poll.

| Outcome | When | Note on the row |
|---|---|---|
| `confirmed` | the player leads at exactly the pending amount | `Bid placed. $N locked.` |
| `moved` | another player leads at the pending amount or higher | `Outbid before your bid landed. Fast bid is now $N.` |
| `timeout` | 20 seconds passed with neither | `Bid not confirmed. It may have been rejected.` |
| `waiting` | none of the above | no note, the row stays pending |

A confirmed bid flips `data-won` on the row for 0.9 seconds (`WON_MS`). An outbid found by `outbidBetween` flips `data-hit` for 1.4 seconds (`HIT_MS`) and sets `data-outbid` for 90 seconds (`OUTBID_MS`), or until the player leads again, which changes the button label from `Hold to bid` to `Bid back`. The two flip attributes alternate between `a` and `b` on every event. [`_lots.scss`](../../../Frontend/src/app/pixel/skin/_lots.scss) has a separate rule per value, so a second hit on the same row starts the animation again.

## Auction detail

[`AuctionDetail`](../../../Frontend/src/app/features/auctions/auction-detail.ts) reads the id from the route snapshot and runs two pollers every 2.5 seconds, the auction and its bids. The bids poller asks `ProfileDirectory` for the bidder names. Both refresh early on `AuctionChanged` for this auction id, see [data-flow.md](data-flow.md). An effect stops both pollers once the status is `Closed` or `Cancelled`.

The template shows the item with an `EndStamp` (`SOLD`, `NO SALE` or `WITHDRAWN` once the auction ended, dots while it is `Pending`), the status, the current price, the countdown with an `ExtensionTag` that prints `+N s` when the end time grows, and the bids table. The leading row is the one where the bidder is the current winner and the amount equals the current price. For a logged-in viewer another player's name links to `/profiles/:id`. The `AuctionBackdrop` above the table is a canvas board fed with the auction and the bids. Because the two pollers are not in step, it keeps the previous pair for up to 3 seconds (`HOLD_MS` in [`backdrop.ts`](../../../Frontend/src/app/pixel/auctions/backdrop.ts)) while the newest bid and the auction price disagree, and its code arrives by a dynamic import.

The bid form shows only for a logged-in player on an `Active` auction. `bidBlockReason` runs these checks in order and the first hit disables the button.

| Order | Check | Message |
|---|---|---|
| 1 | no auction loaded or no session | `Log in to bid.` |
| 2 | amount not above the current price | `Your bid must be higher than the current price.` |
| 3 | the player is the seller | `You cannot bid on your own auction.` |
| 4 | the player is the current winner | `You are already the highest bidder.` |

`placeBid` runs through `actionState`. On success it stores `{ amount, placedAt }` in `pendingBid`, and `bidConfirmation` turns that into text. The bid counts as confirmed once the bids list holds a bid by the player with the same amount (`isBidConfirmed`). Until then the text says `Bid accepted, waiting for confirmation…`, and after 20 seconds (`CONFIRM_WAIT_MS`) it warns that the bid may have been rejected. The computed reads the clock with `Date.now()`, so the warning appears the next time a bids poll delivers a result and not at the exact second.

## Listing an item

[`CreateAuction`](../../../Frontend/src/app/features/auctions/create-auction.ts) loads `GET /api/inventory` once and keeps only the items whose status is `Available`. With none left it shows a hint to craft one, see [inventory-and-wallet.md](inventory-and-wallet.md), and an empty storeroom with no pick handler, so nothing can be listed from that state.

There are two ways to list, and both end with `POST /api/auctions` and a navigation to `/auctions/{publicAuctionId}`. They share one `pending` signal, so only one request is in flight, and report errors through separate signals.

- **The form.** A Signal Form with `itemId`, `startingPrice` (starting at 1) and `endsOn`. The validators require an item, a price above zero and an end that `endsOnUtc` accepts, which is between 1 minute (`MIN_LEAD_MS`) and 30 days (`MAX_LEAD_MS`) from now. The 30 days mirror the host validator. The POST sends the end time as an ISO string in UTC. Choosing an item copies its `officialPrice` into the starting price. The native `select` stays as the form field but is out of the tab order and hidden from assistive technology, the player uses the pixel `ItemPicker`, `PriceStepper` and `DatePicker`. A `now` signal refreshes every 15 seconds for the date picker.
- **The quick list.** The `Storeroom` frame shows the shelf with one button per preset and emits the item and the preset. `quickListing` derives the price and the end time at the moment of the click.

| Preset id | Label | Price | Runs for |
|---|---|---|---|
| `shop-price` | Shop price · 1 h | 100 percent of the official price | 60 minutes |
| `quick-flip` | Quick flip · 15 min | 80 percent | 15 minutes |
| `long-haul` | Long haul · 24 h | 120 percent | 1440 minutes |

The price is the official price times the factor, rounded, and at least 1 (`quickPrice`). `QUICK_LIST` also feeds the prices printed on the shelf.

## My auctions

[`MyAuctions`](../../../Frontend/src/app/features/auctions/my-auctions.ts) polls `GET /api/auctions/mine` every 10 seconds and splits the rows with `auctionGroups` into Running (`Pending` and `Active`) and Finished (every other status). The finished table adds the cancellation reason and an `EndStamp`. The poller refreshes on `AuctionChanged` only when the payload carries an `auctionId` from the loaded list (`idIn`), with no settle refresh. The host returns at most 50 rows, newest first.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - polling, the push refresh and the profile name cache these pages use.
- [inventory-and-wallet.md](inventory-and-wallet.md) - where the items to list come from.
- [../backend/auctions.md](../backend/auctions.md) - the endpoints, the bid saga and the error table.
- [../adr/009-hybrid-read-cache-in-auctions.md](../adr/009-hybrid-read-cache-in-auctions.md) - the read cache behind the settle refresh.
