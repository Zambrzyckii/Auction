using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class PawnshopPaymentRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(PawnshopPaymentRequestedEvent notification) =>
        new PawnshopPaymentRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenTurnoverAndFundsSuffice_ShouldDebitAndReplyCompletedWithPaymentId()
    {
        var wallet = _repository.Seed();
        wallet.AddFunds(1000m);
        var paymentId = Guid.NewGuid();
        var notification = new PawnshopPaymentRequestedEvent(
            Guid.NewGuid(), Guid.NewGuid(), paymentId, wallet.UserId, 400m, 1000m);

        await HandleAsync(notification);

        Assert.Equal(1000m + 10m - 400m, wallet.AvailableFunds);
        Assert.Equal(1000m, wallet.LifetimeTurnover);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(PawnshopPaymentCompletedEvent), message.Type);
        Assert.Equal(paymentId, JsonSerializer.Deserialize<PawnshopPaymentCompletedEvent>(message.Content)!.PaymentId);
    }

    [Fact]
    public async Task Handle_WhenTurnoverIsTooLow_ShouldReplyRejectedWithoutDebit()
    {
        var wallet = _repository.Seed(500m);
        var paymentId = Guid.NewGuid();

        await HandleAsync(new PawnshopPaymentRequestedEvent(
            Guid.NewGuid(), Guid.NewGuid(), paymentId, wallet.UserId, 100m, 1000m));

        Assert.Equal(500m, wallet.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(PawnshopPaymentRejectedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<PawnshopPaymentRejectedEvent>(message.Content)!;
        Assert.Equal(paymentId, reply.PaymentId);
        Assert.Equal("Lifetime turnover 0 is below the required 1000", reply.Reason);
    }

    [Fact]
    public async Task Handle_WhenFundsAreInsufficient_ShouldReplyRejectedWithFundsReason()
    {
        var wallet = _repository.Seed(100m);

        await HandleAsync(new PawnshopPaymentRequestedEvent(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 300m, 0m));

        Assert.Equal(100m, wallet.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(PawnshopPaymentRejectedEvent), message.Type);
        Assert.Equal("Not enough funds on account",
            JsonSerializer.Deserialize<PawnshopPaymentRejectedEvent>(message.Content)!.Reason);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldDebitOnce()
    {
        var wallet = _repository.Seed(500m);
        var notification = new PawnshopPaymentRequestedEvent(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 200m, 0m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(300m, wallet.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }
}
