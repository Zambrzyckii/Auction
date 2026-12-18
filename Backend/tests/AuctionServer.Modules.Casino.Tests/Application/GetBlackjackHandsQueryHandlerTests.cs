using AuctionServer.Modules.Casino.Application.Queries.GetBlackjackHands;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Tests.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class GetBlackjackHandsQueryHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static Task<IReadOnlyList<BlackjackHandHistoryDto>> Query(FakeCasinoRepository repository, Guid userId) =>
        new GetBlackjackHandsQueryHandler(repository).Handle(new GetBlackjackHandsQuery(userId), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenNoHands_ShouldReturnEmptyList()
    {
        var result = await Query(new FakeCasinoRepository(), Guid.NewGuid());

        Assert.Empty(result);
    }

    [Fact]
    public async Task Handle_ShouldMapFullDealerHandAndBothTotals()
    {
        var source = new ScriptedCardSource("10H", "10S", "9D", "6C", "AD");
        var hand = BlackjackHand.Start(Guid.NewGuid(), 100m, source, Now);
        hand.Stand(source, Now.AddSeconds(9));
        var repository = new FakeCasinoRepository { CompletedHands = [hand] };

        var result = await Query(repository, hand.UserId);

        var row = Assert.Single(result);
        Assert.Equal(hand.PublicHandId, row.PublicHandId);
        Assert.Equal(hand.DealerCards, row.DealerCards);
        Assert.Equal(hand.PlayerCards, row.PlayerCards);
        Assert.Equal(19, row.PlayerTotal);
        Assert.Equal(17, row.DealerTotal);
        Assert.Equal(BlackjackOutcome.Win, row.Outcome);
        Assert.Equal(200m, row.Payout);
        Assert.Equal(Now.AddSeconds(9), row.CompletedOn);
    }

    [Fact]
    public async Task Handle_ShouldAskForTheTwentyMostRecentHands()
    {
        var repository = new FakeCasinoRepository();

        await Query(repository, Guid.NewGuid());

        Assert.Equal(20, repository.RequestedHistorySize);
    }

    [Fact]
    public async Task Handle_ShouldKeepRepositoryOrder()
    {
        var userId = Guid.NewGuid();
        var newer = BlackjackHand.Start(userId, 10m, new ScriptedCardSource("AS", "5H", "KD", "9C"), Now.AddMinutes(1));
        var older = BlackjackHand.Start(userId, 20m, new ScriptedCardSource("AS", "5H", "KD", "9C"), Now);
        var repository = new FakeCasinoRepository { CompletedHands = [newer, older] };

        var result = await Query(repository, userId);

        Assert.Equal([10m, 20m], result.Select(r => r.Stake));
    }
}
