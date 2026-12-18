using AuctionServer.Modules.Pawnshop.Application.Handlers;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class PawnshopPaymentRejectedEventHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 15, 12, 0, 0, DateTimeKind.Utc);

    private readonly FakePawnshopRepository _repository = new();

    private Shop AddShop(bool active)
    {
        var shop = Shop.Open(Guid.NewGuid(), Now);
        if (active) shop.CompletePayment(shop.PendingPaymentId!.Value, Now);
        _repository.Shops.Add(shop);
        return shop;
    }

    [Fact]
    public async Task Handle_WhenPremisesPaymentRejected_ShouldRejectShopWithReason()
    {
        var shop = AddShop(active: false);
        var handler = new PawnshopPaymentRejectedEventHandler(_repository);
        var notification = new PawnshopPaymentRejectedEvent(Guid.NewGuid(), shop.PublicPawnshopId,
            shop.PendingPaymentId!.Value, shop.UserId, "Turnover too low");

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(ShopStatus.Rejected, shop.Status);
        Assert.Equal("Turnover too low", shop.RejectionReason);
    }

    [Fact]
    public async Task Handle_WhenBotPaymentRejected_ShouldKeepShopActiveAndDropPendingBot()
    {
        var shop = AddShop(active: true);
        var paymentId = shop.BeginBotPurchase("Pawn Clerk", PawnshopRarity.Common, TimeSpan.FromSeconds(30), 0.5m,
            Now);
        var handler = new PawnshopPaymentRejectedEventHandler(_repository);
        var notification = new PawnshopPaymentRejectedEvent(Guid.NewGuid(), shop.PublicPawnshopId, paymentId,
            shop.UserId, "Insufficient funds");

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(ShopStatus.Active, shop.Status);
        Assert.Equal("Insufficient funds", shop.RejectionReason);
        Assert.Null(shop.PendingBotTierName);
        Assert.Null(shop.BotTierName);
    }

    [Fact]
    public async Task Handle_WhenPaymentIdIsStale_ShouldThrowAndKeepPaymentPending()
    {
        var shop = AddShop(active: false);
        var pendingPaymentId = shop.PendingPaymentId;
        var handler = new PawnshopPaymentRejectedEventHandler(_repository);
        var notification = new PawnshopPaymentRejectedEvent(Guid.NewGuid(), shop.PublicPawnshopId, Guid.NewGuid(),
            shop.UserId, "Turnover too low");

        await Assert.ThrowsAsync<PawnshopExceptions.InvalidShopStateTransitionException>(
            () => handler.Handle(notification, CancellationToken.None));

        Assert.Equal(pendingPaymentId, shop.PendingPaymentId);
        Assert.Equal(ShopStatus.PendingPayment, shop.Status);
    }

    [Fact]
    public async Task Handle_WhenEventDeliveredTwice_ShouldNotThrowOnReplay()
    {
        var shop = AddShop(active: false);
        var handler = new PawnshopPaymentRejectedEventHandler(_repository);
        var notification = new PawnshopPaymentRejectedEvent(Guid.NewGuid(), shop.PublicPawnshopId,
            shop.PendingPaymentId!.Value, shop.UserId, "Turnover too low");
        await handler.Handle(notification, CancellationToken.None);

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(ShopStatus.Rejected, shop.Status);
    }
}
