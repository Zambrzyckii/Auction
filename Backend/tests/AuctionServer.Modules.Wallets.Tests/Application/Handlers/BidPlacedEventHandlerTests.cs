using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Enums;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Auctions;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class BidPlacedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(BidPlacedEvent notification) =>
        new BidPlacedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenThereWasPreviousLeader_ShouldReleaseTheirLock()
    {
        var auctionId = Guid.NewGuid();
        var previous = _repository.Seed(300m);
        var current = _repository.Seed(300m);
        previous.LockFunds(auctionId, 100m);
        var notification = new BidPlacedEvent(Guid.NewGuid(), auctionId, current.UserId, previous.UserId, 150m, 100m);

        await HandleAsync(notification);

        Assert.Equal(300m, previous.AvailableFunds);
        Assert.Equal(0m, previous.LockedFunds);
        Assert.Equal(FundsLockStatus.Released, Assert.Single(previous.FundsLocks).Status);
        Assert.Equal(300m, current.AvailableFunds);
        Assert.True(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenThereWasNoPreviousLeader_ShouldOnlyRecordTheEvent()
    {
        var current = _repository.Seed(300m);
        var notification = new BidPlacedEvent(Guid.NewGuid(), Guid.NewGuid(), current.UserId, null, 100m, null);

        await HandleAsync(notification);

        Assert.True(_repository.WasProcessed(notification.EventId));
        Assert.Equal(300m, current.AvailableFunds);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldReleaseOnlyOnce()
    {
        var auctionId = Guid.NewGuid();
        var previous = _repository.Seed(300m);
        previous.LockFunds(auctionId, 100m);
        var notification = new BidPlacedEvent(Guid.NewGuid(), auctionId, Guid.NewGuid(), previous.UserId, 150m, 100m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(300m, previous.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenPreviousLeaderHasNoActiveLock_ShouldThrowAndNotMarkProcessed()
    {
        var previous = _repository.Seed(300m);
        var notification = new BidPlacedEvent(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), previous.UserId, 150m, 100m);

        await Assert.ThrowsAsync<WalletExceptions.LockNotFoundException>(() => HandleAsync(notification));

        Assert.False(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenPreviousLeaderHasLocksOnOtherAuctions_ShouldReleaseOnlyThisAuction()
    {
        var auctionId = Guid.NewGuid();
        var otherAuctionId = Guid.NewGuid();
        var previous = _repository.Seed(300m);
        previous.LockFunds(auctionId, 100m);
        previous.LockFunds(otherAuctionId, 50m);

        await HandleAsync(new BidPlacedEvent(
            Guid.NewGuid(), auctionId, Guid.NewGuid(), previous.UserId, 150m, 100m));

        Assert.Equal(50m, previous.LockedFunds);
        Assert.Equal(250m, previous.AvailableFunds);
    }
}
