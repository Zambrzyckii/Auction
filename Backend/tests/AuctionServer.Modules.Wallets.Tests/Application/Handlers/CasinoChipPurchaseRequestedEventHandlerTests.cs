using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Casino;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class CasinoChipPurchaseRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(CasinoChipPurchaseRequestedEvent notification) =>
        new CasinoChipPurchaseRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenFundsSuffice_ShouldDebitAndReplyCompleted()
    {
        var wallet = _repository.Seed(500m);
        var purchaseId = Guid.NewGuid();

        await HandleAsync(new CasinoChipPurchaseRequestedEvent(Guid.NewGuid(), purchaseId, wallet.UserId, 500m));

        Assert.Equal(0m, wallet.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(CasinoChipPurchaseCompletedEvent), message.Type);
        Assert.Equal(purchaseId,
            JsonSerializer.Deserialize<CasinoChipPurchaseCompletedEvent>(message.Content)!.PublicPurchaseId);
    }

    [Fact]
    public async Task Handle_WhenFundsAreInsufficient_ShouldReplyRejectedWithoutDebit()
    {
        var wallet = _repository.Seed(100m);

        await HandleAsync(new CasinoChipPurchaseRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 150m));

        Assert.Equal(100m, wallet.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(CasinoChipPurchaseRejectedEvent), message.Type);
        Assert.Equal("Not enough funds on account",
            JsonSerializer.Deserialize<CasinoChipPurchaseRejectedEvent>(message.Content)!.Reason);
    }

    [Fact]
    public async Task Handle_WhenFundsAreLocked_ShouldNotSpendThemOnChips()
    {
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(Guid.NewGuid(), 400m);

        await HandleAsync(new CasinoChipPurchaseRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 200m));

        Assert.Equal(400m, wallet.LockedFunds);
        Assert.Equal(100m, wallet.AvailableFunds);
        Assert.Equal(nameof(CasinoChipPurchaseRejectedEvent), Assert.Single(_repository.Outbox).Type);
    }

    [Fact]
    public async Task Handle_WhenAmountIsNotPositive_ShouldThrowInsteadOfRejecting()
    {
        var wallet = _repository.Seed(500m);
        var notification = new CasinoChipPurchaseRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 0m);

        await Assert.ThrowsAsync<WalletExceptions.InvalidAmountException>(() => HandleAsync(notification));

        Assert.Empty(_repository.Outbox);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }
}
