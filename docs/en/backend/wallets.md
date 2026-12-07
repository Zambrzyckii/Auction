# Wallets module

> English version. Polish 1:1 counterpart: [../../pl/backend/wallets.md](../../pl/backend/wallets.md)

`AuctionServer.Modules.Wallets` keeps the virtual money: one wallet per user with an available balance, a locked balance and a lifetime turnover counter, created automatically on registration, charged and credited by the auction and shop events, moved between players through transfers with an append-only history, locked as warehouse-war entry fees, credited and debited by the bank sagas, debited for pawnshop purchases, credited with pawnshop payouts, exchanged 1:1 for casino chips and back, and exposed through four endpoints under `/api/wallets`. Its outbox replies to an event with another event in six sagas: the funds lock for bids, the entry lock for warehouse wars, the loan grant, the loan collection, the pawnshop payment and the casino chip purchase.

## Overview

| Area | Files |
|---|---|
| Endpoints | [`Presentation/WalletEndpoints.cs`](../../../Backend/src/AuctionServer.Modules.Wallets/Presentation/WalletEndpoints.cs), request records `AddFundsRequest`, `TransferRequest` |
| Commands and queries | `Application/Command/AddFunds/` and `Application/Command/TransferFunds/` (command, handler, validator each), `Application/Queries/GetWallet/` (query, handler, `WalletDto`), `Application/Queries/GetWalletTransfers/` (query, handler, `TransferDto`), `Application/Options/WalletsOptions.cs` |
| Event handlers | `Application/Handlers/UserRegisteredEventHandler.cs`, `BidPlacedEventHandler.cs`, `AuctionFinishedEventHandler.cs`, `ItemSoldToShopEventHandler.cs`, `FundsLockRequestedEventHandler.cs`, `FundsUnlockRequestedEventHandler.cs`, `WarehouseEntryLockRequestedEventHandler.cs`, `WarehouseWonEventHandler.cs`, `LoanRequestedEventHandler.cs`, `LoanRepaymentRequestedEventHandler.cs`, `PawnshopPaymentRequestedEventHandler.cs`, `PawnshopPayoutEventHandler.cs`, `CasinoChipPurchaseRequestedEventHandler.cs`, `CasinoCashOutEventHandler.cs` |
| Domain | [`Domain/Entities/Wallet.cs`](../../../Backend/src/AuctionServer.Modules.Wallets/Domain/Entities/Wallet.cs), `Domain/Entities/Transfer.cs`, [`Domain/Exceptions/WalletExceptions.cs`](../../../Backend/src/AuctionServer.Modules.Wallets/Domain/Exceptions/WalletExceptions.cs) |
| Infrastructure | `Persistence/` (`WalletDbContext`, `WalletRepository`, `Migrations/`), `Configuration/` (the wallet, transfer, outbox and inbox mappings, the inbox one in `ProcessedMessageConfiguration`) |

[`WalletModuleExtensions.AddWalletsModule`](../../../Backend/src/AuctionServer.Modules.Wallets/WalletModuleExtensions.cs) takes the connection string and the starting funds, rejects a non-positive amount with `ArgumentOutOfRangeException`, registers `WalletDbContext`, the shared `OutboxProcessor<WalletDbContext>` hosted service (through `AddOutboxProcessor`), a `WalletsOptions` singleton and `IWalletRepository` as scoped. The module is CQS rather than CQRS: reads use the tracked-free `GetUserWalletByIdAsyncReadOnly` (`AsNoTracking`), writes load a tracked wallet with `GetUserWalletByIdAsync` and save through one of the repository's save methods.

## Running

```bash
# from Backend/
dotnet ef migrations add <Name> --project src/AuctionServer.Modules.Wallets --startup-project src/AuctionServer.Api --context WalletDbContext --output-dir Infrastructure/Persistence/Migrations
dotnet ef database update --project src/AuctionServer.Modules.Wallets --startup-project src/AuctionServer.Api --context WalletDbContext
dotnet test tests/AuctionServer.Modules.Wallets.Tests
```

