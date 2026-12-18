using AuctionServer.Modules.Casino.Application.Command.ActOnBlackjackHand;
using AuctionServer.Modules.Casino.Application.Command.StartBlackjackHand;
using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Modules.Casino.Tests.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class ActOnBlackjackHandCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static readonly CasinoOptions Options = new(
        TimeSpan.FromMinutes(15),
        new RouletteOptions(1m, 1000m, 20),
        new BlackjackOptions(5m, 2000m, TimeSpan.FromMinutes(5)));

    private static (FakeCasinoRepository Repository, ScriptedCardSource Source, Guid UserId) Table(
        decimal balanceAfterStake, params string[] cards)
    {
        var userId = Guid.NewGuid();
        var source = new ScriptedCardSource(cards);
        var account = ChipAccount.Open(userId, Now);
        account.ReceivePurchase(balanceAfterStake);
        var hand = BlackjackHand.Start(userId, 100m, source, Now);
        return (new FakeCasinoRepository { Account = account, Hand = hand }, source, userId);
    }

    private static Task<BlackjackHandDto> Act(FakeCasinoRepository repository, ScriptedCardSource source,
        Guid userId, BlackjackAction action, Guid? handId = null) =>
        new ActOnBlackjackHandCommandHandler(repository, source, Options).Handle(
            new ActOnBlackjackHandCommand(userId, handId ?? repository.Hand!.PublicHandId, action),
            CancellationToken.None);

    [Fact]
    public async Task Handle_Hit_ShouldDrawCardAndLeaveBalanceAlone()
    {
        var (repository, source, userId) = Table(400m, "5H", "10S", "6D", "7C", "2D");

        var result = await Act(repository, source, userId, BlackjackAction.Hit);

        Assert.Equal(BlackjackHandStatus.InProgress, result.Status);
        Assert.Equal(3, result.PlayerCards.Count);
        Assert.Equal(13, result.PlayerTotal);
        Assert.Equal(400m, result.Balance);
        Assert.Equal(1, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_HitIntoBust_ShouldEndHandWithoutPayout()
    {
        var (repository, source, userId) = Table(400m, "10H", "5S", "6D", "7C", "KD");

        var result = await Act(repository, source, userId, BlackjackAction.Hit);

        Assert.Equal(BlackjackHandStatus.Completed, result.Status);
        Assert.Equal(BlackjackOutcome.Lose, result.Outcome);
        Assert.Equal(400m, result.Balance);
    }

    [Fact]
    public async Task Handle_StandAndWin_ShouldCreditTwiceTheStake()
    {
        var (repository, source, userId) = Table(400m, "10H", "10S", "9D", "6C", "AD");

        var result = await Act(repository, source, userId, BlackjackAction.Stand);

        Assert.Equal(BlackjackOutcome.Win, result.Outcome);
        Assert.Equal(200m, result.Payout);
        Assert.Equal(600m, result.Balance);
        Assert.Equal(600m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_StandAndPush_ShouldRefundStake()
    {
        var (repository, source, userId) = Table(400m, "10H", "10S", "8D", "8C");

        var result = await Act(repository, source, userId, BlackjackAction.Stand);

        Assert.Equal(BlackjackOutcome.Push, result.Outcome);
        Assert.Equal(500m, result.Balance);
    }

    [Fact]
    public async Task Handle_StandAndLose_ShouldRevealDealerAndKeepBalance()
    {
        var (repository, source, userId) = Table(400m, "10H", "10S", "8D", "9C");

        var result = await Act(repository, source, userId, BlackjackAction.Stand);

        Assert.Equal(BlackjackOutcome.Lose, result.Outcome);
        Assert.Equal(400m, result.Balance);
        Assert.Equal(19, result.DealerTotal);
        Assert.Equal(2, result.VisibleDealerCards.Count);
        Assert.Null(result.AutoStandOn);
    }

    [Fact]
    public async Task Handle_DoubleAndWin_ShouldDebitExtraStakeAndPayDoubledStake()
    {
        var (repository, source, userId) = Table(400m, "6H", "10S", "5D", "7C", "KD");

        var result = await Act(repository, source, userId, BlackjackAction.Double);

        Assert.True(result.Doubled);
        Assert.Equal(200m, result.Stake);
        Assert.Equal(400m, result.Payout);
        Assert.Equal(700m, result.Balance);
    }

    [Fact]
    public async Task Handle_DoubleAndLose_ShouldCostTheExtraStake()
    {
        var (repository, source, userId) = Table(400m, "10H", "5S", "6D", "7C", "KD");

        var result = await Act(repository, source, userId, BlackjackAction.Double);

        Assert.Equal(BlackjackOutcome.Lose, result.Outcome);
        Assert.Equal(300m, result.Balance);
    }

    [Fact]
    public async Task Handle_DoubleWithoutEnoughChips_ShouldThrowAndLeaveHandUntouched()
    {
        var (repository, source, userId) = Table(50m, "6H", "10S", "5D", "7C", "KD");

        await Assert.ThrowsAsync<CasinoExceptions.InsufficientChipsException>(() =>
            Act(repository, source, userId, BlackjackAction.Double));

        Assert.False(repository.Hand!.Doubled);
        Assert.Equal(100m, repository.Hand.Stake);
        Assert.Equal(BlackjackHandStatus.InProgress, repository.Hand.Status);
        Assert.Equal(0, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_DoubleAfterHit_ShouldThrowAndSaveNothing()
    {
        var (repository, source, userId) = Table(400m, "5H", "10S", "6D", "7C", "2D");
        await Act(repository, source, userId, BlackjackAction.Hit);
        var savesBefore = repository.SaveCount;

        await Assert.ThrowsAsync<CasinoExceptions.InvalidBlackjackActionException>(() =>
            Act(repository, source, userId, BlackjackAction.Double));

        Assert.Equal(savesBefore, repository.SaveCount);
        Assert.False(repository.Hand!.Doubled);
    }

    [Fact]
    public async Task Handle_WhenHandBelongsToSomeoneElse_ShouldThrowNotFoundAndLeaveHandAlone()
    {
        var (repository, source, _) = Table(400m, "10H", "10S", "9D", "6C", "AD");

        await Assert.ThrowsAsync<CasinoExceptions.HandNotFoundException>(() =>
            Act(repository, source, Guid.NewGuid(), BlackjackAction.Stand));

        Assert.Equal(BlackjackHandStatus.InProgress, repository.Hand!.Status);
        Assert.Equal(0, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenHandDoesNotExist_ShouldThrowNotFound()
    {
        var (repository, source, userId) = Table(400m, "5H", "10S", "6D", "7C");

        await Assert.ThrowsAsync<CasinoExceptions.HandNotFoundException>(() =>
            Act(repository, source, userId, BlackjackAction.Hit, Guid.NewGuid()));
    }

    [Fact]
    public async Task Handle_WhenHandAlreadyCompleted_ShouldThrowAndNotPayTwice()
    {
        var (repository, source, userId) = Table(400m, "10H", "10S", "8D", "8C");
        await Act(repository, source, userId, BlackjackAction.Stand);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidBlackjackActionException>(() =>
            Act(repository, source, userId, BlackjackAction.Stand));

        Assert.Equal(500m, repository.Account!.Balance);
    }

    [Fact]
    public async Task Handle_WhenActionIsUnknown_ShouldThrowAndSaveNothing()
    {
        var (repository, source, userId) = Table(400m, "5H", "10S", "6D", "7C");

        await Assert.ThrowsAsync<CasinoExceptions.InvalidBlackjackActionException>(() =>
            Act(repository, source, userId, (BlackjackAction)99));

        Assert.Equal(0, repository.SaveCount);
    }
}
