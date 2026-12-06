# Bank: loans and transfers

> English version. Polish 1:1 counterpart: [../../pl/frontend/bank.md](../../pl/frontend/bank.md)

The bank building has two pages, the loan desk and the wire transfers between players, and both host the same scene. This chapter covers the offers and the loan lifecycle on the client, the transfer form with its recipient picker and the shared `BankScene`. The loan endpoints are described in [backend/banking.md](../backend/banking.md) and the transfer endpoints in [backend/wallets.md](../backend/wallets.md).

## Overview

| Route | Component | Calls |
|---|---|---|
| `bank` | `Bank` | `GET /api/bank/offers`, `GET /api/bank/loans`, `POST /api/bank/loans`, `POST /api/bank/loans/{id}/repayments`, `GET /api/wallets/{userId}` |
| `transfers` | `Transfers` | `GET /api/wallets/{userId}`, `GET /api/wallets/{userId}/transfers`, `POST /api/wallets/transfers`, `GET /api/profiles/me` |

The components live in [`features/bank/`](../../../Frontend/src/app/features/bank) and [`features/transfers/`](../../../Frontend/src/app/features/transfers), each with a `*-rules.ts` file for the prechecks. Both routes sit behind the guard and share the strip text `Checks cashed`, see [navigation.md](navigation.md).

## Loans

[`Bank`](../../../Frontend/src/app/features/bank/bank.ts) runs three requests. The offers load once and are never polled, because the host reads them from configuration. The loans are polled at the rhythm of `loansPollMs` in [`bank-rules.ts`](../../../Frontend/src/app/features/bank/bank-rules.ts) and the wallet at `WALLET_POLL_MS`, both refreshed early by `LoanChanged` and `WalletChanged`, with the values in [data-flow.md](data-flow.md). The wallet poll feeds the prechecks and, unlike the wallet page, has no retry for a 404 while the wallet is provisioned, see [inventory-and-wallet.md](inventory-and-wallet.md).

### Requesting a loan

`offerProblem` gives each offer row its reason or `null`, and the Request button is disabled while it is not `null`. It returns `Loading…` until both the wallet and the loans have arrived, and then runs `offerBlockReason` in two steps.

| Order | Check | Message |
|---|---|---|
| 1 | a loan is already open, meaning `PendingApproval`, `Active`, `CollectionPending` or `Overdue` (`OPEN_LOAN_STATUSES`) | `User already has an open loan` |
| 2 | `lifetimeTurnover` is below the offer's `requiredTurnover` | `Needs lifetime turnover X, you have Y` |

Both checks mirror rules of the host. A second open loan answers 409 through a unique index. The turnover rule is asynchronous, `POST /api/bank/loans` answers at once and an offer with too little turnover is rejected later through the saga. The precheck saves the player that round trip. `requestLoan` sends `{ offerName }` and refreshes the loans poller on success. While a loan is `PendingApproval` the page shows `Loan requested, waiting for approval…`, and a rejected loan prints its `rejectionReason` under the row.

### Repaying

The Repay button is drawn for `Active`, `Overdue` and `CollectionPending` loans (`showsRepay`) but only works for the first two, and `repay` ignores any other status. `repayHint` previews the effect from the wallet, because the host collects at most the available funds and the rest stays outstanding.

| Available funds against outstanding | Hint |
|---|---|
| zero | `Nothing to collect now, your available funds are 0` |
| less than outstanding | `This collects N now, the rest stays outstanding` |
| enough | `This collects N now and repays the loan` |

`repay` posts an empty body to `POST /api/bank/loans/{publicLoanId}/repayments`, which the host answers with 202, and refreshes the poller. The collection is asynchronous, so the loan sits in `CollectionPending` until the saga ends and the page shows `Collection requested…` meanwhile. The Due column counts down with `timeLeft` for an `Active` loan, driven by `clock()`, and prints the overdue or repaid date otherwise. An `Overdue` loan carries the fixed text `The bank retries collection every 2 minutes`, which matches the default of `Banking:CollectionRetryInterval` in the host and would go stale if that setting changed.

## Transfers

[`Transfers`](../../../Frontend/src/app/features/transfers/transfers.ts) polls the wallet every 5 seconds with a `WalletChanged` refresh and the history every 10 seconds with no push hook. After each history poll it asks `ProfileDirectory` for the name of the other party of every row, see [data-flow.md](data-flow.md). The history table says `Sent to` when `senderUserId` is the player and `Received from` otherwise.