Migrations live in [`Infrastructure/Persistence/Migrations/`](../../../Backend/src/AuctionServer.Modules.Wallets/Infrastructure/Persistence/Migrations): `20260708083704_Initial_Wallets`, `20260815151947_Add_Wallets_Inbox`, `20260830054657_Add_Wallets_Outbox`, `20261014072728_Add_Wallets_Funds_Locks`, `20261014093258_Add_Wallets_Transfers`, `20261015104857_Add_Wallets_Turnover`, `20261022104809_Add_Wallets_Levels`, `20261101143640_Add_Outbox_Lease` and `20261205123003_Tune_Outbox_Autovacuum`, which sets the autovacuum storage parameters of `WalletsOutboxMessages` with raw SQL (see [messaging.md](messaging.md)). The test project contains `WalletConcurrencyTests` (two contexts change the same wallet and the second save throws `DbUpdateConcurrencyException`, a pattern the Pawnshop, Banking, Casino, Identity and Profiles tests also assert for their own aggregates) and an API smoke test (`WalletApiSmokeTests`, among others `POST /funds` returns 200 for a `Bot` token and 403 for a `User` token).

## Configuration

| Key | Default | Effect |
|---|---|---|
| `Wallets:StartingFunds` | `300` (`appsettings.json`) | read by the host at startup and passed to `AddWalletsModule`, which stores it in `WalletsOptions(StartingFunds)`; `UserRegisteredEventHandler` credits it to every new wallet |

A missing value stops the host (`Missing configuration value 'Wallets:StartingFunds'`); a value of zero or less fails in `AddWalletsModule`.

## Data model

| Column | Type | Notes |
|---|---|---|
| `UserId` | `uuid` | primary key; equal to the Identity `PublicUserId` from `UserRegisteredEvent` |
| `AvailableFunds` | `numeric(18,2)` | money the user can bid with |
| `LockedFunds` | `numeric(18,2)` | money held for the auctions the user currently leads |
| `LifetimeTurnover` | `numeric(18,2)` | sum of all economy credits ever received (shop sales, auction settlements, bot top-ups, loan disbursements, pawnshop payouts); transfers, starting funds and casino cash-outs do not count; never decreases; gates the bank offers and the pawnshop premises and drives the player levels. No backfill is possible, wallets from before the migration start at 0 |
| `RewardedLevel` | `integer` | the highest level already paid out, a high-water mark raised only by `AwardLevelRewards`; wallets from before the migration start at 0 and catch up on their first counting credit |
| `IsSuspendedWallet` | `boolean` | set only by `SuspendAccount`, which has no caller; the unique index on `UserId` is filtered on `"IsSuspendedWallet" = false`, but `UserId` is also the primary key, so that index adds no constraint |
| `Version` | `uuid` | concurrency token, regenerated by every money method |

The module also owns `WalletsFundsLocks`, the per-bid lock ledger (`Id`, `WalletUserId`, `PublicAuctionId`, `Amount`, `Status` with `Active = 0`, `Released = 1`, `Consumed = 2`; a unique index on `WalletUserId, PublicAuctionId` filtered on `"Status" = 0` keeps one active lock per auction per wallet), `WalletsTransfers`, the append-only transfer history (`Id`, indexed `SenderUserId` and `RecipientUserId`, `Amount`, `SentOn`; written in the same transaction as the two balance changes and deliberately outside the aggregate, because no invariant reads it and a row belongs to two wallets at once), plus `WalletsOutboxMessages` and `WalletsProcessedMessages`, described in [messaging.md](messaging.md). `Wallet` is the aggregate root: the ledger is an EF owned collection and every lock changes only through a `Wallet` method. The invariants live in the entity:

