using AuctionServer.Shared.Infrastructure.Signals;
using Microsoft.EntityFrameworkCore;

namespace AuctionServer.Shared.Infrastructure.Outbox;

public sealed class OutboxWakeSignal<TContext> : WakeSignal where TContext : DbContext;
