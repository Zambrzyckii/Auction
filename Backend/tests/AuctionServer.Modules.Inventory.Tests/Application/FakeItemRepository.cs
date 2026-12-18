using AuctionServer.Modules.Inventory.Application.Interfaces;
using AuctionServer.Modules.Inventory.Domain.Entities;
using AuctionServer.Modules.Inventory.Domain.Enums;
using AuctionServer.Modules.Inventory.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Inventory.Tests.Application;

public sealed class FakeItemRepository : IItemRepository
{
    public List<Item> Items { get; } = [];
    public List<OutboxMessage> Outbox { get; } = [];
    public HashSet<Guid> ProcessedEventIds { get; } = [];

    public Task<Item> GetUserItemAsync(Guid ownerUserId, Guid publicItemId, CancellationToken token)
    {
        var item = Items.SingleOrDefault(i => i.OwnerUserId == ownerUserId && i.PublicItemId == publicItemId);
        return item is null
            ? Task.FromException<Item>(new InventoryException.UserOrItemDoesntExistException())
            : Task.FromResult(item);
    }

    public Task<List<Item>> GetUserSelectedItemsAsync(Guid ownerUserId, IReadOnlyList<Guid> publicItemIds, CancellationToken token)
    {
        var found = Items.Where(i => i.OwnerUserId == ownerUserId && publicItemIds.Contains(i.PublicItemId)).ToList();
        return found.Count != publicItemIds.Count
            ? Task.FromException<List<Item>>(new InventoryException.UserOrItemDoesntExistException())
            : Task.FromResult(found);
    }

    public Task<List<Item>> GetUserItemsReadOnlyAsync(Guid ownerUserId, CancellationToken token) =>
        Task.FromResult(Items
            .Where(i => i.OwnerUserId == ownerUserId && i.Status is not (ItemStatus.Consumed or ItemStatus.SoldToShop))
            .ToList());

    public Task AddItemAsync(Item item, CancellationToken token)
    {
        Items.Add(item);
        return Task.CompletedTask;
    }

    public Task AddItemsAsync(List<Item> items, CancellationToken token)
    {
        Items.AddRange(items);
        return Task.CompletedTask;
    }

    public void AddItems(List<Item> items) => Items.AddRange(items);

    public Task SaveAsync(CancellationToken token) => Task.CompletedTask;

    public Task SaveChangesWithOutboxAsync(OutboxMessage message, CancellationToken token)
    {
        Outbox.Add(message);
        return Task.CompletedTask;
    }

    public Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token) =>
        ApplyOnceAsync(eventId, async () =>
        {
            await change();
            return (OutboxMessage?)null;
        }, token);

    public async Task ApplyOnceAsync(Guid eventId, Func<Task<OutboxMessage?>> change, CancellationToken token)
    {
        if (ProcessedEventIds.Contains(eventId)) return;

        var reply = await change();
        ProcessedEventIds.Add(eventId);
        if (reply is not null) Outbox.Add(reply);
    }

    public Task<Item> GetItemLockedForAuctionAsync(Guid publicAuctionId, CancellationToken token)
    {
        var item = Items.SingleOrDefault(i => i.LockedForAuctionId == publicAuctionId);
        return item is null
            ? Task.FromException<Item>(new InventoryException.UserOrItemDoesntExistException())
            : Task.FromResult(item);
    }

    public Task<Item?> FindItemLockedForAuctionAsync(Guid publicAuctionId, CancellationToken token) =>
        Task.FromResult(Items.SingleOrDefault(i => i.LockedForAuctionId == publicAuctionId));
}
