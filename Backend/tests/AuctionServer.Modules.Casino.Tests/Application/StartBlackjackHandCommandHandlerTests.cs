using AuctionServer.Modules.Casino.Application.Command.StartBlackjackHand;
using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Modules.Casino.Tests.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class StartBlackjackHandCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static readonly CasinoOptions Options = new(
        TimeSpan.FromMinutes(15),
        new RouletteOptions(1m, 1000m, 20),
        new BlackjackOptions(5m, 2000m, TimeSpan.FromMinutes(5)));

    private static FakeCasinoRepository RepositoryWith(Guid userId, decimal balance)
    {
        var account = ChipAccount.Open(userId, Now);
        account.ReceivePurchase(balance);
        return new FakeCasinoRepository { Account = account };
    }

    private static Task<BlackjackHandDto> Start(FakeCasinoRepository repository, ScriptedCardSource source,
        Guid userId, decimal stake) =>
        new StartBlackjackHandCommandHandler(repository, source, Options)
            .Handle(new StartBlackjackHandCommand(userId, stake), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenHandContinues_ShouldDebitStakeAndHideHoleCard()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Start(repository, new ScriptedCardSource("5H", "10S", "6D", "7C"), userId, 100m);

        Assert.Equal(BlackjackHandStatus.InProgress, result.Status);
        Assert.Equal(400m, result.Balance);
        Assert.Single(result.VisibleDealerCards);
        Assert.Null(result.DealerTotal);
        Assert.Null(result.Payout);
        Assert.Single(repository.SavedHands);
    }

    [Fact]
    public async Task Handle_WhenPlayerHasNatural_ShouldCreditThreeToTwoImmediately()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Start(repository, new ScriptedCardSource("AS", "5H", "KD", "9C"), userId, 100m);

        Assert.Equal(BlackjackOutcome.Blackjack, result.Outcome);
        Assert.Equal(250m, result.Payout);
        Assert.Equal(650m, result.Balance);
        Assert.Equal(650m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenBothHaveNaturals_ShouldRefundStake()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Start(repository, new ScriptedCardSource("AS", "AD", "KD", "KC"), userId, 100m);

        Assert.Equal(BlackjackOutcome.Push, result.Outcome);
        Assert.Equal(500m, result.Balance);
    }

    [Fact]
    public async Task Handle_WhenDealerPeeksNatural_ShouldLoseStakeAndRevealDealerTotal()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Start(repository, new ScriptedCardSource("5H", "AD", "6D", "KC"), userId, 100m);

        Assert.Equal(BlackjackOutcome.Lose, result.Outcome);
        Assert.Equal(400m, result.Balance);
        Assert.Equal(21, result.DealerTotal);
        Assert.Equal(2, result.VisibleDealerCards.Count);
    }

    [Fact]
    public async Task Handle_ShouldReportAutoStandDeadlineFromHandTimeout()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Start(repository, new ScriptedCardSource("5H", "10S", "6D", "7C"), userId, 100m);

        Assert.Equal(Options.Blackjack.HandTimeout, result.AutoStandOn - repository.SavedHands[0].LastActionOn);
    }

    [Theory]
    [InlineData(4)]
    [InlineData(2001)]
    public async Task Handle_WhenStakeOutsideTableLimits_ShouldThrowBeforeTouchingAccount(decimal stake)
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 5000m);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidBlackjackStakeException>(() =>
            Start(repository, new ScriptedCardSource("5H", "10S", "6D", "7C"), userId, stake));

        Assert.Equal(5000m, repository.Account!.Balance);
        Assert.Empty(repository.SavedHands);
    }

    [Theory]
    [InlineData(5)]
    [InlineData(2000)]
    public async Task Handle_WhenStakeIsExactlyAtLimit_ShouldDeal(decimal stake)
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 5000m);

        var result = await Start(repository, new ScriptedCardSource("5H", "10S", "6D", "7C"), userId, stake);

        Assert.Equal(stake, result.Stake);
    }

    [Fact]
    public async Task Handle_WhenChipsAreInsufficient_ShouldThrowAndDealNothing()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 50m);
        var source = new ScriptedCardSource("5H", "10S", "6D", "7C");

        await Assert.ThrowsAsync<CasinoExceptions.InsufficientChipsException>(() =>
            Start(repository, source, userId, 100m));

        Assert.Equal(4, source.RemainingCards);
        Assert.Empty(repository.SavedHands);
        Assert.Equal(50m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenAccountDoesNotExist_ShouldThrowNotFound() =>
        await Assert.ThrowsAsync<CasinoExceptions.ChipAccountNotFoundException>(() =>
            Start(new FakeCasinoRepository(), new ScriptedCardSource("5H", "10S", "6D", "7C"), Guid.NewGuid(), 100m));
}
