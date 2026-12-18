using AuctionServer.Modules.Casino.Application.Command.ActOnBlackjackHand;
using AuctionServer.Modules.Casino.Domain.Enums;

namespace AuctionServer.Modules.Casino.Tests.Application;

public class ActOnBlackjackHandCommandValidatorTests
{
    private readonly ActOnBlackjackHandCommandValidator _validator = new();

    [Theory]
    [InlineData(BlackjackAction.Hit)]
    [InlineData(BlackjackAction.Stand)]
    [InlineData(BlackjackAction.Double)]
    public void Validate_WithEveryDefinedAction_ShouldPass(BlackjackAction action) =>
        Assert.True(_validator.Validate(new ActOnBlackjackHandCommand(Guid.NewGuid(), Guid.NewGuid(), action)).IsValid);

    [Fact]
    public void Validate_WhenActionIsOutsideEnum_ShouldFail() =>
        Assert.False(_validator.Validate(
            new ActOnBlackjackHandCommand(Guid.NewGuid(), Guid.NewGuid(), (BlackjackAction)99)).IsValid);

    [Fact]
    public void Validate_WhenHandIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(
            new ActOnBlackjackHandCommand(Guid.NewGuid(), Guid.Empty, BlackjackAction.Hit)).IsValid);

    [Fact]
    public void Validate_WhenUserIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(
            new ActOnBlackjackHandCommand(Guid.Empty, Guid.NewGuid(), BlackjackAction.Hit)).IsValid);
}
