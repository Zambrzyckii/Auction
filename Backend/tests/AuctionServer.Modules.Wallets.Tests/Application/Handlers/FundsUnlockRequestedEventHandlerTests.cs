using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Enums;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Funds;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class FundsUnlockRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(FundsUnlockRequestedEvent notification) =>
        new FundsUnlockRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenLockIsActive_ShouldReleaseFundsAndStayQuiet()
    {
        var auctionId = Guid.NewGuid();
        var wallet = _repository.Seed(200m);
        wallet.LockFunds(auctionId, 80m);

        await HandleAsync(new FundsUnlockRequestedEvent(Guid.NewGuid(), auctionId, wallet.UserId));

        Assert.Equal(200m, wallet.AvailableFunds);
        Assert.Equal(0m, wallet.LockedFunds);
        Assert.Equal(FundsLockStatus.Released, Assert.Single(wallet.FundsLocks).Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenLockIsMissing_ShouldSwallowItAndMarkEventProcessed()
    {
        var wallet = _repository.Seed(200m);
        var notification = new FundsUnlockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId);

        await HandleAsync(notification);

        Assert.True(_repository.WasProcessed(notification.EventId));
        Assert.Equal(200m, wallet.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenLockWasAlreadyReleased_ShouldNotRefundTwice()
    {
        var auctionId = Guid.NewGuid();
        var wallet = _repository.Seed(200m);
        wallet.LockFunds(auctionId, 80m);

        await HandleAsync(new FundsUnlockRequestedEvent(Guid.NewGuid(), auctionId, wallet.UserId));
        await HandleAsync(new FundsUnlockRequestedEvent(Guid.NewGuid(), auctionId, wallet.UserId));

        Assert.Equal(200m, wallet.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenWalletDoesNotExist_ShouldThrow()
    {
        var notification = new FundsUnlockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());

        await Assert.ThrowsAsync<WalletExceptions.UserWithThisIdDontHaveWallet>(() => HandleAsync(notification));

        Assert.False(_repository.WasProcessed(notification.EventId));
    }
}
