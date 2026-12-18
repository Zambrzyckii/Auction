using System.Text.Json;
using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Shared.Integration.Events.Items;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class ItemLockRequestedEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Item Seed(Guid ownerId)
    {
        var item = Item.CreateWithPrice(ownerId, "Crown", ItemRarity.Legendary, 12_345m);
        _repository.Items.Add(item);
        return item;
    }

    private Task HandleAsync(ItemLockRequestedEvent notification) =>
        new ItemLockRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenItemIsAvailable_ShouldReplyWithItemSnapshot()
    {
        var sellerId = Guid.NewGuid();
        var item = Seed(sellerId);
        var request = new ItemLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), item.PublicItemId, sellerId);

        await HandleAsync(request);

        var reply = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(ItemLockedEvent), reply.Type);
        var locked = JsonSerializer.Deserialize<ItemLockedEvent>(reply.Content)!;
        Assert.Equal(request.PublicAuctionId, locked.PublicAuctionId);
        Assert.Equal("Crown", locked.ItemName);
        Assert.Equal("Legendary", locked.ItemRarity);
        Assert.Equal(12_345m, locked.OfficialPrice);
        Assert.Equal(request.PublicAuctionId, item.LockedForAuctionId);
    }

    [Fact]
    public async Task Handle_WhenItemDoesNotExist_ShouldReplyWithRejectionAndRecordEvent()
    {
        var request = new ItemLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());

        await HandleAsync(request);

        var reply = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(ItemLockRejectedEvent), reply.Type);
        var rejected = JsonSerializer.Deserialize<ItemLockRejectedEvent>(reply.Content)!;
        Assert.Equal(request.PublicAuctionId, rejected.PublicAuctionId);
        Assert.Equal(request.PublicItemId, rejected.PublicItemId);
        Assert.Contains(request.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenItemBelongsToSomeoneElse_ShouldRejectAndLeaveItemAvailable()
    {
        var item = Seed(Guid.NewGuid());
        var request = new ItemLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), item.PublicItemId, Guid.NewGuid());

        await HandleAsync(request);

        Assert.Equal(nameof(ItemLockRejectedEvent), Assert.Single(_repository.Outbox).Type);
        Assert.Equal(ItemStatus.Available, item.Status);
    }

    [Fact]
    public async Task Handle_WhenItemIsAlreadyLocked_ShouldRejectWithStatusInReasonAndKeepOriginalLock()
    {
        var sellerId = Guid.NewGuid();
        var item = Seed(sellerId);
        var firstAuctionId = Guid.NewGuid();
        item.LockForAuction(firstAuctionId);
        var request = new ItemLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), item.PublicItemId, sellerId);

        await HandleAsync(request);

        var reply = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(ItemLockRejectedEvent), reply.Type);
        var rejected = JsonSerializer.Deserialize<ItemLockRejectedEvent>(reply.Content)!;
        Assert.Contains(nameof(ItemStatus.LockedForAuction), rejected.Reason);
        Assert.Equal(firstAuctionId, item.LockedForAuctionId);
    }

    [Fact]
    public async Task Handle_WhenRequestIsDeliveredTwice_ShouldReplyOnlyOnce()
    {
        var sellerId = Guid.NewGuid();
        var item = Seed(sellerId);
        var request = new ItemLockRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), item.PublicItemId, sellerId);

        await HandleAsync(request);
        await HandleAsync(request);

        Assert.Single(_repository.Outbox);
    }
}
