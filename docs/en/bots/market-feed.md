# Market feed and market state

> English version. Polish 1:1 counterpart: [../../pl/bots/market-feed.md](../../pl/bots/market-feed.md)

The fleet sees the market through a stream of four auction events and a periodic listing, and it keeps the result in one shared in-memory state that every agent reads. This chapter covers the queue and the consumer, how a message becomes an event, the deduplication, `MarketState` with its resync and its change queues, and the `OutcomeLedger` that records how humans fared against the fleet. The publishing side of the feed is described in [messaging.md](../backend/messaging.md).

## Overview

| File | Role |
|---|---|
| [`feed/consumer.py`](../../../Bots/src/auction_bots/feed/consumer.py) | `FeedConsumer`, the queue declaration, the connection loop and `handle` |
| [`feed/events.py`](../../../Bots/src/auction_bots/feed/events.py) | the four event models and `parse_event` |
| [`feed/dedupe.py`](../../../Bots/src/auction_bots/feed/dedupe.py) | `RecentIds`, the window of seen message ids |
| [`market/state.py`](../../../Bots/src/auction_bots/market/state.py) | `MarketState`, `AuctionView` and `MarketChange` |
| [`market/ledger.py`](../../../Bots/src/auction_bots/market/ledger.py) | `Outcome`, `outcome_of` and `OutcomeLedger` |

## The queue

The host republishes the four public auction events to the topic exchange `auctionserver.market`, with the event type name as the routing key and the event id in the AMQP property `MessageId` ([`RabbitEventPublisher.cs`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs), the list is `MarketEvents.Published`). The fleet declares the exchange as durable and its own durable queue, named by the prefix `auctionserver.bots` followed directly by the key fingerprint, and binds the queue with the key `#`.

| Setting | Value | Effect |
|---|---|---|
| `message_ttl_ms` | 120000 | the broker drops a message that waited 2 minutes |
| `queue_expires_ms` | 900000 | the broker deletes the queue after 15 minutes without a consumer |
| `prefetch` | 50 | unacknowledged messages allowed in flight |

`FeedConsumer.run` connects with `aio_pika.connect_robust`, which reconnects on its own after a broker restart. The loop around it is the fleet's own backoff for a connection that cannot be made at all. It catches `AMQPError` and `OSError`, logs a warning, sleeps 1 second and doubles the sleep up to 30 seconds, and a successful declaration resets it to 1. The broker publishes only its management port on the host, so the process reaches AMQP over the Compose network, see [operations.md](operations.md).

## From a message to an event

[`FeedConsumer.handle`](../../../Bots/src/auction_bots/feed/consumer.py) takes the type name from the AMQP `type` property and falls back to the routing key. It then follows three rules.

1. `parse_event` returns `None` for a type that is not one of the four and for a body that fails validation, and the message is acknowledged and dropped.
2. The dedupe key is the `MessageId`, or the event id when the property is missing. `RecentIds.seen` is true when the id is in the window, and the message is acknowledged without being applied again.
3. Otherwise the event goes to `MarketState.apply` and the message is acknowledged.

`RecentIds` is an ordered dictionary of 10,000 ids. A repeat moves the id to the end, and the oldest id is dropped when the window overflows. Because parsing comes first, a message that fails validation never enters the window.

The event models inherit `PascalModel`, which maps the host's PascalCase JSON to snake_case fields, freezes the instance and ignores unknown fields.

| Event | Fields the fleet reads |
|---|---|
| `AuctionActivatedEvent` | the auction id, `seller_user_id`, `item_name`, `item_rarity`, `item_official_price`, `current_price`, `ends_on` |
| `BidPlacedEvent` | the auction id, `new_winning_user_id`, `new_price` and the optional previous winner and price |
| `AuctionFinishedEvent` | the auction id, `seller_user_id`, and `winner_user_id` and `final_price`, which are `None` when nobody won |
| `AuctionCancelledEvent` | the auction id, the item id and the `reason` |

