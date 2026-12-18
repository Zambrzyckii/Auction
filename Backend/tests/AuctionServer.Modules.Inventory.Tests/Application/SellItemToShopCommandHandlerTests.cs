using System.Text.Json;
using AuctionServer.Modules.Inventory.Application.Command.SellItemToShop;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Modules.Inventory.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Items;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class SellItemToShopCommandHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Item Seed(Guid ownerId)
    {
        var item = Item.CreateWithPrice(ownerId, "Sword", ItemRarity.Rare, 250m);
        _repository.Items.Add(item);
        return item;
    }

    private Task HandleAsync(Guid ownerId, Guid itemId) =>
        new SellItemToShopCommandHandler(_repository).Handle(new SellItemToShopCommand(ownerId, itemId), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenItemIsAvailable_ShouldMarkItemAsSoldToShop()
    {
        var ownerId = Guid.NewGuid();
        var item = Seed(ownerId);

        await HandleAsync(ownerId, item.PublicItemId);

        Assert.Equal(ItemStatus.SoldToShop, item.Status);
    }

    [Fact]
    public async Task Handle_WhenItemIsAvailable_ShouldStoreItemSoldToShopEventWithOfficialPrice()
    {
        var ownerId = Guid.NewGuid();
        var item = Seed(ownerId);

        await HandleAsync(ownerId, item.PublicItemId);

        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(ItemSoldToShopEvent), message.Type);
        var sold = JsonSerializer.Deserialize<ItemSoldToShopEvent>(message.Content);
        Assert.NotNull(sold);
        Assert.Equal(message.Id, sold.EventId);
        Assert.Equal(item.PublicItemId, sold.PublicItemId);
        Assert.Equal(ownerId, sold.OwnerUserId);
        Assert.Equal(250m, sold.Price);
    }

    [Fact]
    public async Task Handle_WhenItemDoesNotExist_ShouldThrowAndStoreNothing()
    {
        await Assert.ThrowsAsync<InventoryException.UserOrItemDoesntExistException>(
            () => HandleAsync(Guid.NewGuid(), Guid.NewGuid()));

        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenItemBelongsToSomeoneElse_ShouldThrowAndLeaveItemAvailable()
    {
        var item = Seed(Guid.NewGuid());

        await Assert.ThrowsAsync<InventoryException.UserOrItemDoesntExistException>(
            () => HandleAsync(Guid.NewGuid(), item.PublicItemId));

        Assert.Equal(ItemStatus.Available, item.Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenItemIsLockedForAuction_ShouldThrowAndStoreNothing()
    {
        var ownerId = Guid.NewGuid();
        var item = Seed(ownerId);
        item.LockForAuction(Guid.NewGuid());

        await Assert.ThrowsAsync<InventoryException.ItemNotAvailableException>(
            () => HandleAsync(ownerId, item.PublicItemId));

        Assert.Equal(ItemStatus.LockedForAuction, item.Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenItemWasAlreadySold_ShouldNotPublishSecondEvent()
    {
        var ownerId = Guid.NewGuid();
        var item = Seed(ownerId);
        await HandleAsync(ownerId, item.PublicItemId);

        await Assert.ThrowsAsync<InventoryException.ItemNotAvailableException>(
            () => HandleAsync(ownerId, item.PublicItemId));

        Assert.Single(_repository.Outbox);
    }
}
