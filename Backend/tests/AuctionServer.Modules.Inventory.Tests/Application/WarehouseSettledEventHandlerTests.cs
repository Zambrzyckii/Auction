using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Shared.Integration.Events.Warehouses;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class WarehouseSettledEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Task HandleAsync(WarehouseSettledEvent notification) =>
        new WarehouseSettledEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldMintManifestForWinnerAtQuotedPrices()
    {
        var winnerId = Guid.NewGuid();
        var stock = new List<WarehouseStockItem>
        {
            new("Warehouse Common Find", "Common", 42m),
            new("Warehouse Epic Find", "Epic", 7_777m)
        };

        await HandleAsync(new WarehouseSettledEvent(Guid.NewGuid(), Guid.NewGuid(), winnerId, stock));

        Assert.Equal(2, _repository.Items.Count);
        Assert.All(_repository.Items, i => Assert.Equal(winnerId, i.OwnerUserId));
        Assert.Contains(_repository.Items, i => i.Rarity == ItemRarity.Common && i.OfficialPrice == 42m);
        Assert.Contains(_repository.Items, i => i.Rarity == ItemRarity.Epic && i.OfficialPrice == 7_777m);
    }

    [Fact]
    public async Task Handle_WhenManifestContainsUnknownRarity_ShouldThrowAndMintNothing()
    {
        var stock = new List<WarehouseStockItem> { new("Odd", "Mythic", 10m) };
        var notification = new WarehouseSettledEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), stock);

        await Assert.ThrowsAsync<ArgumentException>(() => HandleAsync(notification));

        Assert.Empty(_repository.Items);
        Assert.Empty(_repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldMintOnce()
    {
        var stock = new List<WarehouseStockItem> { new("Warehouse Rare Find", "Rare", 300m) };
        var notification = new WarehouseSettledEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), stock);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Single(_repository.Items);
    }
}
