using AuctionServer.Modules.Casino.Application.Handlers;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Casino;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class CasinoChipPurchaseRejectedEventHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static Task Handle(FakeCasinoRepository repository, ChipPurchase purchase, string reason) =>
        new CasinoChipPurchaseRejectedEventHandler(repository).Handle(
            new CasinoChipPurchaseRejectedEvent(Guid.NewGuid(), purchase.PublicPurchaseId, purchase.UserId, reason),
            CancellationToken.None);

    [Fact]
    public async Task Handle_WhenPending_ShouldStoreReasonFromEvent()
    {
        var purchase = ChipPurchase.Request(Guid.NewGuid(), 500m, Now);

        await Handle(new FakeCasinoRepository { Purchase = purchase }, purchase, "Not enough funds on account");

        Assert.Equal(ChipPurchaseStatus.Rejected, purchase.Status);
        Assert.Equal("Not enough funds on account", purchase.RejectionReason);
    }

    [Fact]
    public async Task Handle_WhenPurchaseAlreadyExpired_ShouldBeSilentNoOp()
    {
        var purchase = ChipPurchase.Request(Guid.NewGuid(), 500m, Now);
        purchase.Expire(Now.AddMinutes(15));

        await Handle(new FakeCasinoRepository { Purchase = purchase }, purchase, "Not enough funds on account");

        Assert.Equal(ChipPurchaseStatus.Expired, purchase.Status);
        Assert.Equal("Purchase timed out", purchase.RejectionReason);
    }

    [Fact]
    public async Task Handle_WhenPurchaseAlreadyCompleted_ShouldThrow()
    {
        var purchase = ChipPurchase.Request(Guid.NewGuid(), 500m, Now);
        purchase.Complete(Now);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidPurchaseStateTransitionException>(() =>
            Handle(new FakeCasinoRepository { Purchase = purchase }, purchase, "Not enough funds on account"));

        Assert.Equal(ChipPurchaseStatus.Completed, purchase.Status);
    }

    [Fact]
    public async Task Handle_WhenPurchaseIsUnknown_ShouldThrowNotFound()
    {
        var stranger = ChipPurchase.Request(Guid.NewGuid(), 100m, Now);

        await Assert.ThrowsAsync<CasinoExceptions.ChipPurchaseNotFoundException>(() =>
            Handle(new FakeCasinoRepository(), stranger, "Not enough funds on account"));
    }
}
