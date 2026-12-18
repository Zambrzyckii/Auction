using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Auctions;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class AuctionFinishedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(AuctionFinishedEvent notification) =>
        new AuctionFinishedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenAuctionHasWinner_ShouldMoveLockedAmountToSellerAndReplySettled()
    {
        var auctionId = Guid.NewGuid();
        var winner = _repository.Seed(500m);
        var seller = _repository.Seed();
        winner.LockFunds(auctionId, 200m);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, seller.UserId, winner.UserId, 200m);

        await HandleAsync(notification);

        Assert.Equal(0m, winner.LockedFunds);
        Assert.Equal(300m, winner.AvailableFunds);
        Assert.Equal(200m, seller.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(AuctionSettledEvent), message.Type);
        var settled = JsonSerializer.Deserialize<AuctionSettledEvent>(message.Content)!;
        Assert.Equal(auctionId, settled.PublicAuctionId);
        Assert.Equal(seller.UserId, settled.SellerUserId);
        Assert.Equal(winner.UserId, settled.WinnerUserId);
        Assert.Equal(200m, settled.FinalPrice);
    }

    [Fact]
    public async Task Handle_WhenSellerReceivesSettlement_ShouldCountItTowardTurnover()
    {
        var auctionId = Guid.NewGuid();
        var winner = _repository.Seed(500m);
        var seller = _repository.Seed();
        winner.LockFunds(auctionId, 200m);

        await HandleAsync(new AuctionFinishedEvent(Guid.NewGuid(), auctionId, seller.UserId, winner.UserId, 200m));

        Assert.Equal(200m, seller.LifetimeTurnover);
    }

    [Fact]
    public async Task Handle_WhenAuctionHasNoWinner_ShouldDoNothing()
    {
        var seller = _repository.Seed(100m);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), Guid.NewGuid(), seller.UserId, null, null);

        await HandleAsync(notification);

        Assert.Equal(0, _repository.ApplyOnceCalls);
        Assert.Empty(_repository.Outbox);
        Assert.Equal(100m, seller.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenWinnerIsPresentButFinalPriceIsMissing_ShouldDoNothing()
    {
        var auctionId = Guid.NewGuid();
        var winner = _repository.Seed(500m);
        var seller = _repository.Seed();
        winner.LockFunds(auctionId, 200m);

        await HandleAsync(new AuctionFinishedEvent(Guid.NewGuid(), auctionId, seller.UserId, winner.UserId, null));

        Assert.Equal(200m, winner.LockedFunds);
        Assert.Equal(0m, seller.AvailableFunds);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldSettleOnce()
    {
        var auctionId = Guid.NewGuid();
        var winner = _repository.Seed(500m);
        var seller = _repository.Seed();
        winner.LockFunds(auctionId, 200m);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, seller.UserId, winner.UserId, 200m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(200m, seller.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenWinnerHasNoActiveLock_ShouldThrowAndNotMarkProcessed()
    {
        var winner = _repository.Seed(500m);
        var seller = _repository.Seed();
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), Guid.NewGuid(), seller.UserId, winner.UserId, 200m);

        await Assert.ThrowsAsync<WalletExceptions.LockNotFoundException>(() => HandleAsync(notification));

        Assert.False(_repository.WasProcessed(notification.EventId));
        Assert.Empty(_repository.Outbox);
        Assert.Equal(0m, seller.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenSellerHasNoWallet_ShouldThrowAndLeaveWinnerLockActive()
    {
        var auctionId = Guid.NewGuid();
        var winner = _repository.Seed(500m);
        winner.LockFunds(auctionId, 200m);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, Guid.NewGuid(), winner.UserId, 200m);

        await Assert.ThrowsAsync<WalletExceptions.UserWithThisIdDontHaveWallet>(() => HandleAsync(notification));

        Assert.Equal(200m, winner.LockedFunds);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }
}
