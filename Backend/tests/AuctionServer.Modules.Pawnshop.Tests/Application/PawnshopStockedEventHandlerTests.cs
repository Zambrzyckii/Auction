using AuctionServer.Modules.Pawnshop.Application.Handlers;
using AuctionServer.Modules.Pawnshop.Application.Options;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class PawnshopStockedEventHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 15, 12, 0, 0, DateTimeKind.Utc);

    private static readonly PawnshopOptions Options = new(100000m, 1000000m, TimeSpan.FromMinutes(5),
        TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(15),
        [new BotTierDefinition("Pawn Clerk", PawnshopRarity.Common, 50000m, TimeSpan.FromSeconds(30), 0.5m)]);

    private readonly FakePawnshopRepository _repository = new();

    private (Shop Shop, Guid RequestId) AddShopAwaitingStock()
    {
        var shop = Shop.Open(Guid.NewGuid(), Now);
        shop.CompletePayment(shop.PendingPaymentId!.Value, Now);
        var paymentId = shop.BeginBotPurchase("Pawn Clerk", PawnshopRarity.Common, TimeSpan.FromSeconds(30), 0.5m,
            Now);
        shop.CompletePayment(paymentId, Now);
        var (requestId, _) = shop.RequestSpawn(Now.AddSeconds(35));
        _repository.Shops.Add(shop);
        return (shop, requestId);
    }

    [Fact]
    public async Task Handle_WhenRequestMatches_ShouldAddItemsSellingAfterConfiguredDelay()
    {
        var (shop, requestId) = AddShopAwaitingStock();
        var handler = new PawnshopStockedEventHandler(_repository, Options);
        var notification = new PawnshopStockedEvent(Guid.NewGuid(), shop.PublicPawnshopId, requestId,
            [new PawnshopStockItem("Pawned Common Good", "Common", 55m),
                new PawnshopStockItem("Pawned Rare Good", "Rare", 437m)]);
        var before = DateTime.UtcNow;

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(2, _repository.AddedStock.Count);
        Assert.All(_repository.AddedStock, i =>
        {
            Assert.Equal(shop.PublicPawnshopId, i.PublicPawnshopId);
            Assert.Equal(shop.UserId, i.UserId);
            Assert.Equal(Options.StockSellDelay, i.SellAfter - i.SpawnedOn);
            Assert.True(i.SpawnedOn >= before);
        });
        Assert.Null(shop.PendingStockRequestId);
    }

    [Fact]
    public async Task Handle_WhenRequestIdIsStale_ShouldThrowWithoutAddingStock()
    {
        var (shop, _) = AddShopAwaitingStock();
        var handler = new PawnshopStockedEventHandler(_repository, Options);
        var notification = new PawnshopStockedEvent(Guid.NewGuid(), shop.PublicPawnshopId, Guid.NewGuid(),
            [new PawnshopStockItem("Pawned Common Good", "Common", 55m)]);

        await Assert.ThrowsAsync<PawnshopExceptions.InvalidShopStateTransitionException>(
            () => handler.Handle(notification, CancellationToken.None));

        Assert.Empty(_repository.AddedStock);
        Assert.NotNull(shop.PendingStockRequestId);
    }

    [Fact]
    public async Task Handle_WhenEventDeliveredTwice_ShouldAddStockOnlyOnce()
    {
        var (shop, requestId) = AddShopAwaitingStock();
        var handler = new PawnshopStockedEventHandler(_repository, Options);
        var notification = new PawnshopStockedEvent(Guid.NewGuid(), shop.PublicPawnshopId, requestId,
            [new PawnshopStockItem("Pawned Common Good", "Common", 55m)]);
        await handler.Handle(notification, CancellationToken.None);

        await handler.Handle(notification, CancellationToken.None);

        Assert.Single(_repository.AddedStock);
    }
}
