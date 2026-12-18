using AuctionServer.Modules.Casino.Application.Queries.GetRouletteSpins;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class GetRouletteSpinsQueryHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private static RouletteSpin SpinAt(int pocket, params RouletteBet[] bets) =>
        RouletteSpin.Resolve(Guid.NewGuid(), bets, pocket, 1m, 1000m, 20, Now);

    private static Task<IReadOnlyList<RouletteSpinHistoryDto>> Query(FakeCasinoRepository repository) =>
        new GetRouletteSpinsQueryHandler(repository).Handle(new GetRouletteSpinsQuery(Guid.NewGuid()), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenNoSpins_ShouldReturnEmptyList()
    {
        var result = await Query(new FakeCasinoRepository());

        Assert.Empty(result);
    }

    [Theory]
    [InlineData(0, "Green")]
    [InlineData(32, "Red")]
    [InlineData(33, "Black")]
    public async Task Handle_ShouldDeriveColorFromPocket(int pocket, string expectedColor)
    {
        var spin = SpinAt(pocket, new RouletteBet { Type = RouletteBetType.Red, Stake = 10m });

        var result = await Query(new FakeCasinoRepository { Spins = [spin] });

        Assert.Equal(expectedColor, Assert.Single(result).Color);
    }

    [Fact]
    public async Task Handle_ShouldMapTotalsAndEverySettledBet()
    {
        var spin = SpinAt(32,
            new RouletteBet { Type = RouletteBetType.Red, Stake = 100m },
            new RouletteBet { Type = RouletteBetType.Straight, Selection = 17, Stake = 10m });

        var result = await Query(new FakeCasinoRepository { Spins = [spin] });

        var row = Assert.Single(result);
        Assert.Equal(spin.PublicSpinId, row.PublicSpinId);
        Assert.Equal(110m, row.TotalStake);
        Assert.Equal(200m, row.TotalPayout);
        Assert.Equal(
            [new RouletteBetHistoryDto(RouletteBetType.Red, null, 100m, 200m),
             new RouletteBetHistoryDto(RouletteBetType.Straight, 17, 10m, 0m)],
            row.Bets);
    }

    [Fact]
    public async Task Handle_ShouldAskForTheTwentyMostRecentSpins()
    {
        var repository = new FakeCasinoRepository();

        await Query(repository);

        Assert.Equal(20, repository.RequestedHistorySize);
    }
}