| Method | Rule | Effect |
|---|---|---|
| `AddFunds(amount)` | `amount > 0` | `AvailableFunds += amount`, `LifetimeTurnover += amount` (an economy credit) |
| `ReceiveTransfer(amount)` | `amount > 0` | `AvailableFunds += amount`, turnover untouched; only `TransferFundsCommandHandler` calls it |
| `GrantStartingFunds(amount)` | `amount > 0` | `AvailableFunds += amount`, turnover untouched; only `UserRegisteredEventHandler` calls it |
| `ReceiveCasinoCashOut(amount)` | `amount > 0` | `AvailableFunds += amount`, turnover untouched; only `CasinoCashOutEventHandler` calls it, so hedged casino play cannot farm the turnover gates |
| `DisburseLoan(principal, requiredTurnover)` | `LifetimeTurnover >= requiredTurnover`, then the `Credit` rules | the turnover gate and the credit in one atomic call; the disbursement counts toward turnover |
| `PayForPawnshop(amount, requiredTurnover)` | `LifetimeTurnover >= requiredTurnover`, then the `Withdraw` rules | the turnover gate and the debit in one atomic call, all or nothing, turnover untouched |
| `CollectUpTo(amount)` | `amount > 0` | debits `min(AvailableFunds, amount)` and returns it; zero is a legal result and leaves `Version` untouched; locked funds are never collected |
| `Withdraw(amount)` | `amount > 0`, `AvailableFunds >= amount` | `AvailableFunds -= amount`; locked funds are untouched |
| `LockFunds(auctionId, amount)` | `amount > 0`, `AvailableFunds >= amount`, no active lock for the auction | adds an `Active` `FundsLock` and moves `amount` from available to locked |
| `ReleaseLock(auctionId)` | an active lock for the auction exists | marks it `Released` and moves its amount back to available |
| `ConsumeLock(auctionId)` | an active lock for the auction exists | marks it `Consumed`, shrinks `LockedFunds`; the money leaves the wallet; returns the amount |
| `SpendLock(id, amount)` | `amount > 0`, an active lock for the id exists, `amount <= lock.Amount` | marks the lock `Consumed`, shrinks `LockedFunds` by the whole lock, returns the change (`lock.Amount - amount`) to `AvailableFunds`; the spent amount leaves the economy |
| `SuspendAccount()`, `UnsuspendAccount()` | — | toggle `IsSuspendedWallet`; no callers in `src/` |

Player levels live where the turnover lives. [`PlayerLevels`](../../../Backend/src/AuctionServer.Modules.Wallets/Domain/PlayerLevels.cs) holds the constants: level `n` requires `1000 * n^2` lifetime turnover and pays `10 * n^2`, and `MaxRewardedLevel = 100` caps the ladder, so the full climb against 10 000 000 turnover pays exactly 3 383 500. The counting branch of the private `Credit` calls `AwardLevelRewards`, an integer loop that raises `RewardedLevel` while the next threshold is reached and adds the summed rewards straight to `AvailableFunds`, never through `Credit`, so a reward cannot feed the turnover that pays it. The crossed levels become one coalesced `LevelUp(FromLevel, ToLevel, Reward)` record on a non-mapped list, and the overridden `WalletDbContext.SaveChangesAsync` drains that list from every tracked wallet into `PlayerLevelledUpEvent` outbox rows (one fresh `Guid` as both the row `Id` and the `EventId`) before the base save, so the money, the level mark and the event commit together whichever of the five credit paths triggered them.

| Exception | Status | Message |
|---|---|---|
| `InvalidAmountException` | 400 | `Amount must be greater than zero` |
| `InsufficientFundsException` | 400 | `Not enough funds on account` |
| `LockNotFoundException` | 404 | `No active funds lock for auction {id}` |
| `LockAlreadyExistsException` | 409 | `Funds lock for this auction already exists` |
| `UserWithThisIdDontHaveWallet` | 404 | `User with this ID {id} doesnt exists` |
| `WalletAlreadyExistException` | 409 | `Wallet already exists` |
| `InsufficientTurnoverException` | 409 | `Lifetime turnover {current} is below the required {required}`; its message becomes the loan or pawnshop rejection reason |

## API

