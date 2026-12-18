using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Funds;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class FundsLockRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(FundsLockRequestedEvent notification) =>
        new FundsLockRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenBalanceEqualsAmount_ShouldLockEverythingAndReplyLocked()
    {
        var auctionId = Guid.NewGuid();
        var wallet = _repository.Seed(100m);
        var notification = new FundsLockRequestedEvent(Guid.NewGuid(), auctionId, wallet.UserId, 100m);

        await HandleAsync(notification);

        Assert.Equal(0m, wallet.AvailableFunds);
        Assert.Equal(100m, wallet.LockedFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(FundsLockedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<FundsLockedEvent>(message.Content)!;
        Assert.Equal(notification.EventId, reply.RequestId);
        Assert.NotEqual(notification.EventId, reply.EventId);
    }

    [Fact]
    public async Task Handle_WhenAmountExceedsBalance_ShouldReplyRejectedWithDomainMessage()
    {
        var wallet = _repository.Seed(99.99m);
        var notification = new FundsLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 100m);

        await HandleAsync(notification);

        Assert.Empty(wallet.FundsLocks);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(FundsLockRejectedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<FundsLockRejectedEvent>(message.Content)!;
        Assert.Equal("Not enough funds on account", reply.Reason);
        Assert.Equal(notification.EventId, reply.RequestId);
        Assert.True(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenActiveLockForAuctionExists_ShouldReplyRejectedAndKeepFirstLock()
    {
        var auctionId = Guid.NewGuid();
        var wallet = _repository.Seed(300m);
        wallet.LockFunds(auctionId, 100m);

        await HandleAsync(new FundsLockRequestedEvent(Guid.NewGuid(), auctionId, wallet.UserId, 150m));

        Assert.Equal(100m, wallet.LockedFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(FundsLockRejectedEvent), message.Type);
    }

    [Fact]
    public async Task Handle_WhenAmountIsNotPositive_ShouldThrowInsteadOfReplying()
    {
        var wallet = _repository.Seed(300m);
        var notification = new FundsLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 0m);

        await Assert.ThrowsAsync<WalletExceptions.InvalidAmountException>(() => HandleAsync(notification));

        Assert.Empty(_repository.Outbox);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldLockAndReplyOnce()
    {
        var wallet = _repository.Seed(300m);
        var notification = new FundsLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 100m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(200m, wallet.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }
}
