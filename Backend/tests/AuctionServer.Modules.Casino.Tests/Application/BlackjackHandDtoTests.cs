using AuctionServer.Modules.Casino.Application.Command.StartBlackjackHand;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Tests.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class BlackjackHandDtoTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(5);

    [Fact]
    public void From_WhenInProgress_ShouldHideDealerTotalAndSetDeadline()
    {
        var source = new ScriptedCardSource("5H", "10S", "6D", "7C", "2D");
        var hand = BlackjackHand.Start(Guid.NewGuid(), 100m, source, Now);
        hand.Hit(source, Now.AddSeconds(20));

        var dto = BlackjackHandDto.From(hand, 400m, Timeout);

        Assert.Equal(BlackjackHandStatus.InProgress, dto.Status);
        Assert.Null(dto.DealerTotal);
        Assert.Single(dto.VisibleDealerCards);
        Assert.Equal(Now.AddSeconds(20).Add(Timeout), dto.AutoStandOn);
        Assert.Null(dto.CompletedOn);
        Assert.Equal(13, dto.PlayerTotal);
    }

    [Fact]
    public void From_WhenCompleted_ShouldRevealDealerAndDropDeadline()
    {
        var source = new ScriptedCardSource("10H", "10S", "9D", "6C", "AD");
        var hand = BlackjackHand.Start(Guid.NewGuid(), 100m, source, Now);
        hand.Stand(source, Now.AddSeconds(8));

        var dto = BlackjackHandDto.From(hand, 600m, Timeout);

        Assert.Equal(17, dto.DealerTotal);
        Assert.Equal(3, dto.VisibleDealerCards.Count);
        Assert.Null(dto.AutoStandOn);
        Assert.Equal(Now.AddSeconds(8), dto.CompletedOn);
        Assert.Equal(BlackjackOutcome.Win, dto.Outcome);
        Assert.Equal(600m, dto.Balance);
    }

    [Fact]
    public void From_WhenAutoStood_ShouldFlagIt()
    {
        var source = new ScriptedCardSource("10H", "10S", "10D", "7C");
        var hand = BlackjackHand.Start(Guid.NewGuid(), 100m, source, Now);
        hand.AutoStand(source, Now.AddMinutes(6));

        var dto = BlackjackHandDto.From(hand, 400m, Timeout);

        Assert.True(dto.AutoStood);
    }

    [Fact]
    public void From_ShouldReportSoftnessOfPlayerHand()
    {
        var hand = BlackjackHand.Start(Guid.NewGuid(), 100m, new ScriptedCardSource("AS", "10S", "5H", "7C"), Now);

        var dto = BlackjackHandDto.From(hand, 400m, Timeout);

        Assert.True(dto.PlayerIsSoft);
        Assert.Equal(16, dto.PlayerTotal);
    }
}
