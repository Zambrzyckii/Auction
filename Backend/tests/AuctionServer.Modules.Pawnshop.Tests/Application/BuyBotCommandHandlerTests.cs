using System.Text.Json;
using AuctionServer.Modules.Pawnshop.Application.Command.BuyBot;
using AuctionServer.Modules.Pawnshop.Application.Options;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class BuyBotCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 15, 12, 0, 0, DateTimeKind.Utc);

    private static readonly PawnshopOptions Options = new(100000m, 1000000m, TimeSpan.FromMinutes(5),
        TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(15),
        [new BotTierDefinition("Pawn Clerk", PawnshopRarity.Common, 50000m, TimeSpan.FromSeconds(30), 0.5m)]);

    private readonly FakePawnshopRepository _repository = new();

    private Shop AddActiveShop(Guid userId)
    {
        var shop = Shop.Open(userId, Now);
        shop.CompletePayment(shop.PendingPaymentId!.Value, Now);
        _repository.Shops.Add(shop);
        return shop;
    }

    [Fact]
    public async Task Handle_WhenTierExists_ShouldStartPurchaseAndQueuePaymentRequest()
    {
        var userId = Guid.NewGuid();
        var shop = AddActiveShop(userId);
        var handler = new BuyBotCommandHandler(_repository, Options);

        await handler.Handle(new BuyBotCommand(userId, "Pawn Clerk"), CancellationToken.None);

        Assert.Equal("Pawn Clerk", shop.PendingBotTierName);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(PawnshopPaymentRequestedEvent), message.Type);
        var requested = JsonSerializer.Deserialize<PawnshopPaymentRequestedEvent>(message.Content)!;
        Assert.Equal(shop.PublicPawnshopId, requested.PublicPawnshopId);
        Assert.Equal(shop.PendingPaymentId, requested.PaymentId);
        Assert.Equal(userId, requested.UserId);
        Assert.Equal(50000m, requested.Amount);
        Assert.Equal(0m, requested.RequiredTurnover);
    }

    [Fact]
    public async Task Handle_WhenTierUnknown_ShouldThrowAndLeaveShopUntouched()
    {
        var userId = Guid.NewGuid();
        var shop = AddActiveShop(userId);
        var handler = new BuyBotCommandHandler(_repository, Options);

        await Assert.ThrowsAsync<PawnshopExceptions.BotTierNotFoundException>(
            () => handler.Handle(new BuyBotCommand(userId, "Ghost Tier"), CancellationToken.None));

        Assert.Null(shop.PendingPaymentId);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenPaymentAlreadyInFlight_ShouldThrowWithoutSecondPaymentRequest()
    {
        var userId = Guid.NewGuid();
        var shop = AddActiveShop(userId);
        var firstPaymentId = shop.BeginBotPurchase("Pawn Clerk", PawnshopRarity.Common, TimeSpan.FromSeconds(30),
            0.5m, Now);
        var handler = new BuyBotCommandHandler(_repository, Options);

        await Assert.ThrowsAsync<PawnshopExceptions.PaymentInProgressException>(
            () => handler.Handle(new BuyBotCommand(userId, "Pawn Clerk"), CancellationToken.None));

        Assert.Equal(firstPaymentId, shop.PendingPaymentId);
        Assert.Empty(_repository.Outbox);
    }
}
