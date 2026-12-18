using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Casino.Application.Queries.GetCasino;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Tests.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class GetCasinoQueryHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static readonly CasinoOptions Options = new(
        TimeSpan.FromMinutes(15),
        new RouletteOptions(2m, 900m, 15),
        new BlackjackOptions(5m, 2000m, TimeSpan.FromMinutes(5)));

    private static Task<CasinoDto> Query(FakeCasinoRepository repository, Guid userId) =>
        new GetCasinoQueryHandler(repository, Options).Handle(new GetCasinoQuery(userId), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenPlayerNeverPlayed_ShouldReturnZerosAndNulls()
    {
        var result = await Query(new FakeCasinoRepository(), Guid.NewGuid());

        Assert.Equal(0m, result.Balance);
        Assert.Equal(0m, result.LifetimeBought);
        Assert.Equal(0m, result.LifetimeCashedOut);
        Assert.Null(result.LatestPurchase);
        Assert.Null(result.ActiveBlackjackHand);
    }

    [Fact]
    public async Task Handle_ShouldExposeTableLimitsFromOptions()
    {
        var result = await Query(new FakeCasinoRepository(), Guid.NewGuid());

        Assert.Equal(new RouletteLimitsDto(2m, 900m, 15), result.Roulette);
        Assert.Equal(new BlackjackLimitsDto(5m, 2000m), result.Blackjack);
    }

    [Fact]
    public async Task Handle_WithAccount_ShouldMirrorBalanceAndLifetimeCounters()
    {
        var userId = Guid.NewGuid();
        var account = ChipAccount.Open(userId, Now);
        account.ReceivePurchase(500m);
        account.PlaceStake(100m);
        account.CashOut(12.5m);

        var result = await Query(new FakeCasinoRepository { Account = account }, userId);

        Assert.Equal(387.5m, result.Balance);
        Assert.Equal(500m, result.LifetimeBought);
        Assert.Equal(12.5m, result.LifetimeCashedOut);
    }

    [Fact]
    public async Task Handle_WithRejectedPurchase_ShouldExposeStatusAndReason()
    {
        var userId = Guid.NewGuid();
        var purchase = ChipPurchase.Request(userId, 500m, Now);
        purchase.Reject("Not enough funds on account", Now.AddSeconds(7));

        var result = await Query(new FakeCasinoRepository { Purchase = purchase }, userId);

        Assert.NotNull(result.LatestPurchase);
        Assert.Equal(purchase.PublicPurchaseId, result.LatestPurchase.PublicPurchaseId);
        Assert.Equal(ChipPurchaseStatus.Rejected, result.LatestPurchase.Status);
        Assert.Equal("Not enough funds on account", result.LatestPurchase.RejectionReason);
        Assert.Equal(Now.AddSeconds(7), result.LatestPurchase.ResolvedOn);
    }

    [Fact]
    public async Task Handle_WithActiveHand_ShouldHideHoleCardAndComputeAutoStandDeadline()
    {
        var userId = Guid.NewGuid();
        var hand = BlackjackHand.Start(userId, 100m, new ScriptedCardSource("AS", "10S", "5H", "7C"), Now);

        var result = await Query(new FakeCasinoRepository { Hand = hand }, userId);

        var active = result.ActiveBlackjackHand;
        Assert.NotNull(active);
        Assert.Single(active.VisibleDealerCards);
        Assert.Equal(16, active.PlayerTotal);
        Assert.True(active.PlayerIsSoft);
        Assert.Equal(Now.AddMinutes(5), active.AutoStandOn);
    }

    [Fact]
    public async Task Handle_WithCompletedHand_ShouldNotReportItAsActive()
    {
        var userId = Guid.NewGuid();
        var hand = BlackjackHand.Start(userId, 100m, new ScriptedCardSource("AS", "5H", "KD", "9C"), Now);

        var result = await Query(new FakeCasinoRepository { Hand = hand }, userId);

        Assert.Null(result.ActiveBlackjackHand);
    }
}