| Method and route | Auth | Request | Response | Handler |
|---|---|---|---|---|
| `GET /api/wallets/{id}` | JWT, owner only | `id` is the user's `PublicUserId` and must equal the caller's `NameIdentifier` claim | 200 `{ availableFunds, lockedFunds, lifetimeTurnover }` (`WalletDto`), 401 without a token, 403 for someone else's wallet, 404 when no wallet exists; the turnover lets the client compare against the thresholds of the bank offers and the pawnshop premises | `GetWalletQueryHandler` |
| `GET /api/wallets/{id}/transfers` | JWT, owner only | `id` must equal the caller's `NameIdentifier` claim | 200 with a list of `TransferDto` (`senderUserId`, `recipientUserId`, `amount`, `sentOn`), newest first; 401, 403 and 404 as above | `GetWalletTransfersQueryHandler` |
| `POST /api/wallets/funds` | JWT with the `Bot` policy | `{ amount }`, greater than zero | 200 with an empty body; credits the caller's own wallet | `AddFundsCommandHandler` |
| `POST /api/wallets/transfers` | JWT | `{ recipientUserId, amount }`; the sender is the caller | 200 with an empty body; 400 for a non-positive amount, a self-transfer or insufficient funds, 404 for a recipient without a wallet | `TransferFundsCommandHandler` |

`AddFundsCommandHandler` takes the wallet id from the `NameIdentifier` claim, calls `AddFunds` and saves with `CancellationToken.None`. `TransferFundsCommandHandler` loads both tracked wallets (404 for an unknown recipient), calls `Withdraw` on the sender and `ReceiveTransfer` on the recipient (the transfer builds no turnover) and saves them together with the `Transfer` history row in one `SaveChangesAsync`; a self-transfer never reaches the handler because the validator rejects it. Every other balance change comes from an event.

## Events

