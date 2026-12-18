using AuctionServer.Modules.Pawnshop.Application.Interfaces;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public sealed class FakePawnshopRepository : IPawnshopRepository
{
    private readonly HashSet<Guid> _processedEventIds = [];

    public List<Shop> Shops { get; } = [];
    public List<StockItem> StockItems { get; } = [];
    public List<StockItem> AddedStock { get; } = [];
    public List<OutboxMessage> Outbox { get; } = [];

    public Task<Shop> GetShopByPublicIdAsync(Guid publicPawnshopId, CancellationToken token) =>
        Task.FromResult(Shops.SingleOrDefault(s => s.PublicPawnshopId == publicPawnshopId)
                        ?? throw new PawnshopExceptions.PawnshopNotFoundException());

    public Task<Shop> GetLiveShopByUserIdAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Shops.SingleOrDefault(s => s.UserId == userId && s.Status != ShopStatus.Rejected)
                        ?? throw new PawnshopExceptions.PawnshopNotFoundException());

    public Task<Shop?> GetLatestShopByUserIdReadOnlyAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Shops.Where(s => s.UserId == userId).OrderByDescending(s => s.RequestedOn)
            .FirstOrDefault());

    public async Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token)
    {
        if (_processedEventIds.Add(eventId)) await change();
    }

    public Task SaveNewShopWithOutboxAsync(Shop shop, OutboxMessage outboxMessage, CancellationToken token)
    {
        Shops.Add(shop);
        Outbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public Task SaveChangesWithOutboxAsync(OutboxMessage outboxMessage, CancellationToken token)
    {
        Outbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public void AddStock(IReadOnlyList<StockItem> items) => AddedStock.AddRange(items);

    public Task<List<StockItem>> GetStockReadOnlyAsync(Guid publicPawnshopId, CancellationToken token) =>
        Task.FromResult(StockItems.Where(i => i.PublicPawnshopId == publicPawnshopId).ToList());

    public Task<StockItem> GetStockItemByPublicIdAsync(Guid publicStockItemId, CancellationToken token) =>
        Task.FromResult(StockItems.SingleOrDefault(i => i.PublicStockItemId == publicStockItemId)
                        ?? throw new PawnshopExceptions.StockItemNotFoundException());
}
