# Messaging: shared projects, outbox and inbox

> English version. Polish 1:1 counterpart: [../../pl/backend/messaging.md](../../pl/backend/messaging.md)

`AuctionServer.Shared.Integration` holds the contracts every module references, and the outbox and inbox tables are the only way modules influence each other. Since 2026-11-01 the outbox implementation lives once in a second shared project, `AuctionServer.Shared.Infrastructure`, referenced by all nine modules (Profiles for the inbox alone), and the same project also holds the delivery pipeline that carries every published event to its recipients. This chapter describes both shared projects, the outbox row and its processor, the delivery store and its dispatcher, the retry and dead-letter policy, the inbox pattern on the consuming side, the publisher seam that a message broker would replace, and the catalog of the thirty-eight integration events.

## Overview

[`AuctionServer.Shared.Integration`](../../../Backend/src/AuctionServer.Shared.Integration/AuctionServer.Shared.Integration.csproj) targets `net10.0`, depends only on `MediatR` and `FluentValidation`, and contains five folders:

| Folder | Contents |
|---|---|
| `Events/` | thirty-eight `record` types implementing [`IIntegrationEvent`](../../../Backend/src/AuctionServer.Shared.Integration/Events/IIntegrationEvent.cs), which extends MediatR `INotification` with the `Guid EventId` getter, plus the `WarehouseStockItem` and `PawnshopStockItem` payload records, grouped by subject into `Auctions/`, `Banking/`, `Casino/`, `Funds/`, `Items/`, `Pawnshop/`, `Players/`, `Users/` and `Warehouses/`; every event record starts with `Guid EventId` |
| `Exceptions/` | `AppException(message, statusCode)`, the abstract base of every domain exception, and `RequestValidationException` (400) |
| `Messaging/` | `IIntegrationEventPublisher` (the publisher seam), `IntegrationEventTypes` (the name-to-type registry used to deserialize outbox and delivery rows) and `TransportUnavailableException` (thrown when the broker cannot be reached) |
| `Observability/` | `OutboxMetrics` (the `AuctionServer.Outbox` meter: processed, failed and dead counters plus the publish-lag histogram, per module name) and `DeliveryMetrics` (the `AuctionServer.Delivery` meter: the same counters and lag histogram, per recipient name) |
| `Validators/` | `ValidationBehaviour<,>`, the MediatR pipeline behavior that runs FluentValidation validators before a handler |

Modules depend on this project for the event contracts and the exception base; the host additionally implements `IIntegrationEventPublisher` twice, in [`InProcessEventPublisher`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/InProcessEventPublisher.cs) and in [`RabbitEventPublisher`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs) (ADR-013), and wraps whichever it picks in two decorators, `InstrumentedEventPublisher` for the metrics and, outermost, `PushEventPublisher` (`Infrastructure/Push/`, [ADR-016](../adr/016-server-sent-events-push.md)) for the browser nudges.

[`AuctionServer.Shared.Infrastructure`](../../../Backend/src/AuctionServer.Shared.Infrastructure/AuctionServer.Shared.Infrastructure.csproj) is the second shared project. It depends on EF Core with the Npgsql provider and on `Shared.Integration`, and holds four folders. `Signals/` holds `WakeSignal`, the coalescing wakeup both processors wait on. `Outbox/` is the producer side and holds the `OutboxMessage` entity with the `From(IIntegrationEvent)` factory that producers use to build their rows, `OutboxMessageModel.Configure(builder, tableName)` for the per-module mapping, the generic `OutboxProcessor<TContext>`, the `OutboxCourier` claim and cleanup queries, `OutboxWakeSignal<TContext>` with the `OutboxWakeInterceptor` that sets it and the `AddOutboxProcessor<TContext>(moduleName)` registration extension. `Inbox/` is the consuming side inside a module and holds the `ProcessedMessage` entity, `ProcessedMessageModel.Configure(builder, tableName)` for the per-module mapping and the `InboxOperation.ApplyOnceAsync` extension behind every repository's apply-once forward. `Delivery/` is the host's delivery pipeline and holds the `DeliveryMessage` entity with `DeliveryDbContext` and its own migrations, the `IIntegrationEventDispatcher` seam with its `DeliveryDispatcher` implementation, the `DeliveryRecipient` and `DeliveryRecipientRegistry` types behind the host's explicit recipient map, the `DeliveryCourier` queries, `DeliveryWakeSignal` and the `DeliveryProcessor` registered through `AddDeliveryProcessor()`. All nine modules reference the project as shared implementation. It is not a contact surface, so modules still communicate only through the events in `Shared.Integration`, and `Delivery/` is used by the host alone.

