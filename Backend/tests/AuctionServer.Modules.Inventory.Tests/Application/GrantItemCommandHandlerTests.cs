using AuctionServer.Modules.Inventory.Application.Command.GrantItem;
using AuctionServer.Modules.Inventory.Domain.Enums;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class GrantItemCommandHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    [Fact]
    public async Task Handle_ShouldStoreAvailableItemForOwnerAndReturnItsPublicId()
    {
        var ownerId = Guid.NewGuid();

        var id = await new GrantItemCommandHandler(_repository).Handle(
            new GrantItemCommand(ownerId, "Golden Idol", ItemRarity.Legendary), CancellationToken.None);

        var item = Assert.Single(_repository.Items);
        Assert.Equal(id, item.PublicItemId);
        Assert.Equal(ownerId, item.OwnerUserId);
        Assert.Equal("Golden Idol", item.Name);
        Assert.Equal(ItemRarity.Legendary, item.Rarity);
        Assert.Equal(ItemStatus.Available, item.Status);
        Assert.InRange(item.OfficialPrice, 10_000m, 99_999m);
    }

    [Fact]
    public async Task Handle_WhenCalledTwiceWithSameData_ShouldMintTwoDistinctItems()
    {
        var handler = new GrantItemCommandHandler(_repository);
        var command = new GrantItemCommand(Guid.NewGuid(), "Coin", ItemRarity.Common);

        var first = await handler.Handle(command, CancellationToken.None);
        var second = await handler.Handle(command, CancellationToken.None);

        Assert.NotEqual(first, second);
        Assert.Equal(2, _repository.Items.Count);
    }
}
