using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Shared.Integration.Events.Auctions;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class AuctionCancelledEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Task HandleAsync(AuctionCancelledEvent notification) =>
        new AuctionCancelledEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenItemIsLockedForAuction_ShouldUnlockItemAndRecordEvent()
    {
        var auctionId = Guid.NewGuid();
        var item = Item.Create(Guid.NewGuid(), "Clock", ItemRarity.Epic);
        item.LockForAuction(auctionId);
        _repository.Items.Add(item);
        var notification = new AuctionCancelledEvent(Guid.NewGuid(), auctionId, item.PublicItemId, "Pending too long");

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.Available, item.Status);
        Assert.Null(item.LockedForAuctionId);
        Assert.Contains(notification.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenNothingIsLockedForAuction_ShouldNotThrowAndStillRecordEvent()
    {
        var other = Item.Create(Guid.NewGuid(), "Unrelated", ItemRarity.Common);
        other.LockForAuction(Guid.NewGuid());
        _repository.Items.Add(other);
        var notification = new AuctionCancelledEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "Item lock rejected");

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.LockedForAuction, other.Status);
        Assert.Contains(notification.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldNotUnlockSecondLock()
    {
        var auctionId = Guid.NewGuid();
        var item = Item.Create(Guid.NewGuid(), "Clock", ItemRarity.Epic);
        item.LockForAuction(auctionId);
        _repository.Items.Add(item);
        var notification = new AuctionCancelledEvent(Guid.NewGuid(), auctionId, item.PublicItemId, "Cancelled");
        await HandleAsync(notification);
        item.LockForAuction(auctionId);

        await HandleAsync(notification);

        Assert.Equal(ItemStatus.LockedForAuction, item.Status);
    }
}
