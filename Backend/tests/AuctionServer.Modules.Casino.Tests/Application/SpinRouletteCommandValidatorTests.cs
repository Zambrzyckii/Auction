using AuctionServer.Modules.Casino.Application.Command.SpinRoulette;
using AuctionServer.Modules.Casino.Domain.Enums;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class SpinRouletteCommandValidatorTests
{
    private readonly SpinRouletteCommandValidator _validator = new();

    private static SpinRouletteCommand Command(params RouletteBetRequest[] bets) => new(Guid.NewGuid(), bets);

    [Fact]
    public void Validate_WithValidBets_ShouldPass() =>
        Assert.True(_validator.Validate(Command(
            new RouletteBetRequest(RouletteBetType.Red, null, 10m),
            new RouletteBetRequest(RouletteBetType.Straight, 17, 5m))).IsValid);

    [Fact]
    public void Validate_WhenNoBets_ShouldFail() =>
        Assert.False(_validator.Validate(Command()).IsValid);

    [Fact]
    public void Validate_WhenUserIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(
            new SpinRouletteCommand(Guid.Empty, [new RouletteBetRequest(RouletteBetType.Red, null, 10m)])).IsValid);

    [Fact]
    public void Validate_WhenBetTypeIsOutsideEnum_ShouldFail() =>
        Assert.False(_validator.Validate(Command(new RouletteBetRequest((RouletteBetType)99, null, 10m))).IsValid);

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    public void Validate_WhenStakeIsNotPositive_ShouldFail(decimal stake) =>
        Assert.False(_validator.Validate(Command(new RouletteBetRequest(RouletteBetType.Red, null, stake))).IsValid);

    [Fact]
    public void Validate_WhenOnlyOneBetIsInvalid_ShouldFailAndPointAtThatBet()
    {
        var result = _validator.Validate(Command(
            new RouletteBetRequest(RouletteBetType.Red, null, 10m),
            new RouletteBetRequest(RouletteBetType.Black, null, 0m)));

        var error = Assert.Single(result.Errors);
        Assert.Equal("Bets[1].Stake", error.PropertyName);
    }
}
