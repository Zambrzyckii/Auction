using AuctionServer.Modules.Pawnshop.Application.Handlers;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class PawnshopPaymentCompletedEventHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 15, 12, 0, 0, DateTimeKind.Utc);

    private readonly FakePawnshopRepository _repository = new();

    private Shop AddPendingShop()
    {
        var shop = Shop.Open(Guid.NewGuid(), Now);
        _repository.Shops.Add(shop);
        return shop;
    }

    [Fact]
    public async Task Handle_WhenPaymentMatches_ShouldActivateShop()
    {
        var shop = AddPendingShop();
        var handler = new PawnshopPaymentCompletedEventHandler(_repository);
        var notification = new PawnshopPaymentCompletedEvent(Guid.NewGuid(), shop.PublicPawnshopId,
            shop.PendingPaymentId!.Value, shop.UserId);

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(ShopStatus.Active, shop.Status);
        Assert.Null(shop.PendingPaymentId);
    }

    [Fact]
    public async Task Handle_WhenPaymentIdIsStale_ShouldThrowAndKeepShopPending()
    {
        var shop = AddPendingShop();
        var handler = new PawnshopPaymentCompletedEventHandler(_repository);
        var notification = new PawnshopPaymentCompletedEvent(Guid.NewGuid(), shop.PublicPawnshopId,
            Guid.NewGuid(), shop.UserId);

        await Assert.ThrowsAsync<PawnshopExceptions.InvalidShopStateTransitionException>(
            () => handler.Handle(notification, CancellationToken.None));

        Assert.Equal(ShopStatus.PendingPayment, shop.Status);
    }

    [Fact]
    public async Task Handle_WhenShopUnknown_ShouldThrowNotFound()
    {
        var handler = new PawnshopPaymentCompletedEventHandler(_repository);
        var notification = new PawnshopPaymentCompletedEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            Guid.NewGuid());

        await Assert.ThrowsAsync<PawnshopExceptions.PawnshopNotFoundException>(
            () => handler.Handle(notification, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenEventDeliveredTwice_ShouldApplyOnlyOnce()
    {
        var shop = AddPendingShop();
        var handler = new PawnshopPaymentCompletedEventHandler(_repository);
        var notification = new PawnshopPaymentCompletedEvent(Guid.NewGuid(), shop.PublicPawnshopId,
            shop.PendingPaymentId!.Value, shop.UserId);
        await handler.Handle(notification, CancellationToken.None);
        var activatedOn = shop.ActivatedOn;

        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(activatedOn, shop.ActivatedOn);
    }
}
