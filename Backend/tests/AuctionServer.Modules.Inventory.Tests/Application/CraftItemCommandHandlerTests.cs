using AuctionServer.Modules.Inventory.Application.Command.CraftItem;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Modules.Inventory.Domain.Exceptions;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class CraftItemCommandHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private List<Item> Seed(Guid ownerId, ItemRarity rarity, int count = 3)
    {
        var items = Enumerable.Range(0, count).Select(_ => Item.Create(ownerId, "Ingredient", rarity)).ToList();
        _repository.Items.AddRange(items);
        return items;
    }

    private Task<Guid> HandleAsync(Guid ownerId, IEnumerable<Item> ingredients) =>
        new CraftItemCommandHandler(_repository).Handle(
            new CraftItemCommand(ownerId, ingredients.Select(i => i.PublicItemId).ToList()), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenIngredientsValid_ShouldStoreCraftedItemOfNextRarityForOwner()
    {
        var ownerId = Guid.NewGuid();
        var ingredients = Seed(ownerId, ItemRarity.Common);

        var craftedId = await HandleAsync(ownerId, ingredients);

        var crafted = Assert.Single(_repository.Items, i => i.PublicItemId == craftedId);
        Assert.Equal(ownerId, crafted.OwnerUserId);
        Assert.Equal(ItemRarity.Rare, crafted.Rarity);
        Assert.Equal(ItemStatus.Available, crafted.Status);
    }

    [Fact]
    public async Task Handle_WhenIngredientsValid_ShouldConsumeAllIngredients()
    {
        var ownerId = Guid.NewGuid();
        var ingredients = Seed(ownerId, ItemRarity.Epic);

        await HandleAsync(ownerId, ingredients);

        Assert.All(ingredients, i => Assert.Equal(ItemStatus.Consumed, i.Status));
    }

    [Fact]
    public async Task Handle_WhenIngredientBelongsToSomeoneElse_ShouldThrowAndNotCraft()
    {
        var ownerId = Guid.NewGuid();
        var own = Seed(ownerId, ItemRarity.Common, 2);
        var foreign = Seed(Guid.NewGuid(), ItemRarity.Common, 1);

        await Assert.ThrowsAsync<InventoryException.UserOrItemDoesntExistException>(
            () => HandleAsync(ownerId, own.Concat(foreign)));

        Assert.Equal(3, _repository.Items.Count);
        Assert.All(_repository.Items, i => Assert.Equal(ItemStatus.Available, i.Status));
    }

    [Fact]
    public async Task Handle_WhenIngredientIsLocked_ShouldThrowAndNotAddCraftedItem()
    {
        var ownerId = Guid.NewGuid();
        var ingredients = Seed(ownerId, ItemRarity.Common);
        ingredients[1].LockForAuction(Guid.NewGuid());

        await Assert.ThrowsAsync<InventoryException.ItemNotAvailableException>(() => HandleAsync(ownerId, ingredients));

        Assert.Equal(3, _repository.Items.Count);
    }

    [Fact]
    public async Task Handle_WhenIngredientRaritiesDiffer_ShouldThrowAndLeaveIngredientsUntouched()
    {
        var ownerId = Guid.NewGuid();
        var ingredients = Seed(ownerId, ItemRarity.Common, 2).Concat(Seed(ownerId, ItemRarity.Rare, 1)).ToList();

        await Assert.ThrowsAsync<InventoryException.IngredientsRarityMismatchException>(() => HandleAsync(ownerId, ingredients));

        Assert.All(ingredients, i => Assert.Equal(ItemStatus.Available, i.Status));
        Assert.Equal(3, _repository.Items.Count);
    }
}
