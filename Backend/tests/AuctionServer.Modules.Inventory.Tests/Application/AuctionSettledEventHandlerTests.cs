using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Modules.Inventory.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Auctions;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class AuctionSettledEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Item SeedLocked(Guid auctionId)
    {
        var item = Item.Create(Guid.NewGuid(), "Vase", ItemRarity.Rare);
        item.LockForAuction(auctionId);
        _repository.Items.Add(item);
        return item;
    }

    private Task HandleAsync(AuctionSettledEvent notification) =>
        new AuctionSettledEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenItemIsLocked_ShouldTransferItemToWinnerAndRecordEvent()
    {
        var auctionId = Guid.NewGuid();
        var winnerId = Guid.NewGuid();
        var item = SeedLocked(auctionId);
        var notification = new AuctionSettledEvent(Guid.NewGuid(), auctionId, item.OwnerUserId, winnerId, 120m);

        await HandleAsync(notification);

        Assert.Equal(winnerId, item.OwnerUserId);
        Assert.Equal(ItemStatus.Available, item.Status);
        Assert.Null(item.LockedForAuctionId);
        Assert.Contains(notification.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenNoItemIsLockedForAuction_ShouldThrowAndNotRecordEvent()
    {
        var notification = new AuctionSettledEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), 10m);

        await Assert.ThrowsAsync<InventoryException.UserOrItemDoesntExistException>(() => HandleAsync(notification));

        Assert.Empty(_repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldTransferOnlyOnce()
    {
        var auctionId = Guid.NewGuid();
        var item = SeedLocked(auctionId);
        var firstWinner = Guid.NewGuid();
        var eventId = Guid.NewGuid();

        await HandleAsync(new AuctionSettledEvent(eventId, auctionId, item.OwnerUserId, firstWinner, 50m));
        item.LockForAuction(auctionId);
        await HandleAsync(new AuctionSettledEvent(eventId, auctionId, item.OwnerUserId, Guid.NewGuid(), 50m));

        Assert.Equal(firstWinner, item.OwnerUserId);
        Assert.Equal(ItemStatus.LockedForAuction, item.Status);
    }
}
