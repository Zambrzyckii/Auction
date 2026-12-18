using AuctionServer.Modules.Casino.Application.Handlers;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Casino;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class CasinoChipPurchaseCompletedEventHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static FakeCasinoRepository RepositoryWithPurchase(out ChipPurchase purchase, bool withAccount = true)
    {
        var userId = Guid.NewGuid();
        purchase = ChipPurchase.Request(userId, 500m, Now);
        return new FakeCasinoRepository
        {
            Purchase = purchase,
            Account = withAccount ? ChipAccount.Open(userId, Now) : null
        };
    }

    private static Task Handle(FakeCasinoRepository repository, ChipPurchase purchase) =>
        new CasinoChipPurchaseCompletedEventHandler(repository).Handle(
            new CasinoChipPurchaseCompletedEvent(Guid.NewGuid(), purchase.PublicPurchaseId, purchase.UserId),
            CancellationToken.None);

    [Fact]
    public async Task Handle_WhenPending_ShouldCompletePurchaseAndCreditChips()
    {
        var repository = RepositoryWithPurchase(out var purchase);

        await Handle(repository, purchase);

        Assert.Equal(ChipPurchaseStatus.Completed, purchase.Status);
        Assert.Equal(500m, repository.Account!.Balance);
        Assert.Equal(500m, repository.Account.LifetimeBought);
    }

    [Fact]
    public async Task Handle_WhenPurchaseAlreadyExpired_ShouldStillCreditChips()
    {
        var repository = RepositoryWithPurchase(out var purchase);
        purchase.Expire(Now.AddMinutes(15));

        await Handle(repository, purchase);

        Assert.Equal(ChipPurchaseStatus.Completed, purchase.Status);
        Assert.Null(purchase.RejectionReason);
        Assert.Equal(500m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenPurchaseWasRejected_ShouldThrowAndNotCreditChips()
    {
        var repository = RepositoryWithPurchase(out var purchase);
        purchase.Reject("Not enough funds on account", Now);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidPurchaseStateTransitionException>(() =>
            Handle(repository, purchase));

        Assert.Equal(0m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenPurchaseAlreadyCompleted_ShouldThrowAndNotCreditTwice()
    {
        var repository = RepositoryWithPurchase(out var purchase);
        await Handle(repository, purchase);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidPurchaseStateTransitionException>(() =>
            Handle(repository, purchase));

        Assert.Equal(500m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenPurchaseIsUnknown_ShouldThrowNotFound()
    {
        var repository = RepositoryWithPurchase(out _);
        var stranger = ChipPurchase.Request(Guid.NewGuid(), 100m, Now);

        await Assert.ThrowsAsync<CasinoExceptions.ChipPurchaseNotFoundException>(() => Handle(repository, stranger));
    }

    [Fact]
    public async Task Handle_WhenChipAccountIsMissing_ShouldThrowNotFound()
    {
        var repository = RepositoryWithPurchase(out var purchase, withAccount: false);

        await Assert.ThrowsAsync<CasinoExceptions.ChipAccountNotFoundException>(() => Handle(repository, purchase));
    }
}
