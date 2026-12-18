using System.Text.Json;
using AuctionServer.Modules.Casino.Application.Command.PurchaseChips;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Casino;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class PurchaseChipsCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static Task<Guid> Handle(FakeCasinoRepository repository, Guid userId, decimal amount) =>
        new PurchaseChipsCommandHandler(repository).Handle(new PurchaseChipsCommand(userId, amount), CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldStorePendingPurchaseAndReturnItsPublicId()
    {
        var userId = Guid.NewGuid();
        var repository = new FakeCasinoRepository { Account = ChipAccount.Open(userId, Now) };

        var id = await Handle(repository, userId, 500m);

        Assert.Equal(id, repository.SavedPurchase!.PublicPurchaseId);
        Assert.Equal(ChipPurchaseStatus.Pending, repository.SavedPurchase.Status);
        Assert.Equal(500m, repository.SavedPurchase.Amount);
        Assert.Equal(userId, repository.SavedPurchase.UserId);
    }

    [Fact]
    public async Task Handle_ShouldWriteRequestEventForTheSamePurchaseInOneSave()
    {
        var userId = Guid.NewGuid();
        var repository = new FakeCasinoRepository { Account = ChipAccount.Open(userId, Now) };

        var id = await Handle(repository, userId, 500m);

        var outbox = Assert.Single(repository.SavedOutbox);
        Assert.Equal(nameof(CasinoChipPurchaseRequestedEvent), outbox.Type);
        var published = JsonSerializer.Deserialize<CasinoChipPurchaseRequestedEvent>(outbox.Content)!;
        Assert.Equal(id, published.PublicPurchaseId);
        Assert.Equal(userId, published.UserId);
        Assert.Equal(500m, published.Amount);
        Assert.Equal(outbox.Id, published.EventId);
        Assert.Equal(1, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenAccountExists_ShouldNotOpenAnotherOne()
    {
        var userId = Guid.NewGuid();
        var repository = new FakeCasinoRepository { Account = ChipAccount.Open(userId, Now) };

        await Handle(repository, userId, 500m);

        Assert.Empty(repository.AddedAccounts);
    }

    [Fact]
    public async Task Handle_WhenFirstPurchase_ShouldOpenEmptyAccountForThePlayer()
    {
        var userId = Guid.NewGuid();
        var repository = new FakeCasinoRepository();

        await Handle(repository, userId, 500m);

        var account = Assert.Single(repository.AddedAccounts);
        Assert.Equal(userId, account.UserId);
        Assert.Equal(0m, account.Balance);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(10.5)]
    public async Task Handle_WhenAmountIsNotPositiveWhole_ShouldThrowAndStoreNothing(decimal amount)
    {
        var repository = new FakeCasinoRepository();

        await Assert.ThrowsAsync<CasinoExceptions.InvalidChipAmountException>(() =>
            Handle(repository, Guid.NewGuid(), amount));

        Assert.Null(repository.SavedPurchase);
        Assert.Empty(repository.SavedOutbox);
        Assert.Equal(0, repository.SaveCount);
    }
}
