using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Warehouses;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class WarehouseEntryLockRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(WarehouseEntryLockRequestedEvent notification) =>
        new WarehouseEntryLockRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenFundsSuffice_ShouldLockAndReplyLockedEchoingRequestId()
    {
        var warehouseId = Guid.NewGuid();
        var wallet = _repository.Seed(500m);
        var notification = new WarehouseEntryLockRequestedEvent(Guid.NewGuid(), warehouseId, wallet.UserId, 500m);

        await HandleAsync(notification);

        Assert.Equal(0m, wallet.AvailableFunds);
        Assert.Equal(500m, wallet.LockedFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(WarehouseEntryLockedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<WarehouseEntryLockedEvent>(message.Content)!;
        Assert.Equal(warehouseId, reply.PublicWarehouseId);
        Assert.Equal(notification.EventId, reply.RequestId);
    }

    [Fact]
    public async Task Handle_WhenFundsAreInsufficient_ShouldReplyRejectedWithReason()
    {
        var wallet = _repository.Seed(100m);
        var notification = new WarehouseEntryLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 500m);

        await HandleAsync(notification);

        Assert.Empty(wallet.FundsLocks);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(WarehouseEntryLockRejectedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<WarehouseEntryLockRejectedEvent>(message.Content)!;
        Assert.Equal("Not enough funds on account", reply.Reason);
        Assert.Equal(notification.EventId, reply.RequestId);
    }

    [Fact]
    public async Task Handle_WhenPlayerAlreadyHoldsLockForWarehouse_ShouldReplyRejected()
    {
        var warehouseId = Guid.NewGuid();
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(warehouseId, 100m);

        await HandleAsync(new WarehouseEntryLockRequestedEvent(Guid.NewGuid(), warehouseId, wallet.UserId, 100m));

        Assert.Equal(100m, wallet.LockedFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(WarehouseEntryLockRejectedEvent), message.Type);
    }

    [Fact]
    public async Task Handle_WhenAmountIsNotPositive_ShouldThrowWithoutReply()
    {
        var wallet = _repository.Seed(500m);
        var notification = new WarehouseEntryLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, -5m);

        await Assert.ThrowsAsync<WalletExceptions.InvalidAmountException>(() => HandleAsync(notification));

        Assert.Empty(_repository.Outbox);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }
}
