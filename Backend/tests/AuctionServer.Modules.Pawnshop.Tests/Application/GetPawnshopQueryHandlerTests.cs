using AuctionServer.Modules.Pawnshop.Application.Queries.GetPawnshop;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class GetPawnshopQueryHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 15, 12, 0, 0, DateTimeKind.Utc);
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    private readonly FakePawnshopRepository _repository = new();

    private static Shop ActiveShop(Guid userId, DateTime requestedOn)
    {
        var shop = Shop.Open(userId, requestedOn);
        shop.CompletePayment(shop.PendingPaymentId!.Value, requestedOn);
        return shop;
    }

    private static StockItem Item(Guid pawnshopId, string name) => new()
    {
        PublicPawnshopId = pawnshopId,
        UserId = Guid.NewGuid(),
        Name = name,
        Rarity = PawnshopRarity.Rare,
        Price = 437m,
        PayoutRate = 0.5m,
        SpawnedOn = Now,
        SellAfter = Now.AddMinutes(5)
    };

    [Fact]
    public async Task Handle_WhenUserHasNoShop_ShouldThrowNotFound()
    {
        var handler = new GetPawnshopQueryHandler(_repository);

        await Assert.ThrowsAsync<PawnshopExceptions.PawnshopNotFoundException>(
            () => handler.Handle(new GetPawnshopQuery(Guid.NewGuid()), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenShopHasBotAndPendingUpgrade_ShouldMapShopFields()
    {
        var userId = Guid.NewGuid();
        var shop = ActiveShop(userId, Now);
        var paymentId = shop.BeginBotPurchase("Pawn Clerk", PawnshopRarity.Common, Interval, 0.5m, Now);
        shop.CompletePayment(paymentId, Now.AddSeconds(7));
        shop.BeginBotPurchase("Appraiser", PawnshopRarity.Rare, Interval, 0.6m, Now.AddMinutes(1));
        _repository.Shops.Add(shop);
        var handler = new GetPawnshopQueryHandler(_repository);

        var dto = await handler.Handle(new GetPawnshopQuery(userId), CancellationToken.None);

        Assert.Equal(shop.PublicPawnshopId, dto.PublicPawnshopId);
        Assert.Equal(ShopStatus.Active, dto.Status);
        Assert.Equal("Pawn Clerk", dto.BotTierName);
        Assert.Equal(PawnshopRarity.Common, dto.BotRarity);
        Assert.Equal(Interval, dto.BotSpawnInterval);
        Assert.Equal(0.5m, dto.BotPayoutRate);
        Assert.Equal(Now.AddSeconds(7), dto.BotPurchasedOn);
        Assert.Equal(Now.AddSeconds(7) + Interval, dto.NextSpawnOn);
        Assert.Equal("Appraiser", dto.PendingBotTierName);
    }

    [Fact]
    public async Task Handle_WhenShopHasNoBot_ShouldReturnNullBotFieldsAndEmptyStock()
    {
        var userId = Guid.NewGuid();
        _repository.Shops.Add(ActiveShop(userId, Now));
        var handler = new GetPawnshopQueryHandler(_repository);

        var dto = await handler.Handle(new GetPawnshopQuery(userId), CancellationToken.None);

        Assert.Null(dto.BotTierName);
        Assert.Null(dto.BotRarity);
        Assert.Null(dto.NextSpawnOn);
        Assert.Null(dto.PendingBotTierName);
        Assert.Empty(dto.Stock);
    }

    [Fact]
    public async Task Handle_WhenUserHasSeveralShops_ShouldReturnTheLatestWithItsOwnStock()
    {
        var userId = Guid.NewGuid();
        var rejected = Shop.Open(userId, Now);
        rejected.ExpirePayment();
        var current = ActiveShop(userId, Now.AddHours(1));
        _repository.Shops.AddRange([rejected, current]);
        _repository.StockItems.Add(Item(rejected.PublicPawnshopId, "Old Shop Good"));
        _repository.StockItems.Add(Item(current.PublicPawnshopId, "Current Shop Good"));
        var handler = new GetPawnshopQueryHandler(_repository);

        var dto = await handler.Handle(new GetPawnshopQuery(userId), CancellationToken.None);

        Assert.Equal(current.PublicPawnshopId, dto.PublicPawnshopId);
        var stock = Assert.Single(dto.Stock);
        Assert.Equal("Current Shop Good", stock.Name);
        Assert.Equal(PawnshopRarity.Rare, stock.Rarity);
        Assert.Equal(437m, stock.Price);
        Assert.Equal(0.5m, stock.PayoutRate);
        Assert.Equal(StockItemStatus.InStock, stock.Status);
        Assert.Equal(Now.AddMinutes(5), stock.SellAfter);
    }
}
