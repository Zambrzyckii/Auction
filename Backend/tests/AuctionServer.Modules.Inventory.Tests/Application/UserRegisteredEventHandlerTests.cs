using AuctionServer.Modules.Inventory.Application.Handlers;
using AuctionServer.Modules.Inventory.Application.Options;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Shared.Integration.Events.Users;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public class UserRegisteredEventHandlerTests
{
    private readonly FakeItemRepository _repository = new();

    private Task HandleAsync(UserRegisteredEvent notification, params StarterItemDefinition[] starterItems) =>
        new UserRegisteredEventHandler(_repository, new InventoryOptions(starterItems)).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldGrantEveryConfiguredStarterItemToNewUser()
    {
        var userId = Guid.NewGuid();

        await HandleAsync(
            new UserRegisteredEvent(Guid.NewGuid(), userId, "a@test.com"),
            new StarterItemDefinition("Wooden Sword", ItemRarity.Common),
            new StarterItemDefinition("Silver Ring", ItemRarity.Rare));

        Assert.Equal(2, _repository.Items.Count);
        Assert.All(_repository.Items, i =>
        {
            Assert.Equal(userId, i.OwnerUserId);
            Assert.Equal(ItemStatus.Available, i.Status);
        });
        Assert.Contains(_repository.Items, i => i.Name == "Wooden Sword" && i.Rarity == ItemRarity.Common);
        Assert.Contains(_repository.Items, i => i.Name == "Silver Ring" && i.Rarity == ItemRarity.Rare);
    }

    [Fact]
    public async Task Handle_WhenNoStarterItemsConfigured_ShouldGrantNothingButRecordEvent()
    {
        var notification = new UserRegisteredEvent(Guid.NewGuid(), Guid.NewGuid(), "a@test.com");

        await HandleAsync(notification);

        Assert.Empty(_repository.Items);
        Assert.Contains(notification.EventId, _repository.ProcessedEventIds);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldGrantStarterPackOnce()
    {
        var notification = new UserRegisteredEvent(Guid.NewGuid(), Guid.NewGuid(), "a@test.com");
        var pack = new StarterItemDefinition("Coin", ItemRarity.Common);

        await HandleAsync(notification, pack);
        await HandleAsync(notification, pack);

        Assert.Single(_repository.Items);
    }
}
