using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Modules.Inventory.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Auctions;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class AuctionFinishedEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Item SeedLocked(Guid auctionId)
    {
        var item = Item.Create(Guid.NewGuid(), "Lamp", ItemRarity.Common);
        item.LockForAuction(auctionId);
        _repository.Items.Add(item);
        return item;
    }

    private Task HandleAsync(AuctionFinishedEvent notification) =>
        new AuctionFinishedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenAuctionHasWinner_ShouldLeaveItemLockedAndSkipInbox()
    {
        var auctionId = Guid.NewGuid();
        var item = SeedLocked(auctionId);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, item.OwnerUserId, Guid.NewGuid(), 99m);

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.LockedForAuction, item.Status);
        Assert.Equal(auctionId, item.LockedForAuctionId);
        Assert.Empty(_repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenAuctionHasNoWinner_ShouldUnlockItemAndRecordEvent()
    {
        var auctionId = Guid.NewGuid();
        var item = SeedLocked(auctionId);
        var ownerId = item.OwnerUserId;
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, ownerId, null, null);

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.Available, item.Status);
        Assert.Null(item.LockedForAuctionId);
        Assert.Equal(ownerId, item.OwnerUserId);
        Assert.Contains(notification.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenAuctionHasNoWinnerAndNothingIsLocked_ShouldThrowAndNotRecordEvent()
    {
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), null, null);

        await Assert.ThrowsAsync<InventoryException.UserOrItemDoesntExistException>(() => HandleAsync(notification));

        Assert.Empty(_repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenNoWinnerEventIsDeliveredTwice_ShouldNotUnlockAgain()
    {
        var auctionId = Guid.NewGuid();
        var item = SeedLocked(auctionId);
        var notification = new AuctionFinishedEvent(Guid.NewGuid(), auctionId, item.OwnerUserId, null, null);
        await HandleAsync(notification);
        item.LockForAuction(auctionId);

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.LockedForAuction, item.Status);
    }
}