| Direction | Event | Handler and effect |
|---|---|---|
| consumed | `UserRegisteredEvent` | `UserRegisteredEventHandler` creates `Wallet { UserId = PublicUserId }`, calls `GrantStartingFunds(StartingFunds)` (no turnover) and saves with `AddWalletAsync`; a unique violation becomes `WalletAlreadyExistException`, which is swallowed, so there is no inbox row for this event |
| consumed | `FundsLockRequestedEvent` | `FundsLockRequestedEventHandler` calls `LockFunds(PublicAuctionId, Amount)` and replies from the outbox with `FundsLockedEvent`, or `FundsLockRejectedEvent` on insufficient funds or a duplicate lock, both echoing the request's `EventId` as `RequestId`; one apply-once transaction with the reply |
| consumed | `BidPlacedEvent` | the bid confirmation from Auctions; `BidPlacedEventHandler` releases the previous leader's lock (`ReleaseLock(PublicAuctionId)`) when `PreviousWinningUserId` is set; one apply-once transaction |
| consumed | `FundsUnlockRequestedEvent` | `FundsUnlockRequestedEventHandler` releases a lock its requester no longer wants. Auctions sends the event for a lock confirmed too late, a reply that did not match the pending bid and a pending bid that `AuctionCloser` timed out, and Warehouses reuses it for refunds with the warehouse id in `PublicAuctionId` (see [messaging.md](messaging.md)). A missing lock is a valid outcome. One apply-once transaction |
| consumed | `AuctionFinishedEvent` | `AuctionFinishedEventHandler` returns before the inbox when `WinnerUserId` or `FinalPrice` is null; otherwise `winner.ConsumeLock(PublicAuctionId)`, `seller.AddFunds` with the consumed amount and an `AuctionSettledEvent` outbox row in one apply-once transaction with the reply |
| consumed | `ItemSoldToShopEvent` | `ItemSoldToShopEventHandler` calls `AddFunds(Price)` on the owner's wallet; one apply-once transaction |
| published | `AuctionSettledEvent` | written by `AuctionFinishedEventHandler`; consumed by Inventory, which transfers the item |
| published | `FundsLockedEvent`, `FundsLockRejectedEvent` | written by `FundsLockRequestedEventHandler`; consumed by Auctions, which matches them to the pending bid by `RequestId` and confirms or rejects it |
| consumed | `WarehouseEntryLockRequestedEvent` | `WarehouseEntryLockRequestedEventHandler` locks the entry fee with the same `LockFunds` ledger (the warehouse id takes the `PublicAuctionId` column) and replies with `WarehouseEntryLockedEvent` or `WarehouseEntryLockRejectedEvent`, both echoing the request's `EventId` as a defaulted `RequestId`; one apply-once transaction with the reply |
| consumed | `WarehouseWonEvent` | `WarehouseWonEventHandler` calls `SpendLock(PublicWarehouseId, FinalPrice)` on the winner's wallet: the price vanishes (money sink), the rest of the fee returns to available; one apply-once transaction with the `WarehouseSettledEvent` reply |
| published | `WarehouseSettledEvent` | written by `WarehouseWonEventHandler` in the charging transaction, echoing the winner and the manifest; consumed by Inventory, which mints the items |
| published | `WarehouseEntryLockedEvent`, `WarehouseEntryLockRejectedEvent` | written by `WarehouseEntryLockRequestedEventHandler`; consumed by Warehouses, which confirms or removes the participant only on a matching `RequestId` |
| consumed | `LoanRequestedEvent` | `LoanRequestedEventHandler` calls `DisburseLoan(Principal, RequiredTurnover)` and replies with `LoanApprovedEvent`, or with `LoanRejectedEvent` carrying the `InsufficientTurnoverException` message; one apply-once transaction with the reply |
| consumed | `LoanRepaymentRequestedEvent` | `LoanRepaymentRequestedEventHandler` calls `CollectUpTo(Amount)` and always replies with `LoanRepaymentCollectedEvent(AmountCollected)`, even for zero; one apply-once transaction with the reply |
| published | `LoanApprovedEvent`, `LoanRejectedEvent` | written by `LoanRequestedEventHandler`; consumed by Banking, which activates or rejects the loan |
| published | `LoanRepaymentCollectedEvent` | written by `LoanRepaymentRequestedEventHandler`; consumed by Banking, which applies the collection |
| consumed | `PawnshopPaymentRequestedEvent` | `PawnshopPaymentRequestedEventHandler` calls `PayForPawnshop(Amount, RequiredTurnover)` and replies with `PawnshopPaymentCompletedEvent`, or with `PawnshopPaymentRejectedEvent` carrying the message of an `InsufficientTurnoverException` or an `InsufficientFundsException`, all in one apply-once transaction with the reply |
| consumed | `PawnshopPayoutEvent` | `PawnshopPayoutEventHandler` calls `AddFunds(Amount)` on the owner's wallet, so payouts build turnover, saved in one apply-once transaction |
| published | `PawnshopPaymentCompletedEvent`, `PawnshopPaymentRejectedEvent` | written by `PawnshopPaymentRequestedEventHandler` and consumed by Pawnshop, which activates the premises, installs the bot or rejects the payment |
| consumed | `CasinoChipPurchaseRequestedEvent` | `CasinoChipPurchaseRequestedEventHandler` debits through `Withdraw(Amount)` (no turnover gate) and replies with `CasinoChipPurchaseCompletedEvent`, or with `CasinoChipPurchaseRejectedEvent` carrying the `InsufficientFundsException` message, all in one apply-once transaction with the reply |
| consumed | `CasinoCashOutEvent` | `CasinoCashOutEventHandler` calls `ReceiveCasinoCashOut(Amount)`, so casino cash-outs never build turnover; one apply-once transaction |
| published | `CasinoChipPurchaseCompletedEvent`, `CasinoChipPurchaseRejectedEvent` | written by `CasinoChipPurchaseRequestedEventHandler` and consumed by Casino, which credits the chips or rejects the purchase |
| published | `PlayerLevelledUpEvent` | written by the overridden `WalletDbContext.SaveChangesAsync`, which drains the pending level-ups of every tracked wallet before the base save; consumed by Profiles, which mirrors the level |

Bots are registered through the same `UserRegisteredEvent`, so a bot wallet also starts with `StartingFunds`. The event carries no role.