## Outbox

The diagram shows one event travelling from the producing module's transaction through the outbox, the publisher seam, the push and market side channels and the delivery store to the consuming module's transaction.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-messaging-01-outbox-to-inbox.dark.svg">
  <img alt="Outbox to inbox diagram" src="../../diagrams/backend-messaging-01-outbox-to-inbox.svg">
</picture>

All eight publishing modules share one [`OutboxMessage`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Outbox/OutboxMessage.cs) entity and one generic [`OutboxProcessor<TContext>`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Outbox/OutboxProcessor.cs) from `Shared.Infrastructure`; each module maps the entity onto its own table through `OutboxMessageModel.Configure(builder, tableName)` in its `OutboxMessageConfiguration` and runs its own processor instance. The tables are `OutboxMessages` (Auctions), `WalletsOutboxMessages`, `InventoryOutboxMessages`, `IdentityOutboxMessages`, `WarehousesOutboxMessages`, `BankingOutboxMessages`, `PawnshopOutboxMessages` and `CasinoOutboxMessages`. Profiles publishes nothing and runs no `OutboxProcessor`; it references `Shared.Infrastructure` for the inbox alone (ADR-012), so a future publisher in that module would only map its own outbox table and register its own instance.

| Column | Type | Meaning |
|---|---|---|
| `Id` | `uuid` | primary key, equal to the event's `EventId` |
| `Type` | `text` | the bare event class name, the key into `IntegrationEventTypes` |
| `Content` | `text` | the event serialized with `System.Text.Json` |
| `CreatedOn` | `timestamptz` | set to `DateTime.UtcNow` when the row is created; the poll order |
| `ProcessedOn` | `timestamptz`, nullable | set by `MarkAsProcessed` after a successful publish |
| `AttemptCount` | `integer` | starts at 1; incremented by `FailedAttempt` |
| `Errors` | `text[]` | one exception message per failed attempt, never trimmed |
| `IsDead` | `boolean` | set by `MarkMessageAsDead`; dead rows are excluded from the poll |
| `NextAttemptOn` | `timestamptz`, nullable | the earliest time of the next attempt, computed by `FailedAttempt` |
| `LeasedUntil` | `timestamptz`, nullable | the courier's 30 s claim; a leased row is skipped by every other claim until the lease expires |

Each table also carries the partial index `IX_{table}_Pending` on `CreatedOn`, filtered on `"ProcessedOn" IS NULL AND NOT "IsDead"`, so the claim query scans only undelivered rows no matter how large the table grows.

A producer never publishes directly. It adds the row to the module `DbContext` and saves it together with the entity change (`CreateAuctionAsync`, `SaveChangesWithOutboxAsync`, `AddUserWithOutboxAsync` and the inbox-and-outbox variants listed below), so either both commit or neither does. Producers build the row with `OutboxMessage.From(theEvent)`, which copies `EventId` into `Id`, the runtime type name into `Type` and the serialized event into `Content`. One row in `src` is built by hand instead. `RequestUnlock` in the Auctions [`FundsLockedEventHandler`](../../../Backend/src/AuctionServer.Modules.Auctions/Application/Handlers/FundsLockedEventHandler.cs) sets the same three values itself for `FundsUnlockRequestedEvent`, so the stored row does not differ from one made by `From`.

