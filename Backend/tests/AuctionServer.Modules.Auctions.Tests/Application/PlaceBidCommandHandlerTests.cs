using System.Text.Json;
using AuctionServer.Modules.Auctions.Application.Commands.PlaceBid;
using AuctionServer.Modules.Auctions.Domain.Entities;
using AuctionServer.Modules.Auctions.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Funds;

namespace AuctionServer.Modules.Auctions.Tests.Application;

public class PlaceBidCommandHandlerTests
{
    private readonly FakeAuctionRepository _repository = new();
    private readonly PlaceBidCommandHandler _handler;

    public PlaceBidCommandHandlerTests() => _handler = new PlaceBidCommandHandler(_repository);

    private Auction SeedActiveAuction(Guid? sellerId = null)
    {
        var auction = Auction.Create(sellerId ?? Guid.NewGuid(), Guid.NewGuid(), 10m, DateTime.UtcNow.AddMinutes(10));
        auction.Activate("Seeded Item", "Common", 10m);
        _repository.Seed(auction);
        return auction;
    }

    [Fact]
    public async Task Handle_WhenBidIsValid_ShouldRequestFundsLockWithEventIdEqualToPendingRequestId()
    {
        var auction = SeedActiveAuction();
        var bidderId = Guid.NewGuid();

        await _handler.Handle(new PlaceBidCommand(auction.PublicAuctionId, bidderId, 25m), CancellationToken.None);

        var outbox = Assert.Single(_repository.SavedOutbox);
        Assert.Equal(nameof(FundsLockRequestedEvent), outbox.Type);
        var lockRequested = JsonSerializer.Deserialize<FundsLockRequestedEvent>(outbox.Content)!;
        Assert.Equal(auction.PendingBidRequestId, lockRequested.EventId);
        Assert.Equal(outbox.Id, lockRequested.EventId);
        Assert.Equal(auction.PublicAuctionId, lockRequested.PublicAuctionId);
        Assert.Equal(bidderId, lockRequested.BidderUserId);
        Assert.Equal(25m, lockRequested.Amount);
    }

    [Fact]
    public async Task Handle_WhenBidIsValid_ShouldKeepBidPendingUntilFundsAreLocked()
    {
        var auction = SeedActiveAuction();
        var bidderId = Guid.NewGuid();

        await _handler.Handle(new PlaceBidCommand(auction.PublicAuctionId, bidderId, 25m), CancellationToken.None);

        Assert.Equal(bidderId, auction.PendingBidderId);
        Assert.Equal(25m, auction.PendingBidAmount);
        Assert.Null(auction.CurrentWinningUserId);
        Assert.Equal(10m, auction.CurrentPrice);
        Assert.Empty(_repository.AddedBids);
    }

    [Fact]
    public async Task Handle_WhenBidderIsSeller_ShouldThrowAndSaveNothing()
    {
        var sellerId = Guid.NewGuid();
        var auction = SeedActiveAuction(sellerId);

        await Assert.ThrowsAsync<AuctionExceptions.CannotBidOwnItemException>(() =>
            _handler.Handle(new PlaceBidCommand(auction.PublicAuctionId, sellerId, 25m), CancellationToken.None));

        Assert.Empty(_repository.SavedOutbox);
        Assert.Null(auction.PendingBidderId);
    }

    [Fact]
    public async Task Handle_WhenAnotherBidIsPending_ShouldThrowAndKeepFirstBid()
    {
        var auction = SeedActiveAuction();
        var firstBidderId = Guid.NewGuid();
        await _handler.Handle(new PlaceBidCommand(auction.PublicAuctionId, firstBidderId, 25m), CancellationToken.None);

        await Assert.ThrowsAsync<AuctionExceptions.BidInProgressException>(() =>
            _handler.Handle(new PlaceBidCommand(auction.PublicAuctionId, Guid.NewGuid(), 50m), CancellationToken.None));

        Assert.Single(_repository.SavedOutbox);
        Assert.Equal(firstBidderId, auction.PendingBidderId);
    }

    [Fact]
    public async Task Handle_WhenAuctionDoesNotExist_ShouldThrowAuctionNotFound()
    {
        var exception = await Assert.ThrowsAsync<AuctionExceptions.AuctionNotFoundException>(() =>
            _handler.Handle(new PlaceBidCommand(Guid.NewGuid(), Guid.NewGuid(), 25m), CancellationToken.None));

        Assert.Equal(404, exception.StatusCode);
        Assert.Empty(_repository.SavedOutbox);
    }
}
