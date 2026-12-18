using AuctionServer.Modules.Casino.Application.Command.SpinRoulette;
using AuctionServer.Modules.Casino.Application.Interfaces;
using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class SpinRouletteCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 10, 16, 12, 0, 0, DateTimeKind.Utc);

    private sealed class FixedRandom(int pocket) : ICasinoRandom
    {
        public int LastExclusiveMax { get; private set; }

        public int Next(int exclusiveMax)
        {
            LastExclusiveMax = exclusiveMax;
            return pocket;
        }
    }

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

    private static Task<RouletteSpinDto> Spin(FakeCasinoRepository repository, FixedRandom random, Guid userId,
        params RouletteBetRequest[] bets) =>
        new SpinRouletteCommandHandler(repository, random, Options)
            .Handle(new SpinRouletteCommand(userId, bets), CancellationToken.None);

    [Fact]
    public async Task Handle_WithWinningBet_ShouldCreditPayoutAndReturnNewBalance()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Spin(repository, new FixedRandom(32), userId,
            new RouletteBetRequest(RouletteBetType.Red, null, 100m));

        Assert.Equal(32, result.Pocket);
        Assert.Equal("Red", result.Color);
        Assert.Equal(100m, result.TotalStake);
        Assert.Equal(200m, result.TotalPayout);
        Assert.Equal(600m, result.Balance);
        Assert.Equal(600m, repository.Account!.Balance);
        Assert.Single(repository.SavedSpins);
    }

    [Fact]
    public async Task Handle_WithLosingBet_ShouldDebitStakeOnly()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Spin(repository, new FixedRandom(33), userId,
            new RouletteBetRequest(RouletteBetType.Red, null, 100m));

        Assert.Equal("Black", result.Color);
        Assert.Equal(0m, result.TotalPayout);
        Assert.Equal(400m, result.Balance);
    }

    [Fact]
    public async Task Handle_OnZero_ShouldReportGreenAndLoseOutsideBets()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Spin(repository, new FixedRandom(0), userId,
            new RouletteBetRequest(RouletteBetType.Red, null, 100m),
            new RouletteBetRequest(RouletteBetType.Black, null, 100m));

        Assert.Equal("Green", result.Color);
        Assert.Equal(0m, result.TotalPayout);
        Assert.Equal(300m, result.Balance);
    }

    [Fact]
    public async Task Handle_WithSeveralBets_ShouldReportEachBetPayout()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 500m);

        var result = await Spin(repository, new FixedRandom(16), userId,
            new RouletteBetRequest(RouletteBetType.Straight, 16, 10m),
            new RouletteBetRequest(RouletteBetType.Red, null, 100m),
            new RouletteBetRequest(RouletteBetType.Low, null, 50m));

        Assert.Equal([360m, 200m, 100m], result.Bets.Select(b => b.Payout));
        Assert.Equal(160m, result.TotalStake);
        Assert.Equal(660m, result.TotalPayout);
        Assert.Equal(1000m, result.Balance);
    }

    [Fact]
    public async Task Handle_ShouldDrawThePocketFromAllThirtySevenPockets()
    {
        var userId = Guid.NewGuid();
        var random = new FixedRandom(5);

        await Spin(RepositoryWith(userId, 500m), random, userId,
            new RouletteBetRequest(RouletteBetType.Red, null, 100m));

        Assert.Equal(37, random.LastExclusiveMax);
    }

    [Fact]
    public async Task Handle_WhenChipsAreInsufficient_ShouldThrowAndSaveNothing()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 50m);

        await Assert.ThrowsAsync<CasinoExceptions.InsufficientChipsException>(() =>
            Spin(repository, new FixedRandom(32), userId, new RouletteBetRequest(RouletteBetType.Red, null, 100m)));

        Assert.Equal(50m, repository.Account!.Balance);
        Assert.Empty(repository.SavedSpins);
        Assert.Equal(0, repository.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenBetBreaksTableLimits_ShouldThrowBeforeTouchingBalance()
    {
        var userId = Guid.NewGuid();
        var repository = RepositoryWith(userId, 5000m);

        await Assert.ThrowsAsync<CasinoExceptions.InvalidRouletteBetsException>(() =>
            Spin(repository, new FixedRandom(32), userId, new RouletteBetRequest(RouletteBetType.Red, null, 1001m)));

        Assert.Equal(5000m, repository.Account!.Balance);
        Assert.Empty(repository.SavedSpins);
    }

    [Fact]
    public async Task Handle_WhenAccountDoesNotExist_ShouldThrowNotFound() =>
        await Assert.ThrowsAsync<CasinoExceptions.ChipAccountNotFoundException>(() =>
            Spin(new FakeCasinoRepository(), new FixedRandom(1), Guid.NewGuid(),
                new RouletteBetRequest(RouletteBetType.Red, null, 10m)));
}
