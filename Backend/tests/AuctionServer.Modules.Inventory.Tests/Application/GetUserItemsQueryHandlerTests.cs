using AuctionServer.Modules.Inventory.Application.Queries.GetUserItemsQuery;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class GetUserItemsQueryHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Task<List<UserItemsDto>> HandleAsync(Guid ownerId) =>
        new GetUserItemsQueryHandler(_repository).Handle(new GetUserItemsQuery(ownerId), CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldMapItemFieldsToDto()
    {
        var ownerId = Guid.NewGuid();
        var item = Item.CreateWithPrice(ownerId, "Shield", ItemRarity.Epic, 4_200m);
        item.LockForAuction(Guid.NewGuid());
        _repository.Items.Add(item);

        var dto = Assert.Single(await HandleAsync(ownerId));

        Assert.Equal(new UserItemsDto(item.PublicItemId, "Shield", ItemRarity.Epic, ItemStatus.LockedForAuction, 4_200m), dto);
    }

    [Fact]
    public async Task Handle_WhenOwnerHasNoItems_ShouldReturnEmptyList()
    {
        var result = await HandleAsync(Guid.NewGuid());

        Assert.Empty(result);
    }

    [Fact]
    public async Task Handle_ShouldReturnOneDtoPerItemKeepingRepositoryOrder()
    {
        var ownerId = Guid.NewGuid();
        var items = new[] { "A", "B", "C" }.Select(name => Item.Create(ownerId, name, ItemRarity.Common)).ToList();
        _repository.Items.AddRange(items);

        var result = await HandleAsync(ownerId);

        Assert.Equal(items.Select(i => i.PublicItemId), result.Select(d => d.PublicItemId));
    }
}
