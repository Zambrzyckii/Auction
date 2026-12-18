using AuctionServer.Modules.Auctions.Application.Commands.CreateAuction;

namespace AuctionServer.Modules.Auctions.Tests.Application;

public class CreateAuctionCommandValidatorTests
{
    private readonly CreateAuctionCommandValidator _validator = new();

    private static CreateAuctionCommand ValidCommand(
        decimal startingPrice = 50m,
        DateTimeOffset? endsOn = null) =>
        new(Guid.NewGuid(), Guid.NewGuid(), startingPrice, endsOn ?? DateTimeOffset.UtcNow.AddDays(1));

    [Fact]
    public void Validate_WhenCommandIsValid_ShouldPass()
    {
        var result = _validator.Validate(ValidCommand());

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void Validate_WhenStartingPriceIsNotPositive_ShouldFail(decimal price)
    {
        var result = _validator.Validate(ValidCommand(startingPrice: price));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenEndsOnIsInThePast_ShouldFail()
    {
        var result = _validator.Validate(ValidCommand(endsOn: DateTimeOffset.UtcNow.AddMinutes(-1)));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenEndsOnIsMoreThanThirtyDaysAway_ShouldFail()
    {
        var result = _validator.Validate(ValidCommand(endsOn: DateTimeOffset.UtcNow.AddDays(40)));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenItemIdIsEmpty_ShouldFail()
    {
        var command = new CreateAuctionCommand(Guid.NewGuid(), Guid.Empty, 50m, DateTimeOffset.UtcNow.AddDays(1));

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSellerIdIsEmpty_ShouldFailOnSellerId()
    {
        var command = new CreateAuctionCommand(Guid.Empty, Guid.NewGuid(), 50m, DateTimeOffset.UtcNow.AddDays(1));

        var result = _validator.Validate(command);

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(CreateAuctionCommand.SellerId), error.PropertyName);
    }

    [Fact]
    public void Validate_WhenStartingPriceIsSmallestCent_ShouldPass()
    {
        var result = _validator.Validate(ValidCommand(startingPrice: 0.01m));

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenEndsOnIsTwentyNineDaysAway_ShouldPass()
    {
        var result = _validator.Validate(ValidCommand(endsOn: DateTimeOffset.UtcNow.AddDays(29)));

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenEndsOnIsFarInThePast_ShouldFailOnEndsOn()
    {
        var result = _validator.Validate(ValidCommand(endsOn: DateTimeOffset.UtcNow.AddDays(-1)));

        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateAuctionCommand.EndsOn));
    }

    [Fact]
    public void Validate_WhenSeveralFieldsAreInvalid_ShouldReportEachOfThem()
    {
        var command = new CreateAuctionCommand(Guid.Empty, Guid.Empty, 0m, DateTimeOffset.UtcNow.AddDays(-1));

        var result = _validator.Validate(command);

        Assert.Equal(4, result.Errors.Select(e => e.PropertyName).Distinct().Count());
    }
}