The shapes match the catalog in [messaging.md](../backend/messaging.md#event-catalog).

## MarketState

`MarketState` keeps one `AuctionView` per auction, with the seller, the leader, the current and the official price, the rarity, the item name, `ends_on`, the number of human bids and the time of the last confirmed bid. Its `apply` method handles each event.

| Event | Effect on the state |
|---|---|
| activated | creates a full view with no leader and notifies `activated` |
| bid, view known | ignores the bid when `new_price` is not above the current price, otherwise stores price and leader |
| bid, view unknown | creates a partial view with the price and the leader and no seller, official price, rarity, name or end |
| finished | removes the view, records an outcome when outcomes are enabled and notifies `finished` |
| cancelled | removes the view and notifies `cancelled` |

For an accepted bid the state adds 1 to `human_bids` when the new leader is a human, sets `last_confirmed_at` from its clock and notifies `bid`. The agents use `human_bids` as the number of times a human took the lead, and `last_confirmed_at` to measure the saga latency of their own bids ([trading.md](trading.md)). A partial view has no official price, so no agent bids on it until a resync fills the missing fields.

## Resync and pruning

Every `resync_interval_s` (60 seconds) the resync loop in `run` calls `resync`, which fetches `GET /api/auctions?limit=100` through the client. For each auction in the answer it creates the view when it is missing, or fills the existing one. The fill sets the official price, the seller, the rarity and the name only when the view lacks them, always replaces `ends_on`, so the anti-sniping extension of an auction is picked up, and replaces the price and the leader only when the listed price is higher. Each listed auction produces one `resynced` change.

Afterwards the state deletes every view that is not in the answer and whose `ends_on` is known and more than `prune_after_s` (120 seconds) in the past. A view without `ends_on` is never pruned this way, and it leaves the state through a finished or cancelled event. A failed resync is logged and the loop goes on. The first resync runs before the agents start, and the ledger starts recording only after it.

Each agent calls `subscribe()` and gets its own `asyncio.Queue` of 256 changes. A change carries only the auction id and its kind. When a queue is full, the state drops the oldest change and adds the new one, so a slow agent loses old changes and never blocks the feed. Because each resync produces one change per listed auction, every agent reconsiders every listed auction once a minute, which gives bids and reactions that do not wait for an event.

## OutcomeLedger

When an auction finishes, [`outcome_of`](../../../Bots/src/auction_bots/market/ledger.py) decides whether it was a meeting between the fleet and a human. It needs a known view with an official price, a winner and a final price. It takes the seller from the view, or from the event when the view lacks it, and returns `None` when the winner and the seller are both humans or both bots. Otherwise the side is `human_bought` when the winner is a human and `human_sold` when the seller is.

The margin of an `Outcome` is how much the human gained relative to the official price.

| Side | Margin |
|---|---|
| `human_bought` | (official price - final price) / official price |
| `human_sold` | (final price - official price) / official price |
| `human_won_war` | (official price - final price) / official price |

A human who buys an item with an official price of 1000 for 850 has a margin of 0.15, which is the target of the director ([director.md](director.md)). `OutcomeLedger` is a bounded deque, `record` appends and `recent(n)` returns the last `n` outcomes. The watcher records the third side with the same dataclass, and its `auction_id` field then holds the warehouse id ([warehouse-wars.md](warehouse-wars.md)).

## Related documents

- [README.md](README.md) - the overview of the fleet.
- [accounts-and-gateway.md](accounts-and-gateway.md) - the registry behind `is_human` and the client that does the resync.
- [director.md](director.md) - how the ledger drives the generosity knob.
- [../backend/messaging.md](../backend/messaging.md) - the outbox and the event catalog behind the feed.
- [../adr/013-rabbitmq-transport.md](../adr/013-rabbitmq-transport.md) - the RabbitMQ transport.
