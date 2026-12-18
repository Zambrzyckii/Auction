using System.Text.Json;
using AuctionServer.Modules.Pawnshop.Application.Command.OpenPawnshop;
using AuctionServer.Modules.Pawnshop.Application.Options;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class OpenPawnshopCommandHandlerTests
{
    private static readonly PawnshopOptions Options = new(100000m, 1000000m, TimeSpan.FromMinutes(5),
        TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(15),
        [new BotTierDefinition("Pawn Clerk", PawnshopRarity.Common, 50000m, TimeSpan.FromSeconds(30), 0.5m)]);

    [Fact]
    public async Task Handle_ShouldSavePendingShopAndRequestPaymentWithConfiguredTerms()
    {
        var repository = new FakePawnshopRepository();
        var userId = Guid.NewGuid();
        var handler = new OpenPawnshopCommandHandler(repository, Options);

        var publicPawnshopId = await handler.Handle(new OpenPawnshopCommand(userId), CancellationToken.None);

        var shop = Assert.Single(repository.Shops);
        Assert.Equal(publicPawnshopId, shop.PublicPawnshopId);
        Assert.Equal(ShopStatus.PendingPayment, shop.Status);
        var message = Assert.Single(repository.Outbox);
        Assert.Equal(nameof(PawnshopPaymentRequestedEvent), message.Type);
        var requested = JsonSerializer.Deserialize<PawnshopPaymentRequestedEvent>(message.Content)!;
        Assert.Equal(publicPawnshopId, requested.PublicPawnshopId);
        Assert.Equal(shop.PendingPaymentId, requested.PaymentId);
        Assert.Equal(userId, requested.UserId);
        Assert.Equal(100000m, requested.Amount);
        Assert.Equal(1000000m, requested.RequiredTurnover);
    }
}
