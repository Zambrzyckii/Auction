using AuctionServer.Modules.Auctions.Domain.Entities;
using AuctionServer.Modules.Auctions.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;

namespace AuctionServer.Modules.Auctions.Tests.Infrastructure.Persistence;

public class AuctionDbContextModelTests
{
    private static readonly IModel Model = BuildModel();

    private static IModel BuildModel()
    {
        var options = new DbContextOptionsBuilder<AuctionDbContext>()
            .UseNpgsql("Host=unused;Database=unused")
            .Options;
        using var context = new AuctionDbContext(options);
        return context.GetService<IDesignTimeModel>().Model;
    }

    private static IEntityType AuctionType => Model.FindEntityType(typeof(Auction))!;

    [Fact]
    public void ItemIdIndex_ShouldBeUniqueAndLimitedToPendingAndActiveAuctions()
    {
        var index = Assert.Single(AuctionType.GetIndexes(), i => i.Properties.Single().Name == nameof(Auction.ItemId));

        Assert.True(index.IsUnique);
        Assert.Equal("\"Status\" IN (0, 1)", index.GetFilter());
    }

    [Fact]
    public void PublicAuctionIdIndex_ShouldBeUnique()
    {
        var index = Assert.Single(AuctionType.GetIndexes(), i => i.Properties.Single().Name == nameof(Auction.PublicAuctionId));

        Assert.True(index.IsUnique);
    }

    [Fact]
    public void Version_ShouldBeConcurrencyToken()
    {
        Assert.True(AuctionType.FindProperty(nameof(Auction.Version))!.IsConcurrencyToken);
    }

    [Fact]
    public void Bid_ShouldMapToTableUsedByBidHistoryQuery()
    {
        Assert.Equal("AuctionsBids", Model.FindEntityType(typeof(Bid))!.GetTableName());
    }

    [Fact]
    public void MoneyColumns_ShouldUseTwoDecimalPlaces()
    {
        Assert.Equal(2, AuctionType.FindProperty(nameof(Auction.CurrentPrice))!.GetScale());
        Assert.Equal(2, AuctionType.FindProperty(nameof(Auction.ItemOfficialPrice))!.GetScale());
        Assert.Equal(2, Model.FindEntityType(typeof(Bid))!.FindProperty(nameof(Bid.Amount))!.GetScale());
    }
}
