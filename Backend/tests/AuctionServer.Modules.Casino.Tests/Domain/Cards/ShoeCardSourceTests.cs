using AuctionServer.Modules.Casino.Application.Interfaces;
using AuctionServer.Modules.Casino.Domain.Cards;
using AuctionServer.Modules.Casino.Infrastructure.Random;

namespace AuctionServer.Modules.Casino.Tests.Domain.Cards;

public class ShoeCardSourceTests
{
    private sealed class IndexRandom(int value) : ICasinoRandom
    {
        public int Next(int exclusiveMax)
        {
            Assert.InRange(value, 0, exclusiveMax - 1);
            return value;
        }
    }

    [Fact]
    public void Draw_AcrossAllIndices_ShouldOfferEachCardExactlySixMinusDealtTimes()
    {
        var dealt = TestCards.Hand("AS", "AS", "KD");
        var remaining = ShoeCardSource.Decks * Card.DeckSize - dealt.Count;
        var counts = new Dictionary<int, int>();

        for (var index = 0; index < remaining; index++)
        {
            var card = new ShoeCardSource(new IndexRandom(index)).Draw(dealt);
            counts[card.Code] = counts.GetValueOrDefault(card.Code) + 1;
        }

        Assert.Equal(4, counts[TestCards.Parse("AS").Code]);
        Assert.Equal(5, counts[TestCards.Parse("KD").Code]);
        Assert.Equal(6, counts[TestCards.Parse("2H").Code]);
        Assert.Equal(Card.DeckSize, counts.Count);
        Assert.Equal(remaining, counts.Values.Sum());
    }

    private sealed class FixedRandom(int value) : ICasinoRandom
    {
        public int LastExclusiveMax { get; private set; }

        public int Next(int exclusiveMax)
        {
            LastExclusiveMax = exclusiveMax;
            return value;
        }
    }

    [Fact]
    public void Draw_ShouldAskRandomForExactlyTheRemainingCardCount()
    {
        var random = new FixedRandom(0);
        var dealt = TestCards.Hand("AS", "KD", "7C");

        new ShoeCardSource(random).Draw(dealt);

        Assert.Equal(ShoeCardSource.Decks * Card.DeckSize - 3, random.LastExclusiveMax);
    }

    [Fact]
    public void Draw_WhenWholeShoeIsDealt_ShouldThrow()
    {
        var dealt = Enumerable.Range(0, Card.DeckSize)
            .SelectMany(code => Enumerable.Repeat(new Card(code), ShoeCardSource.Decks))
            .ToList();

        Assert.Throws<InvalidOperationException>(() => new ShoeCardSource(new FixedRandom(0)).Draw(dealt));
    }

    [Fact]
    public void Draw_WhenOnlyOneCardRemains_ShouldReturnIt()
    {
        var lastCard = TestCards.Parse("QH");
        var dealt = Enumerable.Range(0, Card.DeckSize)
            .SelectMany(code => Enumerable.Repeat(new Card(code), ShoeCardSource.Decks))
            .ToList();
        dealt.Remove(lastCard);

        var drawn = new ShoeCardSource(new FixedRandom(0)).Draw(dealt);

        Assert.Equal(lastCard, drawn);
    }

    [Fact]
    public void Draw_FromFreshShoe_ShouldReachBothEnds()
    {
        Assert.Equal(0, new ShoeCardSource(new IndexRandom(0)).Draw([]).Code);
        Assert.Equal(51, new ShoeCardSource(new IndexRandom(311)).Draw([]).Code);
    }
}