`OutboxProcessor<TContext>` is a `BackgroundService` registered by every publishing module's `Add<Module>Module` call through `AddOutboxProcessor<TContext>(moduleName)` (all modules except Profiles). Its loop runs `RunPassAsync`, logs `Outbox processing cycle failed` on any exception and then waits on the module's `OutboxWakeSignal<TContext>` for at most 3 s before the next pass, unless the pass claimed a full batch of 20, which starts the next pass at once. The signal is set by `OutboxWakeInterceptor`, a `SaveChangesInterceptor` that `AddOutboxProcessor` adds to the module's `DbContext` options through `ConfigureDbContext`, after a save that inserted outbox rows has completed. Saves that only modify rows, failed saves and cancelled saves set nothing. The signal is a bounded channel of capacity 1, so wakeups that arrive during a pass coalesce into one and none is lost. The 3 s fallback stays the only guaranteed path for retry rows, because no commit announces that a backoff has expired. One pass opens a DI scope, resolves the module `DbContext` and claims up to 20 rows through `OutboxCourier.ClaimAsync`. One `UPDATE` sets `LeasedUntil = now() + 30 s` on the ids picked by a subquery filtered on `ProcessedOn` null, `IsDead` false, `NextAttemptOn` null or past and `LeasedUntil` null or past, ordered by `CreatedOn`, with `LIMIT 20 FOR UPDATE SKIP LOCKED`, and returns the claimed rows. One statement is one implicit transaction, so the claim stays safe behind PgBouncer's transaction pooling (ADR-007), `SKIP LOCKED` keeps two concurrent instances from taking the same rows, and a crashed instance's claim simply expires with the lease. The claimed rows are handled one by one. Each row goes through `PublishAsync(Id, Type, Content)` on an `IIntegrationEventPublisher` resolved from a fresh scope created for that one message, followed by `MarkAsProcessed()`, or on exception by `FailedAttempt(e.Message)`, `MarkMessageAsDead()` when `AttemptCount` exceeds 5 and the log entry `Failed to process outbox message {MessageId}`. Since the delivery split (ADR-011) a successful publish means only that the delivery store accepted the message, so a consumer handler can no longer fail a producer's row. What remains on this side of the seam is serialization problems and database errors. A broker that cannot be reached is handled differently. `RabbitEventPublisher` throws `TransportUnavailableException`, and the processor then releases the leases of that row and the rows behind it, saves and ends the pass without counting an attempt against any of them. After such a pass the processor ignores wakeups and waits the full 3 s, so a dead broker is retried once per poll and not on every commit. `SaveChangesAsync` runs after every message, so one poisoned row does not block the rows behind it. Once an hour a pass also begins with `OutboxCourier.CleanupAsync`, which deletes rows processed more than 7 days ago before the claim runs. Pending and dead rows are never deleted. Each outbox table pins its own autovacuum settings through the `Tune_Outbox_Autovacuum` migrations (`autovacuum_vacuum_scale_factor = 0.0`, `autovacuum_vacuum_threshold = 1000`). The update that sets `ProcessedOn` is never HOT, because the column sits in the pending index predicate, so every processed row leaves a dead entry at the front of that index. With the default threshold of 20 % of live rows the retained rows made vacuums ever rarer and each claim scanned an ever longer dead prefix (issue #17, measured in [performance.md](../performance.md)).

## Delivery

Delivery is the consumer-side half of the split introduced on 2026-11-01 (ADR-011). The host's [`IntegrationEventRecipients`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/IntegrationEventRecipients.cs) map lists, for every event type, the recipients and their order. The registry is strict, so an event type without an entry throws `NotSupportedException` instead of silently reaching nobody. [`DeliveryDispatcher.AcceptAsync`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Delivery/DeliveryDispatcher.cs) resolves the recipients and stores one `DeliveryMessage` row per recipient in the shared `DeliveryMessages` table. The dispatcher skips every recipient that already has a row for the same `MessageId` and the composite primary key `(MessageId, Recipient)` backs that up, so a repeated hand-off inserts nothing, and an event with no recipients (today only `AuctionActivatedEvent`) is accepted without a write.

The row mirrors the outbox columns (`Type`, `Content`, `CreatedOn`, `ProcessedOn`, `AttemptCount`, `Errors`, `IsDead`, `NextAttemptOn`, `LeasedUntil`) plus `Recipient` and `Position`, the recipient's index in the map, and carries the partial index `IX_DeliveryMessages_Pending` on `(CreatedOn, Position)` with the same filter as the outbox index. [`DeliveryProcessor`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Delivery/DeliveryProcessor.cs) is one sequential `BackgroundService` in the host: woken by `DeliveryWakeSignal`, or after the 3 s fallback poll, it claims up to 20 due rows through `DeliveryCourier.ClaimAsync` (the same leased `FOR UPDATE SKIP LOCKED` statement as the outbox claim, ordered by `CreatedOn, Position`), deserializes the event through `IntegrationEventTypes` and invokes that one recipient's handler, resolved from a fresh DI scope. `DeliveryDispatcher.AcceptAsync` sets the signal after its `SaveChangesAsync` only when it stored at least one new row, and a full batch starts the next pass at once, as in the outbox. Success is `MarkAsProcessed`; an exception is `FailedAttempt` on that recipient's row alone, with the same backoff and dead-letter policy as the outbox, so one recipient's failure neither stops the other recipients of the same message nor touches the producer. The processor records `DeliveryMetrics` per recipient and runs the hourly 7-day cleanup on its own table. The table carries the same autovacuum settings through its own `Tune_Delivery_Autovacuum` migration. The behavior is pinned by [`AuctionServer.Shared.Infrastructure.Tests`](../../../Backend/tests/AuctionServer.Shared.Infrastructure.Tests): map order, isolation of a failing recipient, a per-recipient dead letter, idempotent accept, lease exclusivity, cleanup and the wakeups.

## Retry and dead letters

The diagram shows the states of one outbox row; a delivery row walks the same states, with the recipient's handler call in place of the hand-off.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/backend-messaging-02-outbox-message-lifecycle.dark.svg">
  <img alt="Outbox message lifecycle diagram" src="../../diagrams/backend-messaging-02-outbox-message-lifecycle.svg">
</picture>

`FailedAttempt` first increments `AttemptCount` and then sets `NextAttemptOn = now + 2^AttemptCount × 5 s`, so the delays grow from 20 s; the processor marks the row dead when `AttemptCount` is greater than 5, which happens on the fifth failure. The policy is identical for an outbox row (a failed hand-off) and a delivery row (a failed handler).

| Failed attempt | `AttemptCount` after the failure | Wait before the next attempt |
|---|---|---|
| 1st | 2 | 20 s |
| 2nd | 3 | 40 s |
| 3rd | 4 | 80 s |
| 4th | 5 | 160 s |
| 5th | 6 | none, the row is marked dead |

A dead row keeps its full `Errors` history, and nothing in the code base replays it; reviving one means resetting `IsDead` by hand. The eight outbox tables and `DeliveryMessages` can be inspected with a plain query, for example:

```sql
SELECT "MessageId", "Recipient", "Type", "AttemptCount", "Errors" FROM "DeliveryMessages" WHERE "IsDead";
```

## Inbox

A consuming module keeps a `ProcessedMessages` table with a single meaningful column, `EventId` (the primary key), plus `ProcessedOn`. The entity lives once in [`Shared.Infrastructure/Inbox/ProcessedMessage.cs`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Inbox/ProcessedMessage.cs); each module maps it onto its own table through `ProcessedMessageModel.Configure`, keeping `AuctionsProcessedMessages`, `WalletsProcessedMessages`, `InventoryProcessedMessages`, `WarehousesProcessedMessages`, `BankingProcessedMessages`, `PawnshopProcessedMessages`, `CasinoProcessedMessages` and `ProfilesProcessedMessages`. Identity consumes no events and has no inbox.

A handler no longer runs the read-exactly-once ritual itself. It hands the event id and a change delegate to its repository's `ApplyOnceAsync`, a one-line forward to the shared [`InboxOperation`](../../../Backend/src/AuctionServer.Shared.Infrastructure/Inbox/InboxOperation.cs) extension on the module's `DbContext` ([ADR-012](../adr/012-apply-once-inbox.md)). The operation:

1. Returns early when `EventId` is already recorded; this read uses the caller's token.
2. Runs the delegate, which loads aggregates, applies domain changes and may return one reply `OutboxMessage`.
3. Adds the `ProcessedMessage` row plus the optional reply and saves everything in one `SaveChangesAsync(CancellationToken.None)`, so a cancelled request cannot interrupt a money or state change half-way.
4. When that save fails, re-reads the inbox and swallows the failure only when the `EventId` turns out recorded: a concurrent duplicate won the race, and the losing transaction rolled back whole, whichever unique index failed first. Every other database error propagates, and the delivery row retries.

| Handler | Module | Reply |
|---|---|---|
| `UserRegisteredEventHandler` | Wallets | none; no inbox, a duplicate throws `WalletAlreadyExistException`, which the handler swallows |
| `BidPlacedEventHandler` | Wallets | none |
| `FundsLockRequestedEventHandler` | Wallets | `FundsLockedEvent` or `FundsLockRejectedEvent` |
| `FundsUnlockRequestedEventHandler` | Wallets | none; a missing lock is a valid outcome |
| `AuctionFinishedEventHandler` | Wallets | `AuctionSettledEvent`; returns before the inbox when there is no winner |
| `ItemSoldToShopEventHandler` | Wallets | none |
| `WarehouseEntryLockRequestedEventHandler` | Wallets | `WarehouseEntryLockedEvent` or `WarehouseEntryLockRejectedEvent` |
| `WarehouseWonEventHandler` | Wallets | `WarehouseSettledEvent`, echoing the manifest for Inventory |
| `ItemLockedEventHandler` | Auctions | `AuctionActivatedEvent` |
| `ItemLockRejectedEventHandler` | Auctions | none |
| `FundsLockedEventHandler` | Auctions | `BidPlacedEvent`, or `FundsUnlockRequestedEvent` when the auction is no longer `Active` or the reply's `RequestId` does not match the pending bid |
| `FundsLockRejectedEventHandler` | Auctions | none |
| `UserRegisteredEventHandler` | Inventory | none; the starter pack |
| `ItemLockRequestedEventHandler` | Inventory | `ItemLockedEvent` or `ItemLockRejectedEvent` |
| `AuctionFinishedEventHandler` | Inventory | none; returns before the inbox when there is a winner, otherwise unlocks the item |
| `AuctionSettledEventHandler` | Inventory | none |
| `AuctionCancelledEventHandler` | Inventory | none; a missing lock is a valid outcome |
| `WarehouseStockRequestedEventHandler` | Inventory | `WarehouseStockedEvent` |
| `WarehouseSettledEventHandler` | Inventory | none; mints the manifest |
| `WarehouseStockedEventHandler` | Warehouses | none |
| `WarehouseEntryLockedEventHandler` | Warehouses | `FundsUnlockRequestedEvent` for an orphaned lock or a mismatched `RequestId` |
| `WarehouseEntryLockRejectedEventHandler` | Warehouses | none; a missing participant or a mismatched `RequestId` is a valid outcome |
| `LoanRequestedEventHandler` | Wallets | `LoanApprovedEvent` or `LoanRejectedEvent` |
| `LoanRepaymentRequestedEventHandler` | Wallets | `LoanRepaymentCollectedEvent`, always, even for a zero collection |
| `LoanApprovedEventHandler` | Banking | none |
| `LoanRejectedEventHandler` | Banking | none |
| `LoanRepaymentCollectedEventHandler` | Banking | none |
| `PawnshopPaymentRequestedEventHandler` | Wallets | `PawnshopPaymentCompletedEvent` or `PawnshopPaymentRejectedEvent` |
| `PawnshopPayoutEventHandler` | Wallets | none |
| `PawnshopStockRequestedEventHandler` | Inventory | `PawnshopStockedEvent` |
| `PawnshopItemWithdrawnEventHandler` | Inventory | none, it mints the withdrawn item |
| `PawnshopPaymentCompletedEventHandler` | Pawnshop | none |
| `PawnshopPaymentRejectedEventHandler` | Pawnshop | none |
| `PawnshopStockedEventHandler` | Pawnshop | none |
| `CasinoChipPurchaseRequestedEventHandler` | Wallets | `CasinoChipPurchaseCompletedEvent` or `CasinoChipPurchaseRejectedEvent` |
| `CasinoCashOutEventHandler` | Wallets | none |
| `CasinoChipPurchaseCompletedEventHandler` | Casino | none |
| `CasinoChipPurchaseRejectedEventHandler` | Casino | none; on an `Expired` purchase the reject is a silent no-op |
| `UserRegisteredEventHandler` | Profiles | none; the profile with the username snapshot |
| `PlayerLevelledUpEventHandler` | Profiles | none; applies the absolute level monotonically |

A lost duplicate race is the only database error the operation swallows. The Wallets request/reply handlers still catch the domain rules they answer for inside their delegates, turning them into rejection replies instead of retries (`InsufficientFundsException` and `LockAlreadyExistsException` in the funds and entry-fee locks), and `FundsUnlockRequestedEventHandler` swallows `LockNotFoundException`, because a missing lock is a valid refund outcome. Everything else propagates: a missing aggregate (`AuctionNotFoundException`, `UserWithThisIdDontHaveWallet`, `UserOrItemDoesntExistException`), an unanswered domain rule (`ItemNotLockedException`, `InvalidAuctionStateTransitionException`, `InvalidLoanStateTransitionException`, `InvalidShopStateTransitionException`, `InvalidPurchaseStateTransitionException`), a `DbUpdateConcurrencyException` and any unique violation of another index all reach the `DeliveryProcessor`, where they count as a failed attempt of that one recipient's delivery row. Before ADR-012 a repository treated every unique violation during the inbox save as a duplicate read, so a real conflict, such as a second active funds lock for the same auction, could be swallowed with the message marked delivered; now it propagates, surfaces through the domain path on a retry (the second funds lock becomes a rejection reply) or dead-letters with its reason recorded when the conflict persists. The intent is visible failure: a message that cannot be applied ends up dead with its reason recorded instead of being skipped.

## Publisher seam

[`IIntegrationEventPublisher`](../../../Backend/src/AuctionServer.Shared.Integration/Messaging/IIntegrationEventPublisher.cs) has one method, `PublishAsync(Guid messageId, string type, string content, CancellationToken token)`, and since the delivery split it means exactly "hand the message over for delivery". The host picks the transport from the fail-fast `Messaging` section (`InProcess` is the default) and resolves the interface to a chain of two decorators built once by the private `Decorate` method. The outer `PushEventPublisher` (ADR-016) waits for the inner hand-off to succeed, deserializes the row through `IntegrationEventTypes` and sends a nudge through `PushRoutes` (18 of the 38 event types have a route) to the `PushConnections` of the users concerned, logging and swallowing any routing failure because the outbox row is already on its way. The inner `InstrumentedEventPublisher` measures the hand-off on the `AuctionServer.Messaging` meter and delegates to the picked implementation ([`MessagingExtensions`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/MessagingExtensions.cs)). The in-process transport passes the call straight to `IIntegrationEventDispatcher.AcceptAsync`. The Rabbit transport publishes the message as a persistent one on the durable exchange `auctionserver.events` (metadata in the AMQP `MessageId` and `Type` properties, body equal to the raw event JSON) and returns only on the broker's publisher confirm, while the `RabbitDeliveryConsumer` background service consumes the queue with manual acks and feeds the same `AcceptAsync`, so both transports converge before delivery. The four public auction events (`AuctionActivatedEvent`, `BidPlacedEvent`, `AuctionFinishedEvent` and `AuctionCancelledEvent`, the host's `MarketEvents` set) additionally go out on the topic exchange `auctionserver.market`, with the event type name as the routing key and the same AMQP properties and body. Only the Rabbit transport does this, and the market bots ([bots/market-feed.md](../bots/market-feed.md)) consume that exchange (ADR-013). Deserialization through [`IntegrationEventTypes`](../../../Backend/src/AuctionServer.Shared.Integration/Messaging/IntegrationEventTypes.cs) and the handler calls happen later, in the `DeliveryProcessor` described above. `Deserialize` throws `NotSupportedException` for a type that is not in the registry and `JsonException` for an empty payload, and both land in `Errors` of the delivery row. MediatR's `IPublisher` is no longer on the publish path. `INotificationHandler<T>` stays in the modules as the handler convention the recipient map points at.

