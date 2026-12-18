using AuctionServer.Modules.Casino.Application.Command.StartBlackjackHand;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class StartBlackjackHandCommandValidatorTests
{
    private readonly StartBlackjackHandCommandValidator _validator = new();

    [Fact]
    public void Validate_WithWholeStake_ShouldPass() =>
        Assert.True(_validator.Validate(new StartBlackjackHandCommand(Guid.NewGuid(), 100m)).IsValid);

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    [InlineData(10.5)]
    [InlineData(0.99)]
    public void Validate_WhenStakeIsNotPositiveWhole_ShouldFail(decimal stake) =>
        Assert.False(_validator.Validate(new StartBlackjackHandCommand(Guid.NewGuid(), stake)).IsValid);

    [Fact]
    public void Validate_WhenUserIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(new StartBlackjackHandCommand(Guid.Empty, 100m)).IsValid);

    [Fact]
    public void Validate_WhenStakeIsFractional_ShouldExplainWholeChipsRule()
    {
        var result = _validator.Validate(new StartBlackjackHandCommand(Guid.NewGuid(), 10.5m));

        Assert.Contains(result.Errors, e => e.ErrorMessage == "Stake must be a whole number of chips");
    }
}