Nine of the events Wallets writes also have a push route in the host's `PushRoutes`, and each one sends a `WalletChanged` nudge to the user concerned. They are `AuctionSettledEvent` (to the seller and the winner), `FundsLockedEvent`, `WarehouseEntryLockedEvent`, `WarehouseSettledEvent`, `LoanApprovedEvent`, `LoanRepaymentCollectedEvent`, `PawnshopPaymentCompletedEvent`, `CasinoChipPurchaseCompletedEvent` and `PlayerLevelledUpEvent`. The rejection events have no route. The push mechanism is described in [messaging.md](messaging.md).

## Decisions

- Balances can never go negative because every rule is checked inside `Wallet` before a field changes; the handlers and the repository add no arithmetic of their own.
- `Version` is a concurrency token regenerated on every money method, so two concurrent changes to one wallet end with one `DbUpdateConcurrencyException`; the concurrency tests pin this behaviour.
- All money writes pass `CancellationToken.None` to `SaveChangesAsync`, so a client that disconnects mid-request cannot leave a half-applied change.
- Reads and writes both use EF Core (CQS); the Dapper read path exists only in Auctions.
- Funds are locked before a bid can lead: every lock is a `FundsLock` row tied to one auction, `LockedFunds` always equals the sum of active locks, and release and settlement take the amount from the ledger, so a malformed event cannot move the wrong amount.
- A transfer is one local transaction inside the module (two tracked wallets plus the history row in a single save) and publishes no integration event, because no other module reacts to it; the history is append-only and spends only `AvailableFunds`, never locked money.
- The `FundsLock` ledger is generic on purpose: its key is any `Guid`, so warehouse entry fees reuse the same rows, the same refund event and the same invariants as auction bids, and `SpendLock` is the only method that destroys money instead of moving it.
- Every credit except the level rewards flows through the private `Credit(amount, countsTowardTurnover)` helper, the single point where `LifetimeTurnover` can grow. The five public credit methods carry the intent in their names (`AddFunds` and `DisburseLoan` count, `ReceiveTransfer`, `GrantStartingFunds` and `ReceiveCasinoCashOut` do not) instead of exposing the boolean at the call sites. Debits, lock releases and `SpendLock` change never touch the counter, because turnover measures money received, not money moved around.
- `ReceiveCasinoCashOut` deliberately builds no turnover: a player hedging red and black in roulette loses on average only 1/37 of the wagered sum, so turnover-counting cash-outs would sell the pawnshop's 1M gate for about 28k. The player's own money merely returns from chips, like a transfer.
- `CollectUpTo` is best effort by design: the bank must always get an answer, even "collected zero", or the loan saga would hang in `CollectionPending`. A zero collection changes nothing and therefore does not regenerate `Version`, so it cannot trip a concurrent funds lock.
- Level thresholds and rewards are domain constants in `PlayerLevels`, like the casino payout tables: no configuration value can change what a level pays. The rewards bypass `Credit` on purpose, so the faucet cannot feed its own gate, and the drain sits in `SaveChangesAsync` instead of in the five credit call sites, one choke point instead of five handlers to keep in sync.
- `PayForPawnshop` is the mirror of `DisburseLoan`. The turnover gate and the debit are one call, so a rejected purchase changes nothing. The debit goes through `Withdraw`, which never touches `LifetimeTurnover`, so spending on the pawnshop cannot distort the gate. Payouts arrive through `AddFunds` like every other economy credit and therefore count toward turnover.

## Related documents

- [README.md](README.md) - backend overview, running, configuration, tests.
- [messaging.md](messaging.md) - outbox, inbox, retry policy.
- [auctions.md](auctions.md) - where `BidPlacedEvent` and `AuctionFinishedEvent` come from.
- [inventory.md](inventory.md) - the shop sale and the item transfer after settlement.
- [identity.md](identity.md) - the registration that creates the wallet.
- [banking.md](banking.md) - the loan offers, the turnover gate and both bank sagas.
- [pawnshop.md](pawnshop.md) - the premises and bot payments and the payouts that Wallets settles.
- [casino.md](casino.md) - the chip purchases and cash-outs that Wallets settles.