### Sending funds

The form model holds `recipientUserId` and `amount`. The recipient starts as the `to` query parameter, which the Send funds link of a friend on the own profile sets ([`friends-section.html`](../../../Frontend/src/app/features/profiles/friends-section.html)). `sendProblem` runs its checks in this order and the Send button stays disabled while one fails.

| Order | Check | Message |
|---|---|---|
| 1 | the wallet has not loaded | `Loading…` |
| 2 | the recipient is not a GUID (`GUID_RE`) | `Enter a recipient id (a GUID).` |
| 3 | the amount is not above zero | `Amount must be above zero.` |
| 4 | the amount has more than 2 decimal places | `Use at most 2 decimal places.` |
| 5 | the recipient is the player | `Cannot transfer funds to yourself` |
| 6 | the amount exceeds `availableFunds` | `Not enough funds on account` |

Checks 3 to 6 are `transferProblem` in [`transfers-rules.ts`](../../../Frontend/src/app/features/transfers/transfers-rules.ts). The precheck cannot know whether a recipient has a wallet, so a 404 from the host reaches the player as the notice of the `actionState`. A valid id shows `Recipient: name (short id)` from `labelWithId`, and an id that is not on the friends list adds the warning `This player is not on your friends list, double-check the id`. On success the notice says `Sent.` and both pollers refresh.

The page also loads `GET /api/profiles/me` once. The friends in the answer seed the picker and fill the name cache with `remember`. When that call fails the friends list becomes empty and the message goes to `friendsError`, which the template does not display.

### Recipient picker

[`ProfilePicker`](../../../Frontend/src/app/features/profiles/profile-picker.ts) is an `input` bound to a `datalist`. Each option has the user id as its value and the username as its label, so choosing one writes the id into the field. The options are the seed (the friends) followed by the search matches, with duplicates by id removed. Typing runs `searchQuery` from [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts), which returns nothing for text shorter than 2 characters after trimming or for text that is already a GUID. Otherwise a request to `GET /api/profiles/search?q=` follows after a 300 ms debounce (`SEARCH_DEBOUNCE_MS`), and a newer keystroke cancels the pending timer and the request in flight. Matches go into the name cache through `remember`, and a failed search clears the matches. The search endpoint is described in [backend/profiles.md](../backend/profiles.md).

## Bank scene

[`BankScene`](../../../Frontend/src/app/pixel/bank/bank-scene.ts) is one component with a `focus` input, `loans` on the loan page and `wires` on the transfer page. It loads the `bank-skin` stylesheet and its canvas room on demand through `RoomHost`. The pages only pass data, the scene turns polls into a story.

| Input | Passed by | Meaning |
|---|---|---|
| `loans`, `wallet`, `offers`, `format` | `Bank` | the loan poll, the wallet, the offers and `timeLeft` for the due label |
| `asked` | `Bank`, as `collection.pending()` | the player just pressed Repay |
| `wires`, `me` | `Transfers` | the history poll and the player's id |

`BankStage` compares every new poll with the previous one. `loanSteps` in [`bank-watch.ts`](../../../Frontend/src/app/pixel/bank/bank-watch.ts) turns the difference into steps such as `requested`, `approved`, `rejected`, `collecting`, `partial`, `repaid` and `overdue`, and `wireSteps` does the same for wires. The first poll is only a snapshot, so nothing replays when the page opens. Only the newest loan is staged (`newestLoan`, the first row, which the host returns newest first) and the slips show the five newest wires (`SLIP_ROWS`). To say who collected, the scene credits the player when `asked` was set within the last 10 seconds (`ASK_WINDOW_MS`) or when an `Active` loan is not yet due, a retry when the loan was `Overdue` and the keeper otherwise.

## Related documents

- [README.md](README.md) - the frontend overview.
- [data-flow.md](data-flow.md) - the pollers, `LoanChanged` and the profile name cache used here.
- [inventory-and-wallet.md](inventory-and-wallet.md) - the wallet fields the prechecks read.
- [../backend/banking.md](../backend/banking.md) - the offers, the loan states and the keeper.
- [../backend/wallets.md](../backend/wallets.md) - the transfer endpoints and the lifetime turnover.
