using AuctionServer.Modules.Auctions.Application.Interfaces.Persistence;
using AuctionServer.Modules.Auctions.Domain.Entities;
using AuctionServer.Modules.Auctions.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Auctions.Tests.Application;

internal sealed class FakeAuctionRepository : IAuctionRepository
{
    private readonly Dictionary<Guid, Auction> _auctions = [];

    public List<OutboxMessage> SavedOutbox { get; } = [];
    public List<Auction> CreatedAuctions { get; } = [];
    public List<Bid> AddedBids { get; } = [];
    public List<Guid> AppliedEventIds { get; } = [];

    public void Seed(Auction auction) => _auctions[auction.PublicAuctionId] = auction;

    public Task SaveChangesWithOutboxAsync(OutboxMessage outboxMessage, CancellationToken token)
    {
        SavedOutbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public Task<Auction> GetAuctionByIdAsync(Guid publicAuctionId, CancellationToken token) =>
        _auctions.TryGetValue(publicAuctionId, out var auction)
            ? Task.FromResult(auction)
            : throw new AuctionExceptions.AuctionNotFoundException(publicAuctionId);

    public Task CreateAuctionAsync(Auction auction, OutboxMessage outboxMessage, CancellationToken token)
    {
        CreatedAuctions.Add(auction);
        SavedOutbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public void AddBid(Bid bid) => AddedBids.Add(bid);

    public async Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token)
    {
        AppliedEventIds.Add(eventId);
        await change();
    }

    public async Task ApplyOnceAsync(Guid eventId, Func<Task<OutboxMessage?>> change, CancellationToken token)
    {
        AppliedEventIds.Add(eventId);
        var outbox = await change();
        if (outbox is not null) SavedOutbox.Add(outbox);
    }
}