Replacing the in-process bus with a broker means one new `IIntegrationEventPublisher` implementation that sends `Type` and `Content` to the broker, plus a host-side consumer that calls the same `AcceptAsync` for incoming messages; the modules, their outboxes, the delivery pipeline and the inboxes stay as they are. Adding an event means adding a record to the right subject folder under `Events/`, one line to the `IntegrationEventTypes` registry and one entry in the recipient map; the producer builds the row with `OutboxMessage.From(theEvent)`, which stores the bare type name in `Type`, so the folder and namespace never reach the database.

## Event catalog

| Event | Payload (besides `EventId`) | Producer | Consumers |
|---|---|---|---|
| `UserRegisteredEvent` | `PublicUserId`, `Email`, `Username?` (a defaulted parameter, so payloads from before the field deserialize to null) | Identity `RegisterCommandHandler`, `RegisterBotCommandHandler` | Wallets, Inventory and Profiles `UserRegisteredEventHandler` |
| `ItemLockRequestedEvent` | `PublicAuctionId`, `PublicItemId`, `SellerUserId` | Auctions `CreateAuctionCommandHandler` | Inventory `ItemLockRequestedEventHandler` |
| `ItemLockedEvent` | `PublicAuctionId`, `PublicItemId`, `ItemName`, `ItemRarity`, `OfficialPrice` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockedEventHandler` |
| `ItemLockRejectedEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Inventory `ItemLockRequestedEventHandler` | Auctions `ItemLockRejectedEventHandler` |
| `AuctionActivatedEvent` | `PublicAuctionId`, `SellerUserId`, `PublicItemId`, `ItemName`, `ItemRarity`, `ItemOfficialPrice`, `CurrentPrice`, `EndsOn` | Auctions `ItemLockedEventHandler` | none in the recipient map; a push nudge (ADR-016) and the `auctionserver.market` exchange for the market bots |
| `BidPlacedEvent` | `PublicAuctionId`, `NewWinningUserId`, `PreviousWinningUserId?`, `NewPrice`, `PreviousPrice?` | Auctions `FundsLockedEventHandler` (the bid confirmation) | Wallets `BidPlacedEventHandler` |
| `AuctionFinishedEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId?`, `FinalPrice?` | Auctions `AuctionCloser` | Wallets and Inventory `AuctionFinishedEventHandler` |
| `AuctionCancelledEvent` | `PublicAuctionId`, `PublicItemId`, `Reason` | Auctions `AuctionCloser` | Inventory `AuctionCancelledEventHandler` |
| `AuctionSettledEvent` | `PublicAuctionId`, `SellerUserId`, `WinnerUserId`, `FinalPrice` | Wallets `AuctionFinishedEventHandler` | Inventory `AuctionSettledEventHandler` |
| `ItemSoldToShopEvent` | `PublicItemId`, `OwnerUserId`, `Price` | Inventory `SellItemToShopCommandHandler` | Wallets `ItemSoldToShopEventHandler` |
| `FundsLockRequestedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount` | Auctions `PlaceBidCommandHandler` | Wallets `FundsLockRequestedEventHandler` |
| `FundsLockedEvent` | `PublicAuctionId`, `BidderUserId`, `Amount`, `RequestId` (the request's `EventId`, defaulted) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockedEventHandler` |
| `FundsLockRejectedEvent` | `PublicAuctionId`, `BidderUserId`, `Reason`, `RequestId` (the request's `EventId`, defaulted) | Wallets `FundsLockRequestedEventHandler` | Auctions `FundsLockRejectedEventHandler` |
| `FundsUnlockRequestedEvent` | `PublicAuctionId`, `BidderUserId`; for warehouse refunds `PublicAuctionId` carries the warehouse id | Auctions `FundsLockedEventHandler` and `AuctionCloser` (for a timed-out pending bid); Warehouses `LeaveWarehouseWarCommandHandler`, `WarehouseEntryLockedEventHandler` and `WarehouseKeeper` | Wallets `FundsUnlockRequestedEventHandler` |
| `WarehouseStockRequestedEvent` | `PublicWarehouseId`, `Rarities` | Warehouses `WarehouseKeeper` | Inventory `WarehouseStockRequestedEventHandler` |
| `WarehouseStockedEvent` | `PublicWarehouseId`, `Stock` (list of `WarehouseStockItem`) | Inventory `WarehouseStockRequestedEventHandler` | Warehouses `WarehouseStockedEventHandler` |
| `WarehouseEntryLockRequestedEvent` | `PublicWarehouseId`, `UserId`, `Amount` | Warehouses `JoinWarehouseWarCommandHandler` | Wallets `WarehouseEntryLockRequestedEventHandler` |
| `WarehouseEntryLockedEvent` | `PublicWarehouseId`, `UserId`, `RequestId` (the request's `EventId`, defaulted) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockedEventHandler` |
| `WarehouseEntryLockRejectedEvent` | `PublicWarehouseId`, `UserId`, `Reason`, `RequestId` (the request's `EventId`, defaulted) | Wallets `WarehouseEntryLockRequestedEventHandler` | Warehouses `WarehouseEntryLockRejectedEventHandler` |
| `WarehouseWonEvent` | `PublicWarehouseId`, `WinnerUserId`, `FinalPrice`, `Stock` | Warehouses `WarehouseKeeper` | Wallets `WarehouseWonEventHandler` |
| `WarehouseSettledEvent` | `PublicWarehouseId`, `WinnerUserId`, `Stock` | Wallets `WarehouseWonEventHandler` | Inventory `WarehouseSettledEventHandler` |
| `LoanRequestedEvent` | `PublicLoanId`, `UserId`, `Principal`, `RequiredTurnover` | Banking `CreateLoanCommandHandler` | Wallets `LoanRequestedEventHandler` |
| `LoanApprovedEvent` | `PublicLoanId`, `UserId` | Wallets `LoanRequestedEventHandler` | Banking `LoanApprovedEventHandler` |
| `LoanRejectedEvent` | `PublicLoanId`, `UserId`, `Reason` | Wallets `LoanRequestedEventHandler` | Banking `LoanRejectedEventHandler` |
| `LoanRepaymentRequestedEvent` | `PublicLoanId`, `UserId`, `Amount` | Banking `BankKeeper`, `RepayLoanCommandHandler` | Wallets `LoanRepaymentRequestedEventHandler` |
| `LoanRepaymentCollectedEvent` | `PublicLoanId`, `UserId`, `AmountCollected` | Wallets `LoanRepaymentRequestedEventHandler` | Banking `LoanRepaymentCollectedEventHandler` |
| `PawnshopPaymentRequestedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Amount`, `RequiredTurnover` | Pawnshop `OpenPawnshopCommandHandler`, `BuyBotCommandHandler` | Wallets `PawnshopPaymentRequestedEventHandler` |
| `PawnshopPaymentCompletedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentCompletedEventHandler` |
| `PawnshopPaymentRejectedEvent` | `PublicPawnshopId`, `PaymentId`, `UserId`, `Reason` | Wallets `PawnshopPaymentRequestedEventHandler` | Pawnshop `PawnshopPaymentRejectedEventHandler` |
| `PawnshopStockRequestedEvent` | `PublicPawnshopId`, `Rarities` | Pawnshop `PawnshopKeeper` | Inventory `PawnshopStockRequestedEventHandler` |
| `PawnshopStockedEvent` | `PublicPawnshopId`, `RequestId`, `Stock` (list of `PawnshopStockItem`) | Inventory `PawnshopStockRequestedEventHandler` | Pawnshop `PawnshopStockedEventHandler` |
| `PawnshopPayoutEvent` | `PublicPawnshopId`, `UserId`, `Amount` | Pawnshop `PawnshopKeeper` | Wallets `PawnshopPayoutEventHandler` |
| `PawnshopItemWithdrawnEvent` | `PublicPawnshopId`, `PublicStockItemId`, `UserId`, `Name`, `Rarity`, `Price` | Pawnshop `WithdrawStockItemCommandHandler` | Inventory `PawnshopItemWithdrawnEventHandler` |
| `CasinoChipPurchaseRequestedEvent` | `PublicPurchaseId`, `UserId`, `Amount` | Casino `PurchaseChipsCommandHandler` | Wallets `CasinoChipPurchaseRequestedEventHandler` |
| `CasinoChipPurchaseCompletedEvent` | `PublicPurchaseId`, `UserId` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseCompletedEventHandler` |
| `CasinoChipPurchaseRejectedEvent` | `PublicPurchaseId`, `UserId`, `Reason` | Wallets `CasinoChipPurchaseRequestedEventHandler` | Casino `CasinoChipPurchaseRejectedEventHandler` |
| `CasinoCashOutEvent` | `UserId`, `Amount` | Casino `CashOutChipsCommandHandler` | Wallets `CasinoCashOutEventHandler` |
| `PlayerLevelledUpEvent` | `UserId`, `PreviousLevel`, `NewLevel`, `RewardAmount` | Wallets `WalletDbContext.SaveChangesAsync`, which drains the wallet's pending level-ups into outbox rows before the base save | Profiles `PlayerLevelledUpEventHandler` |

## Decisions

- The outbox entity and its processor live once in `AuctionServer.Shared.Infrastructure`, with each publishing module mapping its own table and running its own instance, and since 2026-11-01 the inbox entity and its apply-once operation live there too, with each consuming module keeping its own table; `Shared.Integration` stays a contracts-only assembly with no EF Core dependency (see [ADR-002](../adr/002-transactional-outbox-and-inbox.md), [ADR-010](../adr/010-shared-outbox-infrastructure.md) and [ADR-012](../adr/012-apply-once-inbox.md)). Profiles consumes without publishing and carries only the inbox table.
- The publisher is a seam with two transports; since 2026-11-01 transport and delivery are separate roles, recipients and their order live in the host's explicit map, and retries with dead letters live per recipient in the delivery store, which is why the RabbitMQ transport landed on 2026-11-04 without touching any module (see [ADR-003](../adr/003-in-process-event-bus-before-rabbitmq.md), [ADR-011](../adr/011-delivery-dispatcher.md) and [ADR-013](../adr/013-rabbitmq-transport.md)).
- Handlers let unexpected exceptions escape on purpose, so a message that cannot be applied becomes a dead row with its error history rather than a silent skip.

## Related documents

- [README.md](README.md) - backend overview, running, configuration, tests.
- [../ARCHITECTURE.md](../ARCHITECTURE.md) - the three auction flows as sequence diagrams.
- [auctions.md](auctions.md), [wallets.md](wallets.md), [inventory.md](inventory.md), [identity.md](identity.md), [warehouses.md](warehouses.md), [banking.md](banking.md), [pawnshop.md](pawnshop.md), [casino.md](casino.md) - producers and consumers per module.
- [../adr/002-transactional-outbox-and-inbox.md](../adr/002-transactional-outbox-and-inbox.md), [../adr/003-in-process-event-bus-before-rabbitmq.md](../adr/003-in-process-event-bus-before-rabbitmq.md), [../adr/011-delivery-dispatcher.md](../adr/011-delivery-dispatcher.md), [../adr/012-apply-once-inbox.md](../adr/012-apply-once-inbox.md) - the messaging ADRs.
