using AuctionServer.Modules.Casino.Domain.Cards;

namespace AuctionServer.Modules.Casino.Tests.Domain.Cards;

public class CardTests
{
    [Theory]
    [InlineData(0, 0, true, false, 1)]
    [InlineData(1, 1, false, false, 2)]
    [InlineData(8, 8, false, false, 9)]
    [InlineData(9, 9, false, true, 10)]
    [InlineData(10, 10, false, true, 10)]
    [InlineData(12, 12, false, true, 10)]
    [InlineData(13, 0, true, false, 1)]
    [InlineData(22, 9, false, true, 10)]
    [InlineData(51, 12, false, true, 10)]
    public void Card_ShouldDeriveRankAndValueFromCode(int code, int rank, bool isAce, bool isTenValue, int baseValue)
    {
        var card = new Card(code);

        Assert.Equal(rank, card.Rank);
        Assert.Equal(isAce, card.IsAce);
        Assert.Equal(isTenValue, card.IsTenValue);
        Assert.Equal(baseValue, card.BaseValue);
    }

    [Fact]
    public void BaseValue_AcrossFullDeck_ShouldSumToThreeHundredForty() =>
        Assert.Equal(340, Enumerable.Range(0, Card.DeckSize).Sum(code => new Card(code).BaseValue));

    [Fact]
    public void TenValue_AcrossFullDeck_ShouldCoverSixteenCards() =>
        Assert.Equal(16, Enumerable.Range(0, Card.DeckSize).Count(code => new Card(code).IsTenValue));
}
