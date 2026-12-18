using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Enums;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Warehouses;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class WarehouseWonEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(WarehouseWonEvent notification) =>
        new WarehouseWonEventHandler(_repository).Handle(notification, CancellationToken.None);

    private static readonly WarehouseStockItem[] Stock =
        [new("Rusty key", "Common", 5m), new("Gold watch", "Rare", 90m)];

    [Fact]
    public async Task Handle_WhenFinalPriceIsBelowLock_ShouldBurnPriceRefundChangeAndReplySettled()
    {
        var warehouseId = Guid.NewGuid();
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(warehouseId, 300m);

        await HandleAsync(new WarehouseWonEvent(Guid.NewGuid(), warehouseId, wallet.UserId, 220m, Stock));

        Assert.Equal(280m, wallet.AvailableFunds);
        Assert.Equal(0m, wallet.LockedFunds);
        Assert.Equal(FundsLockStatus.Consumed, Assert.Single(wallet.FundsLocks).Status);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(WarehouseSettledEvent), message.Type);
        var reply = JsonSerializer.Deserialize<WarehouseSettledEvent>(message.Content)!;
        Assert.Equal(warehouseId, reply.PublicWarehouseId);
        Assert.Equal(wallet.UserId, reply.WinnerUserId);
        Assert.Equal(["Rusty key", "Gold watch"], reply.Stock.Select(s => s.Name));
    }

    [Fact]
    public async Task Handle_WhenFinalPriceExceedsLock_ShouldThrowAndKeepLockActive()
    {
        var warehouseId = Guid.NewGuid();
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(warehouseId, 300m);
        var notification = new WarehouseWonEvent(Guid.NewGuid(), warehouseId, wallet.UserId, 301m, Stock);

        await Assert.ThrowsAsync<WalletExceptions.InvalidAmountException>(() => HandleAsync(notification));

        Assert.Equal(300m, wallet.LockedFunds);
        Assert.Empty(_repository.Outbox);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenWinnerHasNoLock_ShouldThrowLockNotFound()
    {
        var wallet = _repository.Seed(500m);
        var notification = new WarehouseWonEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 100m, Stock);

        await Assert.ThrowsAsync<WalletExceptions.LockNotFoundException>(() => HandleAsync(notification));

        Assert.Equal(500m, wallet.AvailableFunds);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldChargeOnce()
    {
        var warehouseId = Guid.NewGuid();
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(warehouseId, 300m);
        var notification = new WarehouseWonEvent(Guid.NewGuid(), warehouseId, wallet.UserId, 300m, Stock);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(200m, wallet.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }
}
