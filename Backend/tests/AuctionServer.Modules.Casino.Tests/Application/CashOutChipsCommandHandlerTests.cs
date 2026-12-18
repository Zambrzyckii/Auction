using System.Text.Json;
using AuctionServer.Modules.Casino.Application.Command.CashOutChips;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Casino;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class CashOutChipsCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static FakeCasinoRepository RepositoryWith(Guid userId, decimal balance)
    {
        var account = ChipAccount.Open(userId, Now);
        account.ReceivePurchase(balance);
        return new FakeCasinoRepository { Account = account };
    }

    private static Task Handle(FakeCasinoRepository repository, Guid userId, decimal amount) =>
        new CashOutChipsCommandHandler(repository).Handle(new CashOutChipsCommand(userId, amount), CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldDebitChipsAndWriteCashOutEventInOneSave()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        await Handle(repository, userId, 12.5m);

        Assert.Equal(487.5m, repository.Account!.Balance);
        Assert.Equal(12.5m, repository.Account.LifetimeCashedOut);
        Assert.Equal(1, repository.SaveCount);
        var outbox = Assert.Single(repository.SavedOutbox);
        Assert.Equal(nameof(CasinoCashOutEvent), outbox.Type);
    }

    [Fact]
    public async Task Handle_ShouldPublishEventCarryingUserAmountAndOutboxId()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        await Handle(repository, userId, 40m);

        var outbox = Assert.Single(repository.SavedOutbox);
        var published = JsonSerializer.Deserialize<CasinoCashOutEvent>(outbox.Content)!;
        Assert.Equal(userId, published.UserId);
        Assert.Equal(40m, published.Amount);
        Assert.Equal(outbox.Id, published.EventId);
    }

    [Fact]
    public async Task Handle_WhenMoreThanBalance_ShouldThrowAndPublishNothing()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        await Assert.ThrowsAsync<CasinoExceptions.InsufficientChipsException>(() => Handle(repository, userId, 500.01m));

        Assert.Equal(500m, repository.Account!.Balance);
        Assert.Empty(repository.SavedOutbox);
        Assert.Equal(0, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenAmountBeyondCents_ShouldThrowAndPublishNothing()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidChipAmountException>(() => Handle(repository, userId, 0.005m));

        Assert.Empty(repository.SavedOutbox);
    }

    [Fact]
    public async Task Handle_WhenAccountDoesNotExist_ShouldThrowNotFound() =>
        await Assert.ThrowsAsync<CasinoExceptions.ChipAccountNotFoundException>(() =>
            Handle(new FakeCasinoRepository(), Guid.NewGuid(), 10m));
}
